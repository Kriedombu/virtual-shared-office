// M-0 데모 로그인의 상태 고르기 — 화면 없는 함수(판정 표 15 MB-18 · MB-19)
// 인증 실패 · 서버 없음은 로컬 시뮬레이션으로 넘어가지 않는다(로그인 화면은 실시간 연결을 쓰지 않음)

export type LoginView = "noServer" | "loading" | "error" | "empty" | "list"

export function loginView(input: {
  readonly hasServer: boolean
  readonly isPending: boolean
  readonly isError: boolean
  readonly count: number
}): LoginView {
  if (!input.hasServer) return "noServer"
  if (input.isPending) return "loading"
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
