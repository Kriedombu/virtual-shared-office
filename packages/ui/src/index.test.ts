import { expect, test } from "vitest"
import { packageName } from "./index.ts"

// 자리 시험 — 관제 부품 시험으로 바꾼다
test("패키지 이름", () => {
  expect(packageName).toBe("@vso/ui")
})
