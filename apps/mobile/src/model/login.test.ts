// 판정 표 15 MB-18 · MB-19 · MB-44 — 로그인 상태 고르기 · 역할 차례 · 빠른 두 번 누름은 한 번
import { describe, expect, test } from "vitest"
import { loginView, orderAccounts } from "./login.ts"
import { once } from "./once.ts"

describe("M-0 상태", () => {
  test("MB-19 서버 없음 → 로딩 → 오류 → 빈 → 목록 차례로 고름", () => {
    const base = { hasServer: true, isPending: false, isError: false }
    expect(loginView({ ...base, hasServer: false, count: 3 })).toBe("noServer")
    expect(loginView({ ...base, isPending: true, count: 0 })).toBe("loading")
    // D-068 연결 실패 뒤 다시 묻는 중 — 깨어나는 중 안내
    expect(
      loginView({ ...base, isPending: true, waking: true, count: 0 })
    ).toBe("waking")
    expect(loginView({ ...base, isError: true, count: 0 })).toBe("error")
    expect(loginView({ ...base, count: 0 })).toBe("empty")
    expect(loginView({ ...base, count: 3 })).toBe("list")
  })

  test("MB-18 역할 단추는 관리자 · 운영자 · 일반 사용자 차례", () => {
    const got = orderAccounts([
      { role: "user" },
      { role: "admin" },
      { role: "operator" },
    ])
    expect(got.map((a) => a.role)).toEqual(["admin", "operator", "user"])
  })
})

describe("빠른 두 번 누름", () => {
  test("MB-19 · MB-44 처리 중 두 번째 부름은 보내지 않는다 · 끝나면(실패여도) 다시 받는다", async () => {
    const flag = { current: false }
    let sent = 0
    let finish: (() => void) | undefined
    const run = () =>
      new Promise<string>((resolve) => {
        sent++
        finish = () => resolve("ok")
      })
    const first = once(flag, run)
    const second = once(flag, run)
    expect(sent).toBe(1)
    expect(await second).toBeUndefined()
    finish!()
    expect(await first).toBe("ok")
    await expect(
      once(flag, () => Promise.reject(new Error("409")))
    ).rejects.toThrow("409")
    expect(flag.current).toBe(false)
    expect(await once(flag, () => Promise.resolve("again"))).toBe("again")
  })
})
