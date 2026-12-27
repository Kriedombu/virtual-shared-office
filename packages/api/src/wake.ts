// 무료 서버가 깨어나는 동안 저절로 다시 묻기 — 모바일 D-068에서 정한 값을 웹 · 관리자 웹 로그인 화면과 키오스크 체험 시작이 함께 쓴다(R-5 · D-123)
// 연결이 안 되거나(network) 답이 한도(10초 — client.ts)를 넘으면(timeout) 깨어나는 중으로 본다. 서버가 답한 오류(인증 · 권한 · 5xx 문제)는 깨어나는 중이 아니다
// React · TanStack Query를 모른다 — 훅(`./hooks`)과 모바일 query.ts가 retry · retryDelay로 넘기고, 키오스크는 자기 차례에서 부른다
import { isApiError } from "./client.ts"

/**
 * 다시 묻는 수 6 → 모두 시간 초과면 약 82초(10초 × 7 + 2초 × 6) · 곧바로 끊기면 약 60초(10초 × 6)
 */
export const WAKE = {
  retries: 6,
  /** 시간 초과 뒤 — 이미 10초를 기다렸다 */
  afterTimeoutMs: 2_000,
  /** 곧바로 끊긴 뒤 */
  afterNetworkMs: 10_000,
  /** 그 밖의 실패를 다시 물을 때(모바일만 한 번 — D-068) */
  otherMs: 1_000,
} as const

const failureKind = (error: unknown): string | null =>
  isApiError(error) ? error.failure.kind : null

/** 깨어나는 중으로 보는 실패 — 연결 안 됨 · 시간 초과 */
export const isWaking = (error: unknown): boolean => {
  const kind = failureKind(error)
  return kind === "network" || kind === "timeout"
}

/** 화면의 「깨우는 중」 — 다시 묻는 중이고 앞 실패가 연결 안 됨 · 시간 초과일 때(서버가 답한 오류는 아님) */
export const wakingNow = (q: {
  readonly isFetching: boolean
  readonly failureCount: number
  readonly failureReason: unknown
}): boolean => q.isFetching && q.failureCount > 0 && isWaking(q.failureReason)

/**
 * TanStack Query `retry` — 실패한 수(0부터) · 오류. 깨어나는 중이면 WAKE.retries번까지.
 * 그 밖의 실패는 `otherRetries`번(기본 0 — 웹 · 관리자 웹은 서버가 답한 오류를 저절로 되풀이하지 않는다 · W1-4). 인증 · 권한 거절은 다시 묻지 않는다
 */
export function wakeRetry(
  failureCount: number,
  error: unknown,
  otherRetries = 0
): boolean {
  const kind = failureKind(error)
  if (kind === "auth" || kind === "forbidden") return false
  return failureCount < (isWaking(error) ? WAKE.retries : otherRetries)
}

/** TanStack Query `retryDelay` · 키오스크 체험 시작의 다음 시도까지 */
export function wakeDelay(_failureCount: number, error: unknown): number {
  const kind = failureKind(error)
  return kind === "timeout"
    ? WAKE.afterTimeoutMs
    : kind === "network"
      ? WAKE.afterNetworkMs
      : WAKE.otherMs
}
