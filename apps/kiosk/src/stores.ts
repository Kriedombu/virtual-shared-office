// 화면이 앱 저장소를 읽는 훅 — 실시간 상태와 단말 상태는 Zustand 저장소(D-119 · 플랜 원칙 1 「공고 스택을 그대로」)
// realtime 클라이언트는 React · Zustand를 모른다(D-004) — Live가 그림 차례에 한 번 setState로 스냅숏을 옮기고(검증기록 07 §1 묶음 그대로),
// 화면은 이 훅으로만 읽는다. useSyncExternalStore로 저장소를 바로 붙이지 않는다(린트 — eslint 「no-restricted-syntax」)
import { useStore } from "zustand"
import type { Live, LiveState } from "./live.ts"
import type { TerminalState, TerminalStore } from "./terminal.ts"

export function useLiveState(live: Live): LiveState {
  return useStore(live.store)
}

export function useTerminalState(terminals: TerminalStore): TerminalState {
  return useStore(terminals.stateStore)
}
