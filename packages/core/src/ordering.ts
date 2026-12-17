// 앞뒤를 가리는 규칙 — 기기 → 서버(기기 보고 순번) · 서버 → 화면(상태 버전). 둘은 서로 견주지 않는다
import type { DeviceReport, DeviceState } from "./domain.ts"

export type ReportVerdict =
  | { readonly accepted: true; readonly state: DeviceState }
  | {
      readonly accepted: false
      readonly reason: "generation" | "stale" | "device"
    }

/**
 * 기기 → 서버: 세대가 다른 보고는 거절한다. 이미 받아들인 보고와 순번이 같거나 낮은 보고는 거절하고 상태 버전을 올리지 않는다.
 * 받아들이면 상태 버전을 하나 올린다
 */
export function acceptReport(
  current: DeviceState | undefined,
  report: DeviceReport,
  serverGeneration: string,
  receivedAt: number
): ReportVerdict {
  if (report.generation !== serverGeneration)
    return { accepted: false, reason: "generation" }
  if (current !== undefined) {
    if (current.deviceId !== report.deviceId)
      return { accepted: false, reason: "device" }
    if (
      current.generation === serverGeneration &&
      report.reportSeq <= current.reportSeq
    ) {
      return { accepted: false, reason: "stale" }
    }
  }
  const sameLife =
    current !== undefined && current.generation === serverGeneration
  return {
    accepted: true,
    state: {
      deviceId: report.deviceId,
      values: report.values,
      reportSeq: report.reportSeq,
      appliedSeq: report.appliedSeq,
      lastReportAt: receivedAt,
      stateVersion: sameLife ? current.stateVersion + 1 : 1,
      generation: serverGeneration,
    },
  }
}

/** 서버 → 화면: 같은 세대 안에서 상태 버전이 큰 이벤트가 최신이다. 같은 버전 · 낮은 버전 · 다른 세대는 버린다 */
export function isNewerStateEvent(
  current: { generation: string; stateVersion: number } | undefined,
  event: { generation: string; stateVersion: number },
  connectionGeneration: string
): boolean {
  if (event.generation !== connectionGeneration) return false
  if (current === undefined || current.generation !== connectionGeneration)
    return true
  return event.stateVersion > current.stateVersion
}
