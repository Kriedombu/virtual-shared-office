// 화면이 앱 저장소를 읽는 훅 — 실시간 상태와 세션은 Zustand 저장소(D-119 · 플랜 원칙 1 「공고 스택을 그대로」)
// realtime 클라이언트는 React · Zustand를 모른다(D-004) — Live가 그림 차례에 한 번 setState로 스냅숏을 옮기고(검증기록 07 §1 묶음 그대로),
// 화면은 이 훅으로만 읽는다. useSyncExternalStore로 저장소를 바로 붙이지 않는다(린트 — eslint 「no-restricted-syntax」)
import { useStore } from "zustand"
import type { Live, LiveState } from "./live.ts"
import type { Session, SessionStore } from "./session.ts"

export function useLiveState(live: Live): LiveState {
  return useStore(live.store)
}

export function useSession(sessions: SessionStore): Session | undefined {
  return useStore(sessions.store, (s) =>
    s.parsed.kind === "session" ? s.parsed.session : undefined
  )
}

/** 저장소에 관리자 웹을 쓸 수 없는 역할의 토큰이 있다(AD-3) */
export function useRejected(sessions: SessionStore): boolean {
  return useStore(sessions.store, (s) => s.parsed.kind === "rejected")
}
