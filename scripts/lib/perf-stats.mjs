// 대량 기기 성능 기록(판정 표 17)의 계산 — 실행기(scripts/perf.mjs)가 잰 표본을 여기서만 셈한다(같은 입력 같은 결과 · perf-stats.test.mjs)
// - 백분위: 가장 가까운 순위(nearest-rank) — simulator `src/perf.ts`와 같은 꼴
// - 떨어뜨린 프레임(사람이 정할 것 5번 · D-029): rAF 간격마다 한 프레임 길이의 1.5배를 넘으면 round(간격 ÷ 프레임) − 1을 빠뜨린 수로 셈 · 몫 = 빠뜨린 수 ÷ 기대 프레임 수
// - 늘지 않음(사람이 정할 것 4번 · D-029): 앞 1분(데우기)을 빼고, 마지막 3분 평균이 2-4분째 평균보다 몇 % 큰지

/** 가장 가까운 순위 백분위 — 정렬한 배열에서 */
export function nearestRank(sorted, p) {
  if (sorted.length === 0) return null
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length))
  return sorted[rank - 1]
}

/** 분포 — 수 · p50 · p95 · p99 · 최대 */
export function distribution(values) {
  const sorted = Float64Array.from(values).sort()
  return {
    count: sorted.length,
    p50: nearestRank(sorted, 50),
    p95: nearestRank(sorted, 95),
    p99: nearestRank(sorted, 99),
    max: sorted.length === 0 ? null : sorted[sorted.length - 1],
  }
}

/** 한 프레임 길이 — rAF 간격의 중앙값(화면 재생률을 잰 값) */
export function frameLength(intervals) {
  return distribution(intervals).p50
}

/** 떨어뜨린 프레임 — intervals는 rAF 사이 간격(ms) */
export function droppedFrames(intervals, frameMs) {
  let dropped = 0
  let elapsed = 0
  for (const gap of intervals) {
    elapsed += gap
    if (gap > frameMs * 1.5) dropped += Math.round(gap / frameMs) - 1
  }
  const expected = elapsed / frameMs
  return {
    frameMs,
    dropped,
    expected: Math.round(expected),
    ratio: expected === 0 ? 0 : dropped / expected,
  }
}

/** 정한 시간 창(초)마다 떨어뜨린 몫 중 가장 나쁜 창 — 60초 창(0-다 설계안 6절) */
export function worstWindow(intervals, frameMs, windowMs = 60_000) {
  let worst = null
  let start = 0
  let bucket = []
  let acc = 0
  const flush = () => {
    if (bucket.length === 0) return
    const d = droppedFrames(bucket, frameMs)
    if (worst === null || d.ratio > worst.ratio)
      worst = { ...d, fromMs: start, toMs: start + acc }
  }
  for (const gap of intervals) {
    bucket.push(gap)
    acc += gap
    if (acc >= windowMs) {
      flush()
      start += acc
      acc = 0
      bucket = []
    }
  }
  // 창 하나를 다 채우지 못한 끝 조각은 넣지 않는다(짧은 조각의 몫은 흔들림이 크다)
  if (worst === null) flush()
  return worst
}

const mean = (xs) =>
  xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length

/**
 * 늘지 않음 — 초마다 표본(t: 시작부터 초)에서 field의 2-4분째 평균과 마지막 3분 평균 · 늘어난 %.
 * 표본이 6분보다 짧으면 두 창이 겹쳐 뜻이 없으므로 null
 */
export function growth(samples, field, totalSeconds) {
  if (totalSeconds < 360) return null
  const pick = (from, to) =>
    samples.filter((s) => s.t >= from && s.t < to).map((s) => s[field])
  const early = mean(pick(60, 240))
  const late = mean(pick(totalSeconds - 180, totalSeconds + 1))
  if (early === null || late === null) return null
  return {
    early,
    late,
    percent: early === 0 ? null : ((late - early) / early) * 100,
  }
}

/** 데우기 뒤 표본의 최대 */
export function maxAfter(samples, field, warmSeconds) {
  let max = null
  for (const s of samples)
    if (s.t >= warmSeconds && (max === null || s[field] > max)) max = s[field]
  return max
}

/** 맥이 잠들었는지 — 벽시계와 단조 시계가 벌어진 ms(판정 표 17 PF-8 · 0-나 5-14) */
export const SLEEP_LIMIT_MS = 1000

export function clockDrift({ wallStart, wallEnd, monoStart, monoEnd }) {
  return Math.abs(wallEnd - wallStart - (monoEnd - monoStart))
}
