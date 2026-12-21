// M-2 이상 알림의 계산 — 화면 없는 함수(판정 표 15 MB-30-MB-37 · D-029)
// 알림 줄은 core AlertBook(기준 지표 = 서버 · 웹과 같은 AnomalyLog · 끊김 = 웹 관제와 같은 deviceStale)이 만들고, 여기서는 「오늘」로 거르고 글로 바꾼다
import { seoulDate, type Alert } from "@vso/core"
import type { OfficeData } from "@vso/realtime"
import { messages } from "../messages.ts"
import { isControllable, SHARED } from "./control.ts"
import { deviceName, metricValueText, msClock, placeName } from "./format.ts"

const t = messages.alerts

export type AlertFilter = keyof typeof t.filters
export const FILTERS: readonly AlertFilter[] = [
  "all",
  "temperature",
  "humidity",
  "pm25",
  "outletWatts",
  "stale",
  "occupancyUnknown",
]

export function matches(a: Alert, filter: AlertFilter): boolean {
  if (filter === "all") return true
  if (filter === "stale" || filter === "occupancyUnknown")
    return a.kind === filter
  return a.kind === "metric" && a.metric === filter
}

export type AlertLine = {
  readonly id: string
  readonly kind: Alert["kind"]
  /** 심각도 — 색만으로 말하지 않는다(글과 함께 — MB-32) */
  readonly severity: "warning" | "danger"
  readonly time: string
  readonly title: string
  /** 기기 · 방 */
  readonly where: string
  readonly state: "open" | "waiting" | "resolved"
  readonly stateText: string
  /** 「마지막 정상 보고 …」(재실) · 「n번 다시 넘음」 */
  readonly extra: string | null
  /** 미세먼지 알림의 기준 도움말 — 지침은 8시간 평균 · 알림은 지금 값(MB-34 · 웹 기준 도움말과 같게) */
  readonly note: string | null
  readonly local: boolean
  /** 누르면 그 기기의 M-1 시트 — 제어할 수 있는 기기만(M-1은 그 기기만 보임). 센서 · 재실 알림은 null이고 그 방의 M-1로 */
  readonly deviceId: string | null
  /** 누르면 고를 M-1 방 칸(라운지 기기는 공용 칸) */
  readonly roomId: string | null
  /** 그 방 이름(라운지 포함) — 「… 기기 제어로 가기」 */
  readonly place: string
}

function lineOf(a: Alert, data: OfficeData): AlertLine {
  const device = a.deviceId === null ? undefined : data.devices.get(a.deviceId)
  const where =
    device !== undefined ? deviceName(device, data) : placeName(a.roomId, data)
  const state: AlertLine["state"] =
    a.resolvedAt !== null
      ? "resolved"
      : a.backInRangeAt !== null
        ? "waiting"
        : "open"
  let title: string
  let extra: string | null = null
  let note: string | null = null
  if (a.kind === "metric" && a.metric !== null && a.worstValue !== null) {
    const m = messages.metrics[a.metric]
    const value = metricValueText(a.metric, a.worstValue)
    title =
      state === "resolved"
        ? t.worst(m.name, value, m.unit)
        : t.metricLine(m.name, value, m.unit)
    if (a.repeats > 0) extra = t.repeats(a.repeats)
    if (a.metric === "pm25") note = t.pm25Note
  } else if (a.kind === "stale") {
    title = t.stale
  } else {
    title = t.occupancyUnknown
    extra = a.lastOkAt === null ? t.lastOkNone : t.lastOk(msClock(a.lastOkAt))
  }
  const time =
    a.resolvedAt === null
      ? t.since(msClock(a.startedAt))
      : t.range(msClock(a.startedAt), msClock(a.resolvedAt))
  return {
    id: a.id,
    kind: a.kind,
    // 기준 지표가 열려 있으면 위험 · 끊김 · 재실 알 수 없음 · 풀림은 주의
    severity: a.kind === "metric" && state === "open" ? "danger" : "warning",
    time,
    title,
    where,
    state,
    stateText:
      state === "resolved"
        ? t.resolved
        : state === "waiting"
          ? t.waiting
          : t.open,
    extra,
    note,
    local: a.local,
    deviceId:
      device !== undefined && isControllable(device.kind) ? device.id : null,
    roomId:
      a.roomId ??
      (device !== undefined && device.roomId === undefined ? SHARED : null),
    place: placeName(a.roomId ?? device?.roomId, data),
  }
}

/**
 * 알림 → 오늘 한 묶음(정할 것 13 — 앞뒤 단추 없음). 열린 줄은 모두 · 풀린 줄은 풀린 때가 오늘(한국 시간)인 것만.
 * 「오늘」은 서버 시각(가장 늦은 기기 보고) 기준 · 차례는 AlertBook 그대로(열린 줄 새것 먼저 → 풀린 줄 새것 먼저)
 */
export function todayLines(
  alerts: readonly Alert[],
  data: OfficeData,
  now: number,
  filter: AlertFilter
): { readonly lines: readonly AlertLine[]; readonly todayTotal: number } {
  const today = seoulDate(now)
  const todays = alerts.filter(
    (a) => a.resolvedAt === null || seoulDate(a.resolvedAt) === today
  )
  return {
    lines: todays.filter((a) => matches(a, filter)).map((a) => lineOf(a, data)),
    todayTotal: todays.length,
  }
}
