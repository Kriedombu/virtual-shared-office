import { expect, test } from "vitest"
import { createTransport as browser } from "./browser.ts"
import { createTransport as native } from "./native.ts"
import { createTransport as sim } from "./sim.ts"

// 자리 시험 — 다시 붙기 · 다시 맞추기 · 이벤트 순서 시험으로 바꾼다
test("진입점마다 어댑터 종류가 다르다", () => {
  expect([browser().kind, native().kind, sim().kind]).toEqual([
    "browser",
    "native",
    "sim",
  ])
  expect(browser().core).toBe("@vso/core")
})
