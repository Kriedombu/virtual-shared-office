// 판정 표 05 — React 없는 진입점(.)의 단위 시험(가짜 fetch · 가짜 타이머)
import { afterEach, describe, expect, test, vi } from "vitest"
import {
  ApiError,
  commandAttempt,
  createApiClient,
  isApiError,
  type FetchLike,
  type ResponseLike,
} from "./index.ts"

type Call = { url: string; init: Parameters<FetchLike>[1] }

function reply(
  status: number,
  body?: unknown,
  contentType = status >= 400
    ? "application/problem+json; charset=utf-8"
    : "application/json; charset=utf-8"
): ResponseLike {
  const text = body === undefined ? "" : JSON.stringify(body)
  return {
    status,
    headers: { get: (n) => (n === "content-type" ? contentType : null) },
    text: () => Promise.resolve(text),
  }
}

const problem = (status: number, code: string) => ({
  type: `/problems/${code.toLowerCase().replaceAll("_", "-")}`,
  title: "제목",
  status,
  code,
  detail: "이유입니다. 다음에 할 일을 해 주십시오",
})

/** 가짜 fetch — 부를 때마다 받은 것을 적고 차례대로 응답 */
function fakeFetch(...answers: (ResponseLike | Error | "hang")[]) {
  const calls: Call[] = []
  const fetch: FetchLike = (url, init) => {
    calls.push({ url, init })
    const a = answers[Math.min(calls.length - 1, answers.length - 1)]
    if (a === "hang")
      return new Promise((_, reject) =>
        init.signal?.addEventListener("abort", () =>
          reject(new Error("aborted"))
        )
      )
    return a instanceof Error ? Promise.reject(a) : Promise.resolve(a!)
  }
  return { fetch, calls }
}

const TOKEN = "tok-secret-123"
const client = (fetch: FetchLike, token: string | null = TOKEN) =>
  createApiClient({
    baseUrl: "http://sim.test/",
    fetch,
    token: () => token ?? undefined,
    scope: () => "user:demo-admin",
  })

async function failure(p: Promise<unknown>) {
  try {
    await p
  } catch (e) {
    expect(isApiError(e)).toBe(true)
    return (e as ApiError).failure
  }
  throw new Error("실패하지 않았다")
}

afterEach(() => {
  vi.useRealTimers()
})

describe("A-4 · A-6 · A-8 요청 꼴", () => {
  test("A-6 전체 상태 요청은 cache: no-store · 주소는 {baseUrl}/api/state", async () => {
    const f = fakeFetch(reply(200, { generation: "g" }))
    await client(f.fetch).getState()
    expect(f.calls[0]!.url).toBe("http://sim.test/api/state")
    expect(f.calls[0]!.init.method).toBe("GET")
    expect(f.calls[0]!.init.cache).toBe("no-store")
  })

  test("A-8 토큰은 Authorization 머리글로만 — 주소 · 본문 · 오류 글에 없음", async () => {
    const f = fakeFetch(reply(401, problem(401, "UNAUTHORIZED")))
    const api = client(f.fetch)
    const fail = await failure(
      api.createReservation(
        { roomId: "room-a", startAt: "a", endAt: "b" },
        "k1"
      )
    )
    const c = f.calls[0]!
    expect(c.init.headers.authorization).toBe(`Bearer ${TOKEN}`)
    expect(c.url).not.toContain(TOKEN)
    expect(c.init.body ?? "").not.toContain(TOKEN)
    expect(
      Object.entries(c.init.headers).filter(([, v]) => v.includes(TOKEN))
    ).toEqual([["authorization", `Bearer ${TOKEN}`]])
    expect(JSON.stringify(fail)).not.toContain(TOKEN)
    try {
      await api.getState()
    } catch (e) {
      expect(String(e)).not.toContain(TOKEN)
      expect((e as Error).stack ?? "").not.toContain(TOKEN)
    }
  })

  test("A-8 토큰이 없으면 인증 머리글 없이", async () => {
    const f = fakeFetch(reply(200, { accounts: [] }))
    await client(f.fetch, null).listDemoAccounts()
    expect(f.calls[0]!.init.headers.authorization).toBeUndefined()
  })

  test("A-4 경로 · 메서드 · 본문 — 계약 연산 그대로(경로 매개변수는 인코딩)", async () => {
    const f = fakeFetch(reply(200, {}))
    const api = client(f.fetch)
    await api.retimeReservation("r/1", { startAt: "s", endAt: "e" }, "k")
    await api.checkInReservation("r/1", "k4")
    await api.finishReservation("r 1", "k5")
    await api.clearFaults("d 1", "k2")
    await api.clearFaults(undefined, "k3")
    await api.login("demo-user")
    expect(
      f.calls.map((c) => [
        c.init.method,
        c.url.slice("http://sim.test".length),
        c.init.body,
      ])
    ).toEqual([
      [
        "PATCH",
        "/api/reservations/r%2F1",
        JSON.stringify({ startAt: "s", endAt: "e" }),
      ],
      ["POST", "/api/reservations/r%2F1/check-in", undefined],
      ["POST", "/api/reservations/r%201/finish", undefined],
      ["DELETE", "/api/faults?deviceId=d%201", undefined],
      ["DELETE", "/api/faults", undefined],
      ["POST", "/api/login", JSON.stringify({ userId: "demo-user" })],
    ])
  })
})

describe("KI-28 · KI-61 체험 단말 꼴 고르기(계약 1.8.0)", () => {
  test("KI-28 · KI-61 startTrialTerminal — 꼴을 주면 본문 {kind} · 주지 않으면 본문 없음(서버가 문 앞) · 키 · 인증 머리글 없음 · 401은 auth", async () => {
    const f = fakeFetch(
      reply(200, {}),
      reply(200, {}),
      reply(200, {}),
      reply(401, problem(401, "TERMINAL_NOT_REGISTERED"))
    )
    const api = client(f.fetch, null)
    await api.startTrialTerminal()
    await api.startTrialTerminal("door")
    await api.startTrialTerminal("floor")
    expect((await failure(api.startTrialTerminal("floor"))).kind).toBe("auth")
    expect(
      f.calls
        .slice(0, 3)
        .map((c) => [
          c.init.method,
          c.url.slice("http://sim.test".length),
          c.init.body,
          c.init.headers["content-type"],
          c.init.headers["idempotency-key"],
          c.init.headers.authorization,
        ])
    ).toEqual([
      [
        "POST",
        "/api/terminal/trial",
        undefined,
        undefined,
        undefined,
        undefined,
      ],
      [
        "POST",
        "/api/terminal/trial",
        JSON.stringify({ kind: "door" }),
        "application/json",
        undefined,
        undefined,
      ],
      [
        "POST",
        "/api/terminal/trial",
        JSON.stringify({ kind: "floor" }),
        "application/json",
        undefined,
        undefined,
      ],
    ])
  })
})

describe("AD-21 서버 상태 클라이언트(계약 1.7.0)", () => {
  test("AD-21 adminGetStatus는 GET /api/admin/status(cache: no-store · 키 없음 · 본문 없음 · 인증 머리글) · 403은 forbidden", async () => {
    const f = fakeFetch(
      reply(200, {
        generation: "g",
        startedAt: "2026-12-17T09:00:00+09:00",
        connections: 0,
        accounts: [],
        terminals: [],
      }),
      reply(403, problem(403, "FORBIDDEN"))
    )
    const api = client(f.fetch)
    expect((await api.adminGetStatus()).connections).toBe(0)
    expect((await failure(api.adminGetStatus())).kind).toBe("forbidden")
    const c = f.calls[0]!
    expect([
      c.init.method,
      c.url.slice("http://sim.test".length),
      c.init.cache,
      c.init.headers["idempotency-key"],
      c.init.body,
      c.init.headers.authorization,
    ]).toEqual([
      "GET",
      "/api/admin/status",
      "no-store",
      undefined,
      undefined,
      `Bearer ${TOKEN}`,
    ])
  })
})

describe("A-27 운영 기록 클라이언트(계약 1.11.0)", () => {
  test("A-27 getTodayUsage는 GET /api/usage/today · adminListControlLog는 GET /api/admin/control-log(cache: no-store · 키 없음 · 본문 없음 · 인증 머리글) · 401은 auth · 403은 forbidden", async () => {
    const f = fakeFetch(
      reply(200, {
        generation: "g",
        startedAt: "2026-12-17T09:00:00+09:00",
        date: "2026-12-17",
        since: "2026-12-17T09:00:00+09:00",
        until: "2026-12-17T10:00:00+09:00",
        rooms: [],
      }),
      reply(200, {
        generation: "g",
        startedAt: "2026-12-17T09:00:00+09:00",
        limit: 100,
        entries: [],
      }),
      reply(401, problem(401, "UNAUTHORIZED")),
      reply(403, problem(403, "FORBIDDEN"))
    )
    const api = client(f.fetch)
    expect((await api.getTodayUsage()).date).toBe("2026-12-17")
    expect((await api.adminListControlLog()).limit).toBe(100)
    expect((await failure(api.getTodayUsage())).kind).toBe("auth")
    expect((await failure(api.adminListControlLog())).kind).toBe("forbidden")
    expect(
      f.calls
        .slice(0, 2)
        .map((c) => [
          c.init.method,
          c.url.slice("http://sim.test".length),
          c.init.cache,
          c.init.headers["idempotency-key"],
          c.init.body,
          c.init.headers.authorization,
        ])
    ).toEqual([
      [
        "GET",
        "/api/usage/today",
        "no-store",
        undefined,
        undefined,
        `Bearer ${TOKEN}`,
      ],
      [
        "GET",
        "/api/admin/control-log",
        "no-store",
        undefined,
        undefined,
        `Bearer ${TOKEN}`,
      ],
    ])
  })
})

describe("A-25 이상 기록 클라이언트(계약 1.6.0)", () => {
  test("A-25 listAnomalies는 GET /api/anomalies(cache: no-store · 키 없음) · ackAnomaly는 POST /api/anomalies/{id}/ack(경로 인코딩 · 키 머리글 · 본문 없음)", async () => {
    const f = fakeFetch(reply(200, { generation: "g", anomalies: [] }))
    const api = client(f.fetch)
    await api.listAnomalies()
    await api.ackAnomaly("anm/1 x", "key-ack")
    expect(
      f.calls.map((c) => [
        c.init.method,
        c.url.slice("http://sim.test".length),
        c.init.cache,
        c.init.headers["idempotency-key"],
        c.init.body,
        c.init.headers.authorization,
      ])
    ).toEqual([
      [
        "GET",
        "/api/anomalies",
        "no-store",
        undefined,
        undefined,
        `Bearer ${TOKEN}`,
      ],
      [
        "POST",
        "/api/anomalies/anm%2F1%20x/ack",
        "no-store",
        "key-ack",
        undefined,
        `Bearer ${TOKEN}`,
      ],
    ])
    for (const c of f.calls) expect(c.url).not.toContain(TOKEN)
  })

  test("A-25 401 · 403 · 404 · 네트워크 장애를 서로 다른 꼴로(403은 네트워크로 섞이지 않음)", async () => {
    const cases: [ResponseLike | Error, unknown][] = [
      [reply(401, problem(401, "UNAUTHORIZED")), { kind: "auth", status: 401 }],
      [
        reply(403, problem(403, "FORBIDDEN")),
        { kind: "forbidden", status: 403 },
      ],
      [
        reply(404, problem(404, "NOT_FOUND")),
        { kind: "problem", status: 404, problem: { code: "NOT_FOUND" } },
      ],
      [new TypeError("fetch failed"), { kind: "network" }],
    ]
    for (const [answer, want] of cases) {
      const ack = fakeFetch(answer)
      expect(
        await failure(client(ack.fetch).ackAnomaly("anm-1", "k")),
        JSON.stringify(want)
      ).toMatchObject(want as object)
      const list = fakeFetch(answer)
      expect(
        await failure(client(list.fetch).listAnomalies()),
        JSON.stringify(want)
      ).toMatchObject(want as object)
    }
  })

  test("A-25 · A-18 확인 한 시도에 키 하나 · 「다시 시도」는 같은 키", async () => {
    const f = fakeFetch(new TypeError("끊김"), reply(200, {}))
    const api = client(f.fetch)
    let n = 0
    const attempt = commandAttempt(
      (id: string, key) => api.ackAnomaly(id, key),
      () => `ack-${++n}`
    )
    await expect(attempt.submit("anm-1")).rejects.toBeInstanceOf(ApiError)
    await attempt.retry()
    await attempt.submit("anm-2")
    expect(
      f.calls.map((c) => [c.init.headers["idempotency-key"], c.url])
    ).toEqual([
      ["ack-1", "http://sim.test/api/anomalies/anm-1/ack"],
      ["ack-1", "http://sim.test/api/anomalies/anm-1/ack"],
      ["ack-2", "http://sim.test/api/anomalies/anm-2/ack"],
    ])
  })
})

describe("A-7 실패를 서로 다른 꼴로", () => {
  test("A-7 401 · 403 · problem code · 네트워크 · 시간 초과 · 예상 밖을 가른다(인증 오류는 네트워크로 섞이지 않음)", async () => {
    vi.useFakeTimers()
    const cases: [ResponseLike | Error | "hang", unknown][] = [
      [reply(401, problem(401, "UNAUTHORIZED")), { kind: "auth", status: 401 }],
      [reply(401, problem(401, "BAD_CODE")), { kind: "auth", status: 401 }],
      [
        reply(403, problem(403, "DEMO_LOCKED")),
        { kind: "forbidden", status: 403 },
      ],
      [
        reply(403, "<html>", "text/html"),
        { kind: "forbidden", status: 403, problem: undefined },
      ],
      [reply(409, problem(409, "CONFLICT")), { kind: "problem", status: 409 }],
      [reply(500, problem(500, "INTERNAL")), { kind: "problem", status: 500 }],
      [reply(502, "<html>", "text/html"), { kind: "unexpected", status: 502 }],
      [reply(200, "<html>", "text/html"), { kind: "unexpected", status: 200 }],
      [new TypeError("fetch failed"), { kind: "network" }],
    ]
    for (const [answer, want] of cases) {
      const f = fakeFetch(answer)
      expect(
        await failure(client(f.fetch).getState()),
        JSON.stringify(want)
      ).toMatchObject(want as object)
    }
    // 시간 초과 — 한도(10초)까지 답이 없으면 timeout(네트워크와 다름)
    const f = fakeFetch("hang")
    const p = failure(client(f.fetch).getState())
    await vi.advanceTimersByTimeAsync(9_999)
    let settled = false
    void p.then(() => (settled = true))
    await vi.advanceTimersByTimeAsync(0)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(await p).toEqual({ kind: "timeout" })
  })

  test("A-7 problem의 code를 그대로 — ApiError.code", async () => {
    const f = fakeFetch(reply(422, problem(422, "IDEMPOTENCY_KEY_REUSED")))
    const e = (await client(f.fetch)
      .adminReset("k")
      .catch((x: unknown) => x)) as ApiError
    expect(e.code).toBe("IDEMPOTENCY_KEY_REUSED")
    expect(e.failure).toMatchObject({ kind: "problem", status: 422 })
  })

  test("A-7 부르는 쪽이 중단하면 그 사유를 그대로(시간 초과 · 네트워크가 아님)", async () => {
    const f = fakeFetch("hang")
    // 중단 신호(브라우저 AbortSignal의 쓰는 부분 — DOM 형 없이)
    const listeners: (() => void)[] = []
    const signal = {
      aborted: false,
      reason: undefined as unknown,
      addEventListener: (_: "abort", fn: () => void) => void listeners.push(fn),
      removeEventListener: () => {},
    }
    const p = client(f.fetch).getState({ signal })
    const reason = new Error("취소")
    signal.aborted = true
    signal.reason = reason
    for (const fn of listeners) fn()
    await expect(p).rejects.toBe(reason)
  })
})

describe("A-18 바꾸는 요청의 Idempotency-Key", () => {
  test("A-18 명령은 키를 머리글로 · 조회 · 로그인은 키 없음", async () => {
    const f = fakeFetch(reply(200, {}))
    const api = client(f.fetch)
    await api.cancelReservation("r1", "key-1")
    await api.checkInReservation("r1", "key-2")
    await api.finishReservation("r1", "key-3")
    await api.getState()
    await api.login("demo-user")
    expect(f.calls.map((c) => c.init.headers["idempotency-key"])).toEqual([
      "key-1",
      "key-2",
      "key-3",
      undefined,
      undefined,
    ])
  })

  test("A-18 한 시도에 키 하나 · 「다시 시도」는 같은 키 · 새 시도는 새 키", async () => {
    // 첫 시도는 끊김(서버는 처리했을 수 있다) → 다시 시도 → 새 시도
    const f = fakeFetch(new TypeError("끊김"), reply(201, { reservation: {} }))
    const api = client(f.fetch)
    let n = 0
    const attempt = commandAttempt(
      (input: { roomId: string }, key) =>
        api.createReservation({ ...input, startAt: "s", endAt: "e" }, key),
      () => `key-${++n}`
    )
    await expect(attempt.submit({ roomId: "room-a" })).rejects.toBeInstanceOf(
      ApiError
    )
    await attempt.retry()
    await attempt.submit({ roomId: "room-b" })
    expect(
      f.calls.map((c) => [
        c.init.headers["idempotency-key"],
        JSON.parse(c.init.body ?? "{}").roomId,
      ])
    ).toEqual([
      ["key-1", "room-a"],
      ["key-1", "room-a"],
      ["key-2", "room-b"],
    ])
    expect(attempt.lastKey()).toBe("key-2")
  })

  test("A-18 앞 시도 없이 다시 시도하면 거절", async () => {
    const attempt = commandAttempt(async () => 1)
    await expect(attempt.retry()).rejects.toThrow("앞 시도")
  })
})
