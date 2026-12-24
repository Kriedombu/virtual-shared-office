// 판정 표 05 — api × simulator 통합(A-4 · A-7 · A-8 · A-18의 통합 줄 — D-018과 같은 까닭으로 apps/simulator 시험에 둔다)
// packages/api의 React 없는 클라이언트(.)를 실제 서버(포트 0)에 붙인다. Node 26 전역 fetch를 그대로 쓴다
import { createServer } from "node:net"
import { describe, expect, test } from "vitest"
import {
  commandAttempt,
  createApiClient,
  isApiError,
  newIdempotencyKey,
  type ApiError,
} from "@vso/api"
import { login, start, trialToken, waitFor } from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

const NEW = {
  roomId: "room-c",
  startAt: "2026-12-17T09:30:00+09:00",
  endAt: "2026-12-17T10:00:00+09:00",
}

const clientFor = (
  server: SimulatorServer,
  token: string | null,
  timeoutMs?: number
) =>
  createApiClient({
    baseUrl: server.httpUrl,
    token: () => token ?? undefined,
    scope: () => "test",
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  })

/** 던진 것을 ApiError로 받는다(던지지 않으면 빨강) */
async function failure(p: Promise<unknown>): Promise<ApiError> {
  const e = await p.then(
    () => undefined,
    (x: unknown) => x
  )
  if (!isApiError(e)) throw new Error(`ApiError가 아님: ${String(e)}`)
  return e
}

/** 닫힌 포트 하나(아무도 듣지 않는 주소) */
async function closedPort(): Promise<number> {
  const s = createServer()
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r))
  const port = (s.address() as { port: number }).port
  await new Promise<void>((r) => s.close(() => r()))
  return port
}

describe("A-4 · A-8 계약 타입 클라이언트로 실제 서버 부르기", () => {
  test("A-4 로그인한 토큰으로 전체 상태 · 예약 목록 · 예약 만들기", async () => {
    const { server } = await start()
    const anon = clientFor(server, null)
    const { token } = await anon.login("demo-admin")
    const api = clientFor(server, token)
    const state = await api.getState()
    expect(state.generation).toBe(server.world().store.generation)
    const made = await api.createReservation(NEW, newIdempotencyKey())
    expect(made.reservation.roomId).toBe("room-c")
    const list = await api.listReservations()
    expect(list.reservations.some((r) => r.id === made.reservation.id)).toBe(
      true
    )
  })

  test("A-3 · A-8 키오스크 자격의 목록에 연락처 칸이 없음", async () => {
    const { server } = await start()
    const api = clientFor(server, await trialToken(server))
    const list = await api.listReservations()
    expect(list.reservations.length).toBeGreaterThan(0)
    expect(JSON.stringify(list)).not.toContain("contact")
  })
})

describe("A-7 오류 꼴을 부르는 쪽이 가름", () => {
  test("A-7 토큰 없음 → auth · 권한 없음 → forbidden · 겹침 → problem(CONFLICT)", async () => {
    const { server } = await start()
    const auth = await failure(clientFor(server, null).getState())
    expect(auth.failure.kind).toBe("auth")
    expect(auth.code).toBe("UNAUTHORIZED")

    const user = clientFor(server, await login(server, "demo-user"))
    const forbidden = await failure(user.adminListAccounts())
    expect(forbidden.failure.kind).toBe("forbidden")

    const admin = clientFor(server, await login(server, "demo-admin"))
    await admin.createReservation(NEW, newIdempotencyKey())
    const conflict = await failure(
      admin.createReservation(NEW, newIdempotencyKey())
    )
    expect(conflict.failure.kind).toBe("problem")
    expect(conflict.code).toBe("CONFLICT")
    expect(conflict.failure).toMatchObject({ status: 409 })
  })

  test("A-7 아무도 듣지 않는 주소 → network(auth로 섞이지 않음)", async () => {
    const port = await closedPort()
    const api = createApiClient({
      baseUrl: `http://127.0.0.1:${port}`,
      token: () => "anything",
    })
    const e = await failure(api.getState())
    expect(e.failure.kind).toBe("network")
  })
})

describe("A-18 Idempotency-Key — 다시 보내면 같은 키 · 서버에서 한 번만", () => {
  test("A-18 응답이 한도를 넘어 timeout → 같은 키로 다시 보내면 처음 결과 그대로 · 예약은 하나", async () => {
    // 검토 모드의 늦춤(B-14)은 바탕 시계(가짜)로 재므로, 시계를 감기 전에는 응답이 나가지 않는다
    const { server, clock } = await start({ review: true, slowMs: 600 })
    const token = await login(server, "demo-admin")
    const store = server.world().store
    const before = store.reservations.size
    const short = clientFor(server, token, 1000)
    const attempt = commandAttempt(
      (_: undefined, key) => short.createReservation(NEW, key),
      newIdempotencyKey
    )
    const first = failure(attempt.submit(undefined))
    await waitFor(() => store.reservations.size === before + 1, "처리됨")
    const timedOut = await first
    expect(timedOut.failure.kind).toBe("timeout")
    const key = attempt.lastKey()
    expect(key).toBeDefined()
    await clock.advance(600)

    // 다시 시도 — 같은 키 · 같은 본문(늦춤이 걸리므로 시계를 감아 응답을 낸다)
    const retried = attempt.retry()
    await server.idle()
    expect(attempt.lastKey()).toBe(key)
    let settled = false
    void retried.finally(() => (settled = true)).catch(() => undefined)
    while (!settled) await clock.advance(600)
    const again = await retried
    expect(store.reservations.size).toBe(before + 1)
    expect(again.reservation.id).toBe([...store.reservations.keys()].at(-1))
  })

  test("A-18 같은 키를 다른 본문에 쓰면 problem(IDEMPOTENCY_KEY_REUSED)", async () => {
    const { server } = await start()
    const api = clientFor(server, await login(server, "demo-admin"))
    const key = newIdempotencyKey()
    await api.createReservation(NEW, key)
    const e = await failure(
      api.createReservation({ ...NEW, endAt: "2026-12-17T10:30:00+09:00" }, key)
    )
    expect(e.failure.kind).toBe("problem")
    expect(e.code).toBe("IDEMPOTENCY_KEY_REUSED")
  })
})

describe("A-20 체크인 · 지금 끝내기 클라이언트(계약 1.5.0)", () => {
  test("A-20 실제 서버 — 체크인 200 · 같은 키 다시 보내면 처음 응답 · 지금 끝내기 · 시작 전 409 NOT_STARTED", async () => {
    const { server, clock } = await start()
    const anon = clientFor(server, null)
    const early = clientFor(server, (await anon.login("demo-admin")).token)
    const notYet = await failure(
      early.checkInReservation("rsv-seed-1", newIdempotencyKey())
    )
    expect([notYet.failure.kind, notYet.code]).toEqual([
      "problem",
      "NOT_STARTED",
    ])
    await clock.advance(Date.parse("2026-12-17T09:21:00+09:00") - clock.now())
    const api = clientFor(server, (await anon.login("demo-admin")).token)
    const key = newIdempotencyKey()
    const first = await api.checkInReservation("rsv-seed-1", key)
    expect(first.reservation).toMatchObject({ status: "inUse", revision: 1 })
    expect(await api.checkInReservation("rsv-seed-1", key)).toEqual(first)
    const done = await api.finishReservation("rsv-seed-1", newIdempotencyKey())
    expect(done.reservation).toMatchObject({ status: "ended", revision: 2 })
  })
})

describe("A-25 이상 기록 클라이언트(계약 1.6.0)", () => {
  test("A-25 실제 서버 — listAnomalies · ackAnomaly · 끊긴 뒤 다시 시도는 같은 키(확인 하나) · 403 forbidden · 404 problem", async () => {
    const { server } = await start()
    server.world().sim.setValues("room-c-env", { pm25: 82 })
    await server.idle()
    const anon = clientFor(server, null)
    const operator = clientFor(
      server,
      (await anon.login("demo-operator")).token
    )
    const list = await operator.listAnomalies()
    expect(list.generation).toBe(server.world().store.generation)
    const row = list.anomalies.find((r) => r.deviceId === "room-c-env")!
    expect(row).toMatchObject({ metric: "pm25", side: "high", ack: null })
    // 운영자(동쪽)는 서쪽 회의실 C의 줄을 확인하지 못함 — forbidden(네트워크와 다른 꼴)
    const denied = await failure(
      operator.ackAnomaly(row.id, newIdempotencyKey())
    )
    expect(denied.failure).toMatchObject({ kind: "forbidden", status: 403 })
    const missing = await failure(
      operator.ackAnomaly("anm-none", newIdempotencyKey())
    )
    expect(missing.failure).toMatchObject({ kind: "problem", status: 404 })
    expect(missing.code).toBe("NOT_FOUND")
    // 관리자 — 첫 시도는 응답을 받기 전에 끊김(서버는 처리함) → 다시 시도는 같은 키 → 처음 결과 그대로
    const { token } = await anon.login("demo-admin")
    const keys: string[] = []
    let drop = true
    const admin = createApiClient({
      baseUrl: server.httpUrl,
      token: () => token,
      fetch: async (url, init) => {
        keys.push(init.headers["idempotency-key"] ?? "")
        // 중단 신호는 넘기지 않는다(이 시험은 한도에 닿지 않음)
        const r = await fetch(url, {
          method: init.method,
          headers: init.headers,
          cache: init.cache,
          ...(init.body === undefined ? {} : { body: init.body }),
        })
        if (drop) {
          drop = false
          await r.text()
          throw new TypeError("응답 전에 끊김")
        }
        return r
      },
    })
    const attempt = commandAttempt((id: string, key) =>
      admin.ackAnomaly(id, key)
    )
    const first = await failure(attempt.submit(row.id))
    expect(first.failure).toEqual({ kind: "network" })
    const retried = await attempt.retry()
    expect(keys).toHaveLength(2)
    expect(keys[1]).toBe(keys[0])
    expect(retried.ack).toMatchObject({ userId: "demo-admin", role: "admin" })
    expect(server.world().anomalies.get(row.id)?.ack?.at).toBe(
      server.clock.now()
    )
  })
})

describe("A-27 운영 기록 클라이언트(계약 1.11.0)", () => {
  test("A-27 실제 서버 — getTodayUsage(운영자 · 관리자) · adminListControlLog(관리자 · 접수한 명령 한 줄) · 운영자 제어 기록 forbidden · 일반 사용자 오늘 사용 forbidden", async () => {
    const { server } = await start()
    const anon = clientFor(server, null)
    const admin = clientFor(server, (await anon.login("demo-admin")).token)
    const operator = clientFor(
      server,
      (await anon.login("demo-operator")).token
    )
    const user = clientFor(server, (await anon.login("demo-user")).token)
    const usage = await operator.getTodayUsage()
    expect(usage.generation).toBe(server.world().store.generation)
    expect(usage.rooms.map((r) => r.roomId)).toEqual([
      "room-a",
      "room-b",
      "room-c",
      "room-d",
    ])
    expect((await admin.getTodayUsage()).date).toBe(usage.date)
    expect((await failure(user.getTodayUsage())).failure).toMatchObject({
      kind: "forbidden",
      status: 403,
    })
    server.intake.submit(
      { role: "admin", userId: "demo-admin" },
      {
        commandId: "c-api-1",
        generation: server.world().store.generation,
        deviceId: "room-a-light-1",
        target: { power: "on" },
      }
    )
    await server.idle()
    const log = await admin.adminListControlLog()
    expect(log.limit).toBe(100)
    expect(log.entries[0]).toMatchObject({
      commandId: "c-api-1",
      deviceId: "room-a-light-1",
      actor: { kind: "person", id: "demo-admin", role: "admin" },
    })
    expect(
      (await failure(operator.adminListControlLog())).failure
    ).toMatchObject({ kind: "forbidden", status: 403 })
  })
})
