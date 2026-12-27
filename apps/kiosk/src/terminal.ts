// 단말 자격 — 받기(등록 코드 · 체험 단말) · 새로고침에서 잇기 · 갱신 · 거절(판정 표 11 KI-10-KI-31 · D-010 5번)
// - 단말 토큰 · 단말 정보는 메모리에만. 갱신 자격은 sessionStorage(REFRESH_KEY)에 글 하나 — 탭을 닫으면 사라진다(KI-23 · KI-25)
//   Electron(apps/desktop) 안이면 preload의 vsoDesktop으로 운영체제 보안 저장소에(D-010 5번 · 판정 표 12 DT-30 · DT-31) — 고르는 곳은 credentialStore() 하나
// - 체험 단말은 갱신 자격이 없다 — 갱신 = /api/terminal/trial을 같은 꼴로 다시 부름(사람이 정할 것 4번 권고)
// - 갱신은 한 번에 하나(실시간 연결 · REST 401 · 만료 2분 전이 함께 기다림)
// - 거절: 갱신 401이면 시드 단말은 「다시 등록」 글 · 그 밖은 「단말 등록이 없습니다」(사람이 정할 것 3번) · 폐기(DISCONNECT 0x98)는 폐기 글 — 모두 갱신 자격을 지운다
import { createStore, type StoreApi } from "zustand/vanilla"
import {
  isApiError,
  wakeDelay,
  wakeRetry,
  type ApiClient,
  type Terminal,
} from "@vso/api"
import { REFRESH_KEY } from "./config.ts"
import { requestGuide } from "./guide-request.ts"
import { TOKEN_TTL_MS } from "./values.ts"

/** K-1에 보일 거절 · 실패 */
export type Rejection =
  | "notRegistered"
  | "revoked"
  | "seedReset"
  | "badCode"
  | "unreachable"
  | "failed"

export type TerminalKind = Terminal["kind"]

export type Session = {
  readonly token: string
  /** 만료(서버 시각 ms) */
  readonly expiresAt: number
  readonly generation: string
  readonly terminal: Terminal
  /** 받은 때의 서버 시각(만료 − 15분) · 그때의 브라우저 시각 — 서버 시각 어림(live.ts) */
  readonly issuedAt: number
  readonly receivedWall: number
}

export type TerminalState =
  | {
      readonly kind: "none"
      readonly rejection?: Rejection
      /** 무엇을 하는 중인가 — 단추 안 처리 중(KI-33) */
      readonly busy?: "door" | "floor" | "code" | "restore"
      /** 체험 시작이 연결 안 됨 · 시간 초과로 실패해 무료 서버가 깨어나기를 기다려 다시 묻는 중(R-5 · D-123) */
      readonly waking?: boolean
    }
  | {
      readonly kind: "ready"
      readonly session: Session
      /** 방금 체험 단말로 시작함 — K-2 「성공 + 경고」(KI-28) */
      readonly trialStarted: boolean
    }

/** 갱신 자격을 두는 곳 하나 — 꺼내기 · 두기 · 지우기(실패해도 던지지 않음 — 못 두면 새로고침 · 다시 띄울 때 다시 등록) */
export type CredentialStore = {
  readonly read: () => Promise<string | undefined>
  readonly write: (value: string) => Promise<void>
  readonly remove: () => Promise<void>
}

/** Electron preload가 내보내는 이름 하나 · 함수 셋(apps/desktop src/preload.cjs — 판정 표 12 DT-17a) */
type DesktopBridge = {
  readonly saveCredential: (value: string) => Promise<boolean>
  readonly loadCredential: () => Promise<string | null>
  readonly clearCredential: () => Promise<boolean>
}

function desktopBridge(): DesktopBridge | undefined {
  const b = (globalThis as { vsoDesktop?: Partial<DesktopBridge> }).vsoDesktop
  return typeof b?.saveCredential === "function" &&
    typeof b.loadCredential === "function" &&
    typeof b.clearCredential === "function"
    ? (b as DesktopBridge)
    : undefined
}

/** Electron — 운영체제 보안 저장소(메인 프로세스의 safeStorage · D-010 5번 · 판정 표 12 DT-30). 렌더러 저장소에는 두지 않는다(DT-31) */
function desktopStore(b: DesktopBridge): CredentialStore {
  return {
    read: async () => {
      try {
        return (await b.loadCredential()) ?? undefined
      } catch {
        return undefined
      }
    },
    write: async (v) => {
      try {
        await b.saveCredential(v)
      } catch {
        // 메인이 거절 — 다시 띄우면 다시 등록
      }
    },
    remove: async () => {
      try {
        await b.clearCredential()
      } catch {
        // 메인이 거절
      }
    },
  }
}

/** 브라우저 — sessionStorage 한 칸(KI-23 · KI-25). 막힌 브라우저면 그 탭에서만 메모리(아무것도 두지 않음) */
function sessionStore(): CredentialStore {
  const s = (() => {
    try {
      return sessionStorage
    } catch {
      return undefined
    }
  })()
  return {
    read: async () => {
      try {
        return s?.getItem(REFRESH_KEY) ?? undefined
      } catch {
        return undefined
      }
    },
    write: async (v) => {
      try {
        s?.setItem(REFRESH_KEY, v)
      } catch {
        // 저장이 막힌 브라우저 — 새로고침하면 다시 등록
      }
    },
    remove: async () => {
      try {
        s?.removeItem(REFRESH_KEY)
      } catch {
        // 저장이 막힌 브라우저
      }
    },
  }
}

/** 갱신 자격을 Electron 보안 저장소에 두는가 — K-1 안내 글을 고른다(탭 안내는 Electron 안에서 사실이 아님) */
export function storesInDesktop(): boolean {
  return desktopBridge() !== undefined
}

/** 갱신 자격을 둘 곳을 고르는 한 곳 — Electron preload가 있으면 운영체제 보안 저장소 · 없으면 sessionStorage(D-010 5번 · 판정 표 12 정할 것 5번 아래) */
export function credentialStore(): CredentialStore {
  const b = desktopBridge()
  return b === undefined ? sessionStore() : desktopStore(b)
}

type Issued = {
  readonly token: string
  readonly expiresAt: string
  readonly generation: string
  readonly terminal: Terminal
}

const isAuth = (e: unknown) => isApiError(e) && e.failure.kind === "auth"
const isUnreachable = (e: unknown) =>
  isApiError(e) &&
  (e.failure.kind === "network" ||
    e.failure.kind === "timeout" ||
    (e.failure.kind === "problem" && e.failure.status >= 500) ||
    (e.failure.kind === "unexpected" && e.failure.status >= 500))

export class TerminalStore {
  private readonly api: ApiClient
  private readonly store: CredentialStore
  private readonly now: () => number
  /** 다음 시도까지 기다림(체험 시작의 깨우는 동안 다시 — 시험이 바꿈) */
  private readonly sleep: (ms: number) => Promise<void>
  /** 단말 상태 — Zustand 저장소(D-119) */
  readonly stateStore: StoreApi<TerminalState> = createStore<TerminalState>()(
    () => ({
      kind: "none",
    })
  )
  private get state(): TerminalState {
    return this.stateStore.getState()
  }
  private renewal: Promise<Session> | undefined
  /** 하는 일의 차례 — 늦게 온 앞 응답(폐기 뒤 갱신 응답 등)을 버린다 */
  private epoch = 0

  constructor(opts: {
    readonly api: ApiClient
    /** 갱신 자격을 둘 곳 — 없으면 credentialStore()가 고른다 */
    readonly store?: CredentialStore
    readonly now?: () => number
    readonly sleep?: (ms: number) => Promise<void>
  }) {
    this.api = opts.api
    this.store = opts.store ?? credentialStore()
    this.now = opts.now ?? Date.now
    this.sleep =
      opts.sleep ?? ((ms) => new Promise((done) => setTimeout(done, ms)))
  }

  get = (): TerminalState => this.stateStore.getState()

  subscribe = (fn: () => void): (() => void) => {
    return this.stateStore.subscribe(() => fn())
  }

  /** 지금 단말 토큰(없으면 undefined) — REST Bearer · MQTT password */
  token = (): string | undefined =>
    this.state.kind === "ready" ? this.state.session.token : undefined

  /** 새로고침 · 다시 띄움 — 저장된 갱신 자격으로 새 토큰(KI-36 2 · 판정 표 12 DT-30a). 없으면 아무것도 하지 않음 */
  async restore(): Promise<void> {
    const epoch = ++this.epoch
    const credential = await this.store.read()
    if (credential === undefined || epoch !== this.epoch) return
    this.set({ kind: "none", busy: "restore" })
    try {
      const r = await this.api.refreshTerminal(credential)
      if (epoch !== this.epoch) return
      this.ready(r, false)
    } catch (e) {
      if (epoch !== this.epoch) return
      if (isAuth(e)) this.reject("notRegistered")
      else
        this.set({
          kind: "none",
          rejection: isUnreachable(e) ? "unreachable" : "failed",
        })
    }
  }

  /** 등록 코드 → 단말 토큰 + 갱신 자격(KI-10 · KI-11) */
  async register(code: string): Promise<void> {
    if (this.busy()) return
    const epoch = ++this.epoch
    this.set({ kind: "none", busy: "code" })
    try {
      const r = await this.api.registerTerminal(code)
      if (epoch !== this.epoch) return
      await this.store.write(r.refreshCredential)
      if (epoch !== this.epoch) return
      // 등록하고 들어간 첫 화면 — 데모 안내를 한 번 저절로(D-093)
      requestGuide()
      this.ready(r, false)
    } catch (e) {
      if (epoch !== this.epoch) return
      this.set({
        kind: "none",
        rejection: isAuth(e)
          ? "badCode"
          : isUnreachable(e)
            ? "unreachable"
            : "failed",
      })
    }
  }

  /**
   * 체험 단말 — 비밀 없이 그 꼴의 시드 체험 단말 15분 토큰만(KI-28) · 두 번 눌러도 요청 하나(KI-36 6).
   * 연결 안 됨 · 시간 초과면 무료 서버가 깨어나기를 기다려 저절로 다시(@vso/api wake.ts — 약 1분까지 · R-5 · D-123). 그동안 단추는 처리 중 그대로 · 「서버를 깨우는 중」
   */
  async startTrial(kind: TerminalKind): Promise<void> {
    if (this.busy()) return
    const epoch = ++this.epoch
    this.set({ kind: "none", busy: kind })
    for (let failures = 0; ; failures += 1) {
      let r: Issued
      try {
        r = await this.api.startTrialTerminal(kind)
      } catch (e) {
        if (epoch !== this.epoch) return
        if (wakeRetry(failures, e)) {
          this.set({ kind: "none", busy: kind, waking: true })
          await this.sleep(wakeDelay(failures, e))
          if (epoch !== this.epoch) return
          continue
        }
        this.set({
          kind: "none",
          rejection: isUnreachable(e) ? "unreachable" : "failed",
        })
        return
      }
      if (epoch !== this.epoch) return
      await this.store.remove()
      if (epoch !== this.epoch) return
      // 체험 단말로 들어간 첫 화면 — 데모 안내를 한 번 저절로(D-093)
      requestGuide()
      this.ready(r, true)
      return
    }
  }

  /**
   * 새 토큰 — 한 번에 하나. 등록 단말은 갱신 자격으로 · 체험 단말은 같은 꼴 체험 토큰을 다시.
   * 401이면 거절(시드 단말 · 그 밖)로 바꾸고 던진다 · 연결 장애는 상태를 그대로 두고 던진다(다시 붙기 간격으로 다시 — KI-13)
   */
  renew(): Promise<Session> {
    if (this.renewal !== undefined) return this.renewal
    const p = this.renewOnce().finally(() => {
      this.renewal = undefined
    })
    this.renewal = p
    return p
  }

  private async renewOnce(): Promise<Session> {
    const s = this.state
    if (s.kind !== "ready") throw new Error("no terminal")
    const epoch = this.epoch
    const t = s.session.terminal
    try {
      const r = t.trial
        ? await this.api.startTrialTerminal(t.kind)
        : await this.api.refreshTerminal((await this.store.read()) ?? "")
      if (epoch !== this.epoch || this.state.kind !== "ready")
        throw new Error("superseded")
      const session = this.sessionOf(r)
      this.set({ kind: "ready", session, trialStarted: false })
      return session
    } catch (e) {
      if (isAuth(e) && epoch === this.epoch)
        this.reject(t.seed && !t.trial ? "seedReset" : "notRegistered")
      throw e
    }
  }

  /** 거절 — K-1로 · 갱신 자격 지움(KI-14 · KI-17 · KI-18 · KI-7) */
  reject(rejection: Rejection): void {
    this.epoch += 1
    void this.store.remove()
    this.set({ kind: "none", rejection })
  }

  /** K-2 「체험 단말로 시작했습니다」를 내린다(손대지 않은 60초 — 처음 화면) */
  settle(): void {
    if (this.state.kind === "ready" && this.state.trialStarted)
      this.set({ ...this.state, trialStarted: false })
  }

  private busy(): boolean {
    return this.state.kind === "none" && this.state.busy !== undefined
  }

  private ready(r: Issued, trialStarted: boolean): void {
    this.set({ kind: "ready", session: this.sessionOf(r), trialStarted })
  }

  private sessionOf(r: Issued): Session {
    const expiresAt = Date.parse(r.expiresAt)
    return {
      token: r.token,
      expiresAt,
      generation: r.generation,
      terminal: r.terminal,
      issuedAt: expiresAt - TOKEN_TTL_MS,
      receivedWall: this.now(),
    }
  }

  private set(next: TerminalState): void {
    this.stateStore.setState(next, true)
  }
}
