// 모바일 둘러보기 계산(D-081) — 단계 · 밝힌 칸 · 카드 자리 · 스크롤
import { describe, expect, test } from "vitest"

import {
  holeOf,
  placeCard,
  sameBox,
  scrollDelta,
  TOUR_ROWS,
  tourSteps,
} from "./tour.ts"

const VIEW = { width: 360, height: 800 }
const BASE = { view: VIEW, gap: 8, safeTop: 24, safeBottom: 72 }

describe("D-081 둘러보기 단계", () => {
  test("첫 안내 + 줄 여덟 · 탭 차례(기기 → 알림 → 예약) · n / total", () => {
    const steps = tourSteps("admin")
    expect(steps[0]).toEqual({ kind: "intro" })
    expect(steps).toHaveLength(TOUR_ROWS.length + 1)
    const tabs = steps.flatMap((s) => (s.kind === "step" ? [s.tab] : []))
    expect(tabs).toEqual([
      "control",
      "control",
      "control",
      "control",
      "alerts",
      "alerts",
      "rooms",
      "rooms",
    ])
    const last = steps.at(-1)
    expect(last?.kind === "step" && [last.n, last.total]).toEqual([8, 8])
  })
})

describe("D-081 밝힌 칸", () => {
  test("둘레를 넓히고 화면 안으로 자름 · 화면 밖이면 없음", () => {
    expect(
      holeOf({ top: 100, left: 16, width: 328, height: 40 }, 4, VIEW)
    ).toEqual({ top: 96, left: 12, width: 336, height: 48 })
    expect(
      holeOf({ top: -10, left: -2, width: 50, height: 30 }, 4, VIEW)
    ).toEqual({ top: 0, left: 0, width: 52, height: 24 })
    expect(
      holeOf({ top: 900, left: 0, width: 50, height: 30 }, 4, VIEW)
    ).toBeUndefined()
  })
  test("같은 칸(한 점 안 차이)", () => {
    const [top, left, width, height] = [1, 1, 10, 10]
    const a = { top, left, width, height }
    expect(sameBox(a, { ...a, top: 1.4 })).toBe(true)
    expect(sameBox(a, { ...a, top: 3 })).toBe(false)
    expect(sameBox(undefined, undefined)).toBe(true)
    expect(sameBox(a, undefined)).toBe(false)
  })
})

describe("D-081 카드 자리", () => {
  test("들어가면 아래 · 아래가 모자라면 위 · 짚을 곳 없으면 가운데", () => {
    const hole = { top: 100, left: 12, width: 336, height: 48 }
    expect(placeCard({ ...BASE, hole, cardHeight: 200 })).toEqual({
      top: 156,
      side: "below",
    })
    const low = { top: 600, left: 12, width: 336, height: 48 }
    expect(placeCard({ ...BASE, hole: low, cardHeight: 200 })).toEqual({
      top: 392,
      side: "above",
    })
    const c = placeCard({ ...BASE, hole: undefined, cardHeight: 200 })
    expect(c.side).toBe("center")
    expect(c.top).toBe(300)
  })
  test("카드는 짚은 곳과 겹치지 않음(들어갈 때) · 안전 영역 · 탭 막대를 넘지 않음", () => {
    for (let top = 30; top <= 650; top += 20) {
      const hole = { top, left: 12, width: 336, height: 48 }
      const p = placeCard({ ...BASE, hole, cardHeight: 220 })
      expect(p.top).toBeGreaterThanOrEqual(BASE.safeTop + BASE.gap)
      expect(p.top + 220).toBeLessThanOrEqual(
        VIEW.height - BASE.safeBottom - BASE.gap
      )
      const overlap = p.top < top + 48 && p.top + 220 > top
      expect(overlap).toBe(false)
    }
  })
})

describe("D-081 스크롤", () => {
  test("카드와 함께 보이면 0 · 아니면 짚은 곳 위를 화면 높이 40% 자리로(위에 붙은 위 줄 밑에 가리지 않게)", () => {
    const card = 200
    expect(
      scrollDelta({
        ...BASE,
        cardHeight: card,
        target: { top: 120, left: 0, width: 300, height: 40 },
      })
    ).toBe(0)
    const down = scrollDelta({
      ...BASE,
      cardHeight: card,
      target: { top: 1200, left: 0, width: 300, height: 40 },
    })
    expect(down).toBe(1200 - 320)
    const up = scrollDelta({
      ...BASE,
      cardHeight: card,
      target: { top: -300, left: 0, width: 300, height: 40 },
    })
    expect(up).toBe(-620)
  })
})
