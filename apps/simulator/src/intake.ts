// 접수기 — 명령 토픽을 받아 권한을 다시 확인하고 다섯 단계를 한 덩어리로 접수한다(core intakeCommand). 응답을 낸 연결에만 넘긴다
// 하지 않는 일: 기기 상태 바꾸기(설계 초안 5-4)
// 서버 안(명령 줄 · 기기로 넘기는 명령 · 서버 쪽 기록)은 기록 열쇠(주체 범위 + 명령 ID — core recordKey)로 가린다.
// 다른 주체가 같은 명령 ID를 써도 섞이지 않는다(판정 표 B-8). 화면에 내는 응답에는 화면이 보낸 명령 ID를 싣는다
// 검토 모드에서는 화면 명령의 접수 응답(과 그 뒤 기기로 넘기기)을 MOCK_SLOW_MS만큼 늦춘다(B-14) — 자동화 명령은 늦추지 않는다
import type { AedesPublishPacket, PublishPacket } from "aedes"
import {
  sendCommand,
  stepCommand,
  targetFits,
  topics,
  type Principal,
  type Target,
} from "@vso/core"
import {
  intakeCommand,
  recordKey,
  takeNext,
  type DeviceCommand,
  type DeviceResponse,
  type IntakeFault,
  type IntakeResult,
} from "@vso/core/sim"
import type { Bus } from "./bus.ts"
import type { ControlActor, ControlCause } from "./control-log.ts"
import type { Clock } from "./clock.ts"
import type { CommandRejectReason } from "./contract-types.ts"
import type { Connections, Session } from "./connections.ts"
import type { Store } from "./store.ts"
import type { CommandTrace } from "./trace.ts"

/** 명령 ID 꼴 — 응답 토픽의 한 마디가 되므로 core 토픽 마디 꼴과 같게 */
const COMMAND_ID = /^[A-Za-z0-9_-]{1,64}$/

/** 화면 → 서버 명령(토픽 `vso/cmd/{기기}`) · 계약 `components/schemas/CommandRequest` */
export type CommandMessage = {
  readonly commandId: string
  readonly target: unknown
  /** 화면이 알고 있는 서버 세대 */
  readonly generation: string
}

/** 서버 → 화면 응답(토픽 `vso/resp/{연결 ID}/{명령 ID}` — 그 연결에만 직접) · 계약 `components/schemas/CommandAccepted` · `CommandRejected`(경로 없는 스키마) */
export type ResponseMessage =
  | {
      readonly type: "accepted"
      readonly generation: string
      readonly commandId: string
      readonly deviceId: string
      readonly seq: number
      readonly duplicate: boolean
    }
  | {
      readonly type: "rejected"
      readonly generation: string
      readonly commandId: string
      readonly deviceId: string
      /** 계약 `CommandRejected.reason` — CommandRejectionCode(순서가 우선순위) 또는 INTERNAL */
      readonly reason: CommandRejectReason
    }
  | ({ readonly type: "response" } & DeviceResponse)

export type SubmitResult =
  IntakeResult | { readonly ok: false; readonly reason: "INTERNAL" }

export type IntakeDeps = {
  readonly store: () => Store
  readonly bus: () => Bus
  readonly clock: Clock
  readonly connections: Connections
  /** 시험용 — 접수 단계 사이 실패 주입(S-13). 실제 실행에서는 없다 */
  readonly faultAfterStep: () => IntakeFault | undefined
  /** 화면 명령의 접수 응답 늦춤(검토 모드의 MOCK_SLOW_MS) — 일반 실행은 곧바로 부른다 */
  readonly later: (fn: () => void) => void
  readonly log: (event: string, fields?: Record<string, unknown>) => void
  /** 명령 추적(검토 모드에서만) — 접수한 때를 적는다(판정 표 08 W2-41) */
  readonly trace?: CommandTrace | undefined
}

export class Intake {
  private readonly deps: IntakeDeps

  constructor(deps: IntakeDeps) {
    this.deps = deps
  }

  private respond(connectionId: string | undefined, msg: ResponseMessage) {
    if (connectionId === undefined) return
    const client = this.deps.connections.client(connectionId)
    if (client === undefined) return
    this.deps
      .bus()
      .sendTo(client, `vso/resp/${connectionId}/${msg.commandId}`, msg)
  }

  /** 화면 연결이 명령 토픽에 발행함(브로커가 발행 권한을 이미 봄 — 여기서 다시 확인한다) */
  onClientCommand(session: Session, packet: AedesPublishPacket): void {
    const deviceId = packet.topic.split("/")[2] ?? ""
    let body: unknown
    try {
      body = JSON.parse(packet.payload.toString())
    } catch {
      body = undefined
    }
    const msg = (
      typeof body === "object" && body !== null ? body : {}
    ) as Partial<Record<keyof CommandMessage, unknown>>
    // 화면이 실어 보낸 사용자 ID · 연결 ID 같은 칸은 읽지 않는다 — 주체는 세션(서버가 검증한 토큰)에서
    const commandId =
      typeof msg.commandId === "string" && COMMAND_ID.test(msg.commandId)
        ? msg.commandId
        : undefined
    const generation = typeof msg.generation === "string" ? msg.generation : ""
    const store = this.deps.store()
    if (commandId === undefined) {
      store.reject({
        at: this.deps.clock.now(),
        where: "intake",
        reason: "MALFORMED",
        connectionId: session.connectionId,
        deviceId,
      })
      const generation = store.generation
      this.deps.later(() =>
        this.respond(session.connectionId, {
          type: "rejected",
          generation,
          commandId: "invalid",
          deviceId,
          reason: "MALFORMED",
        })
      )
      return
    }
    this.submit(
      session.principal,
      { commandId, deviceId, target: msg.target, generation },
      session.connectionId
    )
  }

  /**
   * 접수 — 화면 명령과 예약 자동화가 같은 길을 탄다. cause는 자동화가 낸 명령의 까닭(제어 기록 — 계약 1.11.0 · S-67).
   * 같은 주체 · 같은 ID · 같은 내용이면 처음 결과(접수 · 거절)를 그대로(순번 안 오름) · 다른 내용이면 IDEMPOTENCY_KEY_REUSED · 세대가 다르면 거절(기기로 넘기지 않음)
   * 응답(과 새 접수의 기기로 넘기기)은 화면 명령(origin 있음)이면 늦춤을 거친다 — 접수 → 응답 차례는 그대로
   */
  submit(
    principal: Principal,
    req: {
      commandId: string
      deviceId: string
      target: unknown
      generation: string
    },
    origin?: string,
    cause?: ControlCause
  ): SubmitResult {
    const store = this.deps.store()
    const now = this.deps.clock.now()
    let result: SubmitResult
    try {
      const fault = this.deps.faultAfterStep()
      result = intakeCommand(store.intake, req, {
        principal,
        permission: store.permissionContext(principal, now),
        device: (id) => store.devices.get(id),
        now,
        ...(fault === undefined ? {} : { faultAfterStep: fault }),
      })
    } catch {
      // 다섯 단계 도중의 실패 — core가 아무것도 넣지 않았다(지역 값만 만들고 끝에 한꺼번에 넣음)
      result = { ok: false, reason: "INTERNAL" }
    }
    const later =
      origin === undefined ? (fn: () => void) => fn() : this.deps.later
    if (!result.ok) {
      const reason = result.reason
      store.reject({
        at: now,
        where: "intake",
        reason: result.reason,
        commandId: req.commandId,
        deviceId: req.deviceId,
        ...(origin === undefined ? {} : { connectionId: origin }),
      })
      // 제어 기록 — 권한 거절(그 기기 · 목표는 맞음 · core가 기록한 거절)만 한 줄. 같은 열쇠로 다시 보낸 거절은 더하지 않음(S-67)
      if (reason === "FORBIDDEN" && store.devices.has(req.deviceId))
        this.logForbidden(principal, req, now, cause)
      const generation = store.generation
      later(() =>
        this.respond(origin, {
          type: "rejected",
          generation,
          commandId: req.commandId,
          deviceId: req.deviceId,
          reason,
        })
      )
      return result
    }
    const a = result.acceptance
    // 응답은 그 명령 ID를 지금 가진 연결로(재전송 사본이 새 연결로 오면 새 연결 — 0-나 5-7)
    if (origin !== undefined) store.commandOrigin.set(a.key, origin)
    if (!result.duplicate) {
      const sent = sendCommand({
        commandId: a.commandId,
        deviceId: a.deviceId,
        target: a.target,
        generation: a.generation,
        at: now,
      })
      const record = stepCommand(sent, {
        type: "accepted",
        at: now,
        generation: a.generation,
        seq: a.seq,
      })
      // 제어 기록 줄을 먼저 — recordCommand가 그 줄의 사본을 함께 넣는다(S-67 · S-68)
      store.controlLog.add(a.key, {
        at: now,
        actor: this.actorOf(principal),
        cause: cause ?? null,
        deviceId: a.deviceId,
        target: a.target,
        commandId: a.commandId,
      })
      store.recordCommand(a.key, record)
      this.markManual(principal, a.deviceId, now)
      this.deps.trace?.mark(a.commandId, a.deviceId, "accepted")
    }
    // 접수 결과를 먼저 내보낸 뒤 기기로 넘긴다 — 화면이 접수 → 응답 차례로 받게
    const duplicate = result.duplicate
    later(() => {
      this.respond(origin, {
        type: "accepted",
        generation: a.generation,
        commandId: a.commandId,
        deviceId: a.deviceId,
        seq: a.seq,
        duplicate,
      })
      // 늦춘 사이 세대가 바뀌었으면 새 저장소의 줄에는 이 명령이 없다(dispatch는 지금 저장소의 줄만 꺼냄)
      if (!duplicate) this.dispatch(a.deviceId)
    })
    return result
  }

  /**
   * 브로커가 발행 허가에서 명령 토픽을 거절함(권한 범위 밖 — core authorizePublish 「scope」 · PUBACK 135). 화면 · 실제 연결의 권한 거절은
   * 여기서 끝나 접수(submit)에 닿지 않으므로 제어 기록 한 줄은 여기서 남긴다(S-67 — 접수 안 권한 거절과 같은 줄 · 같은 열쇠는 한 번).
   * 기록하지 않는 것: 꼴이 틀린 명령 ID · 다른 세대 · 그 기기에 맞지 않는 목표(접수의 기록하지 않는 거절 · INVALID_TARGET과 같게)
   */
  onClientDenied(
    session: Session,
    packet: Pick<PublishPacket, "topic" | "payload">,
    reason: string
  ): void {
    if (reason !== "scope") return
    const [, kind, deviceId] = packet.topic.split("/")
    if (kind !== "cmd" || deviceId === undefined) return
    let body: unknown
    try {
      body = JSON.parse(packet.payload.toString())
    } catch {
      return
    }
    const msg = (
      typeof body === "object" && body !== null ? body : {}
    ) as Partial<Record<keyof CommandMessage, unknown>>
    const store = this.deps.store()
    const device = store.devices.get(deviceId)
    if (
      typeof msg.commandId !== "string" ||
      !COMMAND_ID.test(msg.commandId) ||
      msg.generation !== store.generation ||
      device === undefined ||
      !targetFits(device.kind, msg.target)
    )
      return
    this.logForbidden(
      session.principal,
      { commandId: msg.commandId, deviceId, target: msg.target },
      this.deps.clock.now()
    )
  }

  /** 제어 기록 — 권한 거절 한 줄(접수 안 거절 · 브로커 발행 허가 거절이 같은 꼴) */
  private logForbidden(
    principal: Principal,
    req: {
      readonly commandId: string
      readonly deviceId: string
      readonly target: unknown
    },
    at: number,
    cause?: ControlCause
  ): void {
    this.deps.store().controlLog.add(recordKey(principal, req.commandId), {
      at,
      actor: this.actorOf(principal),
      cause: cause ?? null,
      deviceId: req.deviceId,
      target: req.target as Target,
      commandId: req.commandId,
      rejected: "FORBIDDEN",
    })
  }

  /** 제어 기록의 「누가」 — 사람 계정은 시드 이름 · 역할 · 자동화는 이름 없음(까닭은 cause) · 단말은 단말 이름 */
  private actorOf(principal: Principal): ControlActor {
    const store = this.deps.store()
    if (principal.role === "kiosk")
      return {
        kind: "terminal",
        id: principal.terminalId,
        name: store.terminals.get(principal.terminalId)?.name ?? null,
        role: null,
      }
    if (principal.role === "admin" && principal.userId === AUTOMATION_ID)
      return { kind: "automation", id: AUTOMATION_ID, name: null, role: null }
    return {
      kind: "person",
      id: principal.userId,
      name: store.accounts.get(principal.userId)?.name ?? null,
      role: principal.role,
    }
  }

  /** 사람이 예약 중인 방의 기기를 조작함 — 그 예약이 끝날 때까지 손 조작이 앞선다(D-010 4번) */
  private markManual(principal: Principal, deviceId: string, now: number) {
    if (
      principal.role !== "user" &&
      principal.role !== "operator" &&
      principal.role !== "admin"
    )
      return
    if (principal.role === "admin" && principal.userId === AUTOMATION_ID) return
    const store = this.deps.store()
    const roomId = store.devices.get(deviceId)?.roomId
    if (roomId === undefined) return
    const active = store.activeReservation(roomId, now)
    if (active !== undefined) store.manualOverride.set(roomId, active.id)
  }

  /** 명령 줄에서 순번대로 꺼내 기기로 넘긴다(서버 → 기기: `vso/dev/cmd/{기기}`) */
  private dispatch(deviceId: string): void {
    const store = this.deps.store()
    for (;;) {
      const a = takeNext(store.intake, deviceId)
      if (a === undefined) return
      // 기기로는 기록 열쇠를 명령 이름으로 넘긴다 — 주체가 다르면 같은 명령 ID라도 다른 명령(B-8)
      const cmd: DeviceCommand = {
        commandId: a.key,
        deviceId: a.deviceId,
        seq: a.seq,
        generation: a.generation,
        target: a.target,
      }
      this.deps.bus().publish(topics.deviceCommand(deviceId), cmd)
    }
  }

  /** 기기 응답 — 세대가 다르면 내보내지 않는다. 서버 쪽 기록을 고치고 낸 연결에 넘긴다 */
  onDeviceResponse(response: DeviceResponse): void {
    const store = this.deps.store()
    if (response.generation !== store.generation) return
    const now = this.deps.clock.now()
    // response.commandId는 기록 열쇠 — 화면에는 그 명령의 화면 명령 ID로 낸다
    const rec = store.commands.get(response.commandId)
    if (rec !== undefined)
      store.recordCommand(
        response.commandId,
        stepCommand(rec, {
          type: "response",
          at: now,
          generation: response.generation,
          seq: response.seq,
          ok: response.ok,
          ...(response.reason === undefined ? {} : { reason: response.reason }),
        })
      )
    if (rec === undefined) return
    this.respond(store.commandOrigin.get(response.commandId), {
      type: "response",
      ...response,
      commandId: rec.commandId,
    })
  }
}

/** 예약 자동화가 명령을 낼 때의 주체 — 관리자 권한(모든 기기)으로 같은 접수 길을 탄다 */
export const AUTOMATION_ID = "system-automation"
export const AUTOMATION: Principal = { role: "admin", userId: AUTOMATION_ID }
