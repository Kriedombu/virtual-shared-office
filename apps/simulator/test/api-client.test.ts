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
