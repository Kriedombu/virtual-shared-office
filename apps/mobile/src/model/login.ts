// M-0 데모 로그인의 상태 고르기 — 화면 없는 함수(판정 표 15 MB-18 · MB-19)
// 인증 실패 · 서버 없음은 로컬 시뮬레이션으로 넘어가지 않는다(로그인 화면은 실시간 연결을 쓰지 않음)
import { wakeRetry as apiWakeRetry } from "@vso/api"

export type LoginView =
  "noServer" | "loading" | "waking" | "error" | "empty" | "list"

export function loginView(input: {
  readonly hasServer: boolean
  readonly isPending: boolean
  readonly isError: boolean
  readonly count: number
  /** 연결 실패 뒤 다시 묻는 중(무료 서버가 깨어나는 동안 — D-068) */
  readonly waking?: boolean
}): LoginView {
  if (!input.hasServer) return "noServer"
  if (input.isPending) return input.waking === true ? "waking" : "loading"
  if (input.isError) return "error"
  return input.count === 0 ? "empty" : "list"
}

const ROLE_ORDER: readonly string[] = ["admin", "operator", "user"]

/** 역할 단추 차례 — 관리자 · 운영자 · 일반 사용자(웹 S-1과 같음) */
export function orderAccounts<A extends { readonly role: string }>(
  list: readonly A[]
): A[] {
  return [...list].sort(
    (a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)
  )
}

export const ROLE_COUNT = ROLE_ORDER.length

// 무료 서버가 깨어나는 동안 다시 묻기(D-068) — 값과 판단은 @vso/api wake.ts 하나(웹 · 관리자 웹 · 키오스크와 함께 — R-5 · D-123).
// 모바일만 그 밖의 실패를 한 번 더 묻는다(D-068 그대로)
export { WAKE, isWaking, wakeDelay, wakingNow } from "@vso/api"

/** TanStack Query `retry` — 인증 · 권한 거절은 다시 묻지 않는다(MB-21) · 그 밖의 실패는 한 번 */
export const wakeRetry = (failureCount: number, error: unknown): boolean =>
  apiWakeRetry(failureCount, error, 1)
