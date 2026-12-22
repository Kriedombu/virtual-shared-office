// 데모 로그인 세션 — 토큰은 메모리만(정할 것 11 · MB-20: 앱을 닫으면 다시 로그인 · 데모 계정이라 비밀 저장소를 더하지 않음)
// 토큰 값을 로그 · 화면에 내지 않는다. 15분 만료 · 세대가 바뀌면 로그인 화면으로(MB-21 — 로컬로 넘어가지 않음)
import type { Role } from "@vso/core"

export type Account = {
  readonly userId: string
  readonly role: Exclude<Role, "kiosk">
  readonly label: string
  readonly name: string
}

export type Session = {
  readonly token: string
  readonly generation: string
  readonly account: Account
}

/** 로그인 화면으로 돌아온 까닭 */
export type SignOutReason = "user" | "expired" | "restarted"

export type SessionState =
  | { readonly kind: "out"; readonly reason: SignOutReason | null }
  | { readonly kind: "in"; readonly session: Session }

export type SessionStore = {
  get(): SessionState
  subscribe(listener: () => void): () => void
  signIn(session: Session): void
  signOut(reason: SignOutReason): void
}

/**
 * 세션 저장소. `beforeSignOut`은 로그아웃 · 만료 · 세대 바뀜이 일어나는 그 길에서 동기로 — 듣는 쪽(React)이 로그인 화면을 그리기 전에 돈다.
 * 앞 계정의 조회 캐시는 여기서 비운다(D-068 — 로그인 화면이 붙은 뒤 effect에서 비우면 막 시작한 데모 계정 질의까지 지워 Skeleton에서 멈춤)
 */
export function createSessionStore(
  options: { readonly beforeSignOut?: () => void } = {}
): SessionStore {
  let state: SessionState = { kind: "out", reason: null }
  const listeners = new Set<() => void>()
  const set = (s: SessionState) => {
    state = s
    for (const l of [...listeners]) l()
  }
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    signIn: (session) => set({ kind: "in", session }),
    signOut(reason) {
      if (state.kind !== "in") return
      options.beforeSignOut?.()
      set({ kind: "out", reason })
    },
  }
}
