// D-075 — Expo Go 여는 링크(`/go/<모바일 웹 호스트>`)를 모바일 웹 `/go`로 돌려보내고, iOS Expo Go 개발 연결 `/message`를 받아 붙잡아 둔다
// 까닭: 받지 않으면 iOS Expo Go가 2초마다 다시 붙어 링크 호스트(Vercel)의 DDoS 방어가 같은 IP를 검문한다(검증기록 16 §10)
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { describe, expect, test } from "vitest"
import { WebSocket } from "ws"
import { createPackagerHold, expoGoRedirect } from "../src/expo-go.ts"
import { start, waitFor } from "./helpers.ts"

const MOBILE = "https://vso-mobile.example.test"
const WEB = "https://vso-web.example.test"
const ALLOWED = [WEB, MOBILE]

describe("D-075 여는 링크 302", () => {
  test("허용 출처의 호스트만 · 나머지 경로 · 쿼리 그대로 · GET · HEAD만", () => {
    const host = new URL(MOBILE).host
    expect(expoGoRedirect("GET", `/go/${host}`, ALLOWED)).toBe(`${MOBILE}/go`)
    expect(expoGoRedirect("HEAD", `/go/${host}`, ALLOWED)).toBe(`${MOBILE}/go`)
    expect(expoGoRedirect("GET", `/go/${host}/x/y?a=1`, ALLOWED)).toBe(
      `${MOBILE}/go/x/y?a=1`
    )
    expect(expoGoRedirect("GET", `/go/${host.toUpperCase()}`, ALLOWED)).toBe(
      `${MOBILE}/go`
    )
    for (const bad of [
      "/go/other.example.test",
      "/go/",
      "/go",
      "/go/evil.test@vso-mobile.example.test",
      "/go//vso-mobile.example.test",
      "/go/vso-mobile.example.test:8443",
      "/api/go/vso-mobile.example.test",
    ])
      expect(expoGoRedirect("GET", bad, ALLOWED), bad).toBeUndefined()
    expect(expoGoRedirect("POST", `/go/${host}`, ALLOWED)).toBeUndefined()
    // 허용 목록이 없으면(로컬 · 시험 · CORS *) 아무 곳으로도 돌려보내지 않는다
    expect(expoGoRedirect("GET", `/go/${host}`, undefined)).toBeUndefined()
  })

  test("실제 서버 — 302 Location · 허용 밖은 404 problem", async () => {
    const { server } = await start({ allowedOrigins: ALLOWED })
    const host = new URL(MOBILE).host
    const ok = await fetch(`${server.httpUrl}/go/${host}`, {
      redirect: "manual",
      headers: { "expo-platform": "ios" },
    })
    expect(ok.status).toBe(302)
    expect(ok.headers.get("location")).toBe(`${MOBILE}/go`)
    const out = await fetch(`${server.httpUrl}/go/other.example.test`, {
      redirect: "manual",
    })
    expect(out.status).toBe(404)
    expect(((await out.json()) as { code?: string }).code).toBe(
      "ROUTE_NOT_FOUND"
    )
  })
})

function connect(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    ws.once("open", () => resolve(ws))
    ws.once("error", reject)
    ws.once("unexpected-response", (_req, res) =>
      reject(new Error(`status ${res.statusCode}`))
    )
  })
}

describe("D-075 개발 연결 /message 받아 두기", () => {
  test("쿼리가 있어도 받고 닫지 않는다 · 받은 글은 버림 · 닫으면 수가 줄어듦", async () => {
    const { server } = await start({ allowedOrigins: ALLOWED })
    const base = server.httpUrl.replace("http", "ws")
    const a = await connect(`${base}/message?role=ios&name=x&device=y`)
    const b = await connect(`${base}/message`)
    expect(server.packagerHeld()).toBe(2)
    a.send(JSON.stringify({ version: 2, method: "reload" }))
    // 보낸 글 뒤의 ping에 pong이 오면 서버가 글을 받고도 연결을 그대로 둔 것(고정 시간 기다림 대신)
    await new Promise<void>((resolve) => {
      a.once("pong", () => resolve())
      a.ping()
    })
    expect(a.readyState).toBe(WebSocket.OPEN)
    b.close()
    await waitFor(() => server.packagerHeld() === 1, "하나 닫힘")
    a.close()
    await waitFor(() => server.packagerHeld() === 0, "모두 닫힘")
  })

  test("/mqtt는 그대로(쿼리 400) · 다른 경로 404", async () => {
    const { server } = await start({ allowedOrigins: ALLOWED })
    const base = server.httpUrl.replace("http", "ws")
    await expect(connect(`${base}/mqtt?token=x`)).rejects.toThrow(/400/)
    await expect(connect(`${base}/other`)).rejects.toThrow(/404/)
  })

  test("한도를 넘으면 503 · 자리가 나면 다시 받음", async () => {
    const hold = createPackagerHold(1)
    const http = createServer()
    http.on("upgrade", (req, socket, head) => hold.accept(req, socket, head))
    await new Promise<void>((r) => http.listen(0, "127.0.0.1", r))
    const { port } = http.address() as AddressInfo
    const url = `ws://127.0.0.1:${port}/message`
    try {
      const first = await connect(url)
      await expect(connect(url)).rejects.toThrow(/503/)
      first.close()
      await waitFor(() => hold.held() === 0, "자리 남")
      ;(await connect(url)).close()
    } finally {
      await hold.close()
      http.closeAllConnections()
      await new Promise((r) => http.close(r))
    }
  })

  test("서버를 닫으면 받아 둔 연결도 끊는다", async () => {
    const { server } = await start({ allowedOrigins: ALLOWED })
    const ws = await connect(`${server.httpUrl.replace("http", "ws")}/message`)
    const done = new Promise((r) => ws.once("close", r))
    await server.close()
    await done
  })
})
