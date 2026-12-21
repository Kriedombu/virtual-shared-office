// 판정 표 03b — 먼저 순서 2 · 3을 B2B 원문에 맞춤(B-1-B-15의 통합 줄 · simulator 쪽 단위 줄)
// 시계는 가짜(FakeClock). 늦춤(MOCK_SLOW_MS)도 가짜 시계로 잰다. 고정 시간 sleep 대신 사건 · 상태를 기다린다
import http from "node:http"
import { describe, expect, test } from "vitest"
import { seoulInstant, toSeoulIso } from "@vso/core"
import { loadConfig } from "../src/config.ts"
import { isDemo } from "../src/demo.ts"
import { IdempotencyStore, remembered } from "../src/idempotency.ts"
import { commandRoutes, testOnlyRoutes } from "../src/rest.ts"
import { RESERVATIONS } from "../src/seed.ts"
import {
  ALL_ABILITIES,
  api,
  checkIn,
  command,
  connect,
  generationOf,
  hasRecord,
  login,
  responses,
  start,
  T0,
  trialToken,
  waitFor,
  type ApiResult,
  type FakeClock,
} from "./helpers.ts"

const at = (time: string) => seoulInstant("2026-12-17", time)
const MIN = 60_000
/** 회의실 A(동쪽 구역)의 조명 — 관리자 · 운영자가 제어할 수 있다 */
const LIGHT = "room-a-light-2"

/** 늦춘 응답을 받을 때까지 가짜 시계를 감는다(요청이 서버에 닿아 늦춤 타이머를 건 뒤에야 감기가 듣는다) */
async function drive<T>(p: Promise<T>, clock: FakeClock, step: number) {
  let done = false
  p.then(
    () => (done = true),
    () => (done = true)
  )
  for (let i = 0; i < 400 && !done; i += 1) {
    await clock.advance(step)
    await new Promise((r) => setTimeout(r, 5))
  }
  return p
}

describe("B-1 · B-2 · B-3 데모 모드", () => {
  test("B-1 꺼짐(DEMO_MODE 없음): 데모 계정의 역할 · 구역 변경, 체험 단말 해지 · 재발급이 통과", async () => {
    expect(isDemo()).toBe(false)
    const { server } = await start()
    const admin = await login(server, "demo-admin")
    expect(
      await api(server, "/api/admin/accounts/demo-operator", {
        method: "PATCH",
        token: admin,
        body: { zoneIds: ["z-west"] },
      })
    ).toMatchObject({ status: 200, body: { account: { zoneIds: ["z-west"] } } })
    expect(
      (
        await api(server, "/api/admin/accounts/demo-user", {
          method: "PATCH",
          token: admin,
          body: { role: "operator", zoneIds: ["z-east"] },
        })
      ).status
    ).toBe(200)
    expect(
      await api(server, "/api/admin/terminals/kiosk-trial/revoke", {
        token: admin,
        body: {},
      })
    ).toMatchObject({ status: 200, body: { terminal: { revoked: true } } })
    expect(
      await api(server, "/api/admin/terminals/kiosk-trial/reissue", {
        token: admin,
        body: {},
      })
    ).toMatchObject({ status: 200, body: { terminal: { revoked: false } } })
  })

  test("B-1 · B-2 켜짐: 403 DEMO_LOCKED — 차례는 401 다음 · 다른 403 · 400보다 먼저 · 막힌 동작은 아무것도 바꾸지 않음", async () => {
    const { server } = await start({ demo: true })
    const admin = await login(server, "demo-admin")
    const user = await login(server, "demo-user")
    const store = server.world().store
    const locked = { status: 403, body: { code: "DEMO_LOCKED" } }
    // 401이 먼저
    expect(
      (
        await api(server, "/api/admin/accounts/demo-operator", {
          method: "PATCH",
          body: { role: "user" },
        })
      ).status
    ).toBe(401)
    // 다른 403(관리자가 아님)보다 먼저
    expect(
      await api(server, "/api/admin/accounts/demo-operator", {
        method: "PATCH",
        token: user,
        body: { role: "user" },
      })
    ).toMatchObject(locked)
    // 400(본문이 JSON이 아님 · 역할 값이 틀림)보다 먼저
    const broken = await fetch(
      `${server.httpUrl}/api/admin/accounts/demo-operator`,
      {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${admin}`,
          "content-type": "application/json",
        },
        body: "{",
      }
    )
    expect(broken.status).toBe(403)
    expect(((await broken.json()) as { code: string }).code).toBe("DEMO_LOCKED")
    expect(
      await api(server, "/api/admin/accounts/demo-operator", {
        method: "PATCH",
        token: admin,
        body: { role: "nope" },
      })
    ).toMatchObject(locked)
    // 시드 데모 계정 셋 모두
    for (const id of ["demo-admin", "demo-operator", "demo-user"])
      expect(
        await api(server, `/api/admin/accounts/${id}`, {
          method: "PATCH",
          token: admin,
          body: { zoneIds: ["z-west"] },
        })
      ).toMatchObject(locked)
    // 체험 단말 해지 · 재발급
    for (const action of ["revoke", "reissue"])
      expect(
        await api(server, `/api/admin/terminals/kiosk-trial/${action}`, {
          token: admin,
          body: {},
        })
      ).toMatchObject(locked)
    // 아무것도 바뀌지 않음
    expect(store.accounts.get("demo-operator")).toMatchObject({
      role: "operator",
      zoneIds: ["z-east"],
      rev: 1,
    })
    expect(store.terminals.get("kiosk-trial")).toMatchObject({
      revoked: false,
      rev: 1,
    })
    expect((await trialToken(server)).length).toBeGreaterThan(0)
    // B-3 그 밖의 동작은 막지 않는다 — 예약 잡기(예약 규칙 R1-R4 안 — 계약 1.5.0) · 체험이 아닌 단말 해지
    expect(
      (
        await api(server, "/api/reservations", {
          token: admin,
          body: {
            roomId: "room-c",
            startAt: "2026-12-23T09:00:00+09:00",
            endAt: "2026-12-23T13:00:00+09:00",
          },
        })
      ).status
    ).toBe(201)
    expect(
      (
        await api(server, "/api/admin/terminals/kiosk-room-a/revoke", {
          token: admin,
          body: {},
        })
      ).status
    ).toBe(200)
  })

  test("B-1 · B-14 실행 설정 — 0 · 1만 · 데모와 검토를 함께 켜면 멈춤 · MOCK_SLOW_MS는 검토 모드에서만(기본 600)", () => {
    expect(loadConfig({})).toEqual({
      demoMode: false,
      reviewMode: false,
      slowMs: 0,
      reviewClockOffsetMs: 0,
    })
    expect(loadConfig({ DEMO_MODE: "0" }).demoMode).toBe(false)
    expect(loadConfig({ DEMO_MODE: "1" }).demoMode).toBe(true)
    expect(() => loadConfig({ DEMO_MODE: "yes" })).toThrow("DEMO_MODE")
    expect(() => loadConfig({ DEMO_MODE: "1", REVIEW_MODE: "1" })).toThrow(
      "함께"
    )
    expect(loadConfig({ MOCK_SLOW_MS: "5000" }).slowMs).toBe(0)
    expect(loadConfig({ REVIEW_MODE: "1" }).slowMs).toBe(600)
    expect(loadConfig({ REVIEW_MODE: "1", MOCK_SLOW_MS: "40" }).slowMs).toBe(40)
    expect(loadConfig({ REVIEW_MODE: "1", MOCK_SLOW_MS: "-1" }).slowMs).toBe(
      600
    )
  })

  test("B-14 REVIEW_CLOCK_OFFSET_MS — 검토 모드에서만 읽어 시험 시계를 옮겨 시작 · 일반 실행에서는 무시(판정 표 09 「사람이 정할 것」 11번)", async () => {
    const OFFSET = 47 * MIN
    const saved = {
      offset: process.env.REVIEW_CLOCK_OFFSET_MS,
      review: process.env.REVIEW_MODE,
    }
    expect(
      loadConfig({ REVIEW_CLOCK_OFFSET_MS: String(OFFSET) }).reviewClockOffsetMs
    ).toBe(0)
    expect(
      loadConfig({ REVIEW_CLOCK_OFFSET_MS: "abc" }).reviewClockOffsetMs
    ).toBe(0)
    expect(
      loadConfig({ REVIEW_MODE: "1", REVIEW_CLOCK_OFFSET_MS: String(OFFSET) })
        .reviewClockOffsetMs
    ).toBe(OFFSET)
    expect(() =>
      loadConfig({ REVIEW_MODE: "1", REVIEW_CLOCK_OFFSET_MS: "1.5" })
    ).toThrow("REVIEW_CLOCK_OFFSET_MS")
    // 서버가 실행 설정(환경 변수)에서 읽는 길 — 일반 실행은 바탕 시계 그대로 · 검토 모드는 옮긴 시계로 뜸(시드 시각도)
    process.env.REVIEW_CLOCK_OFFSET_MS = String(OFFSET)
    delete process.env.REVIEW_MODE
    try {
      const plain = await start()
      expect(plain.server.clock.now()).toBe(T0)
      expect(plain.server.world().store.startedAt).toBe(T0)
      expect((await api(plain.server, "/api/review/clock")).status).toBe(404)
      process.env.REVIEW_MODE = "1"
      const review = await start({ slowMs: 0 })
      expect(review.server.world().store.startedAt).toBe(T0 + OFFSET)
      expect(await api(review.server, "/api/review/clock")).toMatchObject({
        status: 200,
        body: { shiftMs: OFFSET },
      })
    } finally {
      for (const [name, value] of [
        ["REVIEW_CLOCK_OFFSET_MS", saved.offset],
        ["REVIEW_MODE", saved.review],
      ] as const)
        if (value === undefined) delete process.env[name]
        else process.env[name] = value
    }
  })
})

describe("B-4 · B-5 되돌림 기록 · 시드 시각", () => {
  test("B-4 되돌림 한 번의 결과 — 로그 한 줄에 걸린 시간(ms)", async () => {
    const lines: [string, Record<string, unknown> | undefined][] = []
    const { server } = await start({ log: (e, f) => lines.push([e, f]) })
    await server.reset()
    const admin = await login(server, "demo-admin")
    await api(server, "/api/admin/reset", { token: admin, body: {} })
    const resets = lines.filter(([e]) => e === "reset").map(([, f]) => f)
    expect(resets).toHaveLength(2)
    for (const f of resets) {
      expect(Number.isInteger(f?.ms)).toBe(true)
      expect(f?.ms as number).toBeGreaterThanOrEqual(0)
    }
    expect(resets[1]?.generation).toBe(generationOf(server))
  })

  test("B-5 시드 예약 시각 = 뜬 때(t0) + 상대 시각 · 올림 없음(뜬 때 10:03:17 → +20분 예약은 10:23:17 시작 · +30분에 끝나는 예약은 10:33:17)", async () => {
    const t0 = at("10:03") + 17_000
    const { server } = await start({ at: t0 })
    const rs = server.world().store.reservations
    expect([...rs.values()].map((r) => [r.id, r.startAt, r.endAt])).toEqual(
      RESERVATIONS.map((r) => [
        r.id,
        t0 + r.startMin * MIN,
        t0 + r.endMin * MIN,
      ])
    )
    expect(toSeoulIso(rs.get("rsv-seed-1")!.startAt)).toBe(
      "2026-12-17T10:23:17+09:00"
    )
    expect(toSeoulIso(rs.get("rsv-seed-2")!.endAt)).toBe(
      "2026-12-17T10:33:17+09:00"
    )
  })
})

describe("B-6 검토 모드의 시험 약속", () => {
  const paths: [string, string][] = [
    ["POST", "/api/review/reset"],
    ["GET", "/api/review/clock"],
    ["POST", "/api/review/clock"],
  ]

  test("B-6 일반 실행: 시험 약속 주소가 모두 없는 주소 404 · 아무것도 바뀌지 않음", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    for (const [method, path] of paths)
      expect(
        await api(server, path, {
          method,
          ...(method === "GET" ? {} : { body: { shiftMs: 60 * MIN } }),
        })
      ).toMatchObject({ status: 404, body: { code: "ROUTE_NOT_FOUND" } })
    expect(generationOf(server)).toBe(gen)
    expect(server.review).toBeUndefined()
    expect(server.clock.now()).toBe(T0)
  })

  test("B-6 검토 모드: 시계 읽기 · 건너뛰기 · 고정 → 예약 시작 · 종료 자동화가 그 시각 기준으로 돎 · 처음 상태로 204(시계도 실제 시각으로)", async () => {
    const { server, clock } = await start({ review: true, slowMs: 0 })
    const log = () =>
      server
        .world()
        .store.automationLog.map((e) => [e.kind, e.reservationId, e.at])
    expect(await api(server, "/api/review/clock")).toMatchObject({
      status: 200,
      body: { now: "2026-12-17T09:00:00+09:00", shiftMs: 0 },
    })
    // 건너뛰기 — 실제 시각(바탕 시계)은 09:00 그대로, 서버 시계는 09:20 → 회의실 A 예약(09:20 시작)의 시작 자동화가 돎
    expect(
      await api(server, "/api/review/clock", { body: { shiftMs: 20 * MIN } })
    ).toMatchObject({
      status: 200,
      body: { now: "2026-12-17T09:20:00+09:00" },
    })
    await server.idle()
    expect(clock.now()).toBe(T0)
    expect(log()).toEqual([["start", "rsv-seed-1", at("09:20")]])
    await checkIn(server, "rsv-seed-1") // 풀리지 않게(R5 — 계약 1.5.0)
    // 고정 — 10:20(회의실 B 예약 09:30 종료 · 회의실 A 예약 10:20 종료가 지남)
    expect(
      await api(server, "/api/review/clock", {
        body: { at: "2026-12-17T10:20:00+09:00" },
      })
    ).toMatchObject({ status: 200, body: { now: "2026-12-17T10:20:00+09:00" } })
    await server.idle()
    expect(log().slice(1)).toEqual([
      ["end", "rsv-seed-2", at("10:20")],
      ["end", "rsv-seed-1", at("10:20")],
    ])
    // 고정이면 실제 시각이 흘러도 서버 시계는 그대로
    await clock.advance(5000)
    expect(await api(server, "/api/review/clock")).toMatchObject({
      body: { now: "2026-12-17T10:20:00+09:00", shiftMs: 80 * MIN - 5000 },
    })
    // 틀린 요청
    for (const body of [
      { at: "2026-12-17T10:20:00", shiftMs: null },
      { at: "2026-12-17T10:20:00+09:00", shiftMs: 1 },
      { shiftMs: 1.5 },
    ])
      expect((await api(server, "/api/review/clock", { body })).status).toBe(
        400
      )
    // 처음 상태로 — 새 세대 · 시계는 실제 시각 · 본문 없음
    const gen = generationOf(server)
    const reset = await api(server, "/api/review/reset", { body: {} })
    expect(reset.status).toBe(204)
    expect(reset.body).toEqual({})
    expect(generationOf(server)).not.toBe(gen)
    expect(server.world().store.startedAt).toBe(clock.now())
    expect(await api(server, "/api/review/clock")).toMatchObject({
      body: { shiftMs: 0, now: toSeoulIso(clock.now()) },
    })
    expect(server.world().store.automationLog).toEqual([])
  })

  test("B-7 일반 실행 404 검사(check:review-off)가 시험 약속 경로를 모두 덮음", async () => {
    // check:review-off는 계약의 x-test-only 연산을 읽는다(판정 표 05 A-17) — 시험 약속 경로마다 그 표시가 있는 연산이 있어야 한다
    const { contractOps } = (await import(
      new URL("../../../scripts/lib/contract-ops.mjs", import.meta.url).href
    )) as {
      contractOps: () => {
        method: string
        testOnly: boolean
        re: RegExp
        path: string
      }[]
    }
    const listed = contractOps()
      .filter((o) => o.testOnly)
      // 경로 매개변수 자리({deviceId} 등)는 꼴에 맞는 값으로 — check:review-off의 concrete()와 같다
      .map(
        (o) => [o.method, `/api${o.path.replace(/\{[^}]+\}/g, "x")}`] as const
      )
    const routes = testOnlyRoutes()
    expect(routes.length).toBeGreaterThan(0)
    for (const [method, pattern] of routes)
      expect({
        route: `${method} ${pattern.source}`,
        covered: listed.some(([m, p]) => m === method && pattern.test(p)),
      }).toEqual({ route: `${method} ${pattern.source}`, covered: true })
  })
})

describe("B-8 · B-10 MQTT 접수 — 범위 = 주체 · 거절도 기록", () => {
  test("B-8 다른 주체가 같은 commandId로 보내면 남의 처음 결과를 받지 않고 따로 판정(따로 접수 · 기기에서도 따로 실행)", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const admin = await connect(server, await login(server, "demo-admin"))
    const operator = await connect(server, await login(server, "demo-operator"))
    const body = { commandId: "b8", target: { power: "off" }, generation: gen }
    await command(admin, LIGHT, body)
    await waitFor(
      () => responses(admin, "b8").some((m) => m.type === "response"),
      "관리자 응답"
    )
    // 운영자(동쪽 구역) — 관리자의 접수 결과(duplicate · 순번 1)가 아니라 자기 접수(순번 2)
    await command(operator, LIGHT, body)
    await waitFor(
      () => responses(operator, "b8").some((m) => m.type === "response"),
      "운영자 응답"
    )
    await server.idle()
    expect(responses(admin, "b8")[0]).toMatchObject({
      type: "accepted",
      seq: 1,
      duplicate: false,
    })
    expect(responses(operator, "b8")).toEqual([
      {
        type: "accepted",
        generation: gen,
        commandId: "b8",
        deviceId: LIGHT,
        seq: 2,
        duplicate: false,
      },
      expect.objectContaining({
        type: "response",
        commandId: "b8",
        seq: 2,
        ok: true,
      }),
    ])
    // 응답은 각자의 연결에만 — 관리자는 남의 결과를 받지 않음
    expect(responses(admin, "b8")).toHaveLength(2)
    expect(server.world().sim.executed.get(LIGHT)).toBe(2)
  })

  test("B-10 처음 결과가 거절이어도 기록 — 같은 키로 다시 보내면 처음 거절 그대로 · 세대가 다른 요청은 기록하지 않음", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const admin = await connect(server, await login(server, "demo-admin"))
    const records = server.world().store.intake.records
    const body = {
      commandId: "b10",
      target: { power: "maybe" },
      generation: gen,
    }
    await command(admin, LIGHT, body)
    await waitFor(() => responses(admin, "b10").length === 1, "처음 거절")
    const recorded = [...records.values()].find((r) => r.commandId === "b10")
    expect(recorded?.result).toEqual({ ok: false, reason: "INVALID_TARGET" })
    await command(admin, LIGHT, body)
    await waitFor(() => responses(admin, "b10").length === 2, "다시 보낸 거절")
    expect(responses(admin, "b10").map((m) => m.reason)).toEqual([
      "INVALID_TARGET",
      "INVALID_TARGET",
    ])
    // 다시 보낸 것은 처음 기록을 그대로 읽음(새로 기록하지 않음)
    expect([...records.values()].find((r) => r.commandId === "b10")).toBe(
      recorded
    )
    // 같은 키 · 다른 내용 → IDEMPOTENCY_KEY_REUSED
    await command(admin, LIGHT, { ...body, target: { power: "on" } })
    await waitFor(() => responses(admin, "b10").length === 3, "다른 내용")
    expect(responses(admin, "b10")[2]?.reason).toBe("IDEMPOTENCY_KEY_REUSED")
    // 세대가 다른 요청은 기록하지 않음 — 같은 키를 지금 세대로 보내면 접수
    await command(admin, LIGHT, {
      commandId: "b10-gen",
      target: { power: "on" },
      generation: "앞-세대",
    })
    await waitFor(() => responses(admin, "b10-gen").length === 1, "세대 거절")
    expect(responses(admin, "b10-gen")[0]?.reason).toBe("GENERATION_MISMATCH")
    expect(hasRecord(server, "b10-gen")).toBe(false)
    await command(admin, LIGHT, {
      commandId: "b10-gen",
      target: { power: "on" },
      generation: gen,
    })
    await waitFor(
      () => responses(admin, "b10-gen").some((m) => m.type === "accepted"),
      "같은 키 지금 세대 접수"
    )
  })
})

describe("B-12 · B-13 REST 명령의 Idempotency-Key", () => {
  test("B-12 · B-13 키를 붙인 바꾸는 요청을 모두 같은 키로 다시 보냄 → 처음 상태 코드와 본문 그대로 · 한 번만 반영 · 다른 본문 422 · 범위는 주체", async () => {
    const { server } = await start()
    const admin = await login(server, "demo-admin")
    const kiosk = await trialToken(server)
    const store = server.world().store
    const sent: {
      method: string
      path: string
      token: string
      body?: unknown
      key: string
      first?: ApiResult
    }[] = []
    const send = async (
      method: string,
      path: string,
      token: string,
      body?: unknown
    ) => {
      const key = `k-${sent.length}`
      const first = await api(server, path, {
        method,
        token,
        ...(body === undefined ? {} : { body }),
        headers: { "idempotency-key": key },
      })
      sent.push({ method, path, token, body, key, first })
      return first
    }
    const created = await send("POST", "/api/reservations", admin, {
      roomId: "room-c",
      startAt: "2026-12-17T09:30:00+09:00",
      endAt: "2026-12-17T10:00:00+09:00",
      title: "같은 키 시험",
    })
    expect(created.status).toBe(201)
    const rid = (created.body.reservation as { id: string }).id
    expect(
      (
        await send("PATCH", `/api/reservations/${rid}`, admin, {
          startAt: "2026-12-17T09:45:00+09:00",
          endAt: "2026-12-17T10:15:00+09:00",
        })
      ).status
    ).toBe(200)
    expect(
      (
        await send("POST", `/api/reservations/${rid}/extend`, admin, {
          minutes: 30,
        })
      ).status
    ).toBe(200)
    expect(
      (await send("POST", `/api/reservations/${rid}/cancel`, admin, {})).status
    ).toBe(200)
    // 키오스크 즉시 예약 — 회의실 B는 시드 예약 중이라 409(거절도 처음 결과로 기록)
    expect(
      (await send("POST", "/api/kiosk/reservations", kiosk, { minutes: 30 }))
        .status
    ).toBe(409)
    // 체크인 · 지금 끝내기(계약 1.5.0) — 뜬 때 진행 중인 회의실 B 시드 예약
    expect(
      (
        await send(
          "POST",
          "/api/reservations/rsv-seed-2/check-in",
          admin,
          undefined
        )
      ).status
    ).toBe(200)
    expect(
      (
        await send(
          "POST",
          "/api/reservations/rsv-seed-2/finish",
          admin,
          undefined
        )
      ).status
    ).toBe(200)
    // 이상 확인(계약 1.6.0 · S-63) — 기준을 넘은 값을 기기가 보고한 뒤
    server.world().sim.setValues("room-a-env", { pm25: 82 })
    await server.idle()
    const anomalyId = server.world().anomalies.list()[0]!.id
    expect(
      (await send("POST", `/api/anomalies/${anomalyId}/ack`, admin, undefined))
        .status
    ).toBe(200)
    const term = await send("POST", "/api/admin/terminals", admin, {
      name: "같은 키 단말",
      roomId: "room-d",
      abilities: ALL_ABILITIES,
    })
    expect(term.status).toBe(201)
    const tid = (term.body.terminal as { terminalId: string }).terminalId
    expect(
      (await send("POST", `/api/admin/terminals/${tid}/revoke`, admin, {}))
        .status
    ).toBe(200)
    expect(
      (await send("POST", `/api/admin/terminals/${tid}/reissue`, admin, {}))
        .status
    ).toBe(200)
    expect(
      (
        await send("PATCH", "/api/admin/accounts/demo-operator", admin, {
          zoneIds: ["z-east", "z-west"],
        })
      ).status
    ).toBe(200)
    expect(
      (
        await send("POST", "/api/faults", admin, {
          deviceId: "room-a-light-1",
          scenario: "slow-response",
        })
      ).status
    ).toBe(200)
    expect(
      (
        await send(
          "DELETE",
          "/api/faults?deviceId=room-a-light-1",
          admin,
          undefined
        )
      ).status
    ).toBe(200)
    // 자동화 규칙(계약 1.9.0 · 판정 표 18 AR-9) — 만들기 · 고치기 · 켜고 끔
    const rule = await send("POST", "/api/rules", admin, {
      name: "같은 키 규칙",
      condition: { kind: "openingTime", time: "08:30" },
      roomIds: ["room-a"],
      kinds: ["light"],
    })
    expect(rule.status).toBe(201)
    const ruleId = (rule.body as { id: string }).id
    expect(
      (
        await send("PUT", `/api/rules/${ruleId}`, admin, {
          revision: 1,
          name: "같은 키 규칙 고침",
          condition: { kind: "openingTime", time: "08:45" },
          roomIds: ["room-a"],
          kinds: ["light"],
        })
      ).status
    ).toBe(200)
    expect(
      (
        await send("PUT", `/api/rules/${ruleId}/enabled`, admin, {
          revision: 2,
          enabled: false,
        })
      ).status
    ).toBe(200)
    // 승인형 제안(계약 1.10.0 · 판정 표 19 SG-14) — 승인 · 거절
    expect(
      (
        await send(
          "POST",
          "/api/suggestions/sg-empty-minutes/approve",
          admin,
          undefined
        )
      ).status
    ).toBe(200)
    expect(
      (
        await send(
          "POST",
          "/api/suggestions/sg-opening-time/reject",
          admin,
          undefined
        )
      ).status
    ).toBe(200)
    const before = {
      reservations: store.reservations.size,
      terminals: store.terminals.size,
      operatorRev: store.accounts.get("demo-operator")!.rev,
      faultLog: store.faultLog.length,
      reissuedRev: store.terminals.get(tid)!.rev,
      rules: store.rules.size,
      ruleRev: store.rules.get(ruleId)!.revision,
      emptyRev: store.rules.get("rule-empty")!.revision,
      suggestions: [...store.suggestions.values()].map(
        (g) => `${g.status} ${g.history.length}`
      ),
    }
    // B-13 — 모두 같은 키 · 같은 본문으로 다시 보냄 → 처음 응답과 똑같음
    for (const s of sent) {
      const again = await api(server, s.path, {
        method: s.method,
        token: s.token,
        ...(s.body === undefined ? {} : { body: s.body }),
        headers: { "idempotency-key": s.key },
      })
      expect({
        req: `${s.method} ${s.path}`,
        status: again.status,
        body: again.body,
      }).toEqual({
        req: `${s.method} ${s.path}`,
        status: s.first!.status,
        body: s.first!.body,
      })
    }
    // 한 번만 반영
    expect({
      reservations: store.reservations.size,
      terminals: store.terminals.size,
      operatorRev: store.accounts.get("demo-operator")!.rev,
      faultLog: store.faultLog.length,
      reissuedRev: store.terminals.get(tid)!.rev,
      rules: store.rules.size,
      ruleRev: store.rules.get(ruleId)!.revision,
      emptyRev: store.rules.get("rule-empty")!.revision,
      suggestions: [...store.suggestions.values()].map(
        (g) => `${g.status} ${g.history.length}`
      ),
    }).toEqual(before)
    // 같은 키 · 다른 본문 → 422 IDEMPOTENCY_KEY_REUSED · 아무것도 만들지 않음
    expect(
      await api(server, "/api/reservations", {
        token: admin,
        body: { ...(sent[0]!.body as object), title: "다른 본문" },
        headers: { "idempotency-key": sent[0]!.key },
      })
    ).toMatchObject({ status: 422, body: { code: "IDEMPOTENCY_KEY_REUSED" } })
    expect(store.reservations.size).toBe(before.reservations)
    // 범위는 주체 — 다른 계정이 같은 키 · 같은 본문을 보내면 남의 처음 응답이 아니라 따로 처리(새 예약)
    const operator = await login(server, "demo-operator")
    const other = await api(server, "/api/reservations", {
      token: operator,
      body: sent[0]!.body,
      headers: { "idempotency-key": sent[0]!.key },
    })
    expect(other.status).toBe(201)
    expect((other.body.reservation as { id: string }).id).not.toBe(rid)
    // CORS — 브라우저가 이 머리글을 보낼 수 있다
    const pre = await fetch(`${server.httpUrl}/api/reservations`, {
      method: "OPTIONS",
    })
    expect(pre.headers.get("access-control-allow-headers")).toContain(
      "idempotency-key"
    )
    // 처음 상태로 — 같은 키로 다시 보내면 앞 세대 토큰이라 401 · 되돌림은 한 번만 [추가]
    const reset = await send("POST", "/api/admin/reset", admin, {})
    expect(reset.status).toBe(200)
    const gen = generationOf(server)
    expect(
      (
        await api(server, "/api/admin/reset", {
          token: admin,
          body: {},
          headers: { "idempotency-key": sent.at(-1)!.key },
        })
      ).status
    ).toBe(401)
    expect(generationOf(server)).toBe(gen)
    // 시험이 명령 경로를 모두 덮음(하나라도 빠지면 빨강)
    const missing = commandRoutes()
      .filter(
        ([method, pattern]) =>
          !sent.some(
            (s) =>
              s.method === method &&
              pattern.test(new URL(s.path, "http://x").pathname)
          )
      )
      .map(([m, p]) => `${m} ${p.source}`)
    expect(missing).toEqual([])
  })

  test("B-12 처리하다 던지면(서버 오류) 키 없음 — 같은 키로 다시 보내면 다시 돎 · 같은 키가 동시에 오면 한 번만 돎", async () => {
    const store = new IdempotencyStore()
    let runs = 0
    await expect(
      remembered(
        store,
        "user:a",
        "k1",
        { x: 1 },
        () => 0,
        async () => {
          runs += 1
          throw new Error("서버 오류")
        }
      )
    ).rejects.toThrow("서버 오류")
    expect(store.entries.size).toBe(0)
    expect(
      await remembered(
        store,
        "user:a",
        "k1",
        { x: 1 },
        () => 0,
        async () => {
          runs += 1
          return { status: 201, body: { n: runs } }
        }
      )
    ).toEqual({ status: 201, body: { n: 2 } })
    // 동시에 — 둘째는 첫째가 끝날 때까지 기다렸다가 처음 결과를 읽는다
    let release = () => {}
    const gate = new Promise<void>((r) => (release = r))
    let concurrent = 0
    const run = async () => {
      concurrent += 1
      await gate
      return { status: 200, body: { concurrent } }
    }
    const a = remembered(store, "user:a", "k2", {}, () => 0, run)
    const b = remembered(store, "user:a", "k2", {}, () => 0, run)
    release()
    expect(await Promise.all([a, b])).toEqual([
      { status: 200, body: { concurrent: 1 } },
      { status: 200, body: { concurrent: 1 } },
    ])
    // 10분 뒤 지움(D-010)
    store.prune(10 * MIN)
    expect(store.entries.size).toBe(0)
  })
})

describe("B-14 · B-15 늦은 응답 주입", () => {
  const newReservation = {
    roomId: "room-c",
    startAt: "2026-12-17T09:30:00+09:00",
    endAt: "2026-12-17T10:00:00+09:00",
  }

  test("B-14 검토 모드: REST 명령 응답과 MQTT 접수 응답이 MOCK_SLOW_MS만큼 늦음(가짜 시계)", async () => {
    const { server, clock } = await start({ review: true, slowMs: 600 })
    const admin = await login(server, "demo-admin")
    const store = server.world().store
    // REST — 처리는 곧바로, 응답만 600ms 뒤
    let settled = false
    const p = api(server, "/api/reservations", {
      token: admin,
      body: newReservation,
    }).finally(() => (settled = true))
    await waitFor(() => store.reservations.size === 5, "처리됨")
    const t = clock.now()
    await clock.advance(599)
    expect(settled).toBe(false)
    await clock.advance(1)
    expect((await p).status).toBe(201)
    expect(clock.now() - t).toBe(600)
    // MQTT — 접수 응답(과 기기로 넘기기)이 600ms 뒤
    const conn = await connect(server, admin)
    const gen = generationOf(server)
    await command(conn, LIGHT, {
      commandId: "b14",
      target: { power: "off" },
      generation: gen,
    })
    await waitFor(() => hasRecord(server, "b14"), "접수 기록")
    await server.idle()
    await clock.advance(599)
    expect(responses(conn, "b14")).toEqual([])
    expect(server.world().sim.executed.get(LIGHT)).toBeUndefined()
    await clock.advance(1)
    await waitFor(
      () => responses(conn, "b14").some((m) => m.type === "response"),
      "늦춘 접수 응답 뒤 기기 응답"
    )
    expect(responses(conn, "b14").map((m) => m.type)).toEqual([
      "accepted",
      "response",
    ])
  })

  test("B-14 일반 실행은 늦추지 않음(늦춤 값을 넘겨도)", async () => {
    const { server } = await start({ slowMs: 5000 })
    const admin = await login(server, "demo-admin")
    expect(
      (
        await api(server, "/api/reservations", {
          token: admin,
          body: newReservation,
        })
      ).status
    ).toBe(201)
    const conn = await connect(server, admin)
    await command(conn, LIGHT, {
      commandId: "b14-off",
      target: { power: "off" },
      generation: generationOf(server),
    })
    await waitFor(
      () => responses(conn, "b14-off").some((m) => m.type === "response"),
      "늦춤 없는 응답"
    )
  })

  test("B-15 서버는 처리하고 응답만 끊김 → 같은 키로 다시 → 한 번만 반영(예약 하나) · 두 번째 응답 = 첫 응답", async () => {
    const { server, clock } = await start({ review: true, slowMs: 600 })
    const admin = await login(server, "demo-admin")
    const store = server.world().store
    const key = "b15-key"
    const lost = http.request(`${server.httpUrl}/api/reservations`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${admin}`,
        "content-type": "application/json",
        "idempotency-key": key,
      },
    })
    lost.on("error", () => {}) // 끊은 쪽의 오류(socket hang up)는 기대한 것
    const lostClosed = new Promise((r) => lost.once("close", r))
    lost.end(JSON.stringify(newReservation))
    await waitFor(() => store.reservations.size === 5, "서버는 처리함")
    // 응답 전에 끊김(늦춤 600ms 안)
    lost.destroy()
    await lostClosed
    await clock.advance(600)
    const first = store.idempotency.reply("user:demo-admin", key)
    expect(first?.status).toBe(201)
    const again = () =>
      drive(
        api(server, "/api/reservations", {
          token: admin,
          body: newReservation,
          headers: { "idempotency-key": key },
        }),
        clock,
        600
      )
    const second = await again()
    expect({ status: second.status, body: second.body }).toEqual(first)
    const third = await again()
    expect(third.body).toEqual(second.body)
    expect(store.reservations.size).toBe(5)
  })
})
