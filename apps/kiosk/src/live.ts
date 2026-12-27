// 실시간 연결 — 단말 자격 하나에 realtime 클라이언트 하나(admin `live.ts` 꼴을 본뜸 — 앱끼리 가져다 쓰지 않음)
// realtime이 하지 않고 키오스크가 정하는 것(판정 표 11):
// - 숨긴 탭에도 연결을 놓지 않는다(releaseWhenHidden false — KI-6 · 플랜 409행)
// - 토큰: 붙을 때마다 지금 단말 토큰. 갱신이 걸렸으면(만료 2분 전 · 서버 DISCONNECT 0x87 · CONNACK 인증 거절 한 번) 먼저 갱신(KI-12 · KI-13 · KI-19 · KI-31)
// - 만료 2분 전(서버 시각 어림)이면 새 토큰으로 곧바로 다시 붙는다(renewLink — 사람이 정할 것 5번 권고 · 그동안 「동기화하는 중」)
// - 서버 DISCONNECT 0x98(폐기 · 재발급)이면 연결을 멈추고 K-1 · 갱신 자격 지움(KI-14 · KI-15)
// - 받은 전체 상태가 키오스크 꼴이 아니면(사람 계정 토큰 — 예약에 mine이 없음 · 볼 수 없는 기기가 있음) 그리지 않고 K-1(KI-7)
// - 예약 목록(/api/reservations)을 2초마다 다시 받아 이 단말이 만든 것 · 체크인 · 상태를 얹는다(이벤트는 공용 칸뿐 — 판정 표 09 「사람이 정할 것」 18번).
//   이벤트(시각 · 제목)는 다시 받기를 기다리지 않고 곧바로 그린다(KI-38). 받기 실패는 다시 붙기 간격(D-019)으로 다시
// - 알림은 한 그림(animation frame)에 한 번 · 몰리면 최소 간격(core PAINT_MIN_GAP_MS)에 한 번(admin · web live.ts와 같은 까닭 · realtime paint.ts)
import { createStore, type StoreApi } from "zustand/vanilla"
import { isApiError, type ApiClient, type KioskReservation } from "@vso/api"
import { PAINT_MIN_GAP_MS, RECONNECT_STEPS_MS, topics } from "@vso/core"
import {
  createBrowserRealtime,
  createPaintScheduler,
  globalPaintEnv,
  type FetchLike,
  type RealtimeClient,
  type RealtimeSnapshot,
} from "@vso/realtime/browser"
import { createLocalSimulator } from "@vso/realtime/sim"
import type { Session, TerminalStore } from "./terminal.ts"
import type { OfficeData } from "./types.ts"
import {
  askPoll,
  beginPoll,
  finishPoll,
  POLL_IDLE,
  type PollOrder,
} from "./poll-order.ts"
import { POLL_MS, RENEW_BEFORE_MS } from "./values.ts"

/** DISCONNECT 0x98 Administrative action — 단말 폐기 · 재발급(simulator broker REASON.disconnectAdmin) */
const ADMIN_DISCONNECT = 0x98
/** DISCONNECT 0x87 Not authorized — 붙어 있는 동안 토큰 만료(simulator REASON.disconnectExpired) */
const EXPIRED_DISCONNECT = 0x87

export type ReservationPoll = {
  /** 마지막으로 받은 목록(예약 ID → 키오스크 꼴) · 그 세대 */
  readonly byId: ReadonlyMap<string, KioskReservation>
  readonly generation: string | undefined
  /** 받기 실패 — 다음에 다시 받는 때(브라우저 시각 ms) */
  readonly failedUntil: number | undefined
}

export type LiveState = {
  readonly snap: RealtimeSnapshot
  /** 새 토큰으로 곧바로 다시 붙는 중 — 끊김이 아니라 「동기화하는 중」으로 보인다 */
  readonly renewing: boolean
  /** 맞춘 서버 세대가 앞과 다르다(KI-19 — 한 번 읽는 안내) */
  readonly generationChanged: boolean
  /** 서버에서 마지막으로 받은 때(서버 시각 어림 — 끊긴 동안 「마지막 수신」 · K-4 「hh:mm 기준」) */
  readonly receivedAt: number | undefined
  readonly poll: ReservationPoll
}

export type LiveOptions = {
  readonly httpUrl: string
  readonly wsUrl: string
  readonly terminals: TerminalStore
  /** 단말 토큰을 싣는 REST(401이면 갱신해 한 번 다시 — @vso/api renewing) */
  readonly api: ApiClient
  readonly fetch?: typeof fetch
}

/** 키오스크 구독 — 볼 수 있는 방마다 재실 · 예약 + 문 앞이면 맡은 방 환경 센서(세대 알림은 realtime이 늘 더함 — KI-8 · KI-9) */
export function topicsFor(data: OfficeData | undefined): readonly string[] {
  if (data === undefined) return []
  const out: string[] = []
  for (const r of data.rooms.values())
    out.push(topics.occupancy(r.id), topics.reservation(r.id))
  for (const d of data.devices.values()) out.push(topics.state(d.floorId, d.id))
  return out
}

/**
 * 전체 상태가 이 단말의 꼴인가 — 전체 상태에서 온 예약(status 칸이 있음)마다 mine이 있고, 기기는 문 앞이면 맡은 방 환경 센서 하나까지 · 층 입구면 없음(KI-7 · KI-9).
 * 예약 이벤트(공용 칸뿐 — status · mine 모두 없음)는 항목을 통째로 바꾸므로 mine이 없어도 사람 꼴이 아니다
 */
export function kioskShaped(data: OfficeData, session: Session): boolean {
  const t = session.terminal
  for (const r of data.reservations.values())
    if ("status" in r && typeof r["mine"] !== "boolean") return false
  const devices = [...data.devices.values()]
  if (t.kind === "floor") return devices.length === 0
  return (
    devices.length <= 1 &&
    devices.every((d) => d.kind === "envSensor" && d.roomId === t.roomId)
  )
}

/** 받은 데이터에서 가장 늦은 서버 시각(기기 보고 · 재실 정상 보고) */
function latestSeen(data: OfficeData | undefined): number | undefined {
  if (data === undefined) return undefined
  let at: number | undefined
  const take = (iso: string | null | undefined) => {
    if (iso === null || iso === undefined) return
    const t = Date.parse(iso)
    if (!Number.isNaN(t) && (at === undefined || t > at)) at = t
  }
  for (const d of data.devices.values()) take(d.state?.lastReportAt)
  for (const r of data.rooms.values()) take(r.occupancy.lastOkAt)
  return at
}

const isStateUrl = (url: string) => /\/api\/state(?:\?|$)/.test(url)

const EMPTY_POLL: ReservationPoll = {
  byId: new Map(),
  generation: undefined,
  failedUntil: undefined,
}

export class Live {
  private readonly opts: LiveOptions
  private readonly client: RealtimeClient
  private state: LiveState
  /** 화면이 읽는 상태 — Zustand 저장소(D-119). 그림 차례에 한 번 setState로 state를 통째로 옮긴다 */
  readonly store: StoreApi<LiveState>
  /** 그림 차례에 한 번 · 몰리면 최소 간격에 한 번 알린다(realtime paint.ts — 검증기록 13 §11-4) */
  private readonly schedule = createPaintScheduler(
    () => {
      this.store.setState(this.state, true)
    },
    PAINT_MIN_GAP_MS,
    globalPaintEnv()
  )
  private unsubscribe: (() => void) | undefined
  private unsubscribeTerminal: (() => void) | undefined
  private tick: ReturnType<typeof setInterval> | undefined
  private pollTimer: ReturnType<typeof setTimeout> | undefined
  private polling = false
  /** 명령 뒤 다시 받기의 차례(poll-order.ts — D-087) */
  private order: PollOrder = POLL_IDLE
  private pollFailures = 0
  private needRenew = false
  private inCredentials = false
  private usedToken: string | undefined
  private authRetries = 0
  private lastServerGeneration: string | undefined
  private seen: { at: number; wall: number } | undefined
  private stopped = false

  constructor(opts: LiveOptions) {
    this.opts = opts
    this.client = this.makeClient()
    this.state = {
      snap: this.client.getSnapshot(),
      renewing: false,
      generationChanged: false,
      receivedAt: undefined,
      poll: EMPTY_POLL,
    }
    this.store = createStore<LiveState>()(() => this.state)
  }

  getState = (): LiveState => this.store.getState()

  subscribe = (fn: () => void): (() => void) => {
    return this.store.subscribe(() => fn())
  }

  start(): void {
    this.unsubscribe = this.client.subscribe(() => this.onSnapshot())
    this.unsubscribeTerminal = this.opts.terminals.subscribe(() =>
      this.onTerminal()
    )
    this.client.start()
    this.tick = setInterval(() => this.onTick(), 1000)
  }

  stop(): void {
    this.stopped = true
    this.unsubscribe?.()
    this.unsubscribeTerminal?.()
    this.unsubscribe = undefined
    this.unsubscribeTerminal = undefined
    if (this.tick !== undefined) clearInterval(this.tick)
    if (this.pollTimer !== undefined) clearTimeout(this.pollTimer)
    this.client.stop()
  }

  /** 서버 시각 어림 — 토큰을 받은 때(만료 − 15분)와 받은 보고 시각 가운데 늦은 쪽에 브라우저 시계를 더함 */
  serverNow(): number {
    const wall = Date.now()
    const s = this.session()
    let now = s === undefined ? wall : s.issuedAt + (wall - s.receivedWall)
    if (this.seen !== undefined)
      now = Math.max(now, this.seen.at + (wall - this.seen.wall))
    return now
  }

  /** 명령 뒤 곧바로 다시 받기(이 단말이 만든 예약 · 체크인 — 2초를 기다리지 않음). 받는 중이면 끝난 뒤 곧바로 다시(D-087) */
  refreshReservations(): void {
    const a = askPoll(this.order)
    this.order = a.next
    if (a.start) this.schedulePoll(0)
  }

  /** 이 단말이 방금 만든 예약(응답 — mine · 상태 포함)을 다시 받기 전에 얹는다 — 「지금 끝내기」 · 「취소」가 다음 받기를 기다리지 않음(D-087) */
  acceptReservation(r: KioskReservation): void {
    const byId = new Map(this.state.poll.byId)
    byId.set(r.id, r)
    this.state = { ...this.state, poll: { ...this.state.poll, byId } }
    // 그림 차례를 기다리지 않고 곧바로 알린다 — 같은 손길의 대화상자 닫힘(React 상태)과 한 번에 그려
    // 「닫혔는데 단추가 아직 없음」 틈을 없앤다(사람 손길 한 번에 한 번뿐 — 실시간 몰림과 무관)
    this.store.setState(this.state, true)
    this.refreshReservations()
  }

  private session(): Session | undefined {
    const t = this.opts.terminals.get()
    return t.kind === "ready" ? t.session : undefined
  }

  private set(patch: Partial<LiveState>): void {
    this.state = { ...this.state, ...patch }
    this.schedule()
  }

  private makeClient(): RealtimeClient {
    const baseFetch = this.opts.fetch ?? globalThis.fetch.bind(globalThis)
    // 전체 상태(/api/state)가 403이면 단말 범위 밖 토큰 — K-1(KI-7)
    const watched: FetchLike = (url, init) =>
      baseFetch(url, init).then((res) => {
        if (isStateUrl(url) && res.status === 403)
          queueMicrotask(() => this.rejectNow("notRegistered"))
        return res
      })
    return createBrowserRealtime({
      wsUrl: this.opts.wsUrl,
      httpUrl: this.opts.httpUrl,
      credentials: () => this.credentials(),
      topics: (data) => topicsFor(data),
      local: createLocalSimulator(),
      fetch: watched,
      releaseWhenHidden: false,
    })
  }

  private expiringSoon(): boolean {
    const s = this.session()
    return s !== undefined && this.serverNow() >= s.expiresAt - RENEW_BEFORE_MS
  }

  private async credentials(): Promise<{ token: string }> {
    if (this.needRenew || this.expiringSoon()) {
      this.inCredentials = true
      try {
        await this.opts.terminals.renew()
        this.needRenew = false
      } finally {
        this.inCredentials = false
      }
    }
    const token = this.opts.terminals.token()
    if (token === undefined) throw new Error("no terminal")
    this.usedToken = token
    return { token }
  }

  /** 거절 — 연결을 멈추고 K-1로(갱신 자격 지움) */
  private rejectNow(
    why: Parameters<TerminalStore["reject"]>[0] = "notRegistered"
  ): void {
    if (this.stopped) return
    this.stop()
    this.opts.terminals.reject(why)
  }

  /** 다른 곳(REST 401)이 갱신해 토큰이 바뀌면 새 토큰으로 곧바로 다시 붙는다 */
  private onTerminal(): void {
    const token = this.opts.terminals.token()
    if (
      token === undefined ||
      this.inCredentials ||
      this.usedToken === undefined ||
      token === this.usedToken
    )
      return
    this.usedToken = token
    this.renewLink()
  }

  private renewLink(): void {
    this.set({ renewing: true })
    this.client.renewLink()
  }

  private onTick(): void {
    const snap = this.client.getSnapshot()
    // 만료 2분 전 — 맞춘 연결에서만(끊긴 동안은 다시 붙을 때 credentials가 갱신)
    if (
      !this.state.renewing &&
      snap.phase === "live" &&
      snap.mode.kind === "server" &&
      this.expiringSoon()
    ) {
      this.needRenew = true
      this.renewLink()
    }
    // 시계 · 끊김 · 받기 실패의 남은 초를 줄이려고 1초마다 한 번 알림 — 새 상태 객체여야 Zustand 저장소(Object.is로 견줌)가 다시 그린다
    this.set({})
  }

  private onSnapshot(): void {
    if (this.stopped) return
    const snap = this.client.getSnapshot()
    let { generationChanged, renewing, receivedAt } = this.state
    const close = snap.connection.lastClose
    if (close?.kind === "serverDisconnect") {
      if (close.reasonCode === ADMIN_DISCONNECT) {
        this.rejectNow("revoked")
        return
      }
      if (close.reasonCode === EXPIRED_DISCONNECT) this.needRenew = true
    }
    if (snap.phase === "waiting" || snap.phase === "error") renewing = false
    if (snap.phase === "live" && snap.mode.kind === "server") {
      renewing = false
      this.authRetries = 0
      const s = this.session()
      if (
        snap.data !== undefined &&
        s !== undefined &&
        !kioskShaped(snap.data, s)
      ) {
        this.rejectNow("notRegistered")
        return
      }
      const g = snap.generation
      if (g !== undefined && g !== this.lastServerGeneration) {
        if (this.lastServerGeneration !== undefined) {
          generationChanged = true
          this.seen = undefined
        }
        this.lastServerGeneration = g
      }
      if (this.pollTimer === undefined && !this.polling) this.schedulePoll(0)
    }
    if (snap.mode.kind === "server") {
      const at = latestSeen(snap.data)
      if (at !== undefined && (this.seen === undefined || at > this.seen.at))
        this.seen = { at, wall: Date.now() }
      if (snap.phase === "live") receivedAt = this.serverNow()
    }
    // 인증 거절(옛 토큰 · 세대가 바뀐 토큰) — 한 번은 갱신해 다시 붙고, 또 나면 K-1(KI-17 · KI-18 · KI-19)
    if (snap.phase === "error" && this.state.snap.phase !== "error") {
      if (snap.error?.code === "auth" && this.authRetries === 0) {
        this.authRetries += 1
        this.needRenew = true
        queueMicrotask(() => this.client.reconnect())
      } else {
        this.rejectNow("notRegistered")
        return
      }
    }
    this.set({ snap, generationChanged, renewing, receivedAt })
  }

  /** 세대 바뀜 안내를 내린다(손대지 않은 60초 — 처음 화면) */
  settle(): void {
    if (this.state.generationChanged) this.set({ generationChanged: false })
  }

  // ── 예약 목록 다시 받기 ──

  private schedulePoll(ms: number): void {
    if (this.stopped) return
    if (this.pollTimer !== undefined) clearTimeout(this.pollTimer)
    this.pollTimer = setTimeout(() => {
      this.pollTimer = undefined
      void this.pollOnce()
    }, ms)
  }

  private async pollOnce(): Promise<void> {
    if (this.stopped || this.polling) return
    const snap = this.client.getSnapshot()
    if (snap.mode.kind !== "server") {
      this.schedulePoll(POLL_MS)
      return
    }
    this.polling = true
    this.order = beginPoll(this.order)
    try {
      const body = await this.opts.api.listReservations()
      if (this.stopped) return
      this.pollFailures = 0
      const done = finishPoll(this.order)
      this.order = done.next
      if (!done.accept) {
        // 떠난 뒤 명령이 있었음 — 이 목록은 명령 앞 것일 수 있다(새 예약 · mine 없음). 쓰지 않고 곧바로 다시
        this.schedulePoll(0)
        return
      }
      this.set({
        poll: {
          byId: new Map(
            body.reservations.map((r) => [r.id, r as KioskReservation])
          ),
          generation: body.generation,
          failedUntil: undefined,
        },
      })
      this.schedulePoll(POLL_MS)
    } catch (e) {
      this.order = finishPoll(this.order).next
      if (this.stopped) return
      // 인증 거절은 갱신 쪽(@vso/api renewing · TerminalStore)이 K-1로 보낸다
      if (isApiError(e) && e.failure.kind === "auth") return
      const step =
        RECONNECT_STEPS_MS[
          Math.min(this.pollFailures, RECONNECT_STEPS_MS.length - 1)
        ] ?? POLL_MS
      this.pollFailures += 1
      this.set({
        poll: { ...this.state.poll, failedUntil: Date.now() + step },
      })
      this.schedulePoll(step)
    } finally {
      this.polling = false
    }
  }
}
