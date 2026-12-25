// 모바일 둘러보기 계산(D-081) — 단계 · 밝힌 칸 · 카드 자리 · 스크롤
import { describe, expect, test } from "vitest"

import {
  clipHole,
  holeOf,
  placeCard,
  sameBox,
  scrollDelta,
  TOUR_ROWS,
  tourSteps,
  unionBox,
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

describe("D-099 밝힌 칸 — 내용 영역 · 여럿 · 카드와 겹침", () => {
  const area = { top: 24, bottom: 800 - 72 }
  test("탭 막대 · 시스템 내비게이션(내용 영역 아래)과 상태 줄(위)로 나가지 않음", () => {
    const tall = { top: 10, left: 0, width: 360, height: 900 }
    const h = holeOf(tall, 4, VIEW, area)
    expect(h).toEqual({ top: 24, left: 0, width: 360, height: 704 })
    expect((h?.top ?? 0) + (h?.height ?? 0)).toBe(area.bottom)
    // 탭 막대 뒤에만 있는 칸은 없음
    expect(
      holeOf({ top: 740, left: 0, width: 50, height: 30 }, 4, VIEW, area)
    ).toBeUndefined()
  })
  test("칩 줄 + 알림 줄 여럿을 덮는 한 칸", () => {
    expect(
      unionBox([
        { top: 100, left: 16, width: 328, height: 40 },
        { top: 220, left: 16, width: 328, height: 80 },
        { top: 300, left: 16, width: 328, height: 80 },
      ])
    ).toEqual({ top: 100, left: 16, width: 328, height: 280 })
    expect(unionBox([])).toBeUndefined()
  })
  test("카드와 겹친 몫을 잘라 냄 — 큰 쪽을 남기고 카드가 다 덮으면 없음", () => {
    const hole = { top: 24, left: 0, width: 360, height: 704 }
    // 카드가 아래쪽 — 위 몫을 남김
    expect(clipHole(hole, { top: 500, height: 200 }, 4)).toEqual({
      ...hole,
      height: 500 - 4 - 24,
    })
    // 카드가 위쪽 — 아래 몫을 남김
    expect(clipHole(hole, { top: 32, height: 200 }, 4)).toEqual({
      ...hole,
      top: 236,
      height: 728 - 236,
    })
    // 겹치지 않으면 그대로 · 다 덮으면 없음
    const small = { top: 100, left: 0, width: 360, height: 40 }
    expect(clipHole(small, { top: 160, height: 200 }, 4)).toBe(small)
    expect(clipHole(small, { top: 90, height: 200 }, 4)).toBeUndefined()
    // 카드 자리와 자른 칸이 겹치지 않음(placeCard가 큰 칸 위에 카드를 올린 경우)
    const p = placeCard({ ...BASE, hole, cardHeight: 220 })
    const cut = clipHole(hole, { top: p.top, height: 220 }, 4)
    expect(cut).toBeDefined()
    const cutBottom = (cut?.top ?? 0) + (cut?.height ?? 0)
    expect(cutBottom <= p.top || (cut?.top ?? 0) >= p.top + 220).toBe(true)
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
