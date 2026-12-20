// 글 꼴 — 화면 없는 함수(같은 입력 같은 결과). 시각은 한국 시간(core toSeoulIso — 휴대폰 시간대 · ICU에 기대지 않음)
import { toSeoulIso, type DeviceValues, type Metric } from "@vso/core"
import { roomNameOf, type DeviceEntry, type OfficeData } from "@vso/realtime"
import { messages } from "../messages.ts"

/** 「2026-12-18T14:03:12+09:00」 → 「14:03:12」(서버가 한국 시간으로 적은 글) */
export function clockText(iso: string | null | undefined): string | null {
  if (typeof iso !== "string") return null
  const m = /T(\d{2}:\d{2}:\d{2})/.exec(iso)
  return m ? m[1]! : null
}

/** ms → 「14:03:12」(한국 시간) */
export const msClock = (ms: number): string => clockText(toSeoulIso(ms)) ?? ""

/** ms → 「14:00」(한국 시간) */
export function msHourMinute(ms: number): string {
  const m = /T(\d{2}:\d{2})/.exec(toSeoulIso(ms))
  return m ? m[1]! : ""
}

/** 천 단위 쉼표 · 소수 한 자리까지(Intl에 기대지 않음 — Hermes · 웹 내보내기에서 같은 글) */
function grouped(n: number, digits: 0 | 1): string {
  const fixed = (Math.round(n * 10 ** digits) / 10 ** digits).toFixed(digits)
  const [int, frac] = fixed.split(".")
  const sign = int!.startsWith("-") ? "-" : ""
  const body = int!.replace("-", "").replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return `${sign}${body}${frac !== undefined && frac !== "0" ? `.${frac}` : ""}`
}

/** 지표 값 글 — 미세먼지 · 전력은 정수, 온도 · 습도는 소수 한 자리(웹 관제와 같은 규칙) */
export const metricValueText = (metric: Metric, value: number): string =>
  grouped(value, metric === "pm25" || metric === "outletWatts" ? 0 : 1)

/** 값 한 줄의 칸 나눔 */
export const VALUE_SEP = " · "

const unit = (m: Metric, n: number) =>
  `${metricValueText(m, n)}${messages.metrics[m].unit}`

/** 기기 값 한 줄 */
export function valueText(v: DeviceValues): string {
  const t = messages.control.reported
  const power = (p: "on" | "off") => (p === "on" ? t.on : t.off)
  switch (v.kind) {
    case "light":
      return power(v.power)
    case "hvac":
      return `${power(v.power)}${VALUE_SEP}${unit("temperature", v.temperature)}`
    case "outlet":
      return `${power(v.power)}${VALUE_SEP}${unit("outletWatts", v.watts)}`
    case "envSensor":
      return [
        unit("temperature", v.temperature),
        unit("humidity", v.humidity),
        unit("pm25", v.pm25),
      ].join(VALUE_SEP)
    case "occupancySensor":
      return messages.occupancy[v.count > 0 ? "present" : "absent"]
  }
}

/** 방 이름(없으면 라운지) */
export function placeName(
  roomId: string | undefined | null,
  data: OfficeData
): string {
  if (roomId === undefined || roomId === null) return messages.lounge
  return roomNameOf(data, roomId, messages.unknownRoom)
}

/** 기기 이름 = 자리 + 종류 + 번호(웹 관제와 같은 꼴 — 「회의실 A 조명 1」) */
export function deviceName(d: DeviceEntry, data: OfficeData): string {
  const no = /-(\d+)$/.exec(d.id)
  return messages.deviceName(
    placeName(d.roomId, data),
    messages.kinds[d.kind],
    no ? Number(no[1]) : undefined
  )
}
