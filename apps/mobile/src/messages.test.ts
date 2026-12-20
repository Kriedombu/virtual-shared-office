// 판정 표 15 MB-10 · MB-11 — 화면 문구 한 파일
import { expect, test } from "vitest"
import { messages, ro } from "./messages.ts"

function strings(x: unknown): string[] {
  if (typeof x === "string") return [x]
  if (typeof x === "object" && x !== null)
    return Object.values(x).flatMap(strings)
  return []
}

test("MB-10 「지원자 개인 데모」 · 함께 쓰는 데모 한 줄", () => {
  expect(messages.demoNotice).toBe("지원자 개인 데모")
  expect(messages.sharedNotice).toContain("04:00")
})

test("MB-11 범위는 하이픈 — 물결표 · 반각 물결을 쓰지 않는다", () => {
  const all = strings(messages)
  expect(all.length).toBeGreaterThan(50)
  for (const s of all) expect(s).not.toMatch(/[~∼〜]/)
  expect(messages.control.setpointRange(16, 30)).toBe("16-30℃")
})

test("조사 (으)로 — 받침 없음 · ㄹ 받침은 「로」 · 그 밖의 받침은 「으로」(데모 계정 라벨 셋 · 검증기록 16 §5)", () => {
  for (const label of ["관리자", "운영자", "일반 사용자"]) {
    expect(messages.login.as(label)).toBe(`${label}로 들어가기`)
    expect(messages.login.signingIn(label)).toBe(`${label}로 들어가는 중입니다`)
    expect(messages.login.account(label)).toBe(`${label}로 들어와 있습니다`)
  }
  expect(ro("서울")).toBe("로")
  expect(ro("담당")).toBe("으로")
  expect(ro("손님")).toBe("으로")
  expect(ro("A")).toBe("로")
})
