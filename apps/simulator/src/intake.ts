// 접수기 — 명령 토픽을 받아 권한을 다시 확인하고 다섯 단계를 한 덩어리로 접수한다(core intakeCommand). 응답을 낸 연결에만 넘긴다
// 하지 않는 일: 기기 상태 바꾸기(설계 초안 5-4)
import type { AedesPublishPacket } from "aedes"
import { sendCommand, stepCommand, topics, type Principal } from "@vso/core"
import {
  intakeCommand,
  takeNext,
  type DeviceCommand,
  type DeviceResponse,
  type IntakeFault,
  type IntakeResult,
} from "@vso/core/sim"
import type { Bus } from "./bus.ts"
import type { Clock } from "./clock.ts"
import type { Connections, Session } from "./connections.ts"
import type { Store } from "./store.ts"

/** 명령 ID 꼴 — 응답 토픽의 한 마디가 되므로 core 토픽 마디 꼴과 같게 */
const COMMAND_ID = /^[A-Za-z0-9_-]{1,64}$/

/** 화면 → 서버 명령(토픽 `vso/cmd/{기기}`) */
export type CommandMessage = {
  readonly commandId: string
  readonly target: unknown
  /** 화면이 알고 있는 서버 세대 */
  readonly generation: string
}

/** 서버 → 화면 응답(토픽 `vso/resp/{연결 ID}/{명령 ID}` — 그 연결에만 직접) */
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
      readonly reason: string
    }
  | ({ readonly type: "response" } & DeviceResponse)

export type SubmitResult =
  IntakeResult | { readonly ok: false; readonly reason: "internal" }

export type IntakeDeps = {
  readonly store: () => Store
  readonly bus: () => Bus
  readonly clock: Clock
  readonly connections: Connections
  /** 시험용 — 접수 단계 사이 실패 주입(S-13). 실제 실행에서는 없다 */
  readonly faultAfterStep: () => IntakeFault | undefined
  readonly log: (event: string, fields?: Record<string, unknown>) => void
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
        reason: "malformed",
        connectionId: session.connectionId,
        deviceId,
      })
      this.respond(session.connectionId, {
        type: "rejected",
        generation: store.generation,
        commandId: "invalid",
        deviceId,
        reason: "malformed",
      })
      return
    }
    this.submit(
      session.principal,
      { commandId, deviceId, target: msg.target, generation },
      session.connectionId
    )
  }

  /**
   * 접수 — 화면 명령과 예약 자동화가 같은 길을 탄다.
   * 같은 ID · 같은 내용이면 처음 접수 결과를 그대로(순번 안 오름) · 다른 내용이면 거절 · 세대가 다르면 거절(기기로 넘기지 않음)
   */
  submit(
    principal: Principal,
    req: {
      commandId: string
      deviceId: string
      target: unknown
      generation: string
    },
    origin?: string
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
      result = { ok: false, reason: "internal" }
    }
    if (!result.ok) {
      store.reject({
        at: now,
        where: "intake",
        reason: result.reason,
        commandId: req.commandId,
        deviceId: req.deviceId,
        ...(origin === undefined ? {} : { connectionId: origin }),
      })
      this.respond(origin, {
        type: "rejected",
        generation: store.generation,
        commandId: req.commandId,
        deviceId: req.deviceId,
        reason: result.reason,
      })
      return result
    }
    const a = result.acceptance
    // 응답은 그 명령 ID를 지금 가진 연결로(재전송 사본이 새 연결로 오면 새 연결 — 0-나 5-7)
    if (origin !== undefined) store.commandOrigin.set(a.commandId, origin)
    if (!result.duplicate) {
      const sent = sendCommand({
        commandId: a.commandId,
        deviceId: a.deviceId,
        target: a.target,
        generation: a.generation,
        at: now,
      })
      store.commands.set(
        a.commandId,
        stepCommand(sent, {
          type: "accepted",
          at: now,
          generation: a.generation,
          seq: a.seq,
        })
      )
      this.markManual(principal, a.deviceId, now)
    }
    // 접수 결과를 먼저 내보낸 뒤 기기로 넘긴다 — 화면이 접수 → 응답 차례로 받게
    this.respond(origin, {
      type: "accepted",
      generation: a.generation,
      commandId: a.commandId,
      deviceId: a.deviceId,
      seq: a.seq,
      duplicate: result.duplicate,
    })
    if (!result.duplicate) this.dispatch(a.deviceId)
    return result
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
      const cmd: DeviceCommand = {
        commandId: a.commandId,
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
    const rec = store.commands.get(response.commandId)
    if (rec !== undefined)
      store.commands.set(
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
    this.respond(store.commandOrigin.get(response.commandId), {
      type: "response",
      ...response,
    })
  }
}

/** 예약 자동화가 명령을 낼 때의 주체 — 관리자 권한(모든 기기)으로 같은 접수 길을 탄다 */
export const AUTOMATION_ID = "system-automation"
export const AUTOMATION: Principal = { role: "admin", userId: AUTOMATION_ID }
