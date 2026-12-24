// 실시간 연결 — 세션 하나에 realtime 클라이언트 하나(탭을 옮겨도 다시 붙지 않는다)
// - 토큰: 로그인 때 받은 것을 그대로(메모리 — MB-20). 인증 거절(만료 15분 · 세대가 바뀐 토큰)이면 연결을 멈추고 로그인 화면으로(MB-21 — 로컬로 넘어가지 않음)
// - 전체 상태(/api/state) 실패면 멈추고 「기기 정보를 받지 못했습니다」 + 다시 시도
// - 화면 알림은 그림 차례에 한 번 · 몰리면 core PAINT_MIN_GAP_MS에 한 번(realtime paint.ts — 웹 live.ts와 같은 꼴)
// - 이상 알림: 받은 데이터를 core AlertBook에 넣는다(D-029). 시계는 서버 시각(가장 늦은 기기 보고) — 해소 대기도 그 시계로 센다
// - 운영체제 알림(M-4): 알림 줄 → NotifyPicker가 고른 것만 notify로 낸다(판정 표 20 · 앱이 내는 로컬 알림)
import {
  AlertBook,
  PAINT_MIN_GAP_MS,
  parseInstant,
  topics,
  type Alert,
  type Target,
} from "@vso/core"
import type {
  FetchLike,
  OfficeData,
  RealtimeClient,
  RealtimeSnapshot,
  SendResult,
} from "@vso/realtime"
import { createLocalSimulator } from "@vso/realtime/sim"
import { createPaintScheduler, createRealtime, globalPaintEnv } from "./adapter"
import type { AdapterOptions } from "./adapter-types.ts"
import { NotifyPicker, type Note } from "./model/notify.ts"
import type { Account, SessionStore } from "./session.ts"

export type LiveState = {
  readonly snap: RealtimeSnapshot
  /** 마지막 스냅숏을 받은 때(앱 시계) */
  readonly receivedAt: number
  readonly stateFailed: boolean
  /** 맞춘 서버 세대가 앞과 다르다 — 한 번 읽는 안내 */
  readonly generationChanged: boolean
  /** 오늘 알림(AlertBook 차례) */
  readonly alerts: readonly Alert[]
  /** 서버 시각(가장 늦은 기기 보고 ms) — 「오늘」 기준 */
  readonly serverNow: number | null
  /** 뒤에 있다 돌아왔을 때 새로 보인 이상 수 — 그때는 알림을 내지 않았다(M-2 위 한 줄 · NT-12) */
  readonly missed: number
}

/** 역할마다의 구독 — 웹 topicsFor와 같은 규칙(관리자 · 운영자 층 와일드카드 · 일반 사용자는 보이는 기기마다) + 방마다 재실 · 예약 */
export function topicsFor(
  role: Account["role"],
  data: OfficeData | undefined
): readonly string[] {
  if (data === undefined) return []
  const out: string[] = []
  if (role === "admin" || role === "operator")
    for (const f of new Set([...data.devices.values()].map((d) => d.floorId)))
      out.push(topics.floorStates(f))
  else
    for (const d of data.devices.values())
      out.push(topics.state(d.floorId, d.id))
  for (const r of data.rooms.keys()) out.push(topics.occupancy(r))
  for (const r of data.rooms.keys()) out.push(topics.reservation(r))
  return out
}

/** 서버 시각으로 도는 타이머 — AlertBook의 해소 대기(30초)를 휴대폰 시계가 아니라 보고 시각으로 센다 */
export class ServerClock {
  private at = Number.NEGATIVE_INFINITY
  private seq = 0
  private readonly due: { at: number; seq: number; fn: () => void }[] = []

  now = (): number => this.at

  after = (ms: number, fn: () => void): void => {
    this.due.push({ at: this.at + ms, seq: this.seq++, fn })
  }

  /** 시계를 감는다 — 그 사이 때가 된 일을 시각 · 건 차례대로 */
  advance(to: number): void {
    if (to <= this.at) return
    for (;;) {
      const next = this.due
        .filter((d) => d.at <= to)
        .sort((a, b) => a.at - b.at || a.seq - b.seq)[0]
      if (next === undefined) break
      this.due.splice(this.due.indexOf(next), 1)
      this.at = next.at
      next.fn()
    }
    this.at = to
  }
}

/** 받은 데이터 → AlertBook 입력(세대가 바뀌면 장부를 새로 — 앞 세대 알림은 버림) */
export class AlertFeed {
  private clock = new ServerClock()
  private ids = 0
  private book = this.makeBook()
  private generation: string | undefined
  private lastData: OfficeData | undefined
  private lastLocal = false

  private makeBook(): AlertBook {
    return new AlertBook({
      now: this.clock.now,
      after: this.clock.after,
      newId: () => `a${++this.ids}`,
    })
  }

  /** 같은 데이터 · 같은 모드면 건너뜀 */
  observe(data: OfficeData | undefined, local: boolean): void {
    if (
      data === undefined ||
      (data === this.lastData && local === this.lastLocal)
    )
      return
    this.lastData = data
    this.lastLocal = local
    if (data.generation !== this.generation) {
      this.generation = data.generation
      this.clock = new ServerClock()
      this.book = this.makeBook()
    }
    const devices = [...data.devices.values()].map((d) => ({
      device: d,
      values: d.state?.values ?? null,
      reportAt:
        d.state === null ? undefined : parseInstant(d.state.lastReportAt),
    }))
    let latest: number | undefined
    for (const d of devices)
      if (
        d.reportAt !== undefined &&
        (latest === undefined || d.reportAt > latest)
      )
        latest = d.reportAt
    if (latest !== undefined) this.clock.advance(latest)
    this.book.observe({
      devices,
      rooms: [...data.rooms.values()].map((r) => ({
        roomId: r.id,
        view: r.occupancy.view,
        lastOkAt:
          r.occupancy.lastOkAt === null
            ? null
            : (parseInstant(r.occupancy.lastOkAt) ?? null),
      })),
      local,
    })
  }

  list(): readonly Alert[] {
    return this.book.list()
  }

  serverNow(): number | null {
    const n = this.clock.now()
    return Number.isFinite(n) ? n : null
  }
}

export type LiveOptions = {
  readonly httpUrl: string
  readonly wsUrl: string
  readonly sessions: SessionStore
  readonly fetch?: FetchLike
  /** 시험이 넣는 것(MB-56) — 앱 시계 · 실시간 클라이언트 만들기. 없으면 Date.now · 플랫폼 어댑터 */
  readonly now?: () => number
  readonly realtime?: (opts: AdapterOptions) => RealtimeClient
  /** 운영체제 알림 한 장 내기(M-4) — 없으면 내지 않음(시험 · 웹 내보내기는 notify-os가 아무것도 하지 않음) */
  readonly notify?: (note: Note) => void
}

const isStateUrl = (url: string) => /\/api\/state(?:\?|$)/.test(url)

export class Live {
  private readonly opts: LiveOptions
  private client: RealtimeClient
  private state: LiveState
  private published: LiveState
  private readonly listeners = new Set<() => void>()
  private readonly feed = new AlertFeed()
  private readonly picker = new NotifyPicker()
  private unsubscribe: (() => void) | undefined
  private lastServerGeneration: string | undefined
  private readonly schedule = createPaintScheduler(
    () => {
      this.published = this.state
      for (const l of [...this.listeners]) l()
    },
    PAINT_MIN_GAP_MS,
    globalPaintEnv()
  )

  private readonly now: () => number

  constructor(opts: LiveOptions) {
    this.opts = opts
    this.now = opts.now ?? (() => Date.now())
    this.client = this.makeClient()
    this.state = {
      snap: this.client.getSnapshot(),
      receivedAt: this.now(),
      stateFailed: false,
      generationChanged: false,
      alerts: [],
      serverNow: null,
      missed: 0,
    }
    this.published = this.state
  }

  getState = (): LiveState => this.published

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  start(): void {
    this.unsubscribe = this.client.subscribe(() => this.onSnapshot())
    this.client.start()
  }

  stop(): void {
    this.unsubscribe?.()
    this.unsubscribe = undefined
    this.client.stop()
  }

  /** 목표 상태를 말하는 명령(뒤집는 명령 없음). 맞춤 전이면 발행하지 않음(realtime — MB-50) */
  sendCommand(deviceId: string, target: Target): SendResult {
    const r = this.client.sendCommand(deviceId, target)
    this.schedule(true)
    return r
  }

  /** 명령의 「다시 시도」 — 같은 기기 · 같은 목표의 새 명령 */
  retryCommand(commandId: string): SendResult {
    const r = this.client.retryCommand(commandId)
    this.schedule(true)
    return r
  }

  /** 「다시 시도」 — 새 클라이언트로 처음부터 */
  retry(): void {
    this.stop()
    this.client = this.makeClient()
    this.set({ snap: this.client.getSnapshot(), stateFailed: false })
    this.start()
  }

  /** 보이는 범위가 바뀜(일반 사용자가 예약한 방) — 새로 붙어 전체 상태를 다시 받는다(끊김으로 치지 않음 · 받은 데이터는 그대로 · D-091) */
  refreshScope(): void {
    this.client.renewLink()
  }

  /** 한 번 읽는 안내를 읽음 */
  ackGeneration(): void {
    this.set({ generationChanged: false })
  }

  /** M-2의 「뒤에 있는 동안 생긴 이상 n건」을 읽음 */
  ackMissed(): void {
    this.picker.ackMissed()
    this.set({})
  }

  private set(patch: Partial<LiveState>): void {
    const snap = patch.snap ?? this.state.snap
    const local = snap.mode.kind === "local"
    this.feed.observe(snap.data, local)
    const alerts = this.feed.list()
    const serverNow = this.feed.serverNow()
    const picked = this.picker.step({
      alerts,
      data: snap.data,
      phase: snap.phase,
      local,
      serverNow,
    })
    for (const note of picked.notes) this.opts.notify?.(note)
    this.state = {
      ...this.state,
      ...patch,
      receivedAt: this.now(),
      alerts,
      serverNow,
      missed: picked.missed,
    }
    this.schedule()
  }

  private makeClient(): RealtimeClient {
    const baseFetch: FetchLike =
      this.opts.fetch ?? ((url, init) => globalThis.fetch(url, init))
    const watched: FetchLike = (url, init) =>
      baseFetch(url, init).then(
        (res) => {
          if (isStateUrl(url) && res.status >= 500) this.failState()
          return res
        },
        (e: unknown) => {
          if (isStateUrl(url)) this.failState()
          throw e
        }
      )
    return (this.opts.realtime ?? createRealtime)({
      wsUrl: this.opts.wsUrl,
      httpUrl: this.opts.httpUrl,
      credentials: async () => {
        const s = this.opts.sessions.get()
        if (s.kind !== "in") throw new Error("no session")
        return { token: s.session.token }
      },
      topics: (data) => {
        const s = this.opts.sessions.get()
        return topicsFor(
          s.kind === "in" ? s.session.account.role : "user",
          data
        )
      },
      local: createLocalSimulator(),
      fetch: watched,
    })
  }

  private failState(): void {
    if (this.state.stateFailed) return
    queueMicrotask(() => {
      this.client.stop()
      this.set({ stateFailed: true })
    })
  }

  private onSnapshot(): void {
    const snap = this.client.getSnapshot()
    let { generationChanged } = this.state
    if (snap.phase === "live" && snap.mode.kind === "server") {
      const g = snap.generation
      if (g !== undefined && g !== this.lastServerGeneration) {
        if (this.lastServerGeneration !== undefined) generationChanged = true
        this.lastServerGeneration = g
        this.opts.sessions.noteGeneration(g)
      }
    }
    // 인증 거절 — 토큰 만료 · 세대가 바뀐 토큰. 로그인 화면으로(로컬로 넘어가지 않음 — MB-21)
    if (snap.phase === "error" && snap.error?.code === "auth") {
      queueMicrotask(() => {
        this.stop()
        const s = this.opts.sessions.get()
        const restarted =
          s.kind === "in" &&
          this.lastServerGeneration !== undefined &&
          this.lastServerGeneration !== s.session.generation
        this.opts.sessions.signOut(restarted ? "restarted" : "expired")
      })
    }
    this.set({ snap, generationChanged })
  }
}
