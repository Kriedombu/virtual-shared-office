// 연결 끊김 판정 — 화면이 「서버와 연결이 끊겼습니다」(W1-36)를 보일 때(판정 표 07 W1-36 · 화면 정리 2-0-1 연결 끊김)
// 끊긴 뒤 다시 붙어 보는 동안(phase connecting)도 끊김이다 — 아직 이어지지 않았다. 「다시 맞추는 중」(W1-38)은 이어진 뒤
// (subscribing · awaitingGeneration · fetching · verifying)부터. 처음 붙을 때(받은 데이터 없음)는 로딩 화면이 맡는다
// 고치기 전: waiting만 끊김으로 봐서 다시 붙어 보는 짧은 동안(약 80ms) 「서버 연결」 · 「다시 맞추는 중」으로 깜박였다(검증기록 9)
import type { RealtimeSnapshot } from "../types.ts"

export function isDisconnected(
  snap: Pick<RealtimeSnapshot, "mode" | "phase" | "data">
): boolean {
  if (snap.mode.kind !== "server") return false
  if (snap.phase === "waiting") return true
  return snap.phase === "connecting" && snap.data !== undefined
}
