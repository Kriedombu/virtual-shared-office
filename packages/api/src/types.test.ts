// 판정 표 05 A-1c · A-4 — 타입은 계약에서만 · 클라이언트의 응답 · 본문 타입이 계약 연산의 것과 같음
// 형 검사(tsc — gate:fast의 typecheck)가 판정한다: 어긋나면 아래 `true` 자리에서 형 오류가 난다
import { describe, expect, test } from "vitest"
import type { components, operations } from "./schema"
import type * as T from "./types.ts"
import type { ApiClient } from "./index.ts"

type Same<A, B> =
  (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2
    ? true
    : false
type S = components["schemas"]

// A-1c — types.ts의 짧은 이름이 모두 계약 components["schemas"]의 그것(손으로 쓴 모양 없음)
type Aliases = {
  Problem: Same<T.Problem, S["Problem"]>
  FieldError: Same<T.FieldError, S["FieldError"]>
  BadRequestCode: Same<T.BadRequestCode, S["BadRequestCode"]>
  ReservationRejectionCode: Same<
    T.ReservationRejectionCode,
    S["ReservationRejectionCode"]
  >
  TerminalRejectionCode: Same<
    T.TerminalRejectionCode,
    S["TerminalRejectionCode"]
  >
  Role: Same<T.Role, S["Role"]>
  DeviceKind: Same<T.DeviceKind, S["DeviceKind"]>
  OccupancyView: Same<T.OccupancyView, S["OccupancyView"]>
  Account: Same<T.Account, S["Account"]>
  LoginRequest: Same<T.LoginRequest, S["LoginRequest"]>
  FullState: Same<T.FullState, S["FullState"]>
  DeviceView: Same<T.DeviceView, S["DeviceView"]>
  RoomView: Same<T.RoomView, S["RoomView"]>
  Reservation: Same<T.Reservation, S["Reservation"]>
  ReservationStatus: Same<T.ReservationStatus, S["ReservationStatus"]>
  CheckIn: Same<T.CheckIn, S["CheckIn"]>
  AutomationRecord: Same<T.AutomationRecord, S["AutomationRecord"]>
  KioskReservation: Same<T.KioskReservation, S["KioskReservation"]>
  ReservationView: Same<T.ReservationView, S["ReservationView"]>
  ReservationInput: Same<T.ReservationInput, S["ReservationInput"]>
  ReservationTimes: Same<T.ReservationTimes, S["ReservationTimes"]>
  ExtendInput: Same<T.ExtendInput, S["ExtendInput"]>
  KioskReservationInput: Same<
    T.KioskReservationInput,
    S["KioskReservationInput"]
  >
  Terminal: Same<T.Terminal, S["Terminal"]>
  TerminalInput: Same<T.TerminalInput, S["TerminalInput"]>
  TerminalAbilities: Same<T.TerminalAbilities, S["TerminalAbilities"]>
  TerminalKind: Same<T.TerminalKind, S["TerminalKind"]>
  TrialTerminalInput: Same<T.TrialTerminalInput, S["TrialTerminalInput"]>
  AdminStatus: Same<T.AdminStatus, S["AdminStatus"]>
  AccountConnections: Same<T.AccountConnections, S["AccountConnections"]>
  TerminalConnections: Same<T.TerminalConnections, S["TerminalConnections"]>
  OpenConnection: Same<T.OpenConnection, S["OpenConnection"]>
  AccountPatch: Same<T.AccountPatch, S["AccountPatch"]>
  FaultInput: Same<T.FaultInput, S["FaultInput"]>
  FaultBoard: Same<T.FaultBoard, S["FaultBoard"]>
  Anomaly: Same<T.Anomaly, S["Anomaly"]>
  AnomalyAck: Same<T.AnomalyAck, S["AnomalyAck"]>
  AnomalyList: Same<T.AnomalyList, S["AnomalyList"]>
  AnomalyMetric: Same<T.AnomalyMetric, S["AnomalyMetric"]>
  AnomalySide: Same<T.AnomalySide, S["AnomalySide"]>
  CommandRequest: Same<T.CommandRequest, S["CommandRequest"]>
  CommandAccepted: Same<T.CommandAccepted, S["CommandAccepted"]>
  AutomationRule: Same<T.AutomationRule, S["AutomationRule"]>
  RuleList: Same<T.RuleList, S["RuleList"]>
  RuleInput: Same<T.RuleInput, S["RuleInput"]>
  RuleUpdate: Same<T.RuleUpdate, S["RuleUpdate"]>
  RuleEnabledInput: Same<T.RuleEnabledInput, S["RuleEnabledInput"]>
  RuleCondition: Same<T.RuleCondition, S["RuleCondition"]>
  RuleDeviceKind: Same<T.RuleDeviceKind, S["RuleDeviceKind"]>
  RuleRun: Same<T.RuleRun, S["RuleRun"]>
  RuleRejectionCode: Same<T.RuleRejectionCode, S["RuleRejectionCode"]>
  Suggestion: Same<T.Suggestion, S["Suggestion"]>
  SuggestionList: Same<T.SuggestionList, S["SuggestionList"]>
  SuggestionApplied: Same<T.SuggestionApplied, S["SuggestionApplied"]>
  SuggestionChange: Same<T.SuggestionChange, S["SuggestionChange"]>
  SuggestionEvidence: Same<T.SuggestionEvidence, S["SuggestionEvidence"]>
  SuggestionEvent: Same<T.SuggestionEvent, S["SuggestionEvent"]>
  SuggestionStatus: Same<T.SuggestionStatus, S["SuggestionStatus"]>
  SuggestionEventKind: Same<T.SuggestionEventKind, S["SuggestionEventKind"]>
  SuggestionField: Same<T.SuggestionField, S["SuggestionField"]>
  SuggestionRejectionCode: Same<
    T.SuggestionRejectionCode,
    S["SuggestionRejectionCode"]
  >
  RoomUsage: Same<T.RoomUsage, S["RoomUsage"]>
  RoomUsageReport: Same<T.RoomUsageReport, S["RoomUsageReport"]>
  ControlLog: Same<T.ControlLog, S["ControlLog"]>
  ControlEntry: Same<T.ControlEntry, S["ControlEntry"]>
  ControlActor: Same<T.ControlActor, S["ControlActor"]>
  ControlActorKind: Same<T.ControlActorKind, S["ControlActorKind"]>
  ControlCause: Same<T.ControlCause, S["ControlCause"]>
  ControlCauseKind: Same<T.ControlCauseKind, S["ControlCauseKind"]>
  ControlResult: Same<T.ControlResult, S["ControlResult"]>
  CommandRejected: Same<T.CommandRejected, S["CommandRejected"]>
  CommandRejectionCode: Same<T.CommandRejectionCode, S["CommandRejectionCode"]>
}
const aliases: { [K in keyof Aliases]: Aliases[K] } = {
  Problem: true,
  FieldError: true,
  BadRequestCode: true,
  ReservationRejectionCode: true,
  TerminalRejectionCode: true,
  Role: true,
  DeviceKind: true,
  OccupancyView: true,
  Account: true,
  LoginRequest: true,
  FullState: true,
  DeviceView: true,
  RoomView: true,
  Reservation: true,
  ReservationStatus: true,
  CheckIn: true,
  AutomationRecord: true,
  KioskReservation: true,
  ReservationView: true,
  ReservationInput: true,
  ReservationTimes: true,
  ExtendInput: true,
  KioskReservationInput: true,
  Terminal: true,
  TerminalInput: true,
  TerminalAbilities: true,
  TerminalKind: true,
  TrialTerminalInput: true,
  AdminStatus: true,
  AccountConnections: true,
  TerminalConnections: true,
  OpenConnection: true,
  AccountPatch: true,
  FaultInput: true,
  FaultBoard: true,
  Anomaly: true,
  AnomalyAck: true,
  AnomalyList: true,
  AnomalyMetric: true,
  AnomalySide: true,
  AutomationRule: true,
  RuleList: true,
  RuleInput: true,
  RuleUpdate: true,
  RuleEnabledInput: true,
  RuleCondition: true,
  RuleDeviceKind: true,
  RuleRun: true,
  RuleRejectionCode: true,
  Suggestion: true,
  SuggestionList: true,
  SuggestionApplied: true,
  SuggestionChange: true,
  SuggestionEvidence: true,
  SuggestionEvent: true,
  SuggestionStatus: true,
  SuggestionEventKind: true,
  SuggestionField: true,
  SuggestionRejectionCode: true,
  RoomUsage: true,
  RoomUsageReport: true,
  ControlLog: true,
  ControlEntry: true,
  ControlActor: true,
  ControlActorKind: true,
  ControlCause: true,
  ControlCauseKind: true,
  ControlResult: true,
  CommandRequest: true,
  CommandAccepted: true,
  CommandRejected: true,
  CommandRejectionCode: true,
}

// A-4 — 클라이언트 메서드 = 계약 연산(시험 약속 x-test-only 여섯은 검토 도구만 · 클라이언트에 없음 — 기기 값 · 방 인원은 계약 1.1.0 · 명령 추적은 1.3.0)
type TestOnly =
  | "testReset"
  | "testGetClock"
  | "testSetClock"
  | "testSetDeviceValues"
  | "testSetRoomPeople"
  | "testGetTrace"
type Method = Exclude<keyof ApiClient, "scope">
const methods: Same<Method, Exclude<keyof operations, TestOnly>> = true

// 응답 본문 — 그 연산의 2xx application/json(성공 상태 코드는 연산마다 200 또는 201)
type Ok<Op extends keyof operations> =
  operations[Op]["responses"] extends infer R
    ? {
        [C in keyof R & (200 | 201)]: R[C] extends {
          content: { "application/json": infer B }
        }
          ? B
          : never
      }[keyof R & (200 | 201)]
    : never
type Bodies = {
  [K in Method]: Same<Awaited<ReturnType<ApiClient[K]>>, Ok<K>>
}
const bodies: Bodies = {
  listDemoAccounts: true,
  login: true,
  getState: true,
  listReservations: true,
  createReservation: true,
  retimeReservation: true,
  extendReservation: true,
  cancelReservation: true,
  checkInReservation: true,
  finishReservation: true,
  createKioskReservation: true,
  registerTerminal: true,
  refreshTerminal: true,
  startTrialTerminal: true,
  adminListAccounts: true,
  adminUpdateAccount: true,
  adminListTerminals: true,
  adminGetStatus: true,
  adminCreateTerminal: true,
  adminRevokeTerminal: true,
  adminReissueTerminal: true,
  adminReset: true,
  listFaults: true,
  injectFault: true,
  clearFaults: true,
  listAnomalies: true,
  ackAnomaly: true,
  listRules: true,
  createRule: true,
  updateRule: true,
  setRuleEnabled: true,
  listSuggestions: true,
  approveSuggestion: true,
  rejectSuggestion: true,
  getTodayUsage: true,
  adminListControlLog: true,
}

// 요청 본문 — 본문이 있는 연산의 입력 매개변수가 계약 requestBody와 같음
type Req<Op extends keyof operations> = operations[Op] extends {
  requestBody?: { content: { "application/json": infer B } }
}
  ? B
  : never
const inputs: {
  createReservation: Same<
    Parameters<ApiClient["createReservation"]>[0],
    Req<"createReservation">
  >
  retimeReservation: Same<
    Parameters<ApiClient["retimeReservation"]>[1],
    Req<"retimeReservation">
  >
  extendReservation: Same<
    Parameters<ApiClient["extendReservation"]>[1],
    Req<"extendReservation">
  >
  createKioskReservation: Same<
    Parameters<ApiClient["createKioskReservation"]>[0],
    Req<"createKioskReservation">
  >
  adminUpdateAccount: Same<
    Parameters<ApiClient["adminUpdateAccount"]>[1],
    Req<"adminUpdateAccount">
  >
  adminCreateTerminal: Same<
    Parameters<ApiClient["adminCreateTerminal"]>[0],
    Req<"adminCreateTerminal">
  >
  injectFault: Same<Parameters<ApiClient["injectFault"]>[0], Req<"injectFault">>
} = {
  createReservation: true,
  retimeReservation: true,
  extendReservation: true,
  createKioskReservation: true,
  adminUpdateAccount: true,
  adminCreateTerminal: true,
  injectFault: true,
}

// A-19 · A-20 — 계약 1.5.0의 새 칸 · 새 연산이 뽑은 타입에 있음
type Has<T, K extends PropertyKey> = K extends keyof T ? true : false
const added: {
  status: Has<S["Reservation"], "status">
  releaseAt: Has<S["Reservation"], "releaseAt">
  checkIn: Same<S["Reservation"]["checkIn"], S["CheckIn"] | null>
  kioskStatus: Has<S["KioskReservation"], "status">
  kioskReleaseAt: Has<S["KioskReservation"], "releaseAt">
  kioskCheckedIn: Same<S["KioskReservation"]["checkedIn"], boolean>
  kioskNoCheckIn: Has<S["KioskReservation"], "checkIn"> extends true
    ? false
    : true
  release: "release" extends S["AutomationRecord"]["kind"] ? true : false
  checkInOp: Has<operations, "checkInReservation">
  finishOp: Has<operations, "finishReservation">
} = {
  status: true,
  releaseAt: true,
  checkIn: true,
  kioskStatus: true,
  kioskReleaseAt: true,
  kioskCheckedIn: true,
  kioskNoCheckIn: true,
  release: true,
  checkInOp: true,
  finishOp: true,
}
// A-24 · A-25 — 계약 1.6.0의 이상 기록 연산 · 스키마가 뽑은 타입에 있음(메서드 수는 아래 — 연산 32 − 시험 약속 6 = 26)
const anomaly: {
  listOp: Has<operations, "listAnomalies">
  ackOp: Has<operations, "ackAnomaly">
  list: Same<OkBody<"listAnomalies">, S["AnomalyList"]>
  ack: Same<OkBody<"ackAnomaly">, S["Anomaly"]>
  ackField: Same<S["Anomaly"]["ack"], S["AnomalyAck"] | null>
  resolvedAt: Same<S["Anomaly"]["resolvedAt"], string | null>
  metric: Same<
    S["AnomalyMetric"],
    "pm25" | "humidity" | "temperature" | "outletWatts"
  >
  ackRole: Same<S["AnomalyAck"]["role"], "admin" | "operator">
} = {
  listOp: true,
  ackOp: true,
  list: true,
  ack: true,
  ackField: true,
  resolvedAt: true,
  metric: true,
  ackRole: true,
}
// AD-21 · AD-42 · AD-49 — 계약 1.7.0(판정 표 10 「사람이 정할 것」 1 · 2번)의 연산 · 칸이 뽑은 타입에 있음
const admin17: {
  statusOp: Has<operations, "adminGetStatus">
  status: Same<OkBody<"adminGetStatus">, S["AdminStatus"]>
  accountsRow: Same<
    S["AdminStatus"]["accounts"][number],
    S["AccountConnections"]
  >
  terminalsRow: Same<
    S["AdminStatus"]["terminals"][number],
    S["TerminalConnections"]
  >
  abilities: Same<S["Terminal"]["abilities"], S["TerminalAbilities"]>
  abilityFields: Same<
    S["TerminalAbilities"],
    { instant: boolean; extend: boolean; cancel: boolean }
  >
  lastRefreshedAt: Same<S["Terminal"]["lastRefreshedAt"], string | null>
  inputAbilities: Same<S["TerminalInput"]["abilities"], S["TerminalAbilities"]>
} = {
  statusOp: true,
  status: true,
  accountsRow: true,
  terminalsRow: true,
  abilities: true,
  abilityFields: true,
  lastRefreshedAt: true,
  inputAbilities: true,
}
// KI-9 · KI-61 — 계약 1.8.0(판정 표 11 「사람이 정할 것」 1 · 2번 · D-045)의 칸이 뽑은 타입에 있음
const kiosk18: {
  kind: Same<S["Terminal"]["kind"], "door" | "floor">
  terminalKind: Same<S["TerminalKind"], "door" | "floor">
  roomId: Same<S["Terminal"]["roomId"], string | null>
  floorId: Same<S["Terminal"]["floorId"], string>
  trialInput: Same<Req<"startTrialTerminal">, S["TrialTerminalInput"]>
  trialParam: Same<
    Parameters<ApiClient["startTrialTerminal"]>[0],
    S["TerminalKind"] | undefined
  >
} = {
  kind: true,
  terminalKind: true,
  roomId: true,
  floorId: true,
  trialInput: true,
  trialParam: true,
}
type OkBody<Op extends keyof operations> = Ok<Op>
/** 유니온 원소 수(형 검사 — 유니온을 튜플로 펴서 길이) */
type CountAll<U> = UnionToTuple<U>["length"]
type UnionToIntersection<U> = (
  U extends unknown ? (x: () => U) => void : never
) extends (x: infer I) => void
  ? I
  : never
type UnionToTuple<U, Last = LastOf<U>> = [U] extends [never]
  ? []
  : [...UnionToTuple<Exclude<U, Last>>, Last]
type LastOf<U> = UnionToIntersection<U> extends () => infer R ? R : never
// 메서드 수 = 계약 연산 42 − 시험 약속 6 = 36(A-25의 26에 1.7.0 서버 상태 하나 — AD-21 · 1.9.0 자동화 규칙 넷 — 판정 표 18 AR-7 · 1.10.0 승인형 제안 셋 — 판정 표 19 · 1.11.0 오늘 회의실 사용 · 제어 기록 둘 — A-26)
const methodCount: Same<CountAll<Method>, 36> = true
const opCount: Same<CountAll<keyof operations>, 42> = true

describe("A-1c · A-4 타입은 계약에서만", () => {
  test("A-1c · A-4 · AD-21 · AD-49 · A-26 형 검사가 판정(이 파일이 tsc를 통과하면 통과)", () => {
    expect(Object.values(aliases).every(Boolean)).toBe(true)
    expect(methods).toBe(true)
    expect(Object.values(bodies).every(Boolean)).toBe(true)
    expect(Object.values(inputs).every(Boolean)).toBe(true)
    expect(Object.values(added).every(Boolean)).toBe(true)
    expect(Object.values(anomaly).every(Boolean)).toBe(true)
    expect(Object.values(admin17).every(Boolean)).toBe(true)
    expect(Object.values(kiosk18).every(Boolean)).toBe(true)
    expect([methodCount, opCount]).toEqual([true, true])
  })
})
