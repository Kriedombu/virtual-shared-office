// 데모 로그인 세션 — web `session.ts` 꼴을 본뜸(판정 표 07 「사람이 정할 것」 7 · 9번 → D-026 · 판정 표 10 머리 「admin에도 그대로」)
// - 토큰(15분 · 서버 세대에 묶임)을 sessionStorage에 둔다 — 새로고침에도 화면을 지킨다(AD-5 점검 2) · 탭을 닫으면 사라진다
// - 로그아웃은 같은 출처의 다른 탭에 BroadcastChannel로 알려 모든 탭이 S-1로 간다(AD-5)
// - 마지막으로 본 서버 세대를 따로 둔다 — 로그인 뒤 세대가 다르면 「서버가 방금 다시 떠…」(AD-4)
// - 거절(AD-3): 저장소에 관리자 · 운영자가 아닌 토큰(다른 앱에서 받은 일반 사용자 세션 · 단말 세션 `terminal`)이 있으면 세션으로 받지 않고 「거절」로 둔다 —
//   화면 A-1 - A-3 어느 것도 그리지 않는다. 역할은 저장된 계정 · 단말 칸에서 읽는다(토큰 안을 풀지 않음 — 토큰은 계약상 불투명한 값).
//   저장 값의 역할을 고쳐 「관리자」로 보여도 서버가 REST · MQTT에서 따로 거절한다(AD-57 — 화면 막음은 권한이 아님)
import { createStore, type StoreApi } from "zustand/vanilla"
import type { Role } from "@vso/core"

/** 관리자 웹을 쓸 수 있는 역할 */
export type AdminRole = Extract<Role, "admin" | "operator">

export type SessionAccount = {
  readonly userId: string
  readonly role: AdminRole
  readonly label: string
  readonly name: string
  /** 운영자가 맡은 구역 */
  readonly zoneIds?: readonly string[]
}

export type Session = {
  readonly token: string
  readonly expiresAt: string
  readonly generation: string
  readonly account: SessionAccount
  /** 로그인할 때 앞서 본 세대와 달랐음(S-1 성공 + 경고 — AD-4) */
  readonly restarted: boolean
}

export const SESSION_KEY = "vso-admin-session"
const GENERATION_KEY = "vso-admin-generation"
const CHANNEL = "vso-admin-session"

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">

const ADMIN_ROLES: readonly string[] = ["admin", "operator"]
const OTHER_ROLES: readonly string[] = ["user", "kiosk"]

export type Parsed =
  | { readonly kind: "none" }
  | { readonly kind: "session"; readonly session: Session }
  | { readonly kind: "rejected" }

const NONE: Parsed = { kind: "none" }

export function parseStored(raw: string | null): Parsed {
  if (raw === null) return NONE
  try {
    const s = JSON.parse(raw) as
      | (Partial<Session> & {
          readonly account?: Partial<SessionAccount> & { role?: string }
          readonly terminal?: unknown
        })
      | null
    if (typeof s?.token !== "string" || s.token === "") return NONE
    // 단말 세션(키오스크 — 계약 TerminalSession: token · terminal) · 다른 역할의 사람 세션은 거절
    if (typeof s.terminal === "object" && s.terminal !== null)
      return { kind: "rejected" }
    const a = s.account
    if (OTHER_ROLES.includes(a?.role ?? "")) return { kind: "rejected" }
    if (
      typeof s.expiresAt !== "string" ||
      typeof s.generation !== "string" ||
      typeof a?.userId !== "string" ||
      !ADMIN_ROLES.includes(a.role ?? "") ||
      typeof a.label !== "string" ||
      typeof a.name !== "string"
    )
      return NONE
    return {
      kind: "session",
      session: { ...(s as Session), restarted: s.restarted === true },
    }
  } catch {
    return NONE
  }
}

/** 로그인 · 새 토큰의 결과(서버가 준 역할 그대로 — 관리자 · 운영자가 아니면 거절로 둔다) */
export type SessionInput = Omit<Session, "restarted" | "account"> & {
  readonly account: Omit<SessionAccount, "role"> & { readonly role: Role }
}

const isAdminRole = (r: Role): r is AdminRole => ADMIN_ROLES.includes(r)

/** 세션 저장소의 상태 — Zustand 저장소(D-119) */
export type SessionState = { readonly parsed: Parsed }

export type SessionStore = {
  /** 화면이 훅으로 읽는 Zustand 저장소 */
  readonly store: StoreApi<SessionState>
  get(): Session | undefined
  /** 저장소에 관리자 웹을 쓸 수 없는 역할의 토큰이 있다(AD-3) */
  rejected(): boolean
  subscribe(listener: () => void): () => void
  /** 로그인 결과를 둔다 — 앞서 본 세대와 다르면 restarted */
  signIn(input: SessionInput): Session | undefined
  /** 다시 받은 토큰(만료 · 세대 바뀜 · 권한 바뀜 — 같은 데모 계정으로 다시 로그인). 역할이 관리자 · 운영자가 아니게 바뀌었으면 거절(AD-3) */
  renew(input: SessionInput): void
  /** 지금 화면이 맞춘 서버 세대 */
  rememberGeneration(generation: string): void
  /** 이 탭에서 로그아웃(거절된 토큰도 지움) — 다른 탭에도 알린다 */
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
    parsed: parseStored(storage.getItem(SESSION_KEY)),
  }))
  const parsed = () => store.getState().parsed
  const write = (s: Session | undefined) => {
    try {
      if (s === undefined) storage.removeItem(SESSION_KEY)
      else storage.setItem(SESSION_KEY, JSON.stringify(s))
    } catch {
      // 저장이 막힘 — 메모리 값만
    }
    store.setState(
      { parsed: s === undefined ? NONE : { kind: "session", session: s } },
      true
    )
  }
  /** 관리자 웹을 쓸 수 없는 역할 — 그 값을 그대로 적어 두어 새로고침해도 거절로 읽힌다(parseStored) */
  const reject = (input: SessionInput) => {
    try {
      storage.setItem(SESSION_KEY, JSON.stringify(input))
    } catch {
      // 저장이 막힘 — 메모리 값만
    }
    store.setState({ parsed: { kind: "rejected" } }, true)
  }
  /** 서버가 준 역할이 관리자 · 운영자면 세션 꼴로 */
  const accept = (
    input: SessionInput,
    restarted: boolean
  ): Session | undefined => {
    const { role } = input.account
    if (!isAdminRole(role)) return undefined
    return { ...input, account: { ...input.account, role }, restarted }
  }
  if (channel)
    channel.onmessage = (e) => {
      if (e.data === "signOut" && parsed().kind !== "none") write(undefined)
    }
  return {
    store,
    get: () => {
      const p = parsed()
      return p.kind === "session" ? p.session : undefined
    },
    rejected: () => parsed().kind === "rejected",
    subscribe: (listener) => store.subscribe(() => listener()),
    signIn(input) {
      const before = storage.getItem(GENERATION_KEY)
      const s = accept(input, before !== null && before !== input.generation)
      if (s === undefined) {
        reject(input)
        return undefined
      }
      storage.setItem(GENERATION_KEY, input.generation)
      write(s)
      return s
    },
    renew(input) {
      const p = parsed()
      if (p.kind !== "session") return
      const s = accept(input, p.session.restarted)
      if (s === undefined) reject(input)
      else write(s)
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
