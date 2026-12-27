// 실시간 연결 — 연결 인터페이스(어댑터가 함께 씀) · 다시 붙기 · 다시 맞추기 · 명령 진행 · 로컬 시뮬레이션 넘어가기
// 출처: 플랜 3장 4번(384-417행) · 설계 초안 5-6(상태 기계) · 5-11(로컬 시뮬레이션) · 5-12(앱이 뒤로 감) · D-010 2 · 8번
// 화면 쪽에는 불변 스냅숏 + 구독(listener)으로 내준다 — 앱의 Zustand 저장소가 받아 그림 차례에 한 번 넣는다(D-119).
// 「한 번에 바꿈」은 동기 함수 하나(applySync)에서 새 스냅숏을 만들고 알림을 한 번만 한다
import {
  isNewerStateEvent,
  isTerminal,
  KEEPALIVE_S,
  LIVE_BATCH_MAX_WAIT_MS,
  LIVE_BATCH_MS,
  routeAll,
  routeReport,
  routeToCommand,
  sendCommand as newCommandRecord,
  stepCommand,
  timeoutFor,
  topics,
  type CommandBook,
  type CommandEvent,
  type CommandRecord,
  type Target,
} from "@vso/core"
import { reconnectDelay } from "./backoff.ts"
import { shouldResend } from "./resend.ts"
import {
  ALWAYS_FOREGROUND,
  systemClock,
  type Clock,
  type HttpGet,
  type LifecyclePolicy,
  type LifecycleSource,
  type LifecycleState,
  type SocketFactory,
  type TimerId,
} from "./env.ts"
import { MqttLink, type Connack, type LinkClose } from "./mqtt/link.ts"
import {
  asEvent,
  asFullState,
  asGeneration,
  asResponse,
  parseJson,
  type DeviceEntry,
  type EventMessage,
  type FullState,
  type ReservationEntry,
  type ResponseMessage,
  type RoomEntry,
} from "./protocol.ts"

// ── 스냅숏 ─────────────────────────────────────────────────────────

/**
 * 연결 단계
 * - connecting: 붙는 중 · subscribing(1단계) · awaitingGeneration(세대 알림 기다림) · fetching(3단계) · verifying(4-5단계)
 * - live(7단계 — 오는 대로 적용) · waiting(끊김 — 다시 붙기를 기다림) · released(숨김 · 뒤로 가 연결을 놓음)
 * - error(인증 실패 · 401 · 403 — 다시 붙지 않음 · 로컬로 넘어가지 않음) · stopped
 */
export type Phase =
  | "idle"
  | "connecting"
  | "subscribing"
  | "awaitingGeneration"
  | "fetching"
  | "verifying"
  | "live"
  | "waiting"
  | "released"
  | "error"
  | "stopped"

/** 「다시 맞추는 중」으로 보일 단계 */
export const SYNCING_PHASES: ReadonlySet<Phase> = new Set([
  "connecting",
  "subscribing",
  "awaitingGeneration",
  "fetching",
  "verifying",
  "waiting",
])

/**
 * 화면이 REST 주기 요청(목록 다시 받기)을 해도 되는가 — 숨겨 · 뒤로 가 연결을 놓은 동안(released)은 묻지 않는다.
 * 실시간 연결만 놓고 REST 주기가 돌면 숨긴 탭이 서버를 깨워 둔다(Render 무료는 들어오는 요청이 15분 없어야 잠듦 —
 * D-010 2번 · 판정 표 13 DR-14 · 검증기록 13 §11-2). 다시 보이면 1단계부터 붙으며 이 값도 참으로 돌아온다
 */
export function mayPoll(snap: Pick<RealtimeSnapshot, "phase">): boolean {
  return snap.phase !== "released"
}

/** 로컬 시뮬레이션으로 넘어간 까닭 — 문장은 앱의 messages.ts가 정한다 */
export type LocalReason = "network" | "timeout" | "serverUnavailable"

export type Mode =
  | { readonly kind: "server" }
  | { readonly kind: "local"; readonly reason: LocalReason }

/** 오류 까닭 — auth: 틀린 · 만료 토큰 · 401 · CONNACK 인증 거절 / forbidden: 403 */
export type RealtimeError = {
  readonly code: "auth" | "forbidden"
  readonly status?: number
  readonly reasonCode?: number
}

export type OfficeData = {
  readonly generation: string
  readonly startedAt: string
  readonly seedVersion: unknown
  readonly site: unknown
  readonly floor: unknown
  readonly zones: unknown
  readonly devices: ReadonlyMap<string, DeviceEntry>
  readonly rooms: ReadonlyMap<string, RoomEntry>
  readonly reservations: ReadonlyMap<string, ReservationEntry>
}

/**
 * 방 이름 — 모르면 `unknown`(앱 문구)을 돌린다. 내부 ID(`room-d`)를 화면에 보이지 않는다:
 * 다시 맞추는 동안은 `data`가 없는데 REST로 받은 예약 · 단말 줄은 남아 있어 ID가 보였다(모바일 앱 한살이 — 판정 표 16 검증기록 §6).
 * 앱은 `rooms.get(…)?.name ?? …`을 쓰지 않고 이 함수를 쓴다(린트 `roomNameSelectors`)
 */
export function roomNameOf(
  data: Pick<OfficeData, "rooms"> | undefined,
  roomId: string,
  unknown: string
): string {
  return data?.rooms.get(roomId)?.name ?? unknown
}

export type LogKind =
  | "otherGeneration" // 세대가 다른 이벤트 — 적용하지 않고 기록만
  | "stale" // 같은 · 낮은 버전 — 버림
  | "unknownTarget" // 모르는 기기 · 방의 이벤트
  | "malformed" // 꼴이 틀린 메시지
  | "fullStateGeneration" // 전체 상태의 세대가 지금 연결의 세대와 다름(4단계)
  | "generationChanged" // 세대 알림이 새 세대를 알림 → 1부터
  | "subscribeRejected"
  | "resent" // 재전송(D-010 8번)
  | "unknownCommand"
  | "stateTimeout" // 3단계 전체 상태가 한도 안에 오지 않음 — 끊고 간격을 두고 다시(D-114)

export type LogEntry = {
  readonly at: number
  readonly kind: LogKind
  readonly detail?: Readonly<Record<string, unknown>>
}

export type ConnectionInfo = {
  /** 서버가 매긴 연결 ID */
  readonly connectionId?: string
  /** 청한 Keep Alive · 실제로 걸린 값(초) */
  readonly keepalive?: {
    readonly requestedS: number
    readonly appliedS: number
    readonly serverKeepAliveS?: number
  }
  /** 다음 다시 붙기 시각(ms) */
  readonly nextRetryAt?: number
  readonly lastClose?: LinkClose
}

export type RealtimeSnapshot = {
  readonly mode: Mode
  readonly phase: Phase
  /** 「다시 맞추는 중」 */
  readonly syncing: boolean
  /** 제어 단추 잠금 — 서버 모드에서 맞춤이 끝나기 전 */
  readonly controlsLocked: boolean
  readonly error?: RealtimeError
  readonly connection: ConnectionInfo
  /** 지금 화면 데이터의 세대(로컬이면 로컬 세대) */
  readonly generation?: string
  readonly data?: OfficeData
  /** 서버로 낸 명령 */
  readonly commands: CommandBook
  /** 로컬 시뮬레이션에서 낸 명령 — 서버로 가지 않는다 */
  readonly localCommands: CommandBook
  readonly log: readonly LogEntry[]
}

const LOG_LIMIT = 100

// ── 로컬 시뮬레이션 엔진(./sim이 만든다) ──────────────────────────

export type LocalEngine = {
  /** 로컬 세대 — 서버 세대와 겹치지 않는 이름 */
  readonly generation: string
  /** 주기 보고 간격 */
  readonly intervalMs: number
  /** 서버에서 마지막으로 받은 데이터(없으면 엔진의 처음 데이터)로 시작. 시작할 데이터가 없으면 undefined */
  start(base: OfficeData | undefined, now: number): OfficeData | undefined
  /** 명령 하나 — 접수 · 응답 · 보고 사건과 새 데이터. 모르는 기기면 undefined */
  command(input: {
    readonly commandId: string
    readonly deviceId: string
    readonly target: Target
    readonly now: number
  }):
    | { readonly data: OfficeData; readonly events: readonly CommandEvent[] }
    | undefined
  /** 주기 보고 한 번 */
  tick(now: number): OfficeData
}

// ── 선택 ───────────────────────────────────────────────────────────

export type RealtimeOptions = {
  /** MQTT over WebSocket 주소(`ws://…/mqtt`) */
  readonly wsUrl: string
  /** REST 주소(`http://…`) */
  readonly httpUrl: string
  /** 붙을 때마다 부른다 — 토큰(MQTT password · REST Bearer) */
  readonly credentials: () => Promise<{ readonly token: string }>
  /** 구독할 토픽(세대 알림 토픽은 늘 더한다). 아는 데이터가 없으면 undefined로 부른다 */
  readonly topics: (data: OfficeData | undefined) => readonly string[]
  readonly socket: SocketFactory
  readonly http: HttpGet
  readonly clock?: Clock
  /** [0, 1) — 다시 붙기 흔들기 · 명령 ID */
  readonly random?: () => number
  readonly newCommandId?: () => string
  readonly lifecycle?: LifecycleSource
  readonly lifecyclePolicy?: LifecyclePolicy
  /** 없으면 로컬 시뮬레이션으로 넘어가지 않는다 */
  readonly local?: LocalEngine
  /** 기본 10초(D-010 2번) */
  readonly keepaliveS?: number
  /** CONNACK을 기다리는 시간 — 기본 Keep Alive 한 번 */
  readonly connectTimeoutMs?: number
  /** 이만큼 서버에 닿지 못하면 로컬로 — 기본 Keep Alive 한 번(화면의 끊김 판정 값) */
  readonly localAfterMs?: number
  /**
   * 3단계 전체 상태(본문까지)를 기다리는 한도 — 기본 Keep Alive 한 번. 넘으면 요청을 끊고 망 실패로 본다(간격을 두고 다시 · 로컬로 넘어가는 셈).
   * React Native Android의 fetch는 시간 제한이 없어(NetworkingModule 0) 망이 바뀐 순간의 요청이 끝나지 않을 수 있다(D-114)
   */
  readonly stateTimeoutMs?: number
  /**
   * 처음 맞추기(이 클라이언트가 한 번도 실시간이 아니었을 때)의 지금 전체 상태 요청이 실패하면 부른다 — 망 오류 · 시간 초과 · 5xx.
   * 화면이 「…정보를 받지 못했습니다」 + 다시 시도를 보이고 멈출지 정한다(판정 표 07 W1-32). 한 번 맞춘 뒤의 다시 맞추기에서는
   * 부르지 않고 끊김으로 보아 스스로 다시 붙는다(MB-53 · D-114). 끝난 · 버린 요청의 늦은 실패로는 부르지 않는다
   */
  readonly onStateFailure?: (failure: StateFailure) => void
  /** 잼용 — PINGREQ를 보낸 때 */
  readonly onPing?: (at: number) => void
  /** 잼용 — 실시간 단계에서 이벤트를 받은 때(묶어 적용하기 전 — 판정 표 17 PF-18 「받음」) */
  readonly onLiveEvent?: () => void
  /** 잼용 — false면 실시간 이벤트를 받는 자리에서 하나씩 적용(묶음 처리 전 꼴 · 판정 표 17 PF-25 「전」 판). 기본 true(PF-23) */
  readonly liveBatch?: boolean
}

/** 처음 맞추기의 전체 상태 실패(onStateFailure) */
export type StateFailure =
  | { readonly kind: "network" }
  | { readonly kind: "timeout"; readonly ms: number }
  | { readonly kind: "status"; readonly status: number }

export type SendResult =
  | { readonly ok: true; readonly commandId: string; readonly local: boolean }
  | {
      readonly ok: false
      readonly reason: "syncing" | "error" | "unknownDevice" | "stopped"
    }

/** CONNACK 거절 가운데 인증 · 권한 거절(MQTT 5 3.2.2.2) — 134 · 135 · 138 · 140 */
const AUTH_REASON_CODES: ReadonlySet<number> = new Set([0x86, 0x87, 0x8a, 0x8c])

const COLLECTING: ReadonlySet<Phase> = new Set([
  "subscribing",
  "awaitingGeneration",
  "fetching",
  "verifying",
])

function toData(body: FullState): OfficeData {
  return {
    generation: body.generation,
    startedAt: body.startedAt,
    seedVersion: body.seedVersion,
    site: body.site,
    floor: body.floor,
    zones: body.zones,
    devices: new Map(body.devices.map((d) => [d.id, d])),
    rooms: new Map(body.rooms.map((r) => [r.id, r])),
    reservations: new Map(body.reservations.map((r) => [r.id, r])),
  }
}

type Applied =
  | { readonly ok: true; readonly data: OfficeData }
  | { readonly ok: false; readonly why: LogKind }

/** 묶어 적용하는 동안의 작업 사본 — 표마다 처음 바꿀 때 한 번만 복사한다(PF-23) */
type Work = {
  readonly data: OfficeData
  devices?: Map<
    string,
    OfficeData["devices"] extends ReadonlyMap<string, infer V> ? V : never
  >
  rooms?: Map<
    string,
    OfficeData["rooms"] extends ReadonlyMap<string, infer V> ? V : never
  >
  reservations?: Map<
    string,
    OfficeData["reservations"] extends ReadonlyMap<string, infer V> ? V : never
  >
}

function finish(w: Work): OfficeData {
  if (
    w.devices === undefined &&
    w.rooms === undefined &&
    w.reservations === undefined
  )
    return w.data
  return {
    ...w.data,
    ...(w.devices === undefined ? {} : { devices: w.devices }),
    ...(w.rooms === undefined ? {} : { rooms: w.rooms }),
    ...(w.reservations === undefined ? {} : { reservations: w.reservations }),
  }
}

/**
 * 이벤트 하나를 데이터에 — 지금 세대의 것만 · 앞선 것만
 * - 기기 상태: 상태 버전이 큰 것만(core isNewerStateEvent — 같은 · 낮은 버전 · 다른 세대는 버림)
 * - 재실: 재실 센서의 상태 버전. 실시간 중에는 같은 버전이라도 표시가 바뀐 것은 받는다(유효 시간이 지나 「알 수 없음」)
 * - 예약: 수정 순번이 큰 것은 갈아 끼움 · 같은 순번은 칸 그대로 받은 수(notices)만 올림(D-035 — 체크인) · 낮은 것은 버림
 */
export function applyEvent(
  data: OfficeData,
  ev: EventMessage,
  generation: string,
  live: boolean
): Applied {
  const w: Work = { data }
  const why = applyInto(w, ev, generation, live)
  return why === undefined ? { ok: true, data: finish(w) } : { ok: false, why }
}

/**
 * 이벤트 여럿을 받은 차례대로 한 번에(PF-23) — 거르는 규칙은 applyEvent와 한 벌(같은 함수 applyInto).
 * 앞 이벤트가 바꾼 값 위에서 다음 이벤트를 견주므로 하나씩 적용한 것과 결과가 같다(sync.test.ts PF-23)
 */
export function applyEvents(
  data: OfficeData,
  evs: readonly EventMessage[],
  generation: string,
  live: boolean
): {
  readonly data: OfficeData
  readonly applied: readonly EventMessage[]
  readonly rejected: readonly {
    readonly ev: EventMessage
    readonly why: LogKind
  }[]
} {
  const w: Work = { data }
  const applied: EventMessage[] = []
  const rejected: { ev: EventMessage; why: LogKind }[] = []
  for (const ev of evs) {
    const why = applyInto(w, ev, generation, live)
    if (why === undefined) applied.push(ev)
    else rejected.push({ ev, why })
  }
  return { data: finish(w), applied, rejected }
}

/** 이벤트 하나를 작업 사본에 — 적용하면 undefined · 버리면 까닭 */
function applyInto(
  w: Work,
  ev: EventMessage,
  generation: string,
  live: boolean
): LogKind | undefined {
  if (ev.generation !== generation) return "otherGeneration"
  if (ev.type === "state") {
    const d = (w.devices ?? w.data.devices).get(ev.deviceId)
    if (d === undefined) return "unknownTarget"
    const current =
      d.state === null
        ? undefined
        : { generation, stateVersion: d.state.stateVersion }
    if (!isNewerStateEvent(current, ev, generation)) return "stale"
    w.devices ??= new Map(w.data.devices)
    const devices = w.devices
    devices.set(ev.deviceId, {
      ...d,
      state: {
        values: ev.values,
        stateVersion: ev.stateVersion,
        reportSeq: ev.reportSeq,
        appliedSeq: ev.appliedSeq,
        lastReportAt: ev.lastReportAt,
      },
    })
    return undefined
  }
  if (ev.type === "occupancy") {
    const room = (w.rooms ?? w.data.rooms).get(ev.roomId)
    if (room === undefined) return "unknownTarget"
    const sensor = [...(w.devices ?? w.data.devices).values()].find(
      (d) => d.kind === "occupancySensor" && d.roomId === ev.roomId
    )
    const base =
      room.occupancy.stateVersion ?? sensor?.state?.stateVersion ?? undefined
    const newer =
      base === undefined ||
      ev.stateVersion > base ||
      (live && ev.stateVersion === base && ev.view !== room.occupancy.view)
    if (!newer) return "stale"
    w.rooms ??= new Map(w.data.rooms)
    w.rooms.set(ev.roomId, {
      ...room,
      occupancy: {
        view: ev.view,
        count: ev.count,
        lastOkAt: ev.lastOkAt,
        stateVersion: ev.stateVersion,
      },
    })
    return undefined
  }
  const cur = (w.reservations ?? w.data.reservations).get(ev.reservation.id)
  if (cur !== undefined && ev.reservation.revision < cur.revision)
    return "stale"
  w.reservations ??= new Map(w.data.reservations)
  // 같은 순번 = 순번을 올리지 않는 바뀜(체크인 — D-035). 사건은 공개용 꼴이라 체크인 칸이 없다 → 칸은 그대로 두고 받은 수만 센다
  if (cur !== undefined && ev.reservation.revision === cur.revision)
    w.reservations.set(cur.id, { ...cur, notices: (cur.notices ?? 0) + 1 })
  else w.reservations.set(ev.reservation.id, ev.reservation)
  return undefined
}

// ── 연결 ───────────────────────────────────────────────────────────

/** 이름 붙인 타이머 — 이름마다 하나 */
type TimerName =
  "retry" | "step" | "local" | "release" | "command" | "localTick" | "live"

export class RealtimeClient {
  private readonly opts: RealtimeOptions
  private readonly clock: Clock
  private readonly random: () => number
  private readonly keepaliveS: number
  private readonly lifecycle: LifecycleSource
  private readonly policy: LifecyclePolicy
  private snap: RealtimeSnapshot
  private readonly listeners = new Set<() => void>()

  private link: MqttLink | undefined
  /** 연결 시도마다 하나씩 — 늦게 온 앞 시도의 결과를 버린다 */
  private linkSeq = 0
  /** 1단계부터 다시 할 때마다 하나씩 — 늦게 온 앞 맞춤의 결과를 버린다 */
  private round = 0
  /** 지금 연결에서 본 세대(세대 알림) */
  private seen: string | undefined
  /** 맞추는 동안 모아 둔 이벤트 */
  private buffer: EventMessage[] = []
  /** 실시간 단계에서 받아 아직 적용하지 않은 이벤트 — 받은 차례 그대로 · 묶음 창(core LIVE_BATCH_MS) 뒤 한 번에(PF-23) */
  private liveQueue: EventMessage[] = []
  /** 묶음에 첫 이벤트가 든 때 — 타이머가 굶어도 받을 때마다 이 나이를 본다(LIVE_BATCH_MAX_WAIT_MS) */
  private liveQueuedAt = 0
  private token: string | undefined
  private subscribed: readonly string[] = []
  private topicBasis: OfficeData | undefined
  private serverData: OfficeData | undefined
  private attempt = 0
  private fetchAttempt = 0
  private outageSince: number | undefined
  private lastFailure: LocalReason = "network"
  private lastLiveGeneration: string | undefined
  /** 명령 ID → 마지막으로 발행한 연결(linkSeq) */
  private readonly publishedOn = new Map<string, number>()
  /** 명령 ID → 재전송 횟수 */
  private readonly resent = new Map<string, number>()
  private suspended = false
  private released = false
  /** 뒤로 간 때(한살이 background) — 돌아온 때 뒤에 있던 시간으로 놓음을 다시 판단(Android는 뒤에서 JS 타이머가 멈출 수 있음) */
  private backgroundAt: number | undefined
  private stopped = false
  private started = false
  private unsubscribeLifecycle: (() => void) | undefined
  private readonly timers = new Map<TimerName, TimerId>()

  constructor(opts: RealtimeOptions) {
    this.opts = opts
    this.clock = opts.clock ?? systemClock()
    this.random = opts.random ?? Math.random
    this.keepaliveS = opts.keepaliveS ?? KEEPALIVE_S
    if (!(this.keepaliveS > 0))
      throw new Error("Keep Alive는 0보다 커야 합니다(D-010 2번)")
    this.lifecycle = opts.lifecycle ?? ALWAYS_FOREGROUND
    this.policy = opts.lifecyclePolicy ?? { stopRetriesInBackground: false }
    this.snap = {
      mode: { kind: "server" },
      phase: "idle",
      syncing: false,
      controlsLocked: true,
      connection: {},
      commands: new Map(),
      localCommands: new Map(),
      log: [],
    }
  }

  // ── 화면 쪽 ──

  getSnapshot = (): RealtimeSnapshot => this.snap

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  start(): void {
    if (this.started) return
    this.started = true
    this.unsubscribeLifecycle = this.lifecycle.subscribe((s) =>
      this.onLifecycle(s)
    )
    this.connect()
    const now = this.lifecycle.current()
    if (now !== "foreground") this.onLifecycle(now)
  }

  stop(): void {
    if (this.stopped) return
    this.stopped = true
    this.unsubscribeLifecycle?.()
    for (const id of this.timers.values()) this.clock.clearTimeout(id)
    this.timers.clear()
    this.link?.close()
    this.link = undefined
    this.commit({ phase: "stopped" })
  }

  /** 오류 상태에서 다시 붙는다(다시 로그인한 뒤 앱이 부름) */
  reconnect(): void {
    if (this.stopped || this.link !== undefined) return
    this.attempt = 0
    this.commit({ phase: "connecting", error: undefined })
    this.connect()
  }

  /**
   * 새 토큰으로 곧바로 다시 붙는다(판정 표 11 사람이 정할 것 5번 — 키오스크가 단말 토큰을 갱신한 뒤).
   * 토큰은 CONNECT 때만 넘기므로 지금 연결을 떼고(끊김으로 치지 않음 · 다시 붙기 간격 없음) credentials()부터 다시 붙어 다시 맞춘다.
   * 받은 데이터는 그대로 둔다. 붙어 있지 않으면(기다림 · 오류) reconnect()와 같다
   */
  renewLink(): void {
    if (this.stopped || this.released) return
    const link = this.link
    if (link === undefined) {
      this.reconnect()
      return
    }
    // 먼저 비워 닫힘 알림(onLinkClose)이 불리지 않게 — 끊김 · 로컬 넘어가기 셈을 하지 않는다
    this.link = undefined
    this.round += 1
    this.buffer = []
    this.seen = undefined
    this.clearTimer("step")
    link.close()
    this.attempt = 0
    this.connect()
  }

  /**
   * 명령 — 서버 모드에서는 맞춤이 끝난(live) 때만 발행한다. 맞추는 동안은 잠김(발행하지 않음).
   * 로컬 모드에서는 로컬 엔진이 계산하고 서버로 보내지 않는다
   */
  sendCommand(deviceId: string, target: Target): SendResult {
    if (this.stopped) return { ok: false, reason: "stopped" }
    if (this.snap.mode.kind === "local") return this.sendLocal(deviceId, target)
    if (this.snap.phase === "error") return { ok: false, reason: "error" }
    const link = this.link
    const generation = this.snap.generation
    if (this.snap.phase !== "live" || link === undefined || !generation)
      return { ok: false, reason: "syncing" }
    if (this.snap.data?.devices.get(deviceId) === undefined)
      return { ok: false, reason: "unknownDevice" }
    const now = this.clock.now()
    const commandId = this.newId()
    const record = newCommandRecord({
      commandId,
      deviceId,
      target,
      generation,
      at: now,
    })
    const commands = new Map(this.snap.commands)
    commands.set(commandId, record)
    this.commit({ commands })
    this.publish(link, record)
    this.scheduleCommandTick()
    return { ok: true, commandId, local: false }
  }

  /** 「다시 시도」 — 같은 기기 · 같은 목표의 새 명령(새 명령 ID · D-010 8번) */
  retryCommand(commandId: string): SendResult {
    const rec =
      this.snap.commands.get(commandId) ??
      this.snap.localCommands.get(commandId)
    if (rec === undefined) return { ok: false, reason: "unknownDevice" }
    return this.sendCommand(rec.deviceId, rec.target)
  }

  // ── 스냅숏 바꾸기 — 알림은 commit 한 번에 한 번 ──

  private commit(patch: Partial<RealtimeSnapshot>): void {
    // 다른 일로 스냅숏을 바꾸기 전에 모아 둔 실시간 이벤트부터 — 받은 차례를 지킨다(세대 바뀜 · 끊김 · 명령 응답보다 앞서 온 보고가 먼저)
    if (this.liveQueue.length > 0) this.flushLive()
    const next = { ...this.snap, ...patch }
    const syncing =
      next.mode.kind === "server" && SYNCING_PHASES.has(next.phase)
    const controlsLocked =
      next.mode.kind === "local" ? false : next.phase !== "live"
    this.snap = Object.freeze({ ...next, syncing, controlsLocked })
    for (const l of [...this.listeners]) l()
  }

  private withLog(
    log: readonly LogEntry[],
    kind: LogKind,
    detail?: Record<string, unknown>
  ): readonly LogEntry[] {
    const entry: LogEntry = {
      at: this.clock.now(),
      kind,
      ...(detail === undefined ? {} : { detail }),
    }
    return [...log, entry].slice(-LOG_LIMIT)
  }

  private log(kind: LogKind, detail?: Record<string, unknown>): void {
    this.commit({ log: this.withLog(this.snap.log, kind, detail) })
  }

  private setTimer(
    name:
      "retry" | "step" | "local" | "release" | "command" | "localTick" | "live",
    ms: number,
    fn: () => void
  ): void {
    this.clearTimer(name)
    const id = this.clock.setTimeout(
      () => {
        this.timers.delete(name)
        fn()
      },
      Math.max(0, ms)
    )
    this.timers.set(name, id)
  }

  private clearTimer(name: TimerName): void {
    const id = this.timers.get(name)
    if (id !== undefined) this.clock.clearTimeout(id)
    this.timers.delete(name)
  }

  private newId(): string {
    if (this.opts.newCommandId) return this.opts.newCommandId()
    let s = "c"
    for (let i = 0; i < 4; i += 1)
      s += Math.floor(this.random() * 0x100000000)
        .toString(36)
        .padStart(7, "0")
    return s
  }

  // ── 붙기 ──

  private connect(): void {
    if (this.stopped || this.released || this.link !== undefined) return
    this.clearTimer("retry")
    const seq = ++this.linkSeq
    this.round += 1
    this.commit({
      phase: "connecting",
      connection: { ...this.snap.connection, nextRetryAt: undefined },
    })
    this.opts.credentials().then(
      (c) => {
        if (seq !== this.linkSeq || this.stopped || this.released) return
        this.token = c.token
        this.openLink(seq, c.token)
      },
      () => {
        if (seq !== this.linkSeq || this.stopped || this.released) return
        this.afterFailure("network")
      }
    )
  }

  private openLink(seq: number, token: string): void {
    let link: MqttLink
    try {
      link = new MqttLink({
        url: this.opts.wsUrl,
        socket: this.opts.socket,
        clock: this.clock,
        keepaliveS: this.keepaliveS,
        connectTimeoutMs: this.opts.connectTimeoutMs ?? this.keepaliveS * 1000,
        username: "vso",
        password: token,
        onConnack: (info) => {
          if (this.link === link) this.onConnack(info)
        },
        onMessage: (topic, payload) => {
          if (this.link === link) this.onMessage(topic, payload)
        },
        onClose: (why) => {
          if (this.link === link) this.onLinkClose(why)
        },
        ...(this.opts.onPing === undefined ? {} : { onPing: this.opts.onPing }),
      })
    } catch {
      if (seq === this.linkSeq) this.afterFailure("network")
      return
    }
    this.link = link
  }

  private onConnack(info: Connack): void {
    const keepalive = {
      requestedS: info.requestedKeepaliveS,
      appliedS: info.keepaliveS,
      ...(info.serverKeepAliveS === undefined
        ? {}
        : { serverKeepAliveS: info.serverKeepAliveS }),
    }
    const connection: ConnectionInfo = {
      connectionId: info.connectionId,
      keepalive,
    }
    if (this.snap.mode.kind === "local") {
      // 서버로 돌아옴 — 로컬 상태를 모두 버리고 1단계부터(로컬 상태가 서버 상태를 덮지 않는다)
      this.clearTimer("localTick")
      this.commit({
        mode: { kind: "server" },
        data: undefined,
        generation: undefined,
        localCommands: new Map(),
        connection,
      })
    } else {
      this.commit({ connection })
    }
    this.beginSync()
  }

  // ── 다시 맞추기 1-7단계 ──

  /** 1단계부터 — 구독(세대 알림 포함) · 들어오는 이벤트는 모아 둔다 */
  private beginSync(): void {
    const link = this.link
    if (link === undefined) return
    this.round += 1
    const round = this.round
    this.buffer = []
    this.seen = undefined
    this.fetchAttempt = 0
    const filters = [
      ...new Set([
        topics.generation,
        ...this.opts.topics(this.topicBasis ?? this.serverData),
      ]),
    ]
    this.subscribed = filters
    this.commit({ phase: "subscribing" })
    void link.subscribe(filters).then((codes) => {
      if (round !== this.round || link !== this.link) return
      const rejected = filters.filter((_, i) => (codes[i] ?? 0x80) >= 0x80)
      if (rejected.length > 0)
        this.log("subscribeRejected", { topics: rejected })
      if (rejected.includes(topics.generation)) return
      if (this.seen !== undefined) this.fetchState(round)
      else this.commit({ phase: "awaitingGeneration" })
    })
  }

  private onMessage(topic: string, payload: Uint8Array): void {
    const msg = parseJson(payload)
    if (topic === topics.generation) {
      const g = asGeneration(msg)
      if (g === undefined) this.log("malformed", { topic })
      else this.onGeneration(g.generation)
      return
    }
    if (topic.startsWith("vso/resp/")) {
      const r = asResponse(msg)
      if (r === undefined) this.log("malformed", { topic })
      else this.onResponse(r)
      return
    }
    const ev = asEvent(msg)
    if (ev === undefined) {
      this.log("malformed", { topic })
      return
    }
    const phase = this.snap.phase
    if (phase === "live") {
      this.opts.onLiveEvent?.()
      this.liveQueue.push(ev)
      if (this.opts.liveBatch === false) this.flushLive()
      else if (this.liveQueue.length === 1) {
        this.liveQueuedAt = this.clock.now()
        this.setTimer("live", LIVE_BATCH_MS, () => this.flushLive())
      } else if (this.clock.now() - this.liveQueuedAt >= LIVE_BATCH_MAX_WAIT_MS)
        this.flushLive()
    } else if (COLLECTING.has(phase)) this.buffer.push(ev)
  }

  private onGeneration(generation: string): void {
    const phase = this.snap.phase
    if (this.seen === undefined) {
      if (phase === "subscribing") {
        this.seen = generation
        return
      }
      if (phase === "awaitingGeneration") {
        this.seen = generation
        this.fetchState(this.round)
        return
      }
    }
    if (generation === this.seen) return
    // 새 세대 — 맞추는 도중이든 실시간이든 1부터 다시
    this.commit({
      log: this.withLog(this.snap.log, "generationChanged", {
        from: this.seen,
        to: generation,
      }),
    })
    this.beginSync()
  }

  /** 3단계 — REST 전체 상태(캐시 없이) · 한도(stateTimeoutMs) 안에 본문까지 오지 않으면 끊고 망 실패로 */
  private fetchState(round: number): void {
    if (round !== this.round) return
    this.commit({ phase: "fetching" })
    const limit = this.opts.stateTimeoutMs ?? this.keepaliveS * 1000
    // 처음 맞추기에서만 화면에 알린다 — 한 번 실시간이었으면 끊김으로 다룬다(D-114)
    const failed = (failure: StateFailure): void => {
      if (this.lastLiveGeneration === undefined)
        this.opts.onStateFailure?.(failure)
    }
    const run = async (): Promise<void> => {
      const g = globalThis as unknown as {
        AbortController?: new () => { readonly signal: unknown; abort(): void }
      }
      const controller = g.AbortController ? new g.AbortController() : undefined
      let timer: TimerId | undefined
      // 한도는 fetch를 기다리지 않고 곧바로 끝낸다(중단 신호를 받지 않는 fetch도 — packages/api 요청과 같은 꼴)
      const timedOut = new Promise<"timeout">((resolve) => {
        timer = this.clock.setTimeout(() => resolve("timeout"), limit)
      })
      const read = async (): Promise<{ status: number; body: unknown }> => {
        const res = await this.opts.http(`${this.opts.httpUrl}/api/state`, {
          headers: { authorization: `Bearer ${this.token ?? ""}` },
          cache: "no-store",
          // 형은 never(env.ts HttpGet) — 값만 싣는다
          ...(controller === undefined
            ? {}
            : { signal: controller.signal as never }),
        })
        return {
          status: res.status,
          body: res.status === 200 ? await res.json() : undefined,
        }
      }
      let got: { status: number; body: unknown } | "timeout"
      try {
        got = await Promise.race([read(), timedOut])
      } catch {
        if (round !== this.round) return
        failed({ kind: "network" })
        this.noteOutage("network")
        this.retryFetch(round)
        return
      } finally {
        if (timer !== undefined) this.clock.clearTimeout(timer)
      }
      if (got === "timeout") {
        controller?.abort()
        if (round !== this.round) return
        this.log("stateTimeout", { ms: limit })
        failed({ kind: "timeout", ms: limit })
        this.noteOutage("timeout")
        this.retryFetch(round)
        return
      }
      if (round !== this.round) return
      const { status, body } = got
      if (status === 401 || status === 403) {
        this.enterError({ code: status === 401 ? "auth" : "forbidden", status })
        return
      }
      if (status !== 200) {
        if (status >= 500) failed({ kind: "status", status })
        this.noteOutage("serverUnavailable")
        this.retryFetch(round)
        return
      }
      const full = asFullState(body)
      if (full === undefined) {
        this.log("malformed", { topic: "/api/state" })
        this.retryFetch(round)
        return
      }
      this.checkFullState(round, full)
    }
    void run()
  }

  /** 간격을 두고 3단계부터 */
  private retryFetch(round: number): void {
    const delay = reconnectDelay(this.fetchAttempt++, this.random)
    this.setTimer("step", delay, () => this.fetchState(round))
  }

  /** 4단계 — 전체 상태의 세대가 지금 연결에서 본 세대와 같은지 */
  private checkFullState(round: number, full: FullState): void {
    if (full.generation !== this.seen) {
      this.buffer = []
      this.log("fullStateGeneration", {
        seen: this.seen,
        got: full.generation,
      })
      this.retryFetch(round)
      return
    }
    this.commit({ phase: "verifying" })
    // 이미 들어와 있는 메시지(세대 알림 포함)를 먼저 처리한 뒤 적용 직전 확인으로 간다
    this.setTimer("step", 0, () => this.verifyAndApply(round, full))
  }

  /** 5단계 — 적용 직전에 세대를 한 번 더 · 6단계로 */
  private verifyAndApply(round: number, full: FullState): void {
    if (round !== this.round || this.seen !== full.generation) {
      if (this.link !== undefined && round === this.round) this.beginSync()
      return
    }
    const data = toData(full)
    const need = [...new Set([topics.generation, ...this.opts.topics(data)])]
    if (need.some((t) => !this.subscribed.includes(t))) {
      // 구독할 토픽이 늘었다(처음 받은 방 · 기기) — 그 토픽의 이벤트를 놓치지 않게 1부터
      this.topicBasis = data
      this.beginSync()
      return
    }
    this.applySync(full)
  }

  /**
   * 6단계 — 한 번에 바꾼다(동기 함수 하나 · 기다림 없음 · 알림 한 번):
   * 전체 상태 적용 · 세대가 다른 내 명령을 「알 수 없음」으로 · 모아 둔 이벤트 가운데 전체 상태보다 새것 적용 · 「맞춤 끝」
   */
  private applySync(full: FullState): void {
    const now = this.clock.now()
    const generation = full.generation
    let data = toData(full)
    let log = this.snap.log
    let commands = routeAll(this.snap.commands, {
      type: "generationChanged",
      at: now,
      generation,
    })
    for (const d of full.devices)
      if (d.state !== null)
        commands = routeReport(commands, d.id, {
          type: "report",
          at: now,
          generation,
          appliedSeq: d.state.appliedSeq,
        })
    for (const ev of this.buffer) {
      const r = applyEvent(data, ev, generation, false)
      if (!r.ok) {
        log = this.withLog(log, r.why, {
          type: ev.type,
          generation: ev.generation,
        })
        continue
      }
      data = r.data
      if (ev.type === "state")
        commands = routeReport(commands, ev.deviceId, {
          type: "report",
          at: now,
          generation,
          appliedSeq: ev.appliedSeq,
        })
    }
    this.buffer = []
    const sameGeneration = this.lastLiveGeneration === generation
    this.lastLiveGeneration = generation
    this.serverData = data
    this.topicBasis = undefined
    this.attempt = 0
    this.outageSince = undefined
    this.clearTimer("local")
    const leavingLocal = this.snap.mode.kind === "local"
    if (leavingLocal) this.clearTimer("localTick")
    this.commit({
      mode: { kind: "server" },
      phase: "live",
      generation,
      data,
      commands,
      log,
      error: undefined,
      ...(leavingLocal ? { localCommands: new Map() } : {}),
    })
    this.scheduleCommandTick()
    if (sameGeneration) this.resend(now)
  }

  /** 7단계 — 받은 이벤트를 묶음마다 한 번에 적용(PF-23) · 알림 한 번 */
  private flushLive(): void {
    this.clearTimer("live")
    const evs = this.liveQueue
    this.liveQueue = []
    const generation = this.snap.generation
    const data = this.snap.data
    if (evs.length === 0 || generation === undefined || data === undefined)
      return
    const r = applyEvents(data, evs, generation, true)
    const at = this.clock.now()
    let commands = this.snap.commands
    for (const ev of r.applied)
      if (ev.type === "state")
        commands = routeReport(commands, ev.deviceId, {
          type: "report",
          at,
          generation: ev.generation,
          appliedSeq: ev.appliedSeq,
        })
    let log = this.snap.log
    for (const { ev, why } of r.rejected)
      log = this.withLog(log, why, { type: ev.type, generation: ev.generation })
    if (r.data !== data) this.serverData = r.data
    const before = this.snap.commands
    this.commit({ data: r.data, commands, log })
    if (commands !== before) this.scheduleCommandTick()
  }

  // ── 명령 ──

  private publish(link: MqttLink, record: CommandRecord): void {
    this.publishedOn.set(record.commandId, this.linkSeq)
    const body = JSON.stringify({
      commandId: record.commandId,
      target: record.target,
      generation: record.generation,
    })
    void link.publish(topics.command(record.deviceId), body).then((code) => {
      // PUBACK 거절(권한 등) — 서버가 받지 않았다
      if (code >= 0x80) {
        const commands = routeToCommand(this.snap.commands, record.commandId, {
          type: "rejected",
          at: this.clock.now(),
          reason: `publish-${code}`,
        })
        this.commit({ commands })
        this.scheduleCommandTick()
      }
    })
  }

  private onResponse(r: ResponseMessage): void {
    const now = this.clock.now()
    if (!this.snap.commands.has(r.commandId)) {
      this.log("unknownCommand", { commandId: r.commandId })
      return
    }
    const event: CommandEvent =
      r.type === "accepted"
        ? { type: "accepted", at: now, generation: r.generation, seq: r.seq }
        : r.type === "rejected"
          ? { type: "rejected", at: now, reason: r.reason }
          : {
              type: "response",
              at: now,
              generation: r.generation,
              seq: r.seq,
              ok: r.ok,
              ...(r.reason === undefined ? {} : { reason: r.reason }),
            }
    this.commit({
      commands: routeToCommand(this.snap.commands, r.commandId, event),
    })
    this.scheduleCommandTick()
  }

  /**
   * 재전송(D-010 8번) — 같은 세대로 다시 붙었을 때만 · 원래 명령 ID와 내용 그대로 · 1번 · 처음 발행에서 30초 안.
   * 끝난 명령 · 이 연결에서 이미 발행한 명령은 보내지 않는다
   */
  private resend(now: number): void {
    const link = this.link
    const generation = this.snap.generation
    if (link === undefined || generation === undefined) return
    for (const rec of this.snap.commands.values()) {
      const count = this.resent.get(rec.commandId) ?? 0
      const ok = shouldResend(rec, {
        now,
        generation,
        resentCount: count,
        publishedOnThisConnection:
          this.publishedOn.get(rec.commandId) === this.linkSeq,
      })
      if (!ok) continue
      this.resent.set(rec.commandId, count + 1)
      this.log("resent", { commandId: rec.commandId })
      this.publish(link, rec)
    }
  }

  /** 끝나지 않은 명령 가운데 가장 이른 기한에 시간 사건(tick)을 준다 */
  private scheduleCommandTick(): void {
    let earliest: number | undefined
    for (const rec of this.snap.commands.values()) {
      if (isTerminal(rec.status)) continue
      const limit = timeoutFor(rec.status)
      if (limit === undefined) continue
      const at = rec.statusAt + limit
      if (earliest === undefined || at < earliest) earliest = at
    }
    if (earliest === undefined) {
      this.clearTimer("command")
      return
    }
    this.setTimer("command", earliest - this.clock.now(), () => {
      this.commit({
        commands: routeAll(this.snap.commands, {
          type: "tick",
          at: this.clock.now(),
        }),
      })
      this.scheduleCommandTick()
    })
  }

  // ── 끊김 · 다시 붙기 · 오류 ──

  private onLinkClose(why: LinkClose): void {
    this.link = undefined
    this.round += 1
    this.buffer = []
    this.seen = undefined
    this.clearTimer("step")
    const connection: ConnectionInfo = { lastClose: why }
    if (this.stopped) return
    if (why.kind === "local") {
      this.commit({ connection })
      return
    }
    if (
      why.kind === "connackRejected" &&
      AUTH_REASON_CODES.has(why.reasonCode)
    ) {
      this.commit({ connection })
      this.enterError({ code: "auth", reasonCode: why.reasonCode })
      return
    }
    this.commit({ connection })
    const reason: LocalReason =
      why.kind === "connectTimeout" || why.kind === "pingTimeout"
        ? "timeout"
        : why.kind === "serverDisconnect" || why.kind === "connackRejected"
          ? "serverUnavailable"
          : "network"
    this.afterFailure(reason)
  }

  private afterFailure(reason: LocalReason): void {
    this.noteOutage(reason)
    this.scheduleReconnect()
  }

  private scheduleReconnect(): void {
    if (this.stopped) return
    if (this.released || this.suspended) {
      this.clearTimer("retry")
      // 뒤에 있는 동안 끊김 — 뒤에서는 다시 붙지 않으므로 그 자리에서 놓는다(놓는 30초 타이머를 기다리지 않음 — Android는 뒤에서 타이머가
      // 멈출 수 있고 운영체제가 뒤로 간 앱의 연결을 몇 초 뒤 끊는다). 돌아오면 1단계부터 · 그 사이 생긴 이상은 「놓았다 돌아옴」으로 셈(NT-12)
      if (
        this.suspended &&
        !this.released &&
        this.policy.releaseAfterMs !== undefined
      ) {
        this.release()
        return
      }
      this.commit({
        phase: this.released ? "released" : "waiting",
        connection: { ...this.snap.connection, nextRetryAt: undefined },
      })
      return
    }
    const delay = reconnectDelay(this.attempt++, this.random)
    this.setTimer("retry", delay, () => this.connect())
    this.commit({
      phase: "waiting",
      connection: {
        ...this.snap.connection,
        nextRetryAt: this.clock.now() + delay,
      },
    })
  }

  /**
   * 서버에 닿지 못한 때를 적고, 정한 시간이 넘으면 로컬로 넘어간다.
   * 앱이 뒤에 있는 동안(다시 붙기를 멈춤 · 놓음)은 세지 않는다 — Android는 뒤로 간 앱의 TCP 연결을 몇 초 뒤 끊는다
   * (갤럭시 Android 17 기록 `InetDiagMessage: Destroyed live tcp sockets` — 홈으로 보낸 5초 뒤). 세면 돌아올 때 이미 로컬이라
   * 「동기화하는 중」 잠금 없이 로컬 명령이 나간다(판정 표 15 MB-49 · MB-50 · 검증기록 15 §7). 앞으로 돌아온 뒤 첫 실패부터 센다
   */
  private noteOutage(reason: LocalReason): void {
    this.lastFailure = reason
    if (this.suspended || this.released) return
    const now = this.clock.now()
    if (this.outageSince === undefined) this.outageSince = now
    if (
      this.opts.local === undefined ||
      this.snap.mode.kind === "local" ||
      this.timers.has("local")
    )
      return
    const after = this.opts.localAfterMs ?? this.keepaliveS * 1000
    this.setTimer("local", this.outageSince + after - now, () =>
      this.enterLocal()
    )
  }

  private enterLocal(): void {
    const engine = this.opts.local
    if (engine === undefined || this.stopped) return
    if (this.snap.phase === "live" || this.snap.phase === "error") return
    if (this.snap.mode.kind === "local") return
    const data = engine.start(this.serverData, this.clock.now())
    if (data === undefined) return
    this.commit({
      mode: { kind: "local", reason: this.lastFailure },
      data,
      generation: engine.generation,
      localCommands: new Map(),
    })
    this.scheduleLocalTick()
  }

  private scheduleLocalTick(): void {
    const engine = this.opts.local
    if (engine === undefined) return
    this.setTimer("localTick", engine.intervalMs, () => {
      if (this.snap.mode.kind !== "local") return
      this.commit({ data: engine.tick(this.clock.now()) })
      this.scheduleLocalTick()
    })
  }

  private sendLocal(deviceId: string, target: Target): SendResult {
    const engine = this.opts.local
    if (engine === undefined) return { ok: false, reason: "syncing" }
    const now = this.clock.now()
    const commandId = this.newId()
    const out = engine.command({ commandId, deviceId, target, now })
    if (out === undefined) return { ok: false, reason: "unknownDevice" }
    let record = newCommandRecord({
      commandId,
      deviceId,
      target,
      generation: engine.generation,
      at: now,
    })
    for (const ev of out.events) record = stepCommand(record, ev)
    const localCommands = new Map(this.snap.localCommands)
    localCommands.set(commandId, record)
    this.commit({ data: out.data, localCommands })
    return { ok: true, commandId, local: true }
  }

  /** 인증 실패 · 401 · 403 — 다시 붙지 않고 로컬로 넘어가지 않는다. 로컬 상태가 있으면 버린다 */
  private enterError(error: RealtimeError): void {
    this.clearTimer("retry")
    this.clearTimer("local")
    this.clearTimer("localTick")
    this.clearTimer("step")
    const link = this.link
    this.link = undefined
    this.round += 1
    link?.close()
    const leavingLocal = this.snap.mode.kind === "local"
    this.commit({
      phase: "error",
      error,
      mode: { kind: "server" },
      ...(leavingLocal
        ? {
            data: this.serverData,
            generation: this.serverData?.generation,
            localCommands: new Map(),
          }
        : {}),
    })
  }

  // ── 화면 한살이 ──

  private onLifecycle(state: LifecycleState): void {
    if (this.stopped) return
    if (state === "inactive") return
    if (state === "background") {
      if (this.backgroundAt === undefined) this.backgroundAt = this.clock.now()
      if (this.policy.stopRetriesInBackground) {
        this.suspended = true
        // 뒤에 있는 시간은 로컬로 넘어가는 시간에 넣지 않는다(noteOutage)
        this.clearTimer("local")
        this.outageSince = undefined
        if (this.timers.has("retry")) {
          this.clearTimer("retry")
          this.commit({
            connection: { ...this.snap.connection, nextRetryAt: undefined },
          })
        }
      }
      const ms = this.policy.releaseAfterMs
      if (ms !== undefined && !this.timers.has("release"))
        this.setTimer("release", ms, () => this.release())
      return
    }
    // 앞으로 돌아옴
    const since = this.backgroundAt
    this.backgroundAt = undefined
    this.clearTimer("release")
    this.suspended = false
    // 뒤에서 놓는 타이머가 돌지 않았을 수 있다(Android — 앱이 뒤에 있으면 JS 타이머가 멈춤 · RN 이슈 #54534 · Doze) — 뒤에 있던 시간으로 다시 판단
    const ms = this.policy.releaseAfterMs
    if (
      !this.released &&
      ms !== undefined &&
      since !== undefined &&
      this.clock.now() - since >= ms
    )
      this.release()
    if (this.released) {
      this.released = false
      this.attempt = 0
      this.connect()
      return
    }
    if (
      this.link === undefined &&
      this.snap.phase === "waiting" &&
      !this.timers.has("retry")
    )
      this.connect()
  }

  /** 연결을 놓는다 — 다시 보이면(앞으로 오면) 붙어 1단계부터 */
  private release(): void {
    this.released = true
    this.clearTimer("retry")
    this.clearTimer("step")
    const link = this.link
    this.link = undefined
    this.round += 1
    this.linkSeq += 1
    link?.close()
    this.commit({
      phase: "released",
      connection: { ...this.snap.connection, nextRetryAt: undefined },
    })
  }
}

export function createRealtime(opts: RealtimeOptions): RealtimeClient {
  return new RealtimeClient(opts)
}
