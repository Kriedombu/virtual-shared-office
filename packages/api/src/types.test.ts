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
  AccountPatch: Same<T.AccountPatch, S["AccountPatch"]>
  FaultInput: Same<T.FaultInput, S["FaultInput"]>
  FaultBoard: Same<T.FaultBoard, S["FaultBoard"]>
  CommandRequest: Same<T.CommandRequest, S["CommandRequest"]>
  CommandAccepted: Same<T.CommandAccepted, S["CommandAccepted"]>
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
  KioskReservation: true,
  ReservationView: true,
  ReservationInput: true,
  ReservationTimes: true,
  ExtendInput: true,
  KioskReservationInput: true,
  Terminal: true,
  TerminalInput: true,
  AccountPatch: true,
  FaultInput: true,
  FaultBoard: true,
  CommandRequest: true,
  CommandAccepted: true,
  CommandRejected: true,
  CommandRejectionCode: true,
}

// A-4 — 클라이언트 메서드 = 계약 연산(시험 약속 x-test-only 다섯은 검토 도구만 · 클라이언트에 없음 — 기기 값 · 방 인원은 계약 1.1.0)
type TestOnly =
  | "testReset"
  | "testGetClock"
  | "testSetClock"
  | "testSetDeviceValues"
  | "testSetRoomPeople"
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
  createKioskReservation: true,
  registerTerminal: true,
  refreshTerminal: true,
  startTrialTerminal: true,
  adminListAccounts: true,
  adminUpdateAccount: true,
  adminListTerminals: true,
  adminCreateTerminal: true,
  adminRevokeTerminal: true,
  adminReissueTerminal: true,
  adminReset: true,
  listFaults: true,
  injectFault: true,
  clearFaults: true,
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

describe("A-1c · A-4 타입은 계약에서만", () => {
  test("A-1c · A-4 형 검사가 판정(이 파일이 tsc를 통과하면 통과)", () => {
    expect(Object.values(aliases).every(Boolean)).toBe(true)
    expect(methods).toBe(true)
    expect(Object.values(bodies).every(Boolean)).toBe(true)
    expect(Object.values(inputs).every(Boolean)).toBe(true)
  })
})
