// 데모 안내 둘러보기(D-083 — 사용자 웹 shell/tour.test.ts를 옮김) · 판정 표 10 AD-76
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { SCENARIOS } from "./guide.ts"
import {
  holeOf,
  isSettled,
  placeCard,
  tourSelector,
  tourSteps,
} from "./tour.ts"

const view = { width: 1280, height: 800 }
const card = { width: 360, height: 240 }
const base = { card, view, gap: 16, margin: 16 }

describe("AD-76 데모 안내 둘러보기 — 단계", () => {
  it("첫 안내 하나 + 시나리오 줄 모두(차례 그대로 · 1부터 번호)", () => {
    const steps = tourSteps("admin")
    const rows = SCENARIOS.flatMap((s) => s.steps.map((x) => x.id))
    expect(steps[0]).toEqual({ kind: "intro" })
    expect(
      steps.slice(1).map((s) => (s.kind === "step" ? s.step.id : ""))
    ).toEqual(rows)
    expect(steps.slice(1).map((s) => (s.kind === "step" ? s.n : 0))).toEqual(
      rows.map((_, i) => i + 1)
    )
  })
  it("첫 안내는 짚을 곳이 없고 줄마다 그 화면의 data-part", () => {
    const steps = tourSteps("admin")
    expect(tourSelector(steps[0]!)).toBeUndefined()
    for (const s of steps.slice(1))
      if (s.kind === "step")
        expect(tourSelector(s)).toBe(
          // 다른 앱으로 이어 보는 줄(flow-kiosk — D-095)은 짚을 곳이 없음
          s.step.parts.length === 0
            ? undefined
            : s.step.parts.map((p) => `[data-part="${p}"]`).join(", ")
        )
  })
  it("짚을 곳(data-part)이 그 화면 소스에 있음 — 화면을 고쳐 표지가 사라지면 빨강", () => {
    const sources = [
      "Status",
      "Usage",
      "Users",
      "Terminals",
      "ControlLog",
      "Rules",
      "Suggestions",
    ]
      .map((n) =>
        readFileSync(new URL(`../screens/${n}.tsx`, import.meta.url), "utf8")
      )
      .join("\n")
    for (const sc of SCENARIOS)
      for (const st of sc.steps)
        for (const part of st.parts)
          // data-part="…" · "data-part": "…" · 조건 식 안 "…" 모두 따옴표 안 글
          expect(sources.includes(`"${part}"`), `${st.id} ${part}`).toBe(true)
  })
  it("목록 화면 단계는 빈 상태도 짚음 — 처음 상태(명령 0건 · 모두 지움)에도 볼 곳이 있음", () => {
    const listSteps = SCENARIOS.flatMap((s) => s.steps).filter((st) =>
      st.parts.some((p) => p.endsWith("-table") && p !== "users-table")
    )
    expect(listSteps.length).toBe(4)
    for (const st of listSteps)
      expect(
        st.parts.some((p) => p.endsWith("-empty")),
        st.id
      ).toBe(true)
  })
  it("가는 곳은 모두 이 앱 안 주소(이어 보기 줄은 가는 곳 없음 — D-095)", () => {
    for (const sc of SCENARIOS)
      for (const st of sc.steps)
        expect(
          st.href === undefined ? st.next : st.href.startsWith("/"),
          st.id
        ).toBeTruthy()
  })
})

describe("AD-76 데모 안내 둘러보기 — 설명 카드 자리", () => {
  it("짚을 곳이 없으면 가운데", () => {
    expect(placeCard({ ...base, hole: undefined })).toEqual({
      top: 280,
      left: 460,
      side: "center",
    })
  })
  it("오른쪽에 자리가 있으면 오른쪽 · 위 끝을 맞춤", () => {
    const hole = { top: 100, left: 100, width: 400, height: 200 }
    expect(placeCard({ ...base, hole })).toEqual({
      top: 100,
      left: 516,
      side: "right",
    })
  })
  it("오른쪽이 모자라면 왼쪽", () => {
    const hole = { top: 100, left: 800, width: 400, height: 200 }
    expect(placeCard({ ...base, hole }).side).toBe("left")
  })
  it("옆이 모두 모자라면 아래 → 위 · 카드는 짚은 곳과 겹치지 않음", () => {
    const wide = { top: 100, left: 40, width: 1200, height: 200 }
    const p = placeCard({ ...base, hole: wide })
    expect(p.side).toBe("bottom")
    expect(p.top).toBe(316)
    const low = { top: 500, left: 40, width: 1200, height: 280 }
    const q = placeCard({ ...base, hole: low })
    expect(q.side).toBe("top")
    expect(q.top + card.height).toBeLessThanOrEqual(low.top - 16)
  })
  it("어디에도 들어가지 않으면 오른쪽 아래에 붙임", () => {
    const all = { top: 20, left: 20, width: 1240, height: 760 }
    expect(placeCard({ ...base, hole: all })).toEqual({
      top: 544,
      left: 904,
      side: "dock",
    })
  })
  it("좁은 화면 · 볼 곳이 아래쪽이면 위에 붙임(아래 「예약하기」 막대)", () => {
    const narrow = { width: 360, height: 800 }
    const bar = { top: 720, left: 0, width: 360, height: 72 }
    expect(
      placeCard({
        ...base,
        view: narrow,
        card: { width: 328, height: 240 },
        hole: bar,
      })
    ).toEqual({ top: 16, left: 16, side: "dock" })
  })
  it("좁은 화면(640 미만)은 아래에 붙임 · 왼쪽 여백", () => {
    const narrow = { width: 360, height: 800 }
    const hole = { top: 100, left: 16, width: 328, height: 200 }
    expect(
      placeCard({
        ...base,
        view: narrow,
        card: { width: 328, height: 240 },
        hole,
      })
    ).toEqual({ top: 544, left: 16, side: "dock" })
  })
  it("밝힐 칸은 여백을 더하고 화면 안으로 자름 · 화면 밖이면 없음", () => {
    expect(
      holeOf({ top: 4, left: 10, width: 100, height: 50 }, 8, view)
    ).toEqual({
      top: 0,
      left: 2,
      width: 116,
      height: 62,
    })
    expect(
      holeOf({ top: 900, left: 10, width: 100, height: 50 }, 8, view)
    ).toBeUndefined()
  })
})

describe("D-108 멈춤 판정 — 화면 밖 짚은 곳은 그대로로 세지 않음", () => {
  const base = {
    found: true,
    visible: true,
    now: 1000,
    rawSince: 0,
    foundAt: 0,
  }
  it("보이고 150ms 그대로면 멈춤", () => {
    expect(isSettled(base, 150, 1500)).toBe(true)
    expect(isSettled({ ...base, rawSince: 900 }, 150, 1500)).toBe(false)
  })
  it("화면 밖(스크롤로 데려오는 중)이면 그대로여도 멈추지 않음 — 찾은 뒤 1500ms에야", () => {
    expect(isSettled({ ...base, visible: false }, 150, 1500)).toBe(false)
    expect(isSettled({ ...base, visible: false, now: 1500 }, 150, 1500)).toBe(
      true
    )
  })
  it("단계를 연 지 오래여도 찾은 때부터 잼", () => {
    expect(isSettled({ ...base, foundAt: 950 }, 150, 1500)).toBe(false)
  })
  it("찾지 못했으면 멈추지 않음", () => {
    expect(isSettled({ ...base, found: false }, 150, 1500)).toBe(false)
    expect(isSettled({ ...base, foundAt: undefined }, 150, 1500)).toBe(false)
  })
})
