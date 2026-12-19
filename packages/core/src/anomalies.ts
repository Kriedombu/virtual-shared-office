// 이상 기록 규칙 — 판정 표 03 S-61-S-65 · 판정 표 07 「사람이 정할 것」 12 · 13 · 18번(D-035) · 계약 1.6.0(CR-07)
// 서버(apps/simulator)와 웹 W-1 로컬 시뮬레이션이 같은 규칙으로 「지금 · 오늘 해소됨 · 같은 이상 묶기 · 확인」을 그리도록 한 벌만 둔다.
// 받아들인 기기 보고만 넣는다(부르는 쪽 몫 — 거절된 보고 · 늦은 옛 보고로는 줄을 만들지 않음 · S-61)
// - 기준은 THRESHOLDS(exceedOf — 경계 값 자체는 넘음이 아님 · D-026). 해소 대기 · 보관 건수도 thresholds.ts 상수
// - 같은 기기 · 같은 지표는 해소될 때까지 한 줄 — 돌아왔다 다시 넘으면 repeats +1(S-62 · I10)
// - 해소 = 기준 안으로 돌아와 해소 대기(30초)를 지남 · 해소 시각 = 돌아온 때. 대기 끝에 그 기기의 마지막 보고가 「끊김」(DEVICE_STALE_MS)보다
//   오래됐으면 해소로 치지 않는다(열린 채) · 끊김 뒤 처음 보고는 대기를 새로 시작한다(보고가 없는 동안을 「기준 안」으로 치지 않음 — [추가])
// - 보관: 열린 줄 + 해소된 줄 200건까지 · 넘으면 가장 오래 전에 해소된 줄부터 버림(열린 줄은 버리지 않음 — S-64)
// - 확인은 처음 것만 남긴다(다른 사람이 덮지 않음) · 확인해도 열린 줄은 열린 채(S-63). 누가 확인할 수 있는지는 permission.ts canAckAnomaly(C-13)
// 시계 · 타이머 · ID는 부르는 쪽이 넘긴다(이 패키지 규칙 — 같은 입력이면 같은 결과). 서버는 서버 시계 · 세대 타이머 · `anm-<UUID>`
import type { Device, DeviceValues } from "./domain.ts"
import {
  ANOMALY_KEEP,
  ANOMALY_RESOLVE_WAIT_MS,
  exceedOf,
  type Exceed,
  type Metric,
} from "./thresholds.ts"
import { DEVICE_STALE_MS } from "./values.ts"

export type AnomalyAck = {
  readonly userId: string
  readonly name: string
  readonly role: "admin" | "operator"
  readonly at: number
}

export type Anomaly = {
  readonly id: string
  /** 만든 차례(같은 때의 줄 가리기) */
  readonly seq: number
  readonly deviceId: string
  readonly roomId: string | null
  readonly metric: Metric
  readonly side: Exceed["side"]
  readonly limit: number
  readonly startedAt: number
  worstValue: number
  repeats: number
  backInRangeAt: number | null
  resolvedAt: number | null
  ack: AnomalyAck | null
  /** 그 기기의 마지막 받아들인 보고 때(끊김 판단 — 계약 응답에 내지 않음) */
  lastSeenAt: number
}

export type AnomalyDeps = {
  /** 지금(epoch ms) — 해소 대기가 끝날 때 끊김을 본다 */
  readonly now: () => number
  /** ms 뒤에 fn — 서버는 세대 타이머, 웹 로컬 시뮬레이션은 그 시계의 타이머 */
  readonly after: (ms: number, fn: () => void) => void
  /** 새 줄의 ID */
  readonly newId: () => string
}

/** 기기 값에서 기준을 보는 지표와 값 — 환경 센서 셋 · 콘센트 전력. 다른 기기는 없음 */
function metricsOf(values: DeviceValues): [Metric, number][] {
  if (values.kind === "envSensor")
    return [
      ["pm25", values.pm25],
      ["humidity", values.humidity],
      ["temperature", values.temperature],
    ]
  if (values.kind === "outlet") return [["outletWatts", values.watts]]
  return []
}

const worse = (side: Exceed["side"], value: number, than: number) =>
  side === "high" ? value > than : value < than

export class AnomalyLog {
  private readonly rows = new Map<string, Anomaly>()
  /** 기기 · 지표 → 열린 줄 */
  private readonly open = new Map<string, Anomaly>()
  private seq = 0
  private readonly deps: AnomalyDeps

  constructor(deps: AnomalyDeps) {
    this.deps = deps
  }

  /** 받아들인 보고 하나 — 지표마다 줄을 만들거나 고친다 */
  observe(device: Device, values: DeviceValues, at: number): void {
    for (const [metric, value] of metricsOf(values))
      this.step(device, metric, value, at)
  }

  private step(device: Device, metric: Metric, value: number, at: number) {
    const key = `${device.id}|${metric}`
    const e = exceedOf(metric, value)
    const row = this.open.get(key)
    if (row !== undefined) {
      const gap = at - row.lastSeenAt > DEVICE_STALE_MS
      row.lastSeenAt = at
      if (e !== undefined) {
        // 열린 줄 동안 다시 넘음 — 새 줄 없이 한 줄에(S-62)
        if (row.backInRangeAt !== null) {
          row.repeats += 1
          row.backInRangeAt = null
        }
        if (e.side === row.side && worse(row.side, value, row.worstValue))
          row.worstValue = value
      } else if (row.backInRangeAt === null || gap) {
        row.backInRangeAt = at
        this.waitResolve(row, at)
      }
      return
    }
    if (e === undefined) return
    this.seq += 1
    const created: Anomaly = {
      id: this.deps.newId(),
      seq: this.seq,
      deviceId: device.id,
      roomId: device.roomId ?? null,
      metric,
      side: e.side,
      limit: e.limit,
      startedAt: at,
      worstValue: value,
      repeats: 0,
      backInRangeAt: null,
      resolvedAt: null,
      ack: null,
      lastSeenAt: at,
    }
    this.rows.set(created.id, created)
    this.open.set(key, created)
    this.prune()
  }

  /** 해소 대기 — 그때까지 다시 넘지 않았고(같은 돌아온 때) 기기가 끊기지 않았으면 해소(해소 시각 = 돌아온 때) */
  private waitResolve(row: Anomaly, backAt: number): void {
    this.deps.after(ANOMALY_RESOLVE_WAIT_MS, () => {
      if (row.resolvedAt !== null || row.backInRangeAt !== backAt) return
      if (this.deps.now() - row.lastSeenAt > DEVICE_STALE_MS) return
      row.resolvedAt = backAt
      this.open.delete(`${row.deviceId}|${row.metric}`)
      this.prune()
    })
  }

  /** 보관 건수를 넘으면 가장 오래 전에 해소된 줄부터 버린다 — 열린 줄은 버리지 않는다 */
  private prune(): void {
    if (this.rows.size <= ANOMALY_KEEP) return
    const resolved = [...this.rows.values()]
      .filter((r) => r.resolvedAt !== null)
      .sort((a, b) => a.resolvedAt! - b.resolvedAt! || a.seq - b.seq)
    for (const r of resolved) {
      if (this.rows.size <= ANOMALY_KEEP) break
      this.rows.delete(r.id)
    }
  }

  get(id: string): Anomaly | undefined {
    return this.rows.get(id)
  }

  /** 확인 — 처음 확인만 남긴다(이미 확인됐으면 그대로) · 열린 줄은 열린 채 */
  ack(id: string, ack: AnomalyAck): Anomaly | undefined {
    const row = this.rows.get(id)
    if (row === undefined) return undefined
    if (row.ack === null) row.ack = ack
    return row
  }

  /** 차례: 열린 줄(startedAt 새것 먼저) → 해소된 줄(resolvedAt 새것 먼저) */
  list(): readonly Anomaly[] {
    const all = [...this.rows.values()]
    const open = all
      .filter((r) => r.resolvedAt === null)
      .sort((a, b) => b.startedAt - a.startedAt || b.seq - a.seq)
    const resolved = all
      .filter((r) => r.resolvedAt !== null)
      .sort((a, b) => b.resolvedAt! - a.resolvedAt! || b.seq - a.seq)
    return [...open, ...resolved]
  }
}
