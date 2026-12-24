// 서버와 주고받는 꼴 — 기준은 apps/simulator(server.ts 토픽 발행 · rest.ts /api/state · intake.ts 응답)
// 화면 쪽에서 기대는 칸만 확인한다. 꼴이 틀린 메시지는 버리고 기록한다
import type { Device, DeviceValues, OccupancyView, Room } from "@vso/core"
import { utf8Decode } from "./mqtt/codec.ts"

/** 세대 알림(`vso/gen` · 보관 메시지) */
export type GenerationMessage = {
  readonly type: "generation"
  readonly generation: string
  readonly startedAt?: string
  readonly seedVersion?: unknown
}

/** 기기 상태(`vso/state/{층}/{기기}`) */
export type StateMessage = {
  readonly type: "state"
  readonly generation: string
  readonly deviceId: string
  readonly stateVersion: number
  readonly reportSeq: number
  readonly appliedSeq: number
  readonly values: DeviceValues
  readonly lastReportAt: string
}

// 재실 보기 값은 core가 정한다(손으로 다시 적지 않는다)
export type { OccupancyView }

/** 재실(`vso/occupancy/{방}`) — 상태 버전은 그 방 재실 센서의 상태 버전 */
export type OccupancyMessage = {
  readonly type: "occupancy"
  readonly generation: string
  readonly roomId: string
  readonly view: OccupancyView
  readonly count: number | null
  readonly lastOkAt: string | null
  readonly stateVersion: number
}

export type ReservationEntry = {
  readonly id: string
  readonly roomId: string
  /** 수정 순번 — 예약 이벤트의 앞뒤는 이것으로 가린다 */
  readonly revision: number
  readonly cancelled: boolean
  /**
   * 클라이언트가 붙이는 칸 — 이 순번에서 같은 순번 사건을 받은 수(D-035 · D-091). 체크인(사람 · 단말 · 재실)은 순번을 올리지 않고 사건만 낸다 →
   * 화면은 이 수가 바뀌면 목록을 다시 받는다. 서버는 보내지 않는다 · 순번이 바뀌면 사라진다(0)
   */
  readonly notices?: number
  readonly [k: string]: unknown
}

/** 예약(`vso/reservation/{방}`) */
export type ReservationMessage = {
  readonly type: "reservation"
  readonly generation: string
  readonly roomId: string
  readonly reservation: ReservationEntry
}

export type EventMessage = StateMessage | OccupancyMessage | ReservationMessage

/** 서버 → 이 연결 응답(`vso/resp/{연결 ID}/{명령 ID}` — 그 연결에만 직접) */
export type ResponseMessage =
  | {
      readonly type: "accepted"
      readonly generation: string
      readonly commandId: string
      readonly deviceId: string
      readonly seq: number
      readonly duplicate: boolean
    }
  | {
      readonly type: "rejected"
      readonly generation: string
      readonly commandId: string
      readonly deviceId: string
      readonly reason: string
    }
  | {
      readonly type: "response"
      readonly generation: string
      readonly commandId: string
      readonly deviceId: string
      readonly seq: number
      readonly ok: boolean
      readonly superseded?: boolean
      readonly reason?: string
    }

export type DeviceStateView = {
  readonly values: DeviceValues
  readonly stateVersion: number
  readonly reportSeq: number
  readonly appliedSeq: number
  readonly lastReportAt: string
}

export type DeviceEntry = Device & {
  readonly state: DeviceStateView | null
  readonly fault: unknown
}

export type RoomOccupancy = {
  readonly view: OccupancyView
  readonly count: number | null
  readonly lastOkAt: string | null
  /** 전체 상태에는 없다 — 이벤트로 받은 뒤부터 */
  readonly stateVersion?: number
}

export type RoomEntry = Room & { readonly occupancy: RoomOccupancy }

/** REST 전체 상태(`GET /api/state`) */
export type FullState = {
  readonly generation: string
  readonly startedAt: string
  readonly seedVersion: unknown
  readonly site: unknown
  readonly floor: unknown
  readonly zones: unknown
  readonly devices: readonly DeviceEntry[]
  readonly rooms: readonly RoomEntry[]
  readonly reservations: readonly ReservationEntry[]
}

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null
const isStr = (x: unknown): x is string => typeof x === "string"
const isNum = (x: unknown): x is number =>
  typeof x === "number" && Number.isFinite(x)

export function parseJson(payload: Uint8Array): unknown {
  try {
    return JSON.parse(utf8Decode(payload)) as unknown
  } catch {
    return undefined
  }
}

export function asGeneration(x: unknown): GenerationMessage | undefined {
  return isObj(x) && x.type === "generation" && isStr(x.generation)
    ? (x as GenerationMessage)
    : undefined
}

export function asEvent(x: unknown): EventMessage | undefined {
  if (!isObj(x) || !isStr(x.generation)) return undefined
  if (
    x.type === "state" &&
    isStr(x.deviceId) &&
    isNum(x.stateVersion) &&
    isObj(x.values)
  )
    return x as StateMessage
  if (x.type === "occupancy" && isStr(x.roomId) && isNum(x.stateVersion))
    return x as OccupancyMessage
  if (
    x.type === "reservation" &&
    isStr(x.roomId) &&
    isObj(x.reservation) &&
    isStr(x.reservation.id) &&
    isNum(x.reservation.revision)
  )
    return x as ReservationMessage
  return undefined
}

export function asResponse(x: unknown): ResponseMessage | undefined {
  if (!isObj(x) || !isStr(x.generation) || !isStr(x.commandId)) return undefined
  if (x.type === "accepted" && isNum(x.seq)) return x as ResponseMessage
  if (x.type === "rejected" && isStr(x.reason)) return x as ResponseMessage
  if (x.type === "response" && isNum(x.seq) && typeof x.ok === "boolean")
    return x as ResponseMessage
  return undefined
}

export function asFullState(x: unknown): FullState | undefined {
  if (
    !isObj(x) ||
    !isStr(x.generation) ||
    !Array.isArray(x.devices) ||
    !Array.isArray(x.rooms) ||
    !Array.isArray(x.reservations)
  )
    return undefined
  for (const d of x.devices as unknown[]) {
    if (!isObj(d) || !isStr(d.id)) return undefined
    if (d.state !== null && (!isObj(d.state) || !isNum(d.state.stateVersion)))
      return undefined
  }
  for (const r of x.rooms as unknown[])
    if (!isObj(r) || !isStr(r.id)) return undefined
  return x as FullState
}
