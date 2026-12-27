// 데모 로그인 세션 — 토큰(15분 · 서버 세대에 묶임)을 sessionStorage에 둔다(판정 표 07 「사람이 정할 것」 7번 · D-026 「권고대로」)
// - 새로고침에도 W-1을 지킨다(점검 2) · 탭을 닫으면 사라진다
// - 로그아웃은 같은 출처의 다른 탭에 BroadcastChannel로 알려 모든 탭이 S-1로 간다 [추가]
// - 마지막으로 본 서버 세대를 따로 둔다 — 로그인 뒤 세대가 다르면 「서버가 방금 다시 떠…」(사람이 정할 것 9번)
import { createStore, type StoreApi } from "zustand/vanilla"
import type { Role } from "@vso/core"

export type SessionAccount = {
  readonly userId: string
  readonly role: Exclude<Role, "kiosk">
  readonly label: string
  readonly name: string
  /** 운영자가 맡은 구역(이상 확인 단추 — core canAckAnomaly · W1-58). 옛 세션에는 없을 수 있다 */
  readonly zoneIds?: readonly string[]
}

export type Session = {
  readonly token: string
  readonly expiresAt: string
  readonly generation: string
  readonly account: SessionAccount
  /** 로그인할 때 앞서 본 세대와 달랐음(S-1 성공 + 경고 — W1-7) */
  readonly restarted: boolean
}

const SESSION_KEY = "vso-web-session"
const GENERATION_KEY = "vso-web-generation"
const CHANNEL = "vso-web-session"

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">

const ROLES: readonly string[] = ["admin", "operator", "user"]

function parse(raw: string | null): Session | undefined {
  if (raw === null) return undefined
  try {
    const s = JSON.parse(raw) as Partial<Session> | null
    const a = s?.account
    if (
      typeof s?.token !== "string" ||
      typeof s.expiresAt !== "string" ||
      typeof s.generation !== "string" ||
      typeof a?.userId !== "string" ||
      !ROLES.includes(a.role ?? "") ||
      typeof a.label !== "string" ||
      typeof a.name !== "string"
    )
      return undefined
    return { ...(s as Session), restarted: s.restarted === true }
  } catch {
    return undefined
  }
}

/** 세션 저장소의 상태 — Zustand 저장소(D-119) */
export type SessionState = { readonly session: Session | undefined }

export type SessionStore = {
  /** 화면이 훅으로 읽는 Zustand 저장소 */
  readonly store: StoreApi<SessionState>
  get(): Session | undefined
  subscribe(listener: () => void): () => void
  /** 로그인 결과를 둔다 — 앞서 본 세대와 다르면 restarted */
  signIn(input: Omit<Session, "restarted">): Session
  /** 다시 받은 토큰(만료 · 세대 바뀜 · 권한 바뀜 — 같은 데모 계정으로 다시 로그인) */
  renew(input: Omit<Session, "restarted">): void
  /** 지금 화면이 맞춘 서버 세대 */
  rememberGeneration(generation: string): void
  /** 이 탭에서 로그아웃 — 다른 탭에도 알린다 */
  signOut(): void
  close(): void
}

type ChannelLike = {
  postMessage(m: unknown): void
  onmessage: ((e: { data: unknown }) => void) | null
  close(): void
}

export function createSessionStore(
  storage: Store,
  channel?: ChannelLike
): SessionStore {
  const store = createStore<SessionState>()(() => ({
    session: parse(storage.getItem(SESSION_KEY)),
  }))
  const current = () => store.getState().session
  const write = (s: Session | undefined) => {
    try {
      if (s === undefined) storage.removeItem(SESSION_KEY)
      else storage.setItem(SESSION_KEY, JSON.stringify(s))
    } catch {
      // 저장이 막힘 — 메모리 값만
    }
    store.setState({ session: s }, true)
  }
  if (channel)
    channel.onmessage = (e) => {
      if (e.data === "signOut" && current() !== undefined) write(undefined)
    }
  return {
    store,
    get: current,
    subscribe: (listener) => store.subscribe(() => listener()),
    signIn(input) {
      const before = storage.getItem(GENERATION_KEY)
      const s: Session = {
        ...input,
        restarted: before !== null && before !== input.generation,
      }
      storage.setItem(GENERATION_KEY, input.generation)
      write(s)
      return s
    },
    renew(input) {
      const now = current()
      if (now === undefined) return
      write({ ...input, restarted: now.restarted })
    },
    rememberGeneration(generation) {
      try {
        storage.setItem(GENERATION_KEY, generation)
      } catch {
        // 저장이 막힘
      }
    },
    signOut() {
      write(undefined)
      channel?.postMessage("signOut")
    },
    close() {
      channel?.close()
    },
  }
}

/** 브라우저 — sessionStorage + BroadcastChannel(없으면 이 탭만) */
export function browserSessionStore(): SessionStore {
  const C = (
    globalThis as { BroadcastChannel?: new (name: string) => ChannelLike }
  ).BroadcastChannel
  return createSessionStore(sessionStorage, C ? new C(CHANNEL) : undefined)
}
