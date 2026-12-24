import { expect, test } from "vitest"
import { finalSound, josaEul, josaGa, josaRo } from "./josa.ts"

test("D-091 조사 — 한글 끝 글자(받침 없음 · ㄹ · 그 밖)", () => {
  expect(josaRo("관리자")).toBe("로")
  expect(josaRo("일반 사용자")).toBe("로")
  expect(josaRo("서울")).toBe("로")
  expect(josaRo("입주 상담")).toBe("으로")
  expect(josaEul("입주 상담")).toBe("을")
  expect(josaEul("주간 회의")).toBe("를")
  expect(josaGa("회의실")).toBe("이")
  expect(josaGa("라운지")).toBe("가")
})

test("D-091 조사 — 숫자 끝(시각 · 방 번호)과 영문 끝", () => {
  expect(josaRo("00:00-00:16")).toBe("으로")
  expect(josaRo("23:45-23:48")).toBe("로")
  expect(josaRo("09:00-09:30")).toBe("으로")
  expect(josaRo("10:00-10:45")).toBe("로")
  expect(josaRo("10:00-10:13")).toBe("으로")
  expect(josaRo("10:00-10:17")).toBe("로")
  expect(josaEul("포커스룸 1")).toBe("을")
  expect(josaEul("포커스룸 2")).toBe("를")
  expect(josaEul("회의실 A")).toBe("를")
  expect(josaEul("Room L")).toBe("을")
  expect(finalSound("")).toBe("none")
  expect(finalSound("회의실 B ")).toBe("none")
})
