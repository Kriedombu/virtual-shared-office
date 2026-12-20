// W-1 관제 대시보드의 계산 — 화면 없는 함수(같은 입력이면 같은 결과 · 단위 시험 model.test.ts)
// 입력은 realtime 스냅숏의 데이터(OfficeData) 하나. 시각은 서버가 적은 ISO(+09:00) 글에서 자른다 — 브라우저 시간대와 무관(W1-46 10번)
// 기준(사람이 정할 것 — D-026): 전력 = 콘센트 watts 합 ÷ 1000 소수 한 자리(1번) · 끊김 = 가장 늦은 보고보다 DEVICE_STALE_MS 넘게 늦음(4번 — core deviceStale)
//   평균 = 산술 평균 소수 한 자리(W1-18) · 임계값 = core THRESHOLDS(2번)
import { roomNameOf } from "@vso/realtime"
import {
  deviceStale,
  exceedOf,
  parseInstant,
  seoulDate,
  toSeoulIso,
  valueExceeds,
  type Anomaly as LogRow,
} from "@vso/core"
import type { Anomaly as ServerRow } from "@vso/api"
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
      ? roomNameOf(data, d.roomId, messages.unknownRoom)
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
  /** 그 방의 보이는 기기 수 · 그 가운데 끊긴 기기 수(「기기 n대 · 끊김 m대」 — W1-61) */
  readonly devices: number
  readonly stale: number
  /** 지금 진행 중인 예약(볼 수 있는 것만 — 서버가 거른 전체 상태 · 예약 토픽) · 없으면 null(W1-61) */
  readonly reservation: {
    readonly id: string
    readonly title: string
    /** 끝 시각 「15:00」(한국 시간) */
    readonly end: string
  } | null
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

/** 「HH:MM:SS」(한국 시간 — 브라우저 시간대와 무관) */
const seoulClock = (ms: number): string => clockText(toSeoulIso(ms)) ?? ""

/** 「HH:MM」(한국 시간) — 예약 끝 시각 */
function seoulHourMinute(ms: number): string {
  const m = /T(\d{2}:\d{2})/.exec(toSeoulIso(ms))
  return m ? m[1]! : ""
}

const str = (v: unknown): string | undefined =>
  typeof v === "string" ? v : undefined

/** 예약이 끝나 · 취소돼 · 풀려 지금 예약이 아닌 상태 */
const CLOSED: ReadonlySet<string> = new Set(["cancelled", "released", "ended"])

/**
 * 그 방의 지금 진행 중인 예약 — [시작, 끝) 안 · 취소 · 풀림 · 끝남이 아님. 「지금」은 서버 시각(가장 늦은 기기 보고 — W-3과 같은 기준)
 * 자정을 넘는 예약도 한 예약(시작 · 끝 시각으로만 가림)
 */
export function currentReservation(
  data: OfficeData,
  roomId: string,
  now: number
): RoomCard["reservation"] {
  let best: { id: string; title: string; start: number; end: number } | null =
    null
  for (const r of data.reservations.values()) {
    if (r.roomId !== roomId || r.cancelled || r.released === true) continue
    const status = str(r.status)
    if (status !== undefined && CLOSED.has(status)) continue
    const start = parseInstant(str(r.startAt) ?? "")
    const end = parseInstant(str(r.endAt) ?? "")
    if (start === undefined || end === undefined) continue
    if (!(start <= now && now < end)) continue
    if (
      best === null ||
      start < best.start ||
      (start === best.start && r.id < best.id)
    )
      best = { id: r.id, title: str(r.title) ?? "", start, end }
  }
  return best === null
    ? null
    : { id: best.id, title: best.title, end: seoulHourMinute(best.end) }
}

/** 스냅숏 데이터 → 화면 값 */
export function buildDashboard(data: OfficeData): Dashboard {
  const devices = [...data.devices.values()]
  let latest: number | undefined
  for (const d of devices) {
    const t = reportMs(d)
    if (t !== undefined && (latest === undefined || t > latest)) latest = t
  }
  // 끊김 판정은 core 한 벌(모바일 이상 알림과 함께 씀 — 판정 표 15 사람이 정할 것 12번)
  const linkOf = (d: DeviceEntry): Link =>
    deviceStale(reportMs(d), latest) ? "stale" : "connected"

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
      devices: devices.filter((d) => d.roomId === r.id).length,
      stale: rows.filter(
        (row) =>
          row.link === "stale" && data.devices.get(row.id)?.roomId === r.id
      ).length,
      reservation:
        latest === undefined ? null : currentReservation(data, r.id, latest),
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

// ── 이상 기록(W1-56-W1-60) ──────────────────────────────────────────
// 서버 기록(계약 Anomaly — ISO 시각)과 로컬 시뮬레이션 기록(core AnomalyLog — epoch ms)을 한 꼴로 옮겨 같은 함수로 그린다

export type AnomalyRecord = {
  readonly id: string
  readonly deviceId: string
  readonly metric: Metric
  readonly side: Exceed["side"]
  readonly startedAt: number
  readonly worstValue: number
  readonly repeats: number
  readonly backInRangeAt: number | null
  readonly resolvedAt: number | null
  readonly ack: {
    readonly name: string
    readonly role: "admin" | "operator"
    readonly at: number
  } | null
}

const instant = (iso: string): number => parseInstant(iso) ?? Number.NaN

/** 서버 이상 기록 한 줄 → 화면 꼴 */
export function fromServer(a: ServerRow): AnomalyRecord {
  return {
    id: a.id,
    deviceId: a.deviceId,
    metric: a.metric,
    side: a.side,
    startedAt: instant(a.startedAt),
    worstValue: a.worstValue,
    repeats: a.repeats,
    backInRangeAt: a.backInRangeAt === null ? null : instant(a.backInRangeAt),
    resolvedAt: a.resolvedAt === null ? null : instant(a.resolvedAt),
    ack:
      a.ack === null
        ? null
        : { name: a.ack.name, role: a.ack.role, at: instant(a.ack.at) },
  }
}

/** 로컬 시뮬레이션 기록(core AnomalyLog) 한 줄 → 화면 꼴 */
export function fromLog(a: LogRow): AnomalyRecord {
  return {
    id: a.id,
    deviceId: a.deviceId,
    metric: a.metric,
    side: a.side,
    startedAt: a.startedAt,
    worstValue: a.worstValue,
    repeats: a.repeats,
    backInRangeAt: a.backInRangeAt,
    resolvedAt: a.resolvedAt,
    ack:
      a.ack === null
        ? null
        : { name: a.ack.name, role: a.ack.role, at: a.ack.at },
  }
}

export type AnomalyLine = {
  readonly id: string
  readonly deviceId: string
  /** 기기 이름(「회의실 A 환경 센서」) */
  readonly name: string
  /** over 넘어 있음 · waiting 기준 안 · 해소 확인 중 · resolved 해소됨 */
  readonly state: "over" | "waiting" | "resolved"
  /** 「미세먼지 82㎍/㎥ · 기준 넘음 · 14:03:12부터」 · 「미세먼지 · 14:03:12-14:05:40 · 가장 높음 91㎍/㎥」 */
  readonly text: string
  readonly repeats: number
  /** 「확인 · 정하늘(관리자) · 14:04:00」 · 확인 전이면 null */
  readonly ack: string | null
  readonly acked: boolean
}

/**
 * 이상 기록 → 두 묶음 — 「지금」(해소되지 않은 줄 · 값은 1초 보고의 지금 값) · 「오늘 해소됨」(해소된 때가 오늘(한국 시간)인 줄)
 * 「오늘」의 기준은 서버 시각(가장 늦은 기기 보고) · 차례는 서버가 준 대로(열린 줄 새것 먼저 → 해소된 줄 새것 먼저)
 */
export function anomalyGroups(
  records: readonly AnomalyRecord[],
  data: OfficeData,
  now: number
): {
  readonly now: readonly AnomalyLine[]
  readonly resolved: readonly AnomalyLine[]
} {
  const a = messages.dashboard.anomalies
  const roles = messages.shell.roles
  const today = seoulDate(now)
  const open: AnomalyLine[] = []
  const done: AnomalyLine[] = []
  for (const r of records) {
    const device = data.devices.get(r.deviceId)
    const m = messages.metrics[r.metric]
    const name = device === undefined ? r.deviceId : deviceName(device, data)
    const valueOf = (n: number) => `${metricValueText(r.metric, n)}${m.unit}`
    const ack =
      r.ack === null
        ? null
        : a.acked(r.ack.name, roles[r.ack.role], seoulClock(r.ack.at))
    const base = {
      id: r.id,
      deviceId: r.deviceId,
      name,
      repeats: r.repeats,
      ack,
      acked: r.ack !== null,
    }
    const repeats = r.repeats > 0 ? ` · ${a.repeats(r.repeats)}` : ""
    if (r.resolvedAt === null) {
      // 지금 값 — 그 기기의 마지막 보고에서(없으면 가장 크게 넘은 값)
      const live = device?.state?.values
      const current = live === undefined ? undefined : metricOf(live, r.metric)
      const value = current ?? r.worstValue
      const waiting = r.backInRangeAt !== null
      const head = waiting
        ? `${m.name} ${valueOf(value)}`
        : a.line(m.name, metricValueText(r.metric, value), m.unit)
      open.push({
        ...base,
        state: waiting ? "waiting" : "over",
        text: `${head} · ${a.since(seoulClock(r.startedAt))}${repeats}`,
      })
    } else if (seoulDate(r.resolvedAt) === today) {
      const worst = r.side === "high" ? a.worstHigh : a.worstLow
      done.push({
        ...base,
        state: "resolved",
        text: `${m.name} · ${a.range(seoulClock(r.startedAt), seoulClock(r.resolvedAt))} · ${worst(valueOf(r.worstValue))}${repeats}`,
      })
    }
  }
  return { now: open, resolved: done }
}

/** 기기 값에서 그 지표의 값 */
function metricOf(v: DeviceValues, metric: Metric): number | undefined {
  if (v.kind === "envSensor" && metric !== "outletWatts") return v[metric]
  if (v.kind === "outlet" && metric === "outletWatts") return v.watts
  return undefined
}
