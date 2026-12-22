// M-0 데모 로그인의 상태 고르기 — 화면 없는 함수(판정 표 15 MB-18 · MB-19)
// 인증 실패 · 서버 없음은 로컬 시뮬레이션으로 넘어가지 않는다(로그인 화면은 실시간 연결을 쓰지 않음)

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

/**
 * 무료 서버가 깨어나는 동안 다시 묻기(D-068) — 연결이 안 되거나(network) 답이 한도(10초)를 넘으면(timeout) 깨어나는 중으로 본다.
 * 다시 묻는 수 6 → 모두 시간 초과면 약 82초(10초 × 7 + 2초 × 6) · 곧바로 끊기면 약 60초(10초 × 6). 그 밖의 실패는 전처럼 한 번만
 */
export const WAKE = {
  retries: 6,
  /** 시간 초과 뒤 — 이미 10초를 기다렸다 */
  afterTimeoutMs: 2_000,
  /** 곧바로 끊긴 뒤 */
  afterNetworkMs: 10_000,
  /** 그 밖의 실패(한 번 다시) */
  otherMs: 1_000,
} as const

type Failure = { readonly failure: { readonly kind: string } }
const failureKind = (error: unknown): string | null =>
  typeof error === "object" &&
  error !== null &&
  "failure" in error &&
  typeof (error as Failure).failure?.kind === "string"
    ? (error as Failure).failure.kind
    : null

/** 깨어나는 중으로 보는 실패 — 연결 안 됨 · 시간 초과 */
export const isWaking = (error: unknown): boolean => {
  const kind = failureKind(error)
  return kind === "network" || kind === "timeout"
}

/** 화면의 「깨어나는 중」 — 다시 묻는 중이고 앞 실패가 연결 안 됨 · 시간 초과일 때(서버가 답한 오류는 아님) */
export const wakingNow = (q: {
  readonly isFetching: boolean
  readonly failureCount: number
  readonly failureReason: unknown
}): boolean => q.isFetching && q.failureCount > 0 && isWaking(q.failureReason)

/** TanStack Query `retry` — 실패한 수(0부터) · 오류. 인증 · 권한 거절은 다시 묻지 않는다(MB-21) */
export function wakeRetry(failureCount: number, error: unknown): boolean {
  const kind = failureKind(error)
  if (kind === "auth" || kind === "forbidden") return false
  return failureCount < (isWaking(error) ? WAKE.retries : 1)
}

/** TanStack Query `retryDelay` */
export function wakeDelay(_failureCount: number, error: unknown): number {
  const kind = failureKind(error)
  return kind === "timeout"
    ? WAKE.afterTimeoutMs
    : kind === "network"
      ? WAKE.afterNetworkMs
      : WAKE.otherMs
}
