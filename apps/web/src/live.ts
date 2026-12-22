// 실시간 연결 — 세션 하나에 realtime 클라이언트 하나(화면을 옮겨도 다시 붙지 않는다 — W1-46 1번)
// realtime이 하지 않고 앱이 정하는 것(판정 표 07):
// - 새 토큰을 받는 법(사람이 정할 것 8번): 붙을 때마다 같은 데모 계정으로 /api/login을 다시 불러 받는다(처음 한 번만 로그인 때 토큰).
//   그것마저 401 · 그 계정이 없음(404)이면 연결을 멈추고 인증 거절 화면(W1-42) — 로컬로 넘어가지 않는다
// - 전체 상태(/api/state) 실패 — 500 · 끊김이면 연결을 멈추고 「관제 정보를 받지 못했습니다」(W1-32 — 로컬로 넘어가지 않음). 다시 시도 = 새 클라이언트
// - 권한 바뀜(서버 DISCONNECT 0x98) · 세대 바뀜(맞춘 서버 세대가 다름)을 한 번 알리는 표시
// - 그려진 때 재기(W1-48): 기기마다 반영 순번이 바뀐 스냅숏을 받은 때(단조 시계)를 함께 둔다
// - 알림은 한 그림(animation frame)에 한 번 — realtime은 기기 보고 하나마다 스냅숏을 내므로(1초에 60번) 그대로 알리면
//   화면 전체를 1초에 60번 다시 그려 주 스레드가 밀리고(갱신이 늦어짐 · Keep Alive를 놓쳐 끊김) — 받은 것은 모아 두고 그림 때 한 번 낸다
//   (React 문서 useSyncExternalStore · 「버퍼에 모아 프레임마다 한 번」 업계 꼴). 보고가 1초 안에 흩어져 와 그림 차례마다 새 것이
//   있었으므로 한 그림에 한 번으로는 모자랐다 → 몰리면 최소 간격(core PAINT_MIN_GAP_MS)에 한 번(realtime paint.ts · 검증기록 13 §11-4)
import { createApiClient, isApiError } from "@vso/api"
import { PAINT_MIN_GAP_MS, topics } from "@vso/core"
import {
  createBrowserRealtime,
  createPaintScheduler,
  globalPaintEnv,
  type FetchLike,
  type RealtimeClient,
  type RealtimeSnapshot,
  type SendResult,
} from "@vso/realtime/browser"
import type { Target } from "@vso/core"
import { createLocalSimulator } from "@vso/realtime/sim"
import type { Session, SessionStore } from "./session.ts"
import type { OfficeData } from "./types.ts"
import { perfHook, perfVariant } from "./dashboard/measure.ts"

/** DISCONNECT 0x98 Administrative action — 권한 변경(simulator broker REASON.disconnectAdmin) */
const ADMIN_DISCONNECT = 0x98

export type SignIn = { readonly status?: number; readonly code?: string }

export type LiveState = {
  readonly snap: RealtimeSnapshot
  /** 마지막 스냅숏을 받은 때(performance.now) */
  readonly receivedAt: number
  /** 기기마다 지금 반영 순번(appliedSeq)이 든 스냅숏을 처음 받은 때(performance.now — W1-48) */
  readonly appliedAt: ReadonlyMap<string, number>
  /** 전체 상태를 받지 못해 멈춤(W1-32) */
  readonly stateFailed: boolean
  /** 새 토큰을 받지 못해 멈춤(W1-42) */
  readonly signIn: SignIn | undefined
  /** 권한이 바뀌어 다시 붙었다(W1-26) — 맞춘 뒤 보인다 */
  readonly permissionChanged: boolean
  /** 맞춘 서버 세대가 앞과 다르다(W1-39-W1-41) */
  readonly generationChanged: boolean
}

export type LiveOptions = {
  readonly httpUrl: string
  readonly wsUrl: string
  readonly sessions: SessionStore
  readonly fetch?: typeof fetch
}

type Account = Session["account"]

/** 역할마다의 구독 — 관리자 · 운영자는 층 와일드카드(core 토픽 표) · 일반 사용자는 보이는 기기마다 · 방마다 재실 · 방마다 예약(W-3 다른 탭에도 실시간 — W3-2) */
export function topicsFor(
  role: Account["role"],
  data: OfficeData | undefined
): readonly string[] {
  if (data === undefined) return []
  const out: string[] = []
  const floors = new Set([...data.devices.values()].map((d) => d.floorId))
  if (role === "admin" || role === "operator")
    for (const f of floors) out.push(topics.floorStates(f))
  else
    for (const d of data.devices.values())
      out.push(topics.state(d.floorId, d.id))
  for (const r of data.rooms.keys()) out.push(topics.occupancy(r))
  for (const r of data.rooms.keys()) out.push(topics.reservation(r))
  return out
}

/**
 * 새 토큰 — 같은 데모 계정으로 /api/login을 다시 불러 세션에 넣는다(사람이 정할 것 8번).
 * 실시간 연결이 다시 붙을 때와 W-3 REST가 401을 받았을 때(15분 토큰 만료 — W3-51 점검 9)가 함께 쓴다
 */
export async function renewToken(
  api: ReturnType<typeof createApiClient>,
  sessions: SessionStore
): Promise<string> {
  const session = sessions.get()
  if (session === undefined) throw new Error("no session")
  const r = await api.login(session.account.userId)
  sessions.renew({
    token: r.token,
    expiresAt: r.expiresAt,
    generation: r.generation,
    account: {
      userId: r.account.userId,
      role: r.account.role,
      label: r.account.label,
      name: r.account.name,
      zoneIds: r.account.zoneIds,
    },
  })
  return r.token
}

const isStateUrl = (url: string) => /\/api\/state(?:\?|$)/.test(url)

export class Live {
  private readonly opts: LiveOptions
  private client: RealtimeClient
  /** 받은 대로 고친 상태 */
  private state: LiveState
  /** 화면이 읽는 상태 — 그림 때 한 번 state를 옮긴다 */
  private published: LiveState
  /** 그림 차례에 한 번 · 몰리면 최소 간격에 한 번 알린다(realtime paint.ts — 검증기록 13 §11-4) */
  private readonly schedule = createPaintScheduler(
    () => {
      this.published = this.state
      perfHook()?.published(this.published)
      for (const l of [...this.listeners]) l()
    },
    PAINT_MIN_GAP_MS,
    globalPaintEnv()
  )
  private readonly appliedAt = new Map<string, number>()
  private readonly listeners = new Set<() => void>()
  private unsubscribe: (() => void) | undefined
  private firstToken = true
  private authRetries = 0
  private lastServerGeneration: string | undefined
  private pendingPermission = false

  constructor(opts: LiveOptions) {
    this.opts = opts
    this.client = this.makeClient()
    this.state = {
      snap: this.client.getSnapshot(),
      receivedAt: performance.now(),
      stateFailed: false,
      signIn: undefined,
      permissionChanged: false,
      generationChanged: false,
      appliedAt: new Map(),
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

  /**
   * 제어 명령 — 목표 상태를 말한다(뒤집는 명령 없음 · core Target). 서버 모드는 맞춤이 끝난 때만 발행하고,
   * 로컬 시뮬레이션이면 브라우저 안에서만 계산한다(realtime sendCommand — 판정 표 08 W2-34 · W2-35)
   */
  sendCommand(deviceId: string, target: Target): SendResult {
    const r = this.client.sendCommand(deviceId, target)
    // 누른 뒤 다음 그림 안에 「보냄」(W2-3) — 몰림 간격을 건너뜀
    this.schedule(true)
    return r
  }

  /** 명령의 「다시 시도」 — 같은 기기 · 같은 목표의 새 명령(새 명령 ID — D-010 8번 · W2-36) */
  retryCommand(commandId: string): SendResult {
    const r = this.client.retryCommand(commandId)
    this.schedule(true)
    return r
  }

  /** 「다시 시도」 — 새 클라이언트로 처음부터(W1-32) */
  retry(): void {
    this.stop()
    this.firstToken = false
    this.authRetries = 0
    this.client = this.makeClient()
    this.set({
      snap: this.client.getSnapshot(),
      stateFailed: false,
      signIn: undefined,
    })
    this.start()
  }

  private set(patch: Partial<LiveState>): void {
    const now = performance.now()
    const data = patch.snap?.data
    if (data !== undefined && data !== this.state.snap.data) {
      perfHook()?.applied()
      const before = this.state.snap.data
      if (before === undefined || before.generation !== data.generation)
        this.appliedAt.clear()
      for (const [id, d] of data.devices) {
        const seq = d.state?.appliedSeq
        if (
          seq !== undefined &&
          seq !== before?.devices.get(id)?.state?.appliedSeq
        )
          this.appliedAt.set(id, now)
      }
    }
    this.state = {
      ...this.state,
      ...patch,
      receivedAt: now,
      appliedAt: new Map(this.appliedAt),
    }
    this.schedule()
  }

  private account(): Account | undefined {
    return this.opts.sessions.get()?.account
  }

  private makeClient(): RealtimeClient {
    const baseFetch = this.opts.fetch ?? globalThis.fetch.bind(globalThis)
    const api = createApiClient({ baseUrl: this.opts.httpUrl })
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
    return createBrowserRealtime({
      wsUrl: this.opts.wsUrl,
      httpUrl: this.opts.httpUrl,
      credentials: () => this.credentials(api),
      // 역할은 부를 때마다 세션에서 — 권한이 바뀌어 다시 로그인하면 새 역할의 구독으로(W1-26)
      topics: (data) => topicsFor(this.account()?.role ?? "user", data),
      local: createLocalSimulator(),
      fetch: watched,
      // 성능 기록(판정 표 17 PF-18) — 받은 때는 묶어 적용하기 전(측정 때만 손잡이가 있음)
      onLiveEvent: () => perfHook()?.received(),
      // 본 측정 「전」 판만 묶음 처리를 끈다(D-072 — 평소에는 늘 묶음)
      liveBatch: perfVariant() !== "before",
    })
  }

  private async credentials(
    api: ReturnType<typeof createApiClient>
  ): Promise<{ token: string }> {
    const session = this.opts.sessions.get()
    if (session === undefined) throw new Error("no session")
    if (this.firstToken) {
      this.firstToken = false
      return { token: session.token }
    }
    try {
      return { token: await renewToken(api, this.opts.sessions) }
    } catch (e) {
      if (
        isApiError(e) &&
        (e.failure.kind === "auth" ||
          (e.failure.kind === "problem" && e.failure.status === 404))
      ) {
        const signIn: SignIn = {
          status: "status" in e.failure ? e.failure.status : undefined,
          code: e.code,
        }
        queueMicrotask(() => {
          this.client.stop()
          this.set({ signIn })
        })
      }
      throw e
    }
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
    let { permissionChanged, generationChanged } = this.state
    const close = snap.connection.lastClose
    if (
      close?.kind === "serverDisconnect" &&
      close.reasonCode === ADMIN_DISCONNECT
    )
      this.pendingPermission = true
    if (snap.phase === "live" && snap.mode.kind === "server") {
      this.authRetries = 0
      if (this.pendingPermission) {
        this.pendingPermission = false
        permissionChanged = true
      }
      const g = snap.generation
      if (g !== undefined && g !== this.lastServerGeneration) {
        if (this.lastServerGeneration !== undefined) generationChanged = true
        this.lastServerGeneration = g
        this.opts.sessions.rememberGeneration(g)
      }
    }
    // 인증 거절(옛 토큰 · 세대가 바뀐 토큰) — 한 번은 새 토큰으로 다시 붙고, 또 나면 인증 거절 화면
    if (snap.phase === "error" && this.state.snap.phase !== "error") {
      if (snap.error?.code === "auth" && this.authRetries === 0) {
        this.authRetries += 1
        this.firstToken = false
        queueMicrotask(() => this.client.reconnect())
      } else {
        this.set({
          snap,
          signIn: { status: snap.error?.status ?? snap.error?.reasonCode },
          permissionChanged,
          generationChanged,
        })
        return
      }
    }
    this.set({ snap, permissionChanged, generationChanged })
  }
}
