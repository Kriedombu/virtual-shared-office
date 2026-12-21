// 명령 실패 → 화면 글(A-3 단말 · A-4 · A-5 자동화 규칙이 함께 씀)
// 결과를 모르는 실패(끊김 · 시간 초과 · 5xx)만 같은 키로 「다시 시도」할 수 있다 — 4xx는 같은 요청을 다시 보내도 같은 거절
import { isApiError, type ApiError } from "@vso/api"
import { messages } from "./messages.ts"

export const retryable = (e: unknown): boolean =>
  !isApiError(e) ||
  e.failure.kind === "network" ||
  e.failure.kind === "timeout" ||
  (e.failure.kind === "problem" && e.failure.status >= 500)

/** 명령 실패 → 거절 글(서버 problem detail이 있으면 그대로 — 체험 단말 DEMO_LOCKED 등) */
export function commandError(
  e: ApiError | null,
  title: string,
  serverFailed: string
): { readonly title: string; readonly detail: string } | null {
  if (e === null) return null
  const f = e.failure
  if (f.kind === "network") return { title, detail: messages.errors.network }
  if (f.kind === "timeout") return { title, detail: messages.errors.timeout }
  const detail = "problem" in f ? f.problem?.detail : undefined
  if (f.kind === "forbidden")
    return { title, detail: detail ?? messages.errors.forbidden }
  if (f.kind === "problem" && f.status >= 500)
    return { title, detail: detail ?? serverFailed }
  return { title, detail: detail ?? messages.errors.unexpected }
}

/** 서버 거절 코드(problem+json `code`) — 없으면 undefined */
export function problemCode(e: unknown): string | undefined {
  if (!isApiError(e)) return undefined
  const f = e.failure
  return "problem" in f ? f.problem?.code : undefined
}

/** 서버 칸 오류(400 `errors[]`) — 칸 이름 → 문장 */
export function fieldErrors(e: unknown): Readonly<Record<string, string>> {
  if (!isApiError(e)) return {}
  const f = e.failure
  const out: Record<string, string> = {}
  if (f.kind === "problem")
    for (const fe of f.problem.errors ?? []) out[fe.field] = fe.message
  return out
}
