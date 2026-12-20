// 앱이 받은 실시간 값으로 만드는 이상 알림 — 모바일 M-2(판정 표 15 MB-30-MB-37 · D-029 「계약에 알림 기록 조회를 더하지 않는다 · 앱 안 200건 · 오늘」)
// 웹 관제와 같은 판정을 한 벌만 둔다(판정 표 15 사람이 정할 것 12번):
// - 기준 지표(환경 센서 셋 · 콘센트 전력): AnomalyLog 그대로 — 서버 기록 · 웹 로컬 시뮬레이션과 같은 규칙(같은 보고 차례면 같은 줄)
// - 연결 끊김: deviceStale — 웹 관제 W-1이 쓰는 판정(가장 늦은 보고보다 DEVICE_STALE_MS 넘게 늦음 · D-026 4번)
// - 재실 알 수 없음: 서버가 준 재실 view "unknown"(0명이 아님 — MB-33)
// 시각은 서버가 적은 보고 시각(가장 늦은 보고 = 서버의 지금)으로 센다 — 휴대폰 시계와 서버 시계의 차이에 기대지 않는다
import { AnomalyLog, type AnomalyDeps } from "./anomalies.ts"
import type { Device, DeviceValues } from "./domain.ts"
import type { OccupancyView } from "./occupancy.ts"
import { ANOMALY_KEEP, type Exceed, type Metric } from "./thresholds.ts"
import { DEVICE_STALE_MS } from "./values.ts"

/** 기기 「끊김」 — 보고가 없거나 가장 늦은 보고보다 DEVICE_STALE_MS 넘게 늦음(웹 관제 · 모바일이 함께 씀) */
export function deviceStale(
  reportAt: number | undefined,
  latestAt: number | undefined
): boolean {
  if (reportAt === undefined || latestAt === undefined) return true
  return latestAt - reportAt > DEVICE_STALE_MS
}

export type AlertKind = "metric" | "stale" | "occupancyUnknown"

export type Alert = {
  readonly id: string
  readonly kind: AlertKind
  readonly deviceId: string | null
  readonly roomId: string | null
  /** kind "metric"만 */
  readonly metric: Metric | null
  readonly side: Exceed["side"] | null
  readonly worstValue: number | null
  readonly repeats: number
  readonly startedAt: number
  readonly backInRangeAt: number | null
  readonly resolvedAt: number | null
  /** kind "occupancyUnknown" — 마지막 정상 보고(ms) */
  readonly lastOkAt: number | null
  /** 로컬 시뮬레이션 중에 생긴 알림(서버가 모르는 알림 — 화면에 「로컬」) */
  readonly local: boolean
}

export type AlertDevice = {
  readonly device: Device
  readonly values: DeviceValues | null
  /** 서버가 적은 마지막 보고 시각(ms) */
  readonly reportAt: number | undefined
}

export type AlertRoom = {
  readonly roomId: string
  readonly view: OccupancyView
  readonly lastOkAt: number | null
}

export type AlertInput = {
  readonly devices: readonly AlertDevice[]
  readonly rooms: readonly AlertRoom[]
  readonly local: boolean
}

type Row = {
  id: string
  seq: number
  kind: "stale" | "occupancyUnknown"
  deviceId: string | null
  roomId: string | null
  startedAt: number
  resolvedAt: number | null
  lastOkAt: number | null
  local: boolean
}

export class AlertBook {
  private readonly log: AnomalyLog
  private readonly deps: AnomalyDeps
  /** 기기 → 마지막으로 넣은 보고 시각(같은 보고를 두 번 넣지 않음) */
  private readonly fed = new Map<string, number>()
  /** 기준 지표 줄 ID → 생길 때 로컬이었나 */
  private readonly localOf = new Map<string, boolean>()
  private readonly rows = new Map<string, Row>()
  /** 「stale|기기」 · 「occupancyUnknown|방」 → 열린 줄 */
  private readonly open = new Map<string, Row>()
  private seq = 0

  constructor(deps: AnomalyDeps) {
    this.deps = deps
    this.log = new AnomalyLog(deps)
  }

  /** 받은 데이터 한 벌 — 새 보고만 기준 지표에 넣고, 끊김 · 재실을 지금 값으로 가린다 */
  observe(input: AlertInput): void {
    let latest: number | undefined
    for (const d of input.devices)
      if (
        d.reportAt !== undefined &&
        (latest === undefined || d.reportAt > latest)
      )
        latest = d.reportAt
    // 보고 시각 차례로 넣는다 — 서버가 받은 차례와 같게(같은 시각은 기기 ID 차례)
    const fresh = input.devices
      .filter(
        (d) =>
          d.values !== null &&
          d.reportAt !== undefined &&
          d.reportAt > (this.fed.get(d.device.id) ?? Number.NEGATIVE_INFINITY)
      )
      .sort(
        (a, b) =>
          a.reportAt! - b.reportAt! || (a.device.id < b.device.id ? -1 : 1)
      )
    for (const d of fresh) {
      this.fed.set(d.device.id, d.reportAt!)
      this.log.observe(d.device, d.values!, d.reportAt!)
    }
    for (const a of this.log.list())
      if (!this.localOf.has(a.id)) this.localOf.set(a.id, input.local)

    const at = latest ?? this.deps.now()
    if (latest !== undefined)
      for (const d of input.devices)
        this.condition(
          "stale",
          d.device.id,
          d.device.roomId ?? null,
          deviceStale(d.reportAt, latest),
          at,
          null,
          input.local
        )
    for (const r of input.rooms)
      this.condition(
        "occupancyUnknown",
        r.roomId,
        r.roomId,
        r.view === "unknown",
        at,
        r.lastOkAt,
        input.local
      )
  }

  private condition(
    kind: Row["kind"],
    key: string,
    roomId: string | null,
    on: boolean,
    at: number,
    lastOkAt: number | null,
    local: boolean
  ): void {
    const k = `${kind}|${key}`
    const row = this.open.get(k)
    if (on && row === undefined) {
      this.seq += 1
      const created: Row = {
        id: `${kind}-${this.deps.newId()}`,
        seq: this.seq,
        kind,
        deviceId: kind === "stale" ? key : null,
        roomId,
        startedAt: at,
        resolvedAt: null,
        lastOkAt,
        local,
      }
      this.rows.set(created.id, created)
      this.open.set(k, created)
    } else if (!on && row !== undefined) {
      row.resolvedAt = at
      this.open.delete(k)
    }
  }

  /** 차례: 열린 줄(시작 새것 먼저) → 해소된 줄(해소 새것 먼저) · 합쳐 ANOMALY_KEEP건 — 넘으면 가장 오래 전에 해소된 줄부터 버림 */
  list(): readonly Alert[] {
    const all: Alert[] = [
      ...this.log.list().map((a): Alert => ({
        id: a.id,
        kind: "metric",
        deviceId: a.deviceId,
        roomId: a.roomId,
        metric: a.metric,
        side: a.side,
        worstValue: a.worstValue,
        repeats: a.repeats,
        startedAt: a.startedAt,
        backInRangeAt: a.backInRangeAt,
        resolvedAt: a.resolvedAt,
        lastOkAt: null,
        local: this.localOf.get(a.id) ?? false,
      })),
      ...[...this.rows.values()].map((r): Alert => ({
        id: r.id,
        kind: r.kind,
        deviceId: r.deviceId,
        roomId: r.roomId,
        metric: null,
        side: null,
        worstValue: null,
        repeats: 0,
        startedAt: r.startedAt,
        backInRangeAt: null,
        resolvedAt: r.resolvedAt,
        lastOkAt: r.lastOkAt,
        local: r.local,
      })),
    ]
    const open = all
      .filter((a) => a.resolvedAt === null)
      .sort((a, b) => b.startedAt - a.startedAt || (a.id < b.id ? -1 : 1))
    const resolved = all
      .filter((a) => a.resolvedAt !== null)
      .sort((a, b) => b.resolvedAt! - a.resolvedAt! || (a.id < b.id ? -1 : 1))
    const keep = Math.max(0, ANOMALY_KEEP - open.length)
    for (const dropped of resolved.slice(keep)) this.rows.delete(dropped.id)
    return [...open, ...resolved.slice(0, keep)]
  }
}
