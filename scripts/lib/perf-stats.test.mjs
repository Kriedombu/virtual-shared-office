// 대량 기기 성능 기록의 계산(perf-stats.mjs) — 판정 표 17 「사람이 정할 것」 4 · 5번의 셈이 같은 입력에 같은 결과인지
import assert from "node:assert/strict"
import test from "node:test"

import {
  clockDrift,
  distribution,
  droppedFrames,
  frameLength,
  growth,
  maxAfter,
  nearestRank,
  worstWindow,
} from "./perf-stats.mjs"

test("가장 가까운 순위 백분위 — simulator src/perf.ts와 같은 꼴", () => {
  assert.equal(nearestRank([1, 2, 3, 4, 5], 50), 3)
  assert.equal(nearestRank([1, 2, 3, 4, 5], 95), 5)
  assert.equal(nearestRank([], 50), null)
  assert.deepEqual(distribution([5, 1, 4, 2, 3]), {
    count: 5,
    p50: 3,
    p95: 5,
    p99: 5,
    max: 5,
  })
})

test("떨어뜨린 프레임 — 1.5배를 넘는 간격만 · round(간격 ÷ 프레임) − 1", () => {
  const f = 16
  // 고른 60프레임 + 50ms 하나(빠뜨린 2) + 24ms 하나(1.5배 = 24 — 넘지 않음)
  const gaps = [...Array(60).fill(f), 50, 24]
  assert.equal(frameLength(gaps), f)
  const d = droppedFrames(gaps, f)
  assert.equal(d.dropped, 2)
  assert.equal(d.expected, 65) // (960 + 74) ÷ 16 = 64.6
  assert.equal(d.ratio, 2 / (1034 / 16))
})

test("가장 나쁜 60초 창 — 끝의 짧은 조각은 넣지 않음", () => {
  // 정수 프레임(16ms)으로 창 경계를 정확히 맞춘다
  const f = 16
  const calm = Array(3750).fill(f) // 60초
  // 30초 + 빠뜨림 3 × 300(19.2초) + 10.8초 = 60초
  const bad = [
    ...Array(1875).fill(f),
    ...Array(300).fill(4 * f),
    ...Array(675).fill(f),
  ]
  const tail = Array(10).fill(10 * f) // 짧은 끝 조각 — 넣지 않음
  const w = worstWindow([...calm, ...bad, ...tail], f)
  assert.equal(w.dropped, 900)
  assert.equal(w.fromMs, 60_000)
  assert.equal(w.toMs, 120_000)
})

test("늘지 않음 — 2-4분째 평균과 마지막 3분 평균 · 6분보다 짧으면 null", () => {
  const samples = Array.from({ length: 600 }, (_, t) => ({
    t,
    heap: t < 300 ? 100 : 110,
  }))
  const g = growth(samples, "heap", 600)
  assert.equal(g.early, 100)
  assert.equal(g.late, 110)
  assert.ok(Math.abs(g.percent - 10) < 1e-9)
  assert.equal(growth(samples.slice(0, 300), "heap", 300), null)
})

test("데우기 뒤 최대 · 벽시계와 단조 시계 차이(잠듦)", () => {
  const s = [
    { t: 10, q: 99 },
    { t: 70, q: 3 },
    { t: 80, q: 5 },
  ]
  assert.equal(maxAfter(s, "q", 60), 5)
  assert.equal(
    clockDrift({
      wallStart: 0,
      wallEnd: 61_000,
      monoStart: 0,
      monoEnd: 60_000,
    }),
    1000
  )
})
