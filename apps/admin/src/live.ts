// 실시간 연결 — 세션 하나에 realtime 클라이언트 하나(화면을 옮겨도 다시 붙지 않는다). web `live.ts` 꼴을 본뜸(앱끼리 가져다 쓰지 않음 — 레포 CLAUDE.md)
// realtime이 하지 않고 앱이 정하는 것(판정 표 10 머리 — 07 「사람이 정할 것」 7-11을 admin에도 그대로):
// - 새 토큰을 받는 법: 붙을 때마다 같은 데모 계정으로 /api/login을 다시 불러 받는다(처음 한 번만 로그인 때 토큰 — AD-58 · AD-60).
//   그것마저 401 · 그 계정이 없음(404)이면 연결을 멈추고 인증 거절 화면(AD-30) — 로컬로 넘어가지 않는다
// - 전체 상태(/api/state) 실패 — 500 · 끊김이면 연결을 멈추고 「서버 상태를 받지 못했습니다」(AD-24 — 로컬로 넘어가지 않음). 다시 시도 = 새 클라이언트
// - 권한 바뀜(서버 DISCONNECT 0x98) · 세대 바뀜(맞춘 서버 세대가 다름)을 한 번 알리는 표시(AD-29 · AD-38 · AD-50)
// - 알림은 한 그림(animation frame)에 한 번 — realtime은 기기 보고 하나마다 스냅숏을 내므로 모아 두고 그림 때 한 번 낸다(web live.ts와 같은 까닭)
//   몰리면 최소 간격(core PAINT_MIN_GAP_MS)에 한 번(realtime paint.ts · 검증기록 13 §11-4)
// 관리자 웹은 명령을 보내지 않는다(제어는 web W-2) — sendCommand를 두지 않는다
import { createStore, type StoreApi } from "zustand/vanilla"
import { createApiClient, isApiError } from "@vso/api"
import { PAINT_MIN_GAP_MS, topics } from "@vso/core"
import {
  createBrowserRealtime,
  createPaintScheduler,
  globalPaintEnv,
  type FetchLike,
  type RealtimeClient,
  type RealtimeSnapshot,
} from "@vso/realtime/browser"
import { createLocalSimulator } from "@vso/realtime/sim"
import type { SessionStore } from "./session.ts"
import type { OfficeData } from "./types.ts"

/** DISCONNECT 0x98 Administrative action — 권한 변경(simulator broker REASON.disconnectAdmin) */
const ADMIN_DISCONNECT = 0x98

export type SignIn = { readonly status?: number; readonly code?: string }

export type LiveState = {
  readonly snap: RealtimeSnapshot
  /** 마지막 스냅숏을 받은 때(performance.now) */
  readonly receivedAt: number
  /** 마지막 스냅숏을 받은 때(Date.now — 서버 시각 어림에 씀) */
  readonly receivedWall: number
  /** 전체 상태를 받지 못해 멈춤(AD-24) */
  readonly stateFailed: boolean
  /** 새 토큰을 받지 못해 멈춤(AD-30) */
  readonly signIn: SignIn | undefined
  /** 권한이 바뀌어 다시 붙었다 — 맞춘 뒤 보인다 */
  readonly permissionChanged: boolean
  /** 맞춘 서버 세대가 앞과 다르다(AD-29 · AD-38 · AD-50) */
  readonly generationChanged: boolean
}

export type LiveOptions = {
  readonly httpUrl: string
  readonly wsUrl: string
  readonly sessions: SessionStore
  readonly fetch?: typeof fetch
}

/** 관리자 · 운영자의 구독 — 층 와일드카드(core 토픽 표). 관리자 웹이 보는 것은 기기 수 · 세대뿐이라 방 재실 · 예약 토픽은 받지 않는다 */
export function topicsFor(data: OfficeData | undefined): readonly string[] {
  if (data === undefined) return []
  const floors = new Set([...data.devices.values()].map((d) => d.floorId))
  return [...floors].map((f) => topics.floorStates(f))
}

/** 세션 저장소마다 진행 중인 새 토큰 받기 — 동시에 401을 받은 곳(실시간 · 서버 상태 · 장애 기록)이 로그인 하나를 함께 기다린다 */
const renewals = new WeakMap<SessionStore, Promise<string>>()

/**
 * 새 토큰 — 같은 데모 계정으로 /api/login을 다시 불러 세션에 넣는다.
 * 실시간 연결이 다시 붙을 때와 REST가 401을 받았을 때(15분 토큰 만료 · 처음 상태로 뒤 앞 세대 토큰 — AD-16)가 함께 쓴다.
 * 다시 받은 계정이 관리자 · 운영자가 아니면(다른 관리자가 역할을 일반 사용자로 바꿈) 세션을 거절로 바꾼다(AD-3 — session.ts)
 */
export function renewToken(
  api: ReturnType<typeof createApiClient>,
  sessions: SessionStore
): Promise<string> {
  const going = renewals.get(sessions)
  if (going !== undefined) return going
  const p = loginAgain(api, sessions).finally(() => renewals.delete(sessions))
  renewals.set(sessions, p)
  return p
}

async function loginAgain(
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
      receivedWall: Date.now(),
      stateFailed: false,
      signIn: undefined,
      permissionChanged: false,
      generationChanged: false,
    }
    this.store = createStore<LiveState>()(() => this.state)
  }

  getState = (): LiveState => this.store.getState()

  subscribe = (fn: () => void): (() => void) => {
    return this.store.subscribe(() => fn())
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

  /** 「다시 시도」 — 새 클라이언트로 처음부터(AD-24) */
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
    this.state = {
      ...this.state,
      ...patch,
      receivedAt: performance.now(),
      receivedWall: Date.now(),
    }
    this.schedule()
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
      topics: (data) => topicsFor(data),
      local: createLocalSimulator(),
      fetch: watched,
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
    // 인증 거절(옛 토큰 · 세대가 바뀐 토큰 · 틀린 토큰) — 한 번은 새 토큰으로 다시 붙고, 또 나면 인증 거절 화면(AD-58 · AD-59)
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
