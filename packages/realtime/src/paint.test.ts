// 화면 알림 차례(paint.ts) — 조용할 때는 다음 그림 차례에 곧바로 · 몰릴 때는 최소 간격에 한 번(검증기록 13 §11-4)
import { PAINT_MIN_GAP_MS } from "@vso/core"
import { expect, test } from "vitest"
import { createPaintScheduler, type PaintEnv } from "./paint.ts"

/** 가짜 시계 — 지연 타이머와 그림 차례(16ms 뒤)를 시각 차례대로 돈다 */
function fakeEnv() {
  let now = 0
  const queue: { at: number; run: () => void }[] = []
  const env: PaintEnv = {
    now: () => now,
    frame: (run) => queue.push({ at: now + 16, run }),
    delay: (run, ms) => queue.push({ at: now + ms, run }),
  }
  const advance = (ms: number) => {
    const end = now + ms
    for (;;) {
      queue.sort((a, b) => a.at - b.at)
      const next = queue[0]
      if (next === undefined || next.at > end) break
      queue.shift()
      now = next.at
      next.run()
    }
    now = end
  }
  return { env, advance, now: () => now }
}

test("조용할 때는 다음 그림 차례에 한 번 — 같은 차례 안 여러 번 바뀌어도 알림 하나", () => {
  const f = fakeEnv()
  const at: number[] = []
  const schedule = createPaintScheduler(
    () => at.push(f.now()),
    PAINT_MIN_GAP_MS,
    f.env
  )
  schedule()
  schedule()
  schedule()
  f.advance(20)
  expect(at).toEqual([16])
})

test("몰릴 때는 최소 간격에 한 번 — 1초에 60번 바뀌어도 알림은 10번 남짓", () => {
  const f = fakeEnv()
  const at: number[] = []
  const schedule = createPaintScheduler(
    () => at.push(f.now()),
    PAINT_MIN_GAP_MS,
    f.env
  )
  for (let i = 0; i < 60; i += 1) {
    schedule()
    f.advance(1000 / 60)
  }
  f.advance(500)
  expect(at.length).toBeGreaterThanOrEqual(8)
  expect(at.length).toBeLessThanOrEqual(11)
  for (let i = 1; i < at.length; i += 1)
    expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(PAINT_MIN_GAP_MS)
})

test("마지막 변화도 빠뜨리지 않는다 — 미룬 알림은 간격이 지난 뒤 첫 그림 차례에", () => {
  const f = fakeEnv()
  let flushed = 0
  const schedule = createPaintScheduler(
    () => (flushed += 1),
    PAINT_MIN_GAP_MS,
    f.env
  )
  schedule()
  f.advance(20)
  schedule() // 앞 알림 4ms 뒤 — 미룸
  f.advance(50)
  expect(flushed).toBe(1)
  f.advance(PAINT_MIN_GAP_MS)
  expect(flushed).toBe(2)
})

test("W2-3 사람이 누른 명령은 간격을 건너뛰고 다음 그림 차례에 — 미뤄 둔 알림도 앞당김", () => {
  const f = fakeEnv()
  const at: number[] = []
  const schedule = createPaintScheduler(
    () => at.push(f.now()),
    PAINT_MIN_GAP_MS,
    f.env
  )
  schedule()
  f.advance(20) // 16에 알림
  schedule() // 20 — 간격 안이라 미룸
  f.advance(5)
  schedule(true) // 25 — 누름: 다음 그림 차례(41)로 앞당김
  f.advance(20)
  expect(at).toEqual([16, 41])
  // 앞당겨 끝난 옛 간격 타이머(116)가 다음 간격을 일찍 끝내지 않음
  f.advance(10) // 51
  schedule() // 간격 안 — 141 뒤 첫 그림 차례
  f.advance(200)
  expect(at).toEqual([16, 41, 157])
})

test("그림 함수가 없는 환경은 지연 0으로", () => {
  const f = fakeEnv()
  const noFrame = { now: f.env.now, delay: f.env.delay }
  let flushed = 0
  const schedule = createPaintScheduler(
    () => (flushed += 1),
    PAINT_MIN_GAP_MS,
    noFrame
  )
  schedule()
  f.advance(0)
  expect(flushed).toBe(1)
})
