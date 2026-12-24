// 상태 → tone — 한 곳(ui toneMap · D-025). 색 값이 아니라 kriedombu-ui 상태 역할 이름만
import { toneMap } from "@vso/ui"

/** 단말 상태(계약 Terminal.revoked) — 등록됨 · 폐기됨 */
export type TerminalState = "registered" | "revoked"

export const terminalTone = toneMap<TerminalState>({
  registered: "success",
  revoked: "neutral",
})

export const terminalState = (t: {
  readonly revoked: boolean
}): TerminalState => (t.revoked ? "revoked" : "registered")

/** 제안 상태(계약 SuggestionStatus) + 낡은 제안(규칙이 바뀜) — 판정 표 19 */
export type SuggestionTone = "proposed" | "stale" | "applied" | "rejected"

export const suggestionTone = toneMap<SuggestionTone>({
  proposed: "info",
  stale: "warning",
  applied: "success",
  rejected: "neutral",
})

/** 제어 기록 결과(계약 ControlResult · D-083) — 반영 확인 · 진행 중 · 실패 · 시간 초과 · 거절 */
export const controlTone = toneMap<
  "accepted" | "responded" | "applied" | "failed" | "timedOut" | "rejected"
>({
  accepted: "info",
  responded: "info",
  applied: "success",
  failed: "danger",
  timedOut: "warning",
  rejected: "neutral",
})
