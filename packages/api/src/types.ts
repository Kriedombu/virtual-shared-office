// 계약(contract/openapi.yaml)에서 만든 타입(schema.d.ts)의 짧은 이름 + 응답 모양
// 타입을 고치려면 계약을 고치고 `pnpm contract:types` — 이 파일 · schema.d.ts에 모양을 손으로 쓰지 않는다
// 시험 약속(x-test-only)의 본문 타입(TestClock 등)은 검토 도구 · 게이트만 쓰므로 여기 두지 않는다
// 출처: web `lib/api/types.ts:1-8`(머리 세 줄 · components["schemas"]에서 꺼냄 · OkBody) — 판정 표 05 A-1c · A-4
import type { components, operations } from "./schema"

type S = components["schemas"]

export type Problem = S["Problem"]
export type FieldError = S["FieldError"]
export type BadRequestCode = S["BadRequestCode"]
export type ReservationRejectionCode = S["ReservationRejectionCode"]
export type TerminalRejectionCode = S["TerminalRejectionCode"]
export type Role = S["Role"]
export type DeviceKind = S["DeviceKind"]
export type OccupancyView = S["OccupancyView"]
export type Account = S["Account"]
export type LoginRequest = S["LoginRequest"]
export type FullState = S["FullState"]
export type DeviceView = S["DeviceView"]
export type RoomView = S["RoomView"]
export type Reservation = S["Reservation"]
export type ReservationStatus = S["ReservationStatus"]
export type CheckIn = S["CheckIn"]
export type AutomationRecord = S["AutomationRecord"]
export type KioskReservation = S["KioskReservation"]
export type ReservationView = S["ReservationView"]
export type ReservationInput = S["ReservationInput"]
export type ReservationTimes = S["ReservationTimes"]
export type ExtendInput = S["ExtendInput"]
export type KioskReservationInput = S["KioskReservationInput"]
export type Terminal = S["Terminal"]
export type TerminalInput = S["TerminalInput"]
export type TerminalAbilities = S["TerminalAbilities"]
export type TerminalKind = S["TerminalKind"]
export type TrialTerminalInput = S["TrialTerminalInput"]
export type AdminStatus = S["AdminStatus"]
export type AccountConnections = S["AccountConnections"]
export type TerminalConnections = S["TerminalConnections"]
export type OpenConnection = S["OpenConnection"]
export type AccountPatch = S["AccountPatch"]
export type FaultInput = S["FaultInput"]
export type FaultBoard = S["FaultBoard"]
export type Anomaly = S["Anomaly"]
export type AnomalyAck = S["AnomalyAck"]
export type AnomalyList = S["AnomalyList"]
export type AnomalyMetric = S["AnomalyMetric"]
export type AnomalySide = S["AnomalySide"]
export type AutomationRule = S["AutomationRule"]
export type RuleList = S["RuleList"]
export type RuleInput = S["RuleInput"]
export type RuleUpdate = S["RuleUpdate"]
export type RuleEnabledInput = S["RuleEnabledInput"]
export type RuleCondition = S["RuleCondition"]
export type RuleDeviceKind = S["RuleDeviceKind"]
export type RuleRun = S["RuleRun"]
export type RuleRejectionCode = S["RuleRejectionCode"]
// 승인형 제안(계약 1.10.0 · 판정 표 19)
export type Suggestion = S["Suggestion"]
export type SuggestionList = S["SuggestionList"]
export type SuggestionApplied = S["SuggestionApplied"]
export type SuggestionChange = S["SuggestionChange"]
export type SuggestionEvidence = S["SuggestionEvidence"]
export type SuggestionEvent = S["SuggestionEvent"]
export type SuggestionStatus = S["SuggestionStatus"]
export type SuggestionEventKind = S["SuggestionEventKind"]
export type SuggestionField = S["SuggestionField"]
export type SuggestionRejectionCode = S["SuggestionRejectionCode"]
// 운영 기록 — 오늘 회의실 사용 · 제어 기록(계약 1.11.0 · 판정 표 05 A-26 · A-27)
export type RoomUsage = S["RoomUsage"]
export type RoomUsageReport = S["RoomUsageReport"]
export type ControlLog = S["ControlLog"]
export type ControlEntry = S["ControlEntry"]
export type ControlActor = S["ControlActor"]
export type ControlActorKind = S["ControlActorKind"]
export type ControlCause = S["ControlCause"]
export type ControlCauseKind = S["ControlCauseKind"]
export type ControlResult = S["ControlResult"]
export type CommandRequest = S["CommandRequest"]
export type CommandAccepted = S["CommandAccepted"]
export type CommandRejected = S["CommandRejected"]
export type CommandRejectionCode = S["CommandRejectionCode"]

type Operation = keyof operations
type JsonOf<R> = R extends { content: { "application/json": infer T } }
  ? T
  : never

/** 연산 이름(operationId) */
export type OperationId = Operation

/** 계약의 성공 응답 본문 — 연산 이름(operationId)과 상태 코드로 꺼낸다 */
export type OkBody<
  Op extends Operation,
  Code extends keyof operations[Op]["responses"] = 200 &
    keyof operations[Op]["responses"],
> = JsonOf<operations[Op]["responses"][Code]>

/** 계약의 요청 본문(application/json) */
export type BodyOf<Op extends Operation> = operations[Op] extends {
  requestBody?: { content: { "application/json": infer T } }
}
  ? T
  : never
