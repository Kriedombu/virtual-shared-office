// 판정 표 03 — S-48 [추가] 명령 추적(검토 모드에서만 · 계약 testGetTrace — 판정 표 08 W2-41-W2-43 측정의 서버 쪽 세 때)
import { describe, expect, test } from "vitest"
import {
  api,
  command,
  connect,
  generationOf,
  login,
  responses,
  start,
  waitFor,
} from "./helpers.ts"

const LIGHT = "room-a-light-1"

describe("명령 추적(검토 모드)", () => {
  test("S-48 명령 하나 → 접수 · 상태 반영 · 이벤트 내보냄이 차례로 한 번씩 · 시각은 서버 단조 시계 · 처음 상태로에서 비움 · 거절 · 중복 접수는 적지 않음", async () => {
    const { server } = await start({ review: true, slowMs: 0 })
    const gen = generationOf(server)
    const token = await login(server, "demo-admin")
    const conn = await connect(server, token)
    const before = await api(server, "/api/review/trace")
    expect(before.status).toBe(200)
    expect(before.body.events).toEqual([])
    await command(conn, LIGHT, {
      commandId: "s48",
      target: { power: "on" },
      generation: gen,
    })
    // 같은 명령 ID를 한 번 더(중복 접수) · 틀린 목표 값(거절)
    await command(conn, LIGHT, {
      commandId: "s48",
      target: { power: "on" },
      generation: gen,
    })
    await command(conn, LIGHT, {
      commandId: "s48-x",
      target: { power: "blink" },
      generation: gen,
    })
    await waitFor(
      () => server.world().store.deviceStates.get(LIGHT)?.appliedSeq === 1,
      "반영"
    )
    await waitFor(() => responses(conn, "s48-x").length > 0, "거절 응답")
    await server.idle()
    const r = await api(server, "/api/review/trace")
    const events = r.body.events as {
      commandId: string
      deviceId: string
      stage: string
      at: number
    }[]
    expect(events.map((e) => [e.commandId, e.deviceId, e.stage])).toEqual([
      ["s48", LIGHT, "accepted"],
      ["s48", LIGHT, "applied"],
      ["s48", LIGHT, "emitted"],
    ])
    const [a, b, c] = events.map((e) => e.at)
    expect(a! <= b! && b! <= c!).toBe(true)
    // 서버 단조 시계(시험의 가짜 시계가 아님) — 지금과 같은 바탕
    const now = r.body.now as number
    expect(
      Math.abs(now - (performance.timeOrigin + performance.now()))
    ).toBeLessThan(5_000)
    expect(c! <= now).toBe(true)
    // 처음 상태로 → 비움
    expect(
      (await api(server, "/api/review/reset", { method: "POST" })).status
    ).toBe(204)
    expect((await api(server, "/api/review/trace")).body.events).toEqual([])
  })

  test("S-48 일반 실행 → 추적 주소는 없는 주소(404 ROUTE_NOT_FOUND)", async () => {
    const { server } = await start({ review: false })
    const r = await api(server, "/api/review/trace")
    expect(r.status).toBe(404)
    expect(r.body.code).toBe("ROUTE_NOT_FOUND")
  })
})
