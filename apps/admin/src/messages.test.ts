import { expect, test } from "vitest"
import { messages } from "./messages.ts"

// 자리 시험 — 화면 시험이 생기면 바꾼다
test("화면에 지원자 개인 데모 표시가 있다", () => {
  expect(messages.demoNotice).toBe("지원자 개인 데모")
})
