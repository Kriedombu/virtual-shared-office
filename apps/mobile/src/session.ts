// 데모 로그인 세션 — 토큰은 메모리만(정할 것 11 · MB-20: 앱을 닫으면 다시 로그인 · 데모 계정이라 비밀 저장소를 더하지 않음)
// 토큰 값을 로그 · 화면에 내지 않는다. 15분 만료 · 세대가 바뀌면 로그인 화면으로(MB-21 — 로컬로 넘어가지 않음)
import { createStore, type StoreApi } from "zustand/vanilla"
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
  | {
      readonly kind: "in"
      readonly session: Session
      /** 앞서 이 앱에서 본 서버 세대와 다른 세대로 들어옴 — 「서버가 재시작되어 데모가 초기화되었습니다」(MB-51) */
      readonly restarted: boolean
    }

export type SessionStore = {
  /** 화면이 훅으로 읽는 Zustand 저장소(D-119) */
  readonly store: StoreApi<SessionState>
  get(): SessionState
  subscribe(listener: () => void): () => void
  signIn(session: Session): void
  signOut(reason: SignOutReason): void
  /** 실시간 연결이 맞춘 서버 세대를 적는다 — 다음 로그인 때 견줌 */
  noteGeneration(generation: string): void
  /** 다시 들어온 뒤의 「재시작됨」 안내를 읽음 */
  ackRestarted(): void
}

/**
 * 세션 저장소. `beforeSignOut`은 로그아웃 · 만료 · 세대 바뀜이 일어나는 그 길에서 동기로 — 듣는 쪽(React)이 로그인 화면을 그리기 전에 돈다.
 * 앞 계정의 조회 캐시는 여기서 비운다(D-068 — 로그인 화면이 붙은 뒤 effect에서 비우면 막 시작한 데모 계정 질의까지 지워 Skeleton에서 멈춤)
 */
export function createSessionStore(
  options: { readonly beforeSignOut?: () => void } = {}
): SessionStore {
  const store = createStore<SessionState>()(() => ({
    kind: "out",
    reason: null,
  }))
  // 이 앱에서 마지막으로 본 서버 세대. 서버가 다시 뜨면 토큰 서명 열쇠가 바뀌어 옛 토큰이 곧바로 거절되므로(인증 거절 → 로그인 화면)
  // 앱은 새 세대를 보지 못한 채 나간다 — 그래서 「재시작됨」은 다시 들어온 때(로그인 응답의 세대) 견준다(웹 session.ts와 같은 꼴 · 검증기록 15 §7 P-8)
  let seen: string | undefined
  const set = (s: SessionState) => store.setState(s, true)
  return {
    store,
    get: () => store.getState(),
    subscribe: (listener) => store.subscribe(() => listener()),
    signIn(session) {
      const restarted = seen !== undefined && seen !== session.generation
      seen = session.generation
      set({ kind: "in", session, restarted })
    },
    noteGeneration(generation) {
      seen = generation
    },
    ackRestarted() {
      const state = store.getState()
      if (state.kind === "in" && state.restarted)
        set({ ...state, restarted: false })
    },
    signOut(reason) {
      if (store.getState().kind !== "in") return
      options.beforeSignOut?.()
      set({ kind: "out", reason })
    },
  }
}
