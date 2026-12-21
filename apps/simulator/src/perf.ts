// 대량 기기 성능 기록(판정 표 17 — 서버 PF-9 - PF-12 · 실시간 전달 PF-13 - PF-16)의 서버 안 기록기
// - 검토 모드에서만 서버 옵션 `perf`로 넘긴다(일반 실행 · 데모 모드의 진입점 main.ts는 넘기지 않는다)
// - 세는 것: 기기 시뮬레이터가 낸 보고 · 상태 저장소에 닿은 보고 · 받아들인 보고 · 거절한 보고 · 구독자 연결에 다 쓴 상태 이벤트
// - 실시간 전달 구간: 상태 저장소가 보고를 받은 때(보고 처리 시작) → 그 상태 이벤트를 구독자 연결에 다 쓴 때(aedes 발행 콜백 — 모든 구독자의 쓰기 콜백 뒤)
//   두 끝 모두 이 프로세스의 단조 시계(performance.now) 하나로 잰다(PF-13 · PF-28 — 서로 다른 실행 환경의 시각을 빼지 않음)
// - 표본은 미리 잡은 고정 크기 버퍼에 모은다 — 재는 동안 메모리가 늘지 않게(PF-16). 넘치면 버리고 그 수를 센다
import { performance } from "node:perf_hooks"

/** 표본 버퍼 크기 — 1,000대 × 1초 × 10분 = 60만에 넉넉히 */
export const PERF_SAMPLE_CAPACITY = 1_500_000

export type PerfCounts = {
  /** 기기 시뮬레이터가 낸 보고 */
  readonly emitted: number
  /** 상태 저장소에 닿은 보고 */
  readonly arrived: number
  readonly accepted: number
  readonly rejected: number
  /** 구독자 연결에 다 쓴 상태 이벤트 */
  readonly written: number
}

export type PerfEnd = "written" | "accepted"

export class PerfRecorder {
  private counts = {
    emitted: 0,
    arrived: 0,
    accepted: 0,
    rejected: 0,
    written: 0,
  }

  private readonly samples: Float64Array

  private size = 0

  private overflow = 0

  private on = true

  /**
   * 전달 구간의 끝 — 기본은 구독자 연결에 다 쓴 때(`written`).
   * `accepted`는 위반 주입(PF-13): 끝을 상태 저장소 반영 직후로 옮겨 값이 달라지는지 본다
   */
  readonly end: PerfEnd

  constructor(opts: { capacity?: number; end?: PerfEnd } = {}) {
    this.samples = new Float64Array(opts.capacity ?? PERF_SAMPLE_CAPACITY)
    this.end = opts.end ?? "written"
  }

  /** 기록 켜기 · 끄기 — 끄면 세지도 재지도 않는다(재기 켬 · 끔 처리량 견줌 — PF-16) */
  enable(on: boolean): void {
    this.on = on
  }

  /** 세기와 표본을 비운다(데우기 뒤 본 측정 시작) */
  clear(): void {
    this.counts = {
      emitted: 0,
      arrived: 0,
      accepted: 0,
      rejected: 0,
      written: 0,
    }
    this.size = 0
    this.overflow = 0
  }

  reportEmitted(): void {
    if (this.on) this.counts.emitted += 1
  }

  /** 보고 처리 시작 — 구간의 앞 끝(단조 시계)을 돌려준다 */
  reportArrived(): number {
    if (this.on) this.counts.arrived += 1
    return performance.now()
  }

  reportRejected(): void {
    if (this.on) this.counts.rejected += 1
  }

  reportAccepted(start: number): void {
    if (!this.on) return
    this.counts.accepted += 1
    if (this.end === "accepted") this.sample(performance.now() - start)
  }

  stateWritten(start: number): void {
    if (!this.on) return
    this.counts.written += 1
    if (this.end === "written") this.sample(performance.now() - start)
  }

  private sample(ms: number): void {
    if (this.size < this.samples.length) {
      this.samples[this.size] = ms
      this.size += 1
    } else this.overflow += 1
  }

  snapshot(): PerfCounts {
    return { ...this.counts }
  }

  /** 지금까지 모은 표본 수 — 데우기 경계를 적는 데 쓴다 */
  sampleCount(): number {
    return this.size
  }

  /** from 번째 표본부터의 분포(정렬한 사본으로 — 기록 버퍼는 그대로) */
  latency(from = 0): LatencyStats {
    return latencyStats(
      this.samples.subarray(Math.min(from, this.size), this.size),
      this.overflow
    )
  }
}

export type LatencyStats = {
  readonly count: number
  readonly overflow: number
  readonly p50: number | null
  readonly p95: number | null
  readonly p99: number | null
  readonly max: number | null
}

/** 가장 가까운 순위(nearest-rank) 백분위 */
export function percentile(
  sorted: ArrayLike<number>,
  p: number
): number | null {
  if (sorted.length === 0) return null
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length))
  return sorted[rank - 1] ?? null
}

export function latencyStats(values: Float64Array, overflow = 0): LatencyStats {
  const sorted = Float64Array.from(values).sort()
  return {
    count: sorted.length,
    overflow,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted.length === 0 ? null : (sorted[sorted.length - 1] ?? null),
  }
}
