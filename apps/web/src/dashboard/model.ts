// W-1 관제 대시보드의 계산 — 화면 없는 함수(같은 입력이면 같은 결과 · 단위 시험 model.test.ts)
// 입력은 realtime 스냅숏의 데이터(OfficeData) 하나. 시각은 서버가 적은 ISO(+09:00) 글에서 자른다 — 브라우저 시간대와 무관(W1-46 10번)
// 기준(사람이 정할 것 — D-026): 전력 = 콘센트 watts 합 ÷ 1000 소수 한 자리(1번) · 끊김 = 가장 늦은 보고보다 DEVICE_STALE_MS 넘게 늦음(4번)
//   평균 = 산술 평균 소수 한 자리(W1-18) · 임계값 = core THRESHOLDS(2번)
import { DEVICE_STALE_MS, exceedOf, valueExceeds } from "@vso/core"
import { messages } from "../messages.ts"
import type { Link } from "../status.ts"
import type {
  DeviceEntry,
  DeviceKind,
  DeviceValues,
  Exceed,
  Metric,
  OccupancyView,
  OfficeData,
} from "../types.ts"

/** 「2026-12-18T14:03:12+09:00」 → 「14:03:12」(서버가 한국 시간으로 적은 글) */
export function clockText(iso: string | null | undefined): string | null {
  if (typeof iso !== "string") return null
  const m = /T(\d{2}:\d{2}:\d{2})/.exec(iso)
  return m ? m[1]! : null
}

/** 소수 한 자리 반올림 */
export const round1 = (n: number): number => Math.round(n * 10) / 10

const NUMBER = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 })
const WHOLE = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 0 })

/** 화면 숫자 글 — 천 단위 쉼표 · 소수 한 자리까지 */
export const numberText = (n: number): string => NUMBER.format(n)

/** 지표 값 글 — 미세먼지 · 전력은 정수, 온도 · 습도는 소수 한 자리 */
export function metricValueText(metric: Metric, value: number): string {
  return metric === "pm25" || metric === "outletWatts"
    ? WHOLE.format(value)
    : NUMBER.format(round1(value))
}

/** 「미세먼지 82㎍/㎥ · 기준 넘음」 */
export function exceedText(e: Exceed): string {
  const m = messages.metrics[e.metric]
  return messages.dashboard.anomalies.line(
    m.name,
    metricValueText(e.metric, e.value),
    m.unit
  )
}

const reportMs = (d: DeviceEntry): number | undefined =>
  d.state === null ? undefined : Date.parse(d.state.lastReportAt)

/** 기기 이름 = 자리 + 종류 + 번호(「회의실 A 조명 1」 · 「라운지 콘센트 7」 · 「회의실 A 냉난방」) */
export function deviceName(d: DeviceEntry, data: OfficeData): string {
  const place =
    d.roomId !== undefined
      ? (data.rooms.get(d.roomId)?.name ?? d.roomId)
      : messages.lounge
  const no = /-(\d+)$/.exec(d.id)
  return messages.deviceName(
    place,
    messages.kinds[d.kind],
    no ? Number(no[1]) : undefined
  )
}

/** 기기 값 한 줄 글 */
export function valueText(v: DeviceValues): string {
  const t = messages.dashboard.devices
  const power = (p: "on" | "off") => (p === "on" ? t.on : t.off)
  const unit = (m: Metric, n: number) =>
    `${metricValueText(m, n)}${messages.metrics[m].unit}`
  switch (v.kind) {
    case "light":
      return power(v.power)
    case "hvac":
      return `${power(v.power)} · ${unit("temperature", v.temperature)} · ${t.setpoint(numberText(v.setpoint))}`
    case "outlet":
      return `${power(v.power)} · ${unit("outletWatts", v.watts)}`
    case "envSensor":
      return `${unit("temperature", v.temperature)} · ${unit("humidity", v.humidity)} · ${unit("pm25", v.pm25)}`
    case "occupancySensor":
      return messages.dashboard.room.people(v.count)
  }
}

export type DeviceRow = {
  readonly id: string
  readonly name: string
  readonly kind: DeviceKind
  readonly value: string | null
  readonly link: Link
  /** 마지막 수신 hh:mm:ss(보고가 없었으면 null) */
  readonly lastReport: string | null
  readonly exceeds: readonly Exceed[]
}

export type RoomCard = {
  readonly id: string
  readonly name: string
  readonly occupancy: {
    readonly view: OccupancyView
    readonly count: number | null
    readonly lastOk: string | null
  }
  /** 그 방 환경 센서 값 — 볼 수 없는 방(일반 사용자 · 예약하지 않은 방)이면 null */
  readonly env: {
    readonly temperature: number
    readonly humidity: number
    readonly pm25: number
    readonly exceeds: readonly Exceed[]
  } | null
  /** 그 방의 끊긴 기기 수(보이는 기기만) */
  readonly stale: number
}

export type Anomaly = {
  readonly key: string
  readonly deviceId: string
  readonly name: string
  readonly exceed: Exceed
}

export type Dashboard = {
  /** 보이는 기기 수(역할의 범위 — 서버가 준 목록 그대로) */
  readonly total: number
  readonly connected: number
  /** kW · 콘센트가 없으면 null */
  readonly powerKw: number | null
  readonly avg: {
    readonly temperature: number | null
    readonly humidity: number | null
    readonly pm25: number | null
  }
  readonly avgExceeds: Partial<Record<Metric, Exceed>>
  readonly occupied: number
  readonly roomCount: number
  /** 가장 늦은 보고 hh:mm:ss — 「마지막 갱신」 */
  readonly lastUpdate: string | null
  /** 가장 늦은 보고(ms) — 바뀌면 한 번 갱신된 것 */
  readonly latestMs: number | null
  readonly rows: readonly DeviceRow[]
  readonly rooms: readonly RoomCard[]
  readonly anomalies: readonly Anomaly[]
  /** 끊긴 기기 수 · 알 수 없는 방(성공 + 경고 요약 — W1-35) */
  readonly staleCount: number
  readonly unknownRooms: readonly {
    readonly name: string
    readonly lastOk: string | null
  }[]
}

const mean = (xs: readonly number[]): number | null =>
  xs.length === 0 ? null : round1(xs.reduce((a, b) => a + b, 0) / xs.length)

/** 스냅숏 데이터 → 화면 값 */
export function buildDashboard(data: OfficeData): Dashboard {
  const devices = [...data.devices.values()]
  let latest: number | undefined
  for (const d of devices) {
    const t = reportMs(d)
    if (t !== undefined && (latest === undefined || t > latest)) latest = t
  }
  const linkOf = (d: DeviceEntry): Link => {
    const t = reportMs(d)
    if (t === undefined || latest === undefined) return "stale"
    return latest - t > DEVICE_STALE_MS ? "stale" : "connected"
  }

  const rows: DeviceRow[] = devices.map((d) => ({
    id: d.id,
    name: deviceName(d, data),
    kind: d.kind,
    value: d.state === null ? null : valueText(d.state.values),
    link: linkOf(d),
    lastReport: clockText(d.state?.lastReportAt),
    exceeds: d.state === null ? [] : valueExceeds(d.state.values),
  }))

  const watts: number[] = []
  const temps: number[] = []
  const hums: number[] = []
  const pms: number[] = []
  for (const d of devices) {
    const v = d.state?.values
    if (v?.kind === "outlet") watts.push(v.watts)
    if (v?.kind === "envSensor") {
      temps.push(v.temperature)
      hums.push(v.humidity)
      pms.push(v.pm25)
    }
  }
  const avg = {
    temperature: mean(temps),
    humidity: mean(hums),
    pm25: mean(pms),
  }
  const avgExceeds: Partial<Record<Metric, Exceed>> = {}
  for (const metric of ["temperature", "humidity", "pm25"] as const) {
    const value = avg[metric]
    if (value === null) continue
    const e = exceedOf(metric, value)
    if (e !== undefined) avgExceeds[metric] = e
  }

  const rooms: RoomCard[] = [...data.rooms.values()].map((r) => {
    const env = devices.find(
      (d) => d.roomId === r.id && d.kind === "envSensor" && d.state !== null
    )
    const v = env?.state?.values
    return {
      id: r.id,
      name: r.name,
      occupancy: {
        view: r.occupancy.view,
        count: r.occupancy.count,
        lastOk: clockText(r.occupancy.lastOkAt),
      },
      env:
        v?.kind === "envSensor"
          ? {
              temperature: v.temperature,
              humidity: v.humidity,
              pm25: v.pm25,
              exceeds: valueExceeds(v),
            }
          : null,
      stale: rows.filter(
        (row) =>
          row.link === "stale" && data.devices.get(row.id)?.roomId === r.id
      ).length,
    }
  })

  const anomalies: Anomaly[] = rows.flatMap((row) =>
    row.exceeds.map((exceed) => ({
      key: `${row.id}:${exceed.metric}`,
      deviceId: row.id,
      name: row.name,
      exceed,
    }))
  )

  const staleCount = rows.filter((r) => r.link === "stale").length
  return {
    total: devices.length,
    connected: devices.length - staleCount,
    powerKw:
      watts.length === 0
        ? null
        : round1(watts.reduce((a, b) => a + b, 0) / 1000),
    avg,
    avgExceeds,
    occupied: rooms.filter((r) => r.occupancy.view === "present").length,
    roomCount: rooms.length,
    lastUpdate:
      latest === undefined
        ? null
        : clockText(
            devices.find((d) => reportMs(d) === latest)?.state?.lastReportAt
          ),
    latestMs: latest ?? null,
    rows,
    rooms,
    anomalies,
    staleCount,
    unknownRooms: rooms
      .filter((r) => r.occupancy.view === "unknown")
      .map((r) => ({ name: r.name, lastOk: r.occupancy.lastOk })),
  }
}
