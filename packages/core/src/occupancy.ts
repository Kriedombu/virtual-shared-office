// 재실 센서 — 상태 셋: 있음 · 없음 · 알 수 없음. 「알 수 없음」을 「0명」으로 치지 않는다(D-010 4번)
import {
  EMPTY_OFF_AFTER_MS,
  LATE_REPORT_LIMIT_MS,
  OCCUPANCY_VALID_MS,
} from "./values.ts"

export type OccupancyView = "present" | "absent" | "unknown"

export type OccupancyReport = {
  readonly roomId: string
  readonly generation: string
  /** 기기 보고 순번(센서가 냄) */
  readonly reportSeq: number
  readonly count: number
  /** 센서가 보고를 만든 때(ms) */
  readonly createdAt: number
}

export type OccupancyState = {
  readonly roomId: string
  readonly generation: string
  readonly reportSeq: number
  readonly count: number
  /** 마지막으로 정상 보고를 받은 때(ms · 서버 시계) */
  readonly lastOkAt: number
  /** 센서 연결이 살아 있는지 — 끊기면 false, 끊긴 뒤 순번이 더 큰 보고가 오면 true */
  readonly connected: boolean
  /** 끄기 판단에 쓸 수 있는 「0명」이 이어지기 시작한 때(센서가 만든 때 기준). 없으면 0명이 아니거나 쓸 수 없음 */
  readonly emptySince?: number
}

export type OccupancyVerdict =
  | {
      readonly accepted: true
      readonly state: OccupancyState
      readonly late: boolean
    }
  | {
      readonly accepted: false
      readonly reason: "generation" | "stale" | "room" | "malformed"
    }

/**
 * 보고 받기 — 세대가 다르면 거절 · 순번이 같거나 낮으면 거절(끊긴 뒤 옛 「0명」도 여기서 걸린다).
 * 받은 때 − 만든 때가 한도를 넘은 늦은 보고는 표시에는 쓰되 「0명이라서 끈다」에는 쓰지 않는다
 */
export function acceptOccupancy(
  current: OccupancyState | undefined,
  report: OccupancyReport,
  serverGeneration: string,
  receivedAt: number
): OccupancyVerdict {
  if (!Number.isInteger(report.count) || report.count < 0)
    return { accepted: false, reason: "malformed" }
  if (report.generation !== serverGeneration)
    return { accepted: false, reason: "generation" }
  const sameLife =
    current !== undefined && current.generation === serverGeneration
  if (current !== undefined && current.roomId !== report.roomId)
    return { accepted: false, reason: "room" }
  if (sameLife && report.reportSeq <= current.reportSeq)
    return { accepted: false, reason: "stale" }

  const late = receivedAt - report.createdAt > LATE_REPORT_LIMIT_MS
  let emptySince: number | undefined
  if (report.count > 0 || late) {
    emptySince = undefined
  } else if (
    sameLife &&
    current.connected &&
    current.emptySince !== undefined
  ) {
    emptySince = current.emptySince
  } else {
    emptySince = report.createdAt
  }

  return {
    accepted: true,
    late,
    state: {
      roomId: report.roomId,
      generation: serverGeneration,
      reportSeq: report.reportSeq,
      count: report.count,
      lastOkAt: receivedAt,
      connected: true,
      ...(emptySince === undefined ? {} : { emptySince }),
    },
  }
}

/** 센서 연결이 끊김 — 그 뒤로는 「알 수 없음」. 이어지는 0명의 셈도 끊는다 */
export function disconnectOccupancy(state: OccupancyState): OccupancyState {
  return {
    roomId: state.roomId,
    generation: state.generation,
    reportSeq: state.reportSeq,
    count: state.count,
    lastOkAt: state.lastOkAt,
    connected: false,
  }
}

/** 지금 보일 재실 — 끊겼거나 마지막 정상 보고에서 유효 시간이 지나면 「알 수 없음」 */
export function occupancyView(
  state: OccupancyState | undefined,
  now: number
): OccupancyView {
  if (state === undefined || !state.connected) return "unknown"
  if (now - state.lastOkAt > OCCUPANCY_VALID_MS) return "unknown"
  return state.count > 0 ? "present" : "absent"
}

/** 0명 셈의 시작 — 「0명」이 이어지기 시작한 때와 `countFrom`(자동화가 켠 때 · 규칙을 켠 때) 가운데 늦은 쪽 */
export function emptyCountStart(
  state: OccupancyState | undefined,
  countFrom = Number.NEGATIVE_INFINITY
): number | undefined {
  if (state?.emptySince === undefined) return undefined
  return Math.max(state.emptySince, countFrom)
}

/**
 * 「재실 0명이라서 끈다」를 해도 되는지 — 「알 수 없음」인 동안은 하지 않는다.
 * `afterMs`는 재실 0명 규칙의 지속 분(시드 10분 — D-010 4번 ③ · 판정 표 18 AR-19) ·
 * `countFrom`보다 앞선 0명은 세지 않는다(자동화가 켠 빈 방 · 다시 켠 규칙 — 판정 표 18 사람이 정할 것 8번 · AR-21)
 */
export function shouldTurnOffForEmpty(
  state: OccupancyState | undefined,
  now: number,
  afterMs = EMPTY_OFF_AFTER_MS,
  countFrom = Number.NEGATIVE_INFINITY
): boolean {
  if (occupancyView(state, now) !== "absent") return false
  const start = emptyCountStart(state, countFrom)
  if (start === undefined) return false
  return now - start >= afterMs
}
