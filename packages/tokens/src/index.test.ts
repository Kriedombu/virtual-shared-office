import { expect, test } from "vitest"
import * as tokens from "./index.ts"

// 꼴 시험 — 값이 원본과 같은지는 scripts/checks/check-tokens.test.mjs(원본을 읽어 견줌 · TK-11)
test("진입점이 값 묶음을 낸다(TK-10)", () => {
  expect(Object.keys(tokens).sort()).toEqual(
    [
      "color",
      "density",
      "display",
      "fixed",
      "motion",
      "radius",
      "source",
      "space",
    ].sort()
  )
})

test("밀도 셋 · 반경 둘 × 밀도 셋(TK-6)", () => {
  expect(Object.keys(tokens.density)).toEqual(["compact", "regular", "roomy"])
  for (const kind of Object.values(tokens.radius))
    expect(Object.keys(kind)).toEqual(["compact", "regular", "roomy"])
})

test("길이 · 시간은 숫자 · 곡선은 네 수(TK-8)", () => {
  const leaves = (v: unknown): unknown[] =>
    typeof v === "object" && v !== null && !Array.isArray(v)
      ? Object.values(v).flatMap(leaves)
      : [v]
  for (const group of [
    tokens.density,
    tokens.radius,
    tokens.space,
    tokens.display,
  ])
    for (const v of leaves(group)) expect(typeof v).toBe("number")
  for (const v of Object.values(tokens.motion))
    if (Array.isArray(v)) expect(v).toHaveLength(4)
    else expect(typeof v).toBe("number")
})

// 색 역할 값은 테마 모듈 그대로 — 대부분 여섯 자리 색 · 막(backdrop)은 rgb() · 그림자(…-shadow)는 CSS 그림자 글(D-050)
test("색 역할은 라이트 · 다크가 같은 이름 · 값 꼴(TK-7)", () => {
  expect(Object.keys(tokens.color.dark)).toEqual(
    Object.keys(tokens.color.light)
  )
  for (const mode of [tokens.color.light, tokens.color.dark])
    for (const [role, v] of Object.entries(mode))
      if (role.endsWith("shadow")) expect(v).toMatch(/rgba?\(/)
      else expect(v).toMatch(/^#[0-9a-f]{6}$|^rgb\(\d+ \d+ \d+ \/ [\d.]+\)$/)
})
