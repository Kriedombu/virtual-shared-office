import { expect, test } from "vitest"
import { describeSimulator } from "./index.ts"

// 자리 시험 — simulator 통합 시험으로 바꾼다
test("core만 가져다 쓴다", () => {
  expect(describeSimulator()).toEqual({
    simulator: "@vso/simulator",
    core: "@vso/core",
  })
})
