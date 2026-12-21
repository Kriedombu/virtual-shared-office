// 오류 본문 — RFC 9457 Problem Details(`application/problem+json`)에 `code`를 더한다(계약 머리 설명 · 판정 표 05 A-15)
// 출처: backend `src/reply.ts`(problem · send — 400 이상은 problem+json · type은 상대 주소 /problems/<slug>) · 계약 `components/schemas/Problem` · `FieldError`
// detail은 「이유 + 다음에 할 일」(합니다체). 칸 값 오류는 errors[](칸 · 이유 + 다음에 할 일)
import type {
  BadRequestCode,
  ReservationRejectionCode,
  RuleRejectionCode,
  SuggestionRejectionCode,
  TerminalRejectionCode,
} from "./contract-types.ts"

/** 연산마다 적지 않는 공통 코드와 연산별 코드 */
export type ProblemCode =
  | BadRequestCode
  | ReservationRejectionCode
  | TerminalRejectionCode
  | RuleRejectionCode
  | SuggestionRejectionCode
  | "TOO_LARGE"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "DEMO_LOCKED"
  | "NOT_FOUND"
  | "ROUTE_NOT_FOUND"
  | "NOT_DEMO"
  | "IDEMPOTENCY_KEY_REUSED"
  | "INTERNAL"

export type FieldError = { readonly field: string; readonly message: string }

export type Problem = {
  readonly type: string
  readonly title: string
  readonly status: number
  readonly code: ProblemCode
  readonly detail: string
  readonly errors?: readonly FieldError[]
}

const TITLES: Record<ProblemCode, string> = {
  BAD_REQUEST: "요청을 읽지 못했습니다",
  BAD_TIME: "시각 형식이 올바르지 않습니다",
  BAD_ORDER: "시작 · 종료 시각 순서가 올바르지 않습니다",
  BAD_STEP: "15분 단위가 아닙니다",
  BAD_PAST: "지난 시각입니다",
  BAD_RANGE: "예약할 수 있는 날짜 밖입니다",
  BAD_LENGTH: "예약 길이가 4시간을 넘습니다",
  BAD_MINUTES: "분 값이 틀렸습니다",
  BAD_ROLE: "역할 값이 틀렸습니다",
  BAD_ZONE: "구역 값이 틀렸습니다",
  BAD_SCENARIO: "모르는 장애 시나리오입니다",
  BAD_RULE: "자동화 규칙 값이 올바르지 않습니다",
  RULE_CHANGED: "다른 사람이 먼저 규칙을 고쳤습니다",
  SUGGESTION_FINISHED: "이미 처리한 제안입니다",
  CANCELLED: "취소된 예약입니다",
  RELEASED: "체크인이 없어 풀린 예약입니다",
  ENDED: "끝난 예약입니다",
  NOT_STARTED: "시작 전인 예약입니다",
  EXTEND_LIMIT: "연장 한도를 넘었습니다",
  CONFLICT: "예약 시간이 겹칩니다",
  BAD_CODE: "등록 코드가 맞지 않습니다",
  TERMINAL_NOT_REGISTERED: "단말 등록이 없습니다",
  TOO_LARGE: "요청 데이터가 너무 큽니다",
  UNAUTHORIZED: "로그인이 필요합니다",
  FORBIDDEN: "권한이 없습니다",
  DEMO_LOCKED: "공개 데모에서 막힌 동작입니다",
  NOT_FOUND: "찾을 수 없습니다",
  ROUTE_NOT_FOUND: "없는 주소입니다",
  NOT_DEMO: "시연용 기기가 아닙니다",
  IDEMPOTENCY_KEY_REUSED: "같은 요청 키가 다른 요청에 사용되었습니다",
  INTERNAL: "서버 오류가 발생했습니다",
}

/** 코드 → `/problems/<slug>`(대문자 밑줄 → 소문자 하이픈) */
export const problemType = (code: ProblemCode) =>
  `/problems/${code.toLowerCase().replaceAll("_", "-")}`

export function problem(
  status: number,
  code: ProblemCode,
  detail: string,
  errors?: readonly FieldError[]
): Problem {
  return {
    type: problemType(code),
    title: TITLES[code],
    status,
    code,
    detail,
    ...(errors === undefined || errors.length === 0 ? {} : { errors }),
  }
}

/** 처리하지 못한 서버 오류(모든 연산 · 계약 `responses/ServerError`) */
export const INTERNAL_PROBLEM = problem(
  500,
  "INTERNAL",
  "서버가 요청을 처리하지 못했습니다. 잠시 뒤 다시 시도해 주십시오. 명령은 같은 Idempotency-Key로 다시 보내면 한 번만 처리됩니다"
)
