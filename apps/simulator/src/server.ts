// 모의 기기 서버 — 한 Node 프로세스 · 한 포트: HTTP(REST) + WebSocket 업그레이드(MQTT over WS)
// 책임: 브로커(broker.ts — 전달만) · 접수기(intake.ts) · 기기 시뮬레이터(devices.ts) · 상태 저장소(store.ts) · REST(rest.ts) · 자동화 시계(automation.ts)
// 「다시 뜸」 · 관리자 「초기화」 · 매일 04:00(Asia/Seoul) 되돌리기 · 시험 약속 처음 상태로는 모두 같은 길(boot)이다 — 새 세대 · 시드 처음 상태(D-010 9번)
// 데모 모드 · 검토 모드 · 늦춤의 기본값은 실행 설정(src/config.ts — DEMO_MODE · REVIEW_MODE · MOCK_SLOW_MS)
import http from "node:http"
import { randomInt } from "node:crypto"
import { performance } from "node:perf_hooks"
import type { Aedes } from "aedes"
import {
  disconnectOccupancy,
  isTerminal,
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
import { createPackagerHold, expoGoRedirect, PACKAGER_PATH } from "./expo-go.ts"
import { Bus } from "./bus.ts"
import { realClock, ReviewClock, TimerGroup, type Clock } from "./clock.ts"
import { loadConfig } from "./config.ts"
import { isDemo } from "./demo.ts"
import { Connections, LIMITS, type Limits } from "./connections.ts"
import { DeviceSim, type DeviceMessage } from "./devices.ts"
import { Intake } from "./intake.ts"
import { AnomalyLog } from "./anomalies.ts"
import { Automation } from "./automation.ts"
import { DemoFill } from "./demo-fill.ts"
import { INTERNAL_PROBLEM } from "./problems.ts"
import { corsHeaders, handleRest, publishReservationEvent } from "./rest.ts"
import { CommandTrace } from "./trace.ts"
import {
  DEVICES,
  FLOOR,
  perfDevices,
  SEED_ATTENDEES,
  SEED_RNG,
} from "./seed.ts"
import type { PerfRecorder } from "./perf.ts"
import type { BufferedBytes } from "./broker.ts"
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
  /** 패킷 하나 = WebSocket 프레임 하나 — 기본 켬. 시험의 위반 주입(S-66)에서만 끈다 */
  readonly writeTogether?: boolean
  /** 빈도 한도의 시계(밀리초) — 기본은 실제 단조 시계. 시험은 손으로 움직이는 시계를 넘긴다(실제 시간에 기대지 않게) */
  readonly rateNow?: () => number
  /** 시험용 — 접수 단계 사이 실패 주입(S-13) */
  readonly intakeFault?: () => IntakeFault | undefined
  /** 로그 — 토큰 · 비밀번호 · 인증 머리글 · 등록 코드는 넘기지 않는다 */
  readonly log?: (event: string, fields?: Record<string, unknown>) => void
  /** 데모 모드 — 기본은 DEMO_MODE(src/demo.ts isDemo) */
  readonly demo?: boolean
  /** 공개 데모 채움(진행 중 · 다가올 예약 · 기준 넘은 기기 — src/demo-fill.ts · D-122) — 기본은 데모 모드와 같음 */
  readonly demoFill?: boolean
  /** 검토 모드(시험 약속 · 시험 시계 · 늦춤) — 기본은 REVIEW_MODE */
  readonly review?: boolean
  /** 검토 모드의 명령 응답 늦춤(밀리초) — 기본은 MOCK_SLOW_MS(없으면 600). 검토 모드가 아니면 쓰지 않는다 */
  readonly slowMs?: number
  /** 검토 모드의 시작 시계 옮김(밀리초) — 기본은 REVIEW_CLOCK_OFFSET_MS(없으면 0). 검토 모드가 아니면 쓰지 않는다 */
  readonly reviewClockOffsetMs?: number
  /** REST 허용 출처 — 기본은 ALLOWED_ORIGINS(없으면 CORS `*` — D-017 · 판정 표 13 DR-5) */
  readonly allowedOrigins?: readonly string[] | undefined
  /** 성능 시드 — 시드 60대에 더할 합성 기기 수(판정 표 17 PF-5). 검토 모드에서만(아니면 시작에서 멈춤) · 실행 진입점 main.ts는 넘기지 않는다 */
  readonly perfDevices?: number
  /** 성능 기록기(판정 표 17 PF-9 - PF-16) — 검토 모드에서만 */
  readonly perf?: PerfRecorder
  /** 시험 전용 — 제안 승인의 적용 도중 실패 주입(판정 표 19 SG-11) */
  readonly suggestionFault?: () => void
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
  /** 이상 기록(계약 1.6.0 · S-61-S-65) — 세대마다 새로(처음 상태로 · 매일 04:00 · 다시 뜸) */
  readonly anomalies: AnomalyLog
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
  /** 지금까지 시작한 서버 안 일 수 — 시험 시계가 감기 전후로 견준다(D-070) */
  activity: () => number
  /** 끝나지 않은 서버 안 일이 있거나 되돌리는 중인지 */
  busy: () => boolean
  /** 검토 모드의 시험 시계 — 일반 실행이면 없다 */
  readonly review: ReviewClock | undefined
  /** 그 방의 사람 수를 정한다(재실 센서가 곧바로 보고) — 시험 · 손 탐색용 */
  setPeople: (roomId: string, count: number | undefined) => void
  /** 실시간 연결들이 아직 내보내지 못한 바이트(성능 기록 — 판정 표 17 PF-11 ①) */
  buffered: () => BufferedBytes
  /** 받아 둔 Expo Go 개발 연결(`/message`) 수 — D-075 */
  packagerHeld: () => number
  close: () => Promise<void>
}

export async function startServer(
  options: ServerOptions = {}
): Promise<SimulatorServer> {
  const config = loadConfig()
  const allowedOrigins =
    "allowedOrigins" in options ? options.allowedOrigins : config.allowedOrigins
  const demo = options.demo ?? isDemo()
  const reviewMode = options.review ?? config.reviewMode
  if (demo && reviewMode)
    throw new Error("데모 모드와 검토 모드를 함께 켜지 않습니다")
  const extraDevices = options.perfDevices ?? 0
  if ((extraDevices > 0 || options.perf !== undefined) && !reviewMode)
    throw new Error("성능 시드 · 성능 기록은 검토 모드에서만 켭니다")
  const devices =
    extraDevices > 0 ? [...DEVICES, ...perfDevices(extraDevices)] : DEVICES
  const perf = options.perf
  // 바탕 시계(실제 · 시험의 가짜) — 검토 모드면 그 위에 시험 시계를 얹어 서버 전체가 시험 시계를 따른다(B-6)
  const baseClock = options.clock ?? realClock()
  const review = reviewMode ? new ReviewClock(baseClock) : undefined
  // 검토 모드에서만 — 실행기가 멈췄다 다시 띄울 때 옮긴 시계 차이를 넘긴다(판정 표 09 「사람이 정할 것」 11번 · 일반 실행은 무시)
  const clockOffsetMs =
    options.reviewClockOffsetMs ?? config.reviewClockOffsetMs
  if (review !== undefined && clockOffsetMs !== 0)
    review.set({ shiftMs: clockOffsetMs })
  const clock = review?.clock ?? baseClock
  // 명령 추적(검토 모드에서만 — 화면 사이 반영 시간 · 판정 표 08 W2-41-W2-43). 서버 단조 시계로 적는다
  const trace = reviewMode ? new CommandTrace() : undefined
  // 늦춤은 바탕 시계로 잰다 — 시험 시계를 고정해도 응답은 나간다(B-14)
  const slowMs = reviewMode ? Math.max(0, options.slowMs ?? config.slowMs) : 0
  const slowTimers = new Set<number>()
  const later = (fn: () => void): void => {
    if (slowMs === 0) return fn()
    const id = baseClock.setTimeout(() => {
      slowTimers.delete(id)
      fn()
    }, slowMs)
    slowTimers.add(id)
  }
  const slow = (): Promise<void> =>
    slowMs === 0 ? Promise.resolve() : new Promise((resolve) => later(resolve))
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
    onDenied: (session, packet, reason) =>
      late.intake?.onClientDenied(session, packet, reason),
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
    later,
    log,
    trace,
  })
  late.intake = intake

  // ── 서버 안 토픽: 기기 시뮬레이터 ↔ 상태 저장소 ─────────────────────

  const publishOccupancy = (roomId: string) => {
    const w = current()
    const occ = w.store.occupancy.get(roomId)
    const now = clock.now()
    const view = occupancyView(occ, now)
    w.lastView.set(roomId, view)
    w.store.markPresence(roomId, view === "present", now)
    const sensor = devices.find(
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
    const arrivedAt = msg?.type === "report" ? perf?.reportArrived() : undefined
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
      perf?.reportRejected()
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
    if (arrivedAt !== undefined) perf?.reportAccepted(arrivedAt)
    // 이상 기록 — 받아들인 보고만(S-61 · 거절된 보고는 위에서 돌아감)
    w.anomalies.observe(device, s.values, now)
    // 반영 확인 — 그 기기의 끝나지 않은 명령에 보고를 준다(core 안 2-b · core routeReport와 같은 거름)
    // 끝난 명령은 건너뜀 — 주면 무시한 사건이 1초마다 쌓이고 그 배열을 통째로 복사해, 10분 기록 창의 명령 수에 따라 보고 처리가 늘었다(D-110)
    const applied: string[] = []
    for (const [id, rec] of w.store.commands) {
      if (rec.deviceId !== s.deviceId || isTerminal(rec.status)) continue
      const next = stepCommand(rec, {
        type: "report",
        at: now,
        generation: s.generation,
        appliedSeq: s.appliedSeq,
      })
      w.store.recordCommand(id, next)
      if (next.status === "applied" && rec.status !== "applied")
        applied.push(next.commandId)
    }
    for (const c of applied) trace?.mark(c, s.deviceId, "applied")
    bus.publish(
      topics.state(device.floorId, device.id),
      {
        type: "state",
        generation: s.generation,
        deviceId: s.deviceId,
        stateVersion: s.stateVersion,
        reportSeq: s.reportSeq,
        appliedSeq: s.appliedSeq,
        values: s.values,
        lastReportAt: toSeoulIso(s.lastReportAt),
      },
      {},
      perf === undefined || arrivedAt === undefined
        ? undefined
        : () => perf.stateWritten(arrivedAt)
    )
    for (const c of applied) trace?.mark(c, s.deviceId, "emitted")
    if (result.occupancyChanged && device.roomId !== undefined) {
      publishOccupancy(device.roomId)
      // 재실 「있음」 보고로 체크인(계약 1.5.0 · S-53)
      if (msg.report.values.kind === "occupancySensor")
        w.automation.onOccupancyReport(
          device.roomId,
          {
            count: msg.report.values.count,
            createdAt: msg.report.createdAt,
          },
          now
        )
    }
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
    const store = new Store(clock.now(), devices)
    const timers = new TimerGroup(clock)
    const building: { world?: World } = {}
    const sim = new DeviceSim({
      bus,
      clock,
      timers,
      generation: store.generation,
      devices,
      rngSeed: options.rngSeed ?? SEED_RNG,
      peopleIn: peopleIn(() => building.world ?? current()),
      logFault: (e) => store.logFault(e),
      periodicReports: options.periodicReports ?? true,
      ...(perf === undefined ? {} : { onReport: () => perf.reportEmitted() }),
    })
    const automation = new Automation({
      store,
      intake,
      clock,
      timers,
      notify: (r) => publishReservationEvent(bus, store.generation, r),
    })
    const next: World = {
      store,
      sim,
      automation,
      timers,
      signer: new TokenSigner(),
      people: new Map(),
      lastView: new Map(),
      anomalies: new AnomalyLog({
        now: () => clock.now(),
        after: (ms, fn) => {
          timers.after(ms, fn)
        },
      }),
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
    // 공개 데모 채움 — 언제 들어와도 예약 · 재실 · 이상 목록이 비어 보이지 않게(R-4 · D-122)
    if (options.demoFill ?? demo)
      new DemoFill({
        store,
        sim,
        automation,
        clock,
        timers,
        notify: (r) => publishReservationEvent(bus, store.generation, r),
      }).start()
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
      const started = performance.now()
      trace?.clear()
      boot()
      // 세대 알림이 붙어 있던 연결에 다 나간 뒤 끊는다 — 앞 세대의 토큰 · 권한은 쓰이지 않는다
      await bus.idle()
      const disconnected = connections.disconnectWhere(
        () => true,
        REASON.disconnectRestart
      )
      // 되돌림 한 번의 결과 — 로그 한 줄에 걸린 시간(backend `src/demo-reset.ts:90-95` · 판정 표 B-4)
      log("reset", {
        generation: current().store.generation,
        disconnected,
        ms: Math.round(performance.now() - started),
      })
    })()
    try {
      await resetting
    } finally {
      resetting = undefined
    }
  }

  // ── HTTP + WebSocket(같은 포트) ──────────────────────────────────

  const packagerHold = createPackagerHold()
  const httpServer = http.createServer((req, res) => {
    // Expo Go 여는 링크 → 모바일 웹 `/go`로 돌려보냄(D-075 · 허용 출처 안의 호스트만)
    const goTo = expoGoRedirect(req.method, req.url, allowedOrigins)
    if (goTo !== undefined) {
      res.writeHead(302, { location: goTo, "cache-control": "no-store" })
      res.end()
      return
    }
    handleRest(req, res, {
      world: current,
      connections,
      clock,
      bus,
      reset,
      randomSeed: () => randomInt(0, 2 ** 31),
      demo,
      review,
      trace,
      slow,
      setPeople,
      allowedOrigins,
      suggestionFault: options.suggestionFault,
    }).catch((err: unknown) => {
      log("rest-error", {
        message: err instanceof Error ? err.message : "unknown",
      })
      // 처리하지 못한 오류 — 모든 연산에서 500 problem+json INTERNAL(계약 `responses/ServerError` · 판정 표 05 A-15)
      if (!res.headersSent) {
        res.writeHead(500, {
          "content-type": "application/problem+json; charset=utf-8",
          "cache-control": "no-store",
          ...corsHeaders(allowedOrigins, req.headers.origin),
        })
        res.end(JSON.stringify(INTERNAL_PROBLEM))
      }
    })
  })
  const ws = attachWebSocket(httpServer, broker, {
    maxPayload: WS_MAX_PAYLOAD,
    streamFix: options.streamFix ?? true,
    writeTogether: options.writeTogether ?? true,
    others: { [PACKAGER_PATH]: packagerHold.accept },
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
    activity: () => bus.activity(),
    busy: () => bus.busy() || resetting !== undefined,
    review,
    setPeople,
    buffered: ws.buffered,
    packagerHeld: packagerHold.held,
    close: async () => {
      if (closed) return
      closed = true
      world?.timers.clearAll()
      review?.stop()
      for (const id of slowTimers) baseClock.clearTimeout(id)
      slowTimers.clear()
      await ws.close()
      await packagerHold.close()
      await new Promise<void>((resolve) => broker.close(() => resolve()))
      httpServer.closeAllConnections()
      await new Promise<void>((resolve) => httpServer.close(() => resolve()))
    },
  }
}

export { FLOOR }
