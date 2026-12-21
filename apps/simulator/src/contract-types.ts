// 계약(contract/openapi.yaml)의 값 목록 — 거절 코드 · 역할 · 기기 종류 · 재실 보기. 순서까지 계약 enum과 같다(거절 enum은 「순서가 우선순위」)
// 시험 test/contract-types.test.ts가 계약 원본의 enum과 하나씩 맞춘다 — 계약을 바꾸면 여기서 빨간불
// 출처: backend `src/contract-types.ts`(서버는 타입을 뽑지 않고 enum을 `as const` 배열로 옮김 — ADR 0005 5번) · 판정 표 05 A-14
import type {
  BookingRuleCode,
  DeviceKind,
  Exceed,
  KioskKind,
  Metric,
  OccupancyView,
  Principal,
  ReservationStatus,
  RuleDeviceKind,
  SuggestionEventKind,
  SuggestionField,
  SuggestionStatus,
} from "@vso/core"
import type { IntakeRejectReason } from "@vso/core/sim"

/** MQTT 명령 접수의 거절(core `intakeCommand`의 판정 차례 그대로) */
export const COMMAND_REJECTION_CODES = [
  "MALFORMED",
  "GENERATION_MISMATCH",
  "IDEMPOTENCY_KEY_REUSED",
  "UNKNOWN_DEVICE",
  "INVALID_TARGET",
  "FORBIDDEN",
] as const

/** REST 400 — 본문 · 칸 값(한 연산 안의 판정 차례 그대로) */
export const BAD_REQUEST_CODES = [
  "BAD_REQUEST",
  "BAD_TIME",
  "BAD_ORDER",
  "BAD_STEP",
  "BAD_PAST",
  "BAD_RANGE",
  "BAD_LENGTH",
  "BAD_MINUTES",
  "BAD_ROLE",
  "BAD_ZONE",
  "BAD_SCENARIO",
  "BAD_RULE",
] as const

/** REST 409 — 예약(취소됨 · 풀림 · 끝남 · 시작 전 · 키오스크 연장 한도 · 겹침) */
export const RESERVATION_REJECTION_CODES = [
  "CANCELLED",
  "RELEASED",
  "ENDED",
  "NOT_STARTED",
  "EXTEND_LIMIT",
  "CONFLICT",
] as const

/** REST 401 — 단말 자격(등록 코드 · 갱신 자격 · 체험 단말) */
export const TERMINAL_REJECTION_CODES = [
  "BAD_CODE",
  "TERMINAL_NOT_REGISTERED",
] as const

export const ROLES = ["admin", "operator", "user"] as const
export const DEVICE_KINDS = [
  "light",
  "hvac",
  "outlet",
  "envSensor",
  "occupancySensor",
] as const
export const OCCUPANCY_VIEWS = ["present", "absent", "unknown"] as const
/** 예약 상태(계약 1.5.0 · core reservationStatus) */
export const RESERVATION_STATUSES = [
  "scheduled",
  "awaitingCheckIn",
  "inUse",
  "ended",
  "released",
  "cancelled",
] as const

/** 이상 기록의 지표(계약 1.6.0 · core `Metric` · THRESHOLDS 순서) */
export const ANOMALY_METRICS = [
  "pm25",
  "humidity",
  "temperature",
  "outletWatts",
] as const
/** 이상 기록의 넘은 쪽(계약 1.6.0 · core `exceedOf`) */
export const ANOMALY_SIDES = ["high", "low"] as const

/** 단말 꼴(계약 1.8.0 · core `KIOSK_KINDS` 차례) */
export const TERMINAL_KINDS = ["door", "floor"] as const

/** REST 409 — 자동화 규칙(수정 순번이 서버 값과 다름 — 계약 1.9.0) */
export const RULE_REJECTION_CODES = ["RULE_CHANGED"] as const
/** 규칙이 켜고 끄는 기기 종류(계약 1.9.0 · core `RULE_DEVICE_KINDS` 차례) */
export const RULE_DEVICE_KIND_VALUES = ["light", "hvac", "outlet"] as const

/** REST 409 — 승인형 제안(끝난 제안 · 제안 뒤 규칙이 바뀜 — 계약 1.10.0 · 판정 표 19 SG-15 · SG-16) */
export const SUGGESTION_REJECTION_CODES = [
  "SUGGESTION_FINISHED",
  "RULE_CHANGED",
] as const
/** 제안 상태 · 이력의 때 · 바꾸는 칸(계약 1.10.0 · core `SUGGESTION_*` 차례) */
export const SUGGESTION_STATUS_VALUES = [
  "proposed",
  "applied",
  "rejected",
] as const
export const SUGGESTION_EVENT_KIND_VALUES = [
  "proposed",
  "approved",
  "applied",
  "rejected",
] as const
export const SUGGESTION_FIELD_VALUES = [
  "condition.minutes",
  "condition.time",
  "roomIds",
  "kinds",
] as const

/** 계약 enum 이름 → 위 목록(시험이 계약과 맞춘다) */
export const CONTRACT_ENUMS = {
  CommandRejectionCode: COMMAND_REJECTION_CODES,
  BadRequestCode: BAD_REQUEST_CODES,
  ReservationRejectionCode: RESERVATION_REJECTION_CODES,
  TerminalRejectionCode: TERMINAL_REJECTION_CODES,
  Role: ROLES,
  DeviceKind: DEVICE_KINDS,
  OccupancyView: OCCUPANCY_VIEWS,
  ReservationStatus: RESERVATION_STATUSES,
  AnomalyMetric: ANOMALY_METRICS,
  AnomalySide: ANOMALY_SIDES,
  TerminalKind: TERMINAL_KINDS,
  RuleRejectionCode: RULE_REJECTION_CODES,
  RuleDeviceKind: RULE_DEVICE_KIND_VALUES,
  SuggestionRejectionCode: SUGGESTION_REJECTION_CODES,
  SuggestionStatus: SUGGESTION_STATUS_VALUES,
  SuggestionEventKind: SUGGESTION_EVENT_KIND_VALUES,
  SuggestionField: SUGGESTION_FIELD_VALUES,
} as const

export type CommandRejectionCode = (typeof COMMAND_REJECTION_CODES)[number]
export type BadRequestCode = (typeof BAD_REQUEST_CODES)[number]
export type ReservationRejectionCode =
  (typeof RESERVATION_REJECTION_CODES)[number]
export type TerminalRejectionCode = (typeof TERMINAL_REJECTION_CODES)[number]
export type RuleRejectionCode = (typeof RULE_REJECTION_CODES)[number]
export type SuggestionRejectionCode =
  (typeof SUGGESTION_REJECTION_CODES)[number]
export type Role = (typeof ROLES)[number]

/** 접수 응답의 거절 이유 — 규칙 판정(위 순서) 또는 처리 도중 실패(INTERNAL — 순서 밖 · REST 500 INTERNAL과 같은 자리) */
export type CommandRejectReason = CommandRejectionCode | "INTERNAL"

// core의 타입과 같은 값 모음인지 형 검사로 묶는다 — 한쪽만 바뀌면 typecheck가 빨강
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
const sameIntake: Same<CommandRejectionCode, IntakeRejectReason> = true
const sameKind: Same<(typeof DEVICE_KINDS)[number], DeviceKind> = true
const sameView: Same<(typeof OCCUPANCY_VIEWS)[number], OccupancyView> = true
const sameRole: Same<Role, Exclude<Principal["role"], "kiosk">> = true
const sameStatus: Same<
  (typeof RESERVATION_STATUSES)[number],
  ReservationStatus
> = true
// 예약 규칙 R1-R4(core checkBookingRules)의 코드는 BadRequestCode의 BAD_ORDER와 BAD_MINUTES 사이 — 값은 형으로 · 순서는 시험(A-22)이 본다
const ruleCodes: Same<
  BookingRuleCode,
  Extract<BadRequestCode, "BAD_STEP" | "BAD_PAST" | "BAD_RANGE" | "BAD_LENGTH">
> = true
const sameMetric: Same<(typeof ANOMALY_METRICS)[number], Metric> = true
const sameSide: Same<(typeof ANOMALY_SIDES)[number], Exceed["side"]> = true
const sameTerminalKind: Same<(typeof TERMINAL_KINDS)[number], KioskKind> = true
const sameRuleKind: Same<
  (typeof RULE_DEVICE_KIND_VALUES)[number],
  RuleDeviceKind
> = true
const sameSuggestionStatus: Same<
  (typeof SUGGESTION_STATUS_VALUES)[number],
  SuggestionStatus
> = true
const sameSuggestionEvent: Same<
  (typeof SUGGESTION_EVENT_KIND_VALUES)[number],
  SuggestionEventKind
> = true
const sameSuggestionField: Same<
  (typeof SUGGESTION_FIELD_VALUES)[number],
  SuggestionField
> = true
void [
  sameSuggestionStatus,
  sameSuggestionEvent,
  sameSuggestionField,
  sameRuleKind,
  sameTerminalKind,
  sameIntake,
  sameKind,
  sameView,
  sameRole,
  sameStatus,
  ruleCodes,
  sameMetric,
  sameSide,
]
