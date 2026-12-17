// 계약(contract/openapi.yaml)의 값 목록 — 거절 코드 · 역할 · 기기 종류 · 재실 보기. 순서까지 계약 enum과 같다(거절 enum은 「순서가 우선순위」)
// 시험 test/contract-types.test.ts가 계약 원본의 enum과 하나씩 맞춘다 — 계약을 바꾸면 여기서 빨간불
// 출처: backend `src/contract-types.ts`(서버는 타입을 뽑지 않고 enum을 `as const` 배열로 옮김 — ADR 0005 5번) · 판정 표 05 A-14
import type { DeviceKind, OccupancyView, Principal } from "@vso/core"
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
  "BAD_MINUTES",
  "BAD_ROLE",
  "BAD_ZONE",
  "BAD_SCENARIO",
] as const

/** REST 409 — 예약(취소됨 · 끝남 · 키오스크 연장 한도 · 겹침) */
export const RESERVATION_REJECTION_CODES = [
  "CANCELLED",
  "ENDED",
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

/** 계약 enum 이름 → 위 목록(시험이 계약과 맞춘다) */
export const CONTRACT_ENUMS = {
  CommandRejectionCode: COMMAND_REJECTION_CODES,
  BadRequestCode: BAD_REQUEST_CODES,
  ReservationRejectionCode: RESERVATION_REJECTION_CODES,
  TerminalRejectionCode: TERMINAL_REJECTION_CODES,
  Role: ROLES,
  DeviceKind: DEVICE_KINDS,
  OccupancyView: OCCUPANCY_VIEWS,
} as const

export type CommandRejectionCode = (typeof COMMAND_REJECTION_CODES)[number]
export type BadRequestCode = (typeof BAD_REQUEST_CODES)[number]
export type ReservationRejectionCode =
  (typeof RESERVATION_REJECTION_CODES)[number]
export type TerminalRejectionCode = (typeof TERMINAL_REJECTION_CODES)[number]
export type Role = (typeof ROLES)[number]

/** 접수 응답의 거절 이유 — 규칙 판정(위 순서) 또는 처리 도중 실패(INTERNAL — 순서 밖 · REST 500 INTERNAL과 같은 자리) */
export type CommandRejectReason = CommandRejectionCode | "INTERNAL"

// core의 타입과 같은 값 모음인지 형 검사로 묶는다 — 한쪽만 바뀌면 typecheck가 빨강
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false
const sameIntake: Same<CommandRejectionCode, IntakeRejectReason> = true
const sameKind: Same<(typeof DEVICE_KINDS)[number], DeviceKind> = true
const sameView: Same<(typeof OCCUPANCY_VIEWS)[number], OccupancyView> = true
const sameRole: Same<Role, Exclude<Principal["role"], "kiosk">> = true
void [sameIntake, sameKind, sameView, sameRole]
