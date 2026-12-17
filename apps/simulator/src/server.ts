// 모의 기기 서버 — 한 Node 프로세스 · 한 포트: HTTP(REST) + WebSocket 업그레이드(MQTT over WS)
// 책임: 브로커(broker.ts — 전달만) · 접수기(intake.ts) · 기기 시뮬레이터(devices.ts) · 상태 저장소(store.ts) · REST(rest.ts) · 자동화 시계(automation.ts)
// 「다시 뜸」 · 관리자 「처음 상태로」 · 매일 04:00(Asia/Seoul) 되돌리기는 모두 같은 길(boot)이다 — 새 세대 · 시드 처음 상태(D-010 9번)
import http from "node:http"
import { randomInt } from "node:crypto"
import { performance } from "node:perf_hooks"
import type { Aedes } from "aedes"
import {
  disconnectOccupancy,
  occupancyView,
  seoulDate,
  seoulInstant,
  stepCommand,
  topics,
  toSeoulIso,
  type OccupancyView,
} from "@vso/core"
import type { IntakeFault } from "@vso/core/sim"
import { attachWebSocket, createBroker, REASON } from "./broker.ts"
import { Bus } from "./bus.ts"
import { realClock, TimerGroup, type Clock } from "./clock.ts"
import { Connections, LIMITS, type Limits } from "./connections.ts"
import { DeviceSim, type DeviceMessage } from "./devices.ts"
import { Intake } from "./intake.ts"
import { Automation } from "./automation.ts"
import { handleRest } from "./rest.ts"
import { DEVICES, FLOOR, SEED_ATTENDEES, SEED_RNG } from "./seed.ts"
import { Store } from "./store.ts"
import { TokenSigner } from "./tokens.ts"

/** WebSocket 메시지 한도 — MQTT 패킷 한도(16KB)보다 넉넉히. 그 사이는 브로커가 DISCONNECT 149로 끊는다 */
const WS_MAX_PAYLOAD = 64 * 1024
/** Keep Alive 상한 10초(D-010 2번 — 끊김 판정은 aedes가 × 1.5 = 15초) */
const KEEPALIVE_LIMIT_S = 10
/** 중복 기록 지우기를 보는 간격 */
const PRUNE_INTERVAL_MS = 10_000
/** 매일 되돌리는 때(Asia/Seoul) */
const DAILY_RESET_TIME = "04:00"

export type ServerOptions = {
  /** 0이면 운영체제가 고른 빈 포트 */
  readonly port?: number
  readonly host?: string
  readonly clock?: Clock
  /** 센서 값 변화의 시드 — 기본은 시드 판의 고정 값 */
  readonly rngSeed?: number
  readonly limits?: Partial<Limits>
  readonly trustProxy?: boolean
  /** 1초 주기 보고 — 기본 켬 */
  readonly periodicReports?: boolean
  /** 매일 04:00 되돌리기 — 기본 켬 */
  readonly dailyReset?: boolean
  /** Node 26 스트림 감싸기 — 기본 켬. 시험의 위반 주입(S-43)에서만 끈다 */
  readonly streamFix?: boolean
  /** 빈도 한도의 시계(밀리초) — 기본은 실제 단조 시계. 시험은 손으로 움직이는 시계를 넘긴다(실제 시간에 기대지 않게) */
  readonly rateNow?: () => number
  /** 시험용 — 접수 단계 사이 실패 주입(S-13) */
  readonly intakeFault?: () => IntakeFault | undefined
  /** 로그 — 토큰 · 비밀번호 · 인증 머리글 · 등록 코드는 넘기지 않는다 */
  readonly log?: (event: string, fields?: Record<string, unknown>) => void
}

/** 한 세대의 메모리 전부 — 다시 뜨면 통째로 새로 만든다 */
export type World = {
  readonly store: Store
  readonly sim: DeviceSim
  readonly automation: Automation
  readonly timers: TimerGroup
  readonly signer: TokenSigner
  /** 시험 · 데모가 정한 방마다 사람 수(없으면 예약 중이면 시드 인원 · 아니면 0) */
  readonly people: Map<string, number>
  /** 방마다 마지막으로 내보낸 재실 표시 */
  readonly lastView: Map<string, OccupancyView>
}

export type SimulatorServer = {
  readonly port: number
  readonly httpUrl: string
  readonly wsUrl: string
  readonly broker: Aedes
  readonly clock: Clock
  readonly connections: Connections
  readonly intake: Intake
  world: () => World
  /** 처음 상태로 — 새 세대 · 붙어 있던 연결은 세대 알림을 받은 뒤 끊김 */
  reset: () => Promise<void>
  /** 서버 안 발행이 모두 끝날 때까지 */
  idle: () => Promise<void>
  /** 그 방의 사람 수를 정한다(재실 센서가 곧바로 보고) — 시험 · 손 탐색용 */
  setPeople: (roomId: string, count: number | undefined) => void
  close: () => Promise<void>
}

export async function startServer(
  options: ServerOptions = {}
): Promise<SimulatorServer> {
  const clock = options.clock ?? realClock()
  const limits: Limits = { ...LIMITS, ...options.limits }
  const log = options.log ?? (() => {})
  let world: World | undefined
  const current = (): World => {
    if (world === undefined) throw new Error("서버가 아직 뜨지 않았습니다")
    return world
  }

  // 순환 참조를 피해 늦게 묶는다(connections → intake → bus → broker → connections 훅)
  const late: { intake?: Intake } = {}
  const connections = new Connections({
    store: () => current().store,
    signer: () => current().signer,
    timers: () => current().timers,
    clock,
    limits,
    rateNow: options.rateNow ?? (() => performance.now()),
    trustProxy: options.trustProxy ?? false,
    onCommand: (session, packet) =>
      late.intake?.onClientCommand(session, packet),
    log,
  })
  const broker = await createBroker({
    hooks: connections.hooks(),
    maximumPacketSize: limits.packetBytes,
    keepaliveLimit: KEEPALIVE_LIMIT_S,
  })
  const bus = new Bus(broker)
  const intake = new Intake({
    store: () => current().store,
    bus: () => bus,
    clock,
    connections,
    faultAfterStep: options.intakeFault ?? (() => undefined),
    log,
  })
  late.intake = intake

  // ── 서버 안 토픽: 기기 시뮬레이터 ↔ 상태 저장소 ─────────────────────

  const publishOccupancy = (roomId: string) => {
    const w = current()
    const occ = w.store.occupancy.get(roomId)
    const now = clock.now()
    const view = occupancyView(occ, now)
    w.lastView.set(roomId, view)
    const sensor = DEVICES.find(
      (d) => d.kind === "occupancySensor" && d.roomId === roomId
    )
    bus.publish(topics.occupancy(roomId), {
      type: "occupancy",
      generation: w.store.generation,
      roomId,
      view,
      count: view === "unknown" ? null : (occ?.count ?? null),
      lastOkAt: occ === undefined ? null : toSeoulIso(occ.lastOkAt),
      stateVersion:
        sensor === undefined
          ? 0
          : (w.store.deviceStates.get(sensor.id)?.stateVersion ?? 0),
    })
  }

  bus.subscribe("vso/dev/cmd/+", (payload) => current().sim.onCommand(payload))
  bus.subscribe("vso/dev/report/+", (payload) => {
    const w = current()
    const msg = payload as DeviceMessage
    const now = clock.now()
    if (msg?.type === "response") {
      intake.onDeviceResponse(msg.response)
      return
    }
    if (msg?.type === "link") {
      if (msg.generation !== w.store.generation || msg.connected) return
      const roomId = w.store.sensorLinkDown(msg.deviceId)
      if (roomId !== undefined) publishOccupancy(roomId)
      return
    }
    if (msg?.type !== "report") return
    const result = w.store.acceptDeviceReport(msg.report, now)
    if (!result.accepted) {
      w.store.reject({
        at: now,
        where: "report",
        reason: result.reason,
        deviceId: msg.report.deviceId,
      })
      return
    }
    const s = result.state
    const device = w.store.devices.get(s.deviceId)
    if (device === undefined) return
    // 반영 확인 — 그 기기의 끝나지 않은 명령에 보고를 준다(core 안 2-b)
    for (const [id, rec] of w.store.commands) {
      if (rec.deviceId !== s.deviceId) continue
      w.store.commands.set(
        id,
        stepCommand(rec, {
          type: "report",
          at: now,
          generation: s.generation,
          appliedSeq: s.appliedSeq,
        })
      )
    }
    bus.publish(topics.state(device.floorId, device.id), {
      type: "state",
      generation: s.generation,
      deviceId: s.deviceId,
      stateVersion: s.stateVersion,
      reportSeq: s.reportSeq,
      appliedSeq: s.appliedSeq,
      values: s.values,
      lastReportAt: toSeoulIso(s.lastReportAt),
    })
    if (result.occupancyChanged && device.roomId !== undefined)
      publishOccupancy(device.roomId)
  })

  // ── 다시 뜸 · 처음 상태로 · 매일 04:00 — 한 길 ───────────────────────

  let closed = false
  let resetting: Promise<void> | undefined

  const peopleIn = (w: () => World) => (roomId: string, now: number) => {
    const fixed = w().people.get(roomId)
    if (fixed !== undefined) return fixed
    return w().store.activeReservation(roomId, now) ? SEED_ATTENDEES : 0
  }

  function nextDailyReset(now: number): number {
    let at = seoulInstant(seoulDate(now), DAILY_RESET_TIME)
    if (at <= now)
      at = seoulInstant(seoulDate(now + 24 * 3600 * 1000), DAILY_RESET_TIME)
    return at
  }

  function boot(): void {
    world?.timers.clearAll()
    const store = new Store(clock.now())
    const timers = new TimerGroup(clock)
    const building: { world?: World } = {}
    const sim = new DeviceSim({
      bus,
      clock,
      timers,
      generation: store.generation,
      devices: DEVICES,
      rngSeed: options.rngSeed ?? SEED_RNG,
      peopleIn: peopleIn(() => building.world ?? current()),
      logFault: (e) => store.logFault(e),
      periodicReports: options.periodicReports ?? true,
    })
    const automation = new Automation({ store, intake, clock, timers })
    const next: World = {
      store,
      sim,
      automation,
      timers,
      signer: new TokenSigner(),
      people: new Map(),
      lastView: new Map(),
    }
    building.world = next
    world = next
    // 세대 알림 — 보관 메시지는 이 토픽 하나만(D-010 3번)
    bus.publish(
      topics.generation,
      {
        type: "generation",
        generation: store.generation,
        startedAt: toSeoulIso(store.startedAt),
        seedVersion: store.seedVersion,
      },
      { qos: 1, retain: true }
    )
    sim.start()
    automation.start()
    timers.every(PRUNE_INTERVAL_MS, () => store.prune(clock.now()))
    // 재실 표시가 바뀌면(유효 시간 30초가 지나 「알 수 없음」) 알린다.
    // 보고가 늦어 「알 수 없음」이 되면 끊김과 같게 다룬다(core disconnectOccupancy) — 이어지는 0명의 셈도 끊어
    // 10분 끄기 타이머가 「알 수 없음」 동안 돌지 않게 한다(S-36). 다시 오는 보고(순번이 더 큼)부터 새로 센다 [추가]
    timers.every(1000, () => {
      const now = clock.now()
      for (const roomId of store.rooms.keys()) {
        const occ = store.occupancy.get(roomId)
        const view = occupancyView(occ, now)
        if (view === "unknown" && occ?.connected === true)
          store.occupancy.set(roomId, disconnectOccupancy(occ))
        if (current().lastView.get(roomId) !== view) publishOccupancy(roomId)
      }
    })
    if (options.dailyReset ?? true) {
      const at = nextDailyReset(clock.now())
      timers.after(at - clock.now(), () => {
        void reset()
      })
    }
    log("boot", {
      generation: store.generation,
      seedVersion: store.seedVersion,
    })
  }

  async function reset(): Promise<void> {
    if (closed) return
    if (resetting !== undefined) return resetting
    resetting = (async () => {
      boot()
      // 세대 알림이 붙어 있던 연결에 다 나간 뒤 끊는다 — 앞 세대의 토큰 · 권한은 쓰이지 않는다
      await bus.idle()
      connections.disconnectWhere(() => true, REASON.disconnectRestart)
    })()
    try {
      await resetting
    } finally {
      resetting = undefined
    }
  }

  // ── HTTP + WebSocket(같은 포트) ──────────────────────────────────

  const httpServer = http.createServer((req, res) => {
    handleRest(req, res, {
      world: current,
      connections,
      clock,
      bus,
      reset,
      randomSeed: () => randomInt(0, 2 ** 31),
    }).catch((err: unknown) => {
      log("rest-error", {
        message: err instanceof Error ? err.message : "unknown",
      })
      if (!res.headersSent) {
        res.writeHead(500, {
          "content-type": "application/json; charset=utf-8",
        })
        res.end(
          JSON.stringify({ error: "internal", message: "서버 오류가 났습니다" })
        )
      }
    })
  })
  const ws = attachWebSocket(httpServer, broker, {
    maxPayload: WS_MAX_PAYLOAD,
    streamFix: options.streamFix ?? true,
  })

  function setPeople(roomId: string, count: number | undefined): void {
    const w = current()
    if (count === undefined) w.people.delete(roomId)
    else w.people.set(roomId, count)
    w.sim.reportOccupancyNow(roomId)
  }

  boot()
  await new Promise<void>((resolve) =>
    httpServer.listen(options.port ?? 0, options.host ?? "127.0.0.1", resolve)
  )
  const address = httpServer.address()
  const port =
    typeof address === "object" && address !== null ? address.port : 0
  const host =
    options.host === "0.0.0.0" || options.host === undefined
      ? "127.0.0.1"
      : options.host

  return {
    port,
    httpUrl: `http://${host}:${port}`,
    wsUrl: `ws://${host}:${port}/mqtt`,
    broker,
    clock,
    connections,
    intake,
    world: current,
    reset,
    idle: () => bus.idle(),
    setPeople,
    close: async () => {
      if (closed) return
      closed = true
      world?.timers.clearAll()
      await ws.close()
      await new Promise<void>((resolve) => broker.close(() => resolve()))
      httpServer.closeAllConnections()
      await new Promise<void>((resolve) => httpServer.close(() => resolve()))
    },
  }
}

export { FLOOR }
