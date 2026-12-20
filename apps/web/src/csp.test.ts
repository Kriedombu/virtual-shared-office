// CSP 정책 글 · 인라인 스크립트 해시(판정 표 13 DR-9 · 사람이 정할 것 4번 — kiosk `csp.test.ts`와 같은 꼴)
import { createHash } from "node:crypto"
import { describe, expect, it } from "vitest"
import { inlineScriptHashes } from "../vite.config.ts"
import { contentSecurityPolicy, serverSources } from "./csp.ts"

const directives = (policy: string) =>
  new Map(
    policy.split("; ").map((d) => {
      const [name = "", ...values] = d.split(" ")
      return [name, values] as const
    })
  )

describe("DR-9 contentSecurityPolicy", () => {
  it("기본 — 같은 출처만 · 인라인 스크립트 없음 · 끼워 넣기 막음", () => {
    const d = directives(contentSecurityPolicy())
    expect(d.get("default-src")).toEqual(["'self'"])
    expect(d.get("script-src")).toEqual(["'self'"])
    expect(d.get("connect-src")).toEqual(["'self'"])
    expect(d.get("object-src")).toEqual(["'none'"])
    expect(d.get("frame-ancestors")).toEqual(["'none'"])
    expect(d.get("base-uri")).toEqual(["'self'"])
    expect(d.get("form-action")).toEqual(["'self'"])
    expect(contentSecurityPolicy()).not.toMatch(/unsafe-eval|\*/)
  })
  it("서버 출처 — https면 https · wss / 이 기계의 http만", () => {
    const d = directives(
      contentSecurityPolicy({
        serverUrl: "https://sim.example.test/api",
        scriptHashes: ["sha256-abc"],
      })
    )
    expect(d.get("script-src")).toEqual(["'self'", "'sha256-abc'"])
    expect(d.get("connect-src")).toEqual([
      "'self'",
      "https://sim.example.test",
      "wss://sim.example.test",
    ])
    expect(serverSources("http://127.0.0.1:8787")).toEqual([
      "http://127.0.0.1:8787",
      "ws://127.0.0.1:8787",
    ])
    expect(serverSources("http://sim.example.test")).toEqual([])
    expect(serverSources("not a url")).toEqual([])
  })
  it("인라인 스크립트만 해시", () => {
    const body = "window.x = 1"
    const want = `sha256-${createHash("sha256").update(body).digest("base64")}`
    expect(
      inlineScriptHashes(
        `<script type="module" src="/a.js"></script><script>${body}</script>`
      )
    ).toEqual([want])
  })
})
