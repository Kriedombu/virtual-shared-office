import { expect, test } from "vitest"
import { packageName } from "./index.ts"

// 자리 시험 — 먼저 순서 2의 판정 표(C-1부터 C-11까지) 시험으로 바꾼다
test("패키지 이름", () => {
  expect(packageName).toBe("@vso/core")
})
