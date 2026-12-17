// 판정 표 07 W1-21 · W1-23의 서버 몫 — 시험 약속 「기기 값 넣기」 · 「방 인원 넣기」(검토 모드에서만 · 계약 x-test-only · D-026)
// 일반 실행에서 404인지는 루트 `pnpm check:review-off`(계약의 x-test-only를 읽음 · B-7)가 본다. 응답 꼴은 test/contract.test.ts(A-2)
import { describe, expect, test } from "vitest"
import { api, connect, login, start, sub, waitFor } from "./helpers.ts"

describe("W1-23 기기 값 넣기", () => {
  test("W1-23 환경 센서 미세먼지를 넣으면 곧바로 보고 · 전체 상태와 실시간 상태 이벤트에 그 값", async () => {
    const { server } = await start({ review: true, slowMs: 0 })
    const token = await login(server, "demo-admin")
    const conn = await connect(server, token)
    expect(await sub(conn, "vso/state/f3/room-c-env")).toBe(1)
    const r = await api(server, "/api/review/devices/room-c-env/values", {
      body: { values: { pm25: 82, humidity: 72 } },
    })
    expect(r.status).toBe(200)
    expect(r.body.values).toMatchObject({
      kind: "envSensor",
      pm25: 82,
      humidity: 72,
    })
    await server.idle()
    await waitFor(
      () =>
        conn.messages.some(
          (m) =>
            (m.payload.values as { pm25?: number } | undefined)?.pm25 === 82
        ),
      "상태 이벤트 pm25 82"
    )
    const state = await api(server, "/api/state", { token })
    const env = (
      state.body.devices as {
        id: string
        state: { values: { pm25: number } } | null
      }[]
    ).find((d) => d.id === "room-c-env")
    expect(env?.state?.values.pm25).toBe(82)
  })

  test("W1-23 콘센트 전력 · 값에 없는 칸 · 재실 센서 · 없는 기기", async () => {
    const { server } = await start({ review: true, slowMs: 0 })
    const ok = await api(server, "/api/review/devices/lounge-outlet-1/values", {
      body: { values: { watts: 200 } },
    })
    expect([ok.status, (ok.body.values as { watts: number }).watts]).toEqual([
      200, 200,
    ])
    const bad = await api(server, "/api/review/devices/lounge-light-1/values", {
      body: { values: { watts: 200 } },
    })
    expect([bad.status, bad.body.code]).toEqual([400, "BAD_REQUEST"])
    const occ = await api(server, "/api/review/devices/room-a-occ/values", {
      body: { values: { count: 2 } },
    })
    expect(occ.status).toBe(400)
    const none = await api(server, "/api/review/devices/nothing/values", {
      body: { values: { pm25: 1 } },
    })
    expect([none.status, none.body.code]).toEqual([404, "NOT_FOUND"])
  })
})

describe("W1-21 방 인원 넣기", () => {
  test("W1-21 예약 중인 방(시드 인원 3)을 0으로 → 재실 「없음」 · null이면 시드 규칙으로 「있음」", async () => {
    const { server } = await start({ review: true, slowMs: 0 })
    const token = await login(server, "demo-admin")
    const roomB = async () =>
      (
        (await api(server, "/api/state", { token })).body.rooms as {
          id: string
          occupancy: { view: string; count: number | null }
        }[]
      ).find((r) => r.id === "room-b")?.occupancy
    // 시험 서버는 주기 보고를 끈다 — null(시드 규칙)로 한 번 보고시키면 예약 중이라 3
    await api(server, "/api/review/rooms/room-b/people", {
      body: { count: null },
    })
    await server.idle()
    expect(await roomB()).toMatchObject({ view: "present", count: 3 })
    const zero = await api(server, "/api/review/rooms/room-b/people", {
      body: { count: 0 },
    })
    expect(zero.body).toEqual({ roomId: "room-b", count: 0 })
    await server.idle()
    expect(await roomB()).toMatchObject({ view: "absent", count: 0 })
    await api(server, "/api/review/rooms/room-b/people", {
      body: { count: null },
    })
    await server.idle()
    expect(await roomB()).toMatchObject({ view: "present", count: 3 })
    const bad = await api(server, "/api/review/rooms/room-b/people", {
      body: { count: 1.5 },
    })
    expect(bad.status).toBe(400)
  })

  test("W1-21 · W1-23 일반 실행(검토 모드 아님)에서는 없는 주소 404 ROUTE_NOT_FOUND", async () => {
    const { server } = await start({ review: false })
    for (const path of [
      "/api/review/devices/room-a-env/values",
      "/api/review/rooms/room-a/people",
    ]) {
      const r = await api(server, path, { body: { values: { pm25: 1 } } })
      expect([r.status, r.body.code]).toEqual([404, "ROUTE_NOT_FOUND"])
    }
  })
})
