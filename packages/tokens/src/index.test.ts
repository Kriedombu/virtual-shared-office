import { expect, test } from "vitest"
import { packageName } from "./index.ts"

// 자리 시험 — 값 파일을 뽑는 단계에서 바꾼다
test("패키지 이름", () => {
  expect(packageName).toBe("@vso/tokens")
})
