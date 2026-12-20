// 판정 표 13 DR-5 · DR-19 — 공개 배포의 REST 허용 출처(ALLOWED_ORIGINS)와 시작 로그의 실행 환경 한 줄
// 허용 목록이 없으면 D-017의 CORS `*` 그대로(로컬 · 시험) · 있으면 목록의 출처만 돌려줌 · 와일드카드 · 경로 · http(이 기계 빼고)는 시작에서 멈춤
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"
import { describe, expect, test } from "vitest"
import { parseAllowedOrigins } from "../src/config.ts"
import { api, start } from "./helpers.ts"

const WEB = "https://vso-web.example.test"
const ADMIN = "https://vso-admin.example.test"
const OTHER = "https://other.example.test"

describe("DR-5 ALLOWED_ORIGINS 읽기", () => {
  test("없거나 비면 undefined(CORS *) · 쉼표 목록 · 같은 값은 하나로", () => {
    expect(parseAllowedOrigins(undefined)).toBeUndefined()
    expect(parseAllowedOrigins(" ")).toBeUndefined()
    expect(parseAllowedOrigins(" , ")).toBeUndefined()
    expect(parseAllowedOrigins(`${WEB}, ${ADMIN},${WEB}`)).toEqual([WEB, ADMIN])
    expect(parseAllowedOrigins("http://127.0.0.1:5173")).toEqual([
      "http://127.0.0.1:5173",
    ])
  })
  test("와일드카드 · 경로 · 끝 / · https 아닌 바깥 주소 · 주소 아님 → 던짐(시작에서 멈춤)", () => {
    for (const bad of [
      "*",
      "https://*.example.test",
      `${WEB}/`,
      `${WEB}/app`,
      "http://vso-web.example.test",
      "not a url",
    ])
      expect(() => parseAllowedOrigins(bad), bad).toThrow(/ALLOWED_ORIGINS/)
  })
})

describe("DR-5 REST CORS 머리글", () => {
  test("허용 목록 없음 → *(D-017)", async () => {
    const { server } = await start({ allowedOrigins: undefined })
    const r = await api(server, "/api/demo-accounts", {
      headers: { origin: OTHER },
    })
    expect(r.status).toBe(200)
    expect(r.headers.get("access-control-allow-origin")).toBe("*")
  })
  test("허용 목록 → 목록 출처만 그대로 · 목록 밖은 허용 머리글 없음 · Vary: Origin · 미리 묻기 · 오류 응답도", async () => {
    const { server } = await start({ allowedOrigins: [WEB, ADMIN] })
    const ok = await api(server, "/api/demo-accounts", {
      headers: { origin: ADMIN },
    })
    expect(ok.headers.get("access-control-allow-origin")).toBe(ADMIN)
    expect(ok.headers.get("vary")).toBe("Origin")
    const out = await api(server, "/api/demo-accounts", {
      headers: { origin: OTHER },
    })
    expect(out.status).toBe(200)
    expect(out.headers.get("access-control-allow-origin")).toBeNull()
    expect(out.headers.get("vary")).toBe("Origin")
    const none = await api(server, "/api/demo-accounts")
    expect(none.headers.get("access-control-allow-origin")).toBeNull()
    const pre = await fetch(`${server.httpUrl}/api/reservations`, {
      method: "OPTIONS",
      headers: { origin: WEB },
    })
    expect(pre.status).toBe(204)
    expect(pre.headers.get("access-control-allow-origin")).toBe(WEB)
    expect(pre.headers.get("access-control-allow-headers")).toContain(
      "idempotency-key"
    )
    const preOut = await fetch(`${server.httpUrl}/api/reservations`, {
      method: "OPTIONS",
      headers: { origin: OTHER },
    })
    expect(preOut.headers.get("access-control-allow-origin")).toBeNull()
    const missing = await api(server, "/api/nothing-here", {
      headers: { origin: WEB },
    })
    expect(missing.status).toBe(404)
    expect(missing.headers.get("access-control-allow-origin")).toBe(WEB)
  })
})

const appDir = fileURLToPath(new URL("..", import.meta.url))

/** 실제 `node src/main.ts`를 띄워 첫 줄들을 받는다 — listening까지 또는 끝날 때까지 */
async function boot(extra: Record<string, string>) {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: "0",
    HOST: "127.0.0.1",
    DEMO_MODE: "1",
    ...extra,
  }
  delete env.REVIEW_MODE
  const child = spawn(process.execPath, ["src/main.ts"], { cwd: appDir, env })
  let out = ""
  child.stdout.on("data", (b: Buffer) => (out += b.toString()))
  child.stderr.on("data", (b: Buffer) => (out += b.toString()))
  const exited = new Promise<number | null>((resolve) =>
    child.on("exit", (code) => resolve(code))
  )
  const runtime = await Promise.race([
    (async () => {
      for (;;) {
        const line = out
          .split("\n")
          .find((l) => l.includes('"event":"runtime"'))
        if (line !== undefined)
          return JSON.parse(line) as Record<string, unknown>
        await new Promise((r) => setTimeout(r, 20))
      }
    })(),
    exited.then(() => undefined),
  ])
  return { child, exited, runtime, output: () => out }
}

describe("DR-19 · DR-5 시작 로그와 실제 진입점", () => {
  test("시작 로그 한 줄 — 시간대 · TZ 유무(값 없음) · Node 판 · 허용 출처", async () => {
    const tz = "America/Los_Angeles"
    const b = await boot({ ALLOWED_ORIGINS: `${WEB},${ADMIN}`, TZ: tz })
    try {
      expect(b.runtime).toEqual({
        event: "runtime",
        timeZone: tz,
        tzEnv: true,
        node: process.version,
        allowedOrigins: [WEB, ADMIN],
      })
    } finally {
      b.child.kill("SIGTERM")
    }
    expect(await b.exited).toBe(0)
  }, 30_000)
  test("허용 출처에 와일드카드면 시작에서 멈춤(0이 아닌 종료)", async () => {
    const b = await boot({ ALLOWED_ORIGINS: "https://*.example.test" })
    expect(b.runtime).toBeUndefined()
    expect(await b.exited).not.toBe(0)
    expect(b.output()).toContain("ALLOWED_ORIGINS")
    expect(b.output()).not.toContain('"event":"listening"')
  }, 30_000)
})
