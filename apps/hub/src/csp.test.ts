// CSP 정책 글(키오스크 src/csp.ts와 같은 함수) — 허브는 서버 상태 확인 하나만 다른 출처로 보낸다
import { describe, expect, it } from "vitest"
import { contentSecurityPolicy } from "./csp.ts"

const directives = (policy: string) =>
  new Map(
    policy.split("; ").map((d) => {
      const [name = "", ...values] = d.split(" ")
      return [name, values] as const
    })
  )

describe("contentSecurityPolicy", () => {
  it("기본 — 같은 출처만 · 인라인 스크립트 없음 · 끼워 넣기 막음", () => {
    const d = directives(contentSecurityPolicy())
    expect(d.get("script-src")).toEqual(["'self'"])
    expect(d.get("connect-src")).toEqual(["'self'"])
    expect(d.get("frame-ancestors")).toEqual(["'none'"])
  })
  it("서버 출처 — https면 https · wss", () => {
    const d = directives(
      contentSecurityPolicy({ serverUrl: "https://server.example" })
    )
    expect(d.get("connect-src")).toEqual([
      "'self'",
      "https://server.example",
      "wss://server.example",
    ])
  })
})
