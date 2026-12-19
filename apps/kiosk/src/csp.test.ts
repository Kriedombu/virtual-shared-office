// CSP 정책 글 · 인라인 스크립트 해시 · 갱신 자격을 둘 곳 고르기(판정 표 12 DT-19a · DT-30a · 사람이 정할 것 4 · 5번)
import { createHash } from "node:crypto"
import { afterEach, describe, expect, it, vi } from "vitest"
import { inlineScriptHashes } from "../vite.config.ts"
import { contentSecurityPolicy, serverSources } from "./csp.ts"
import { credentialStore } from "./terminal.ts"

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
    expect(d.get("default-src")).toEqual(["'self'"])
    expect(d.get("script-src")).toEqual(["'self'"])
    expect(d.get("connect-src")).toEqual(["'self'"])
    expect(d.get("object-src")).toEqual(["'none'"])
    expect(d.get("frame-ancestors")).toEqual(["'none'"])
    expect(d.get("base-uri")).toEqual(["'self'"])
    expect(d.get("form-action")).toEqual(["'self'"])
    expect(contentSecurityPolicy()).not.toMatch(/unsafe-eval|\*/)
    expect(d.get("script-src")).not.toContain("'unsafe-inline'")
  })
  it("인라인 스크립트 해시 · 서버 출처", () => {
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
  })
  it("서버 출처 — https · 이 기계의 http만(DT-23)", () => {
    expect(serverSources("http://127.0.0.1:8787")).toEqual([
      "http://127.0.0.1:8787",
      "ws://127.0.0.1:8787",
    ])
    expect(serverSources("http://sim.example.test")).toEqual([])
    expect(serverSources("not a url")).toEqual([])
    expect(serverSources(undefined)).toEqual([])
    expect(serverSources("")).toEqual([])
  })
})

describe("inlineScriptHashes", () => {
  it("인라인 스크립트만 · 본문 sha256 base64", () => {
    const body = "window.x = 1"
    const want = `sha256-${createHash("sha256").update(body).digest("base64")}`
    const html = `<head><script type="module" crossorigin src="/assets/a.js"></script><script>${body}</script><script> </script></head>`
    expect(inlineScriptHashes(html)).toEqual([want])
    expect(inlineScriptHashes("<script src=x></script>")).toEqual([])
  })
})

describe("credentialStore — 고르는 곳 하나", () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })
  it("Electron preload가 있으면 그쪽에", async () => {
    const saved: unknown[] = []
    vi.stubGlobal("vsoDesktop", {
      saveCredential: (v: string) => {
        saved.push(v)
        return Promise.resolve(true)
      },
      loadCredential: () => Promise.resolve("stored"),
      clearCredential: () => Promise.resolve(true),
    })
    const s = credentialStore()
    await s.write("v")
    expect(saved).toEqual(["v"])
    expect(await s.read()).toBe("stored")
  })
  it("함수가 모자란 꼴은 preload로 보지 않음(sessionStorage 쪽)", async () => {
    const values = new Map<string, string>()
    vi.stubGlobal("sessionStorage", {
      getItem: (k: string) => values.get(k) ?? null,
      setItem: (k: string, v: string) => values.set(k, v),
      removeItem: (k: string) => values.delete(k),
    })
    vi.stubGlobal("vsoDesktop", { loadCredential: () => Promise.resolve("x") })
    const s = credentialStore()
    await s.write("w")
    expect([...values.values()]).toEqual(["w"])
    expect(await s.read()).toBe("w")
    await s.remove()
    expect(values.size).toBe(0)
  })
})
