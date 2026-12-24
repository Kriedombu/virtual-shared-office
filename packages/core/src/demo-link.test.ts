import { describe, expect, it } from "vitest"
import { demoRoleOf, withoutDemo } from "./demo-link.ts"

const WEB = ["user", "operator", "admin"] as const

describe("demoRoleOf — ?demo=<역할>(업계 대조 H2)", () => {
  it("받는 역할이면 그 역할", () => {
    expect(demoRoleOf("?demo=operator", WEB)).toBe("operator")
    expect(demoRoleOf("demo=admin", WEB)).toBe("admin")
    expect(demoRoleOf("?device=d1&demo=user", WEB)).toBe("user")
    expect(demoRoleOf("?demo=trial", ["trial"])).toBe("trial")
  })
  it("받지 않는 값 · 빈 값 · 없음 · 깨진 글이면 없음", () => {
    expect(demoRoleOf("?demo=kiosk", WEB)).toBeUndefined()
    expect(demoRoleOf("?demo=", WEB)).toBeUndefined()
    expect(demoRoleOf("?demo", WEB)).toBeUndefined()
    expect(demoRoleOf("", WEB)).toBeUndefined()
    expect(demoRoleOf("?demox=user", WEB)).toBeUndefined()
    expect(demoRoleOf("?demo=%E0%A4%A", WEB)).toBeUndefined()
    expect(demoRoleOf("?demo=Admin", WEB)).toBeUndefined()
  })
  it("여럿이면 처음 것 · 인코딩한 이름도 같은 매개변수(URLSearchParams와 같음)", () => {
    expect(demoRoleOf("?demo=admin&demo=user", WEB)).toBe("admin")
    expect(demoRoleOf("?d%65mo=user", WEB)).toBe("user")
    expect(demoRoleOf("?demo=op%65rator", WEB)).toBe("operator")
    expect(demoRoleOf("?demo=+user", WEB)).toBeUndefined()
  })
})

describe("withoutDemo — 들어간 뒤 주소에서 지움", () => {
  it("demo만 빼고 다른 매개변수는 글 그대로", () => {
    expect(withoutDemo("?demo=user")).toBe("")
    expect(withoutDemo("?device=a%2Fb&demo=user&view=plan")).toBe(
      "?device=a%2Fb&view=plan"
    )
    expect(withoutDemo("?demo=a&demo=b")).toBe("")
    expect(withoutDemo("?demo")).toBe("")
  })
  it("demo가 없으면 받은 그대로", () => {
    expect(withoutDemo("")).toBe("")
    expect(withoutDemo("?date=2026-12-24")).toBe("?date=2026-12-24")
    expect(withoutDemo("?demox=1")).toBe("?demox=1")
  })
})
