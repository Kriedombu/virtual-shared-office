// 판정 표 09 W3-6 · W3-8 · W3-9 · W3-51(점검 9) · W3-79 · W3-80 — 예약 명령 실패의 거절 글 · 같은 키로 다시 보내기 · 401 뒤 새 토큰
import { ApiError, createApiClient, type FetchLike } from "@vso/api"
import { expect, test } from "vitest"
import { commandFailure } from "./errors.ts"
import { renewing } from "../renewing.ts"

const problem = (
  status: number,
  code: string,
  errors?: readonly { field: string; message: string }[]
) =>
  new ApiError({
    kind: "problem",
    status,
    problem: {
      type: "/problems/x",
      title: "x",
      status,
      code,
      detail: "서버 글입니다",
      ...(errors === undefined ? {} : { errors: [...errors] }),
    },
  })

test("W3-6 겹침 409 CONFLICT — 「같은 시간에 이미 예약이 있습니다…」(다시 보내도 같으므로 다시 시도 없음)", () => {
  expect(commandFailure(problem(409, "CONFLICT"))).toEqual({
    title:
      "같은 시간에 이미 예약이 있습니다. 방금 다른 화면에서 예약했을 수 있습니다",
    detail: undefined,
    retryable: false,
    fields: undefined,
  })
})

test("W3-9 403 — 서버 거절을 보임(일반 사용자는 자기 예약만)", () => {
  const f = commandFailure(
    new ApiError({ kind: "forbidden", status: 403, problem: undefined })
  )
  expect(f.title).toBe("이 예약을 바꿀 권한이 없습니다")
  expect(f.retryable).toBe(false)
})

test("W3-8 끊김 · 시간 초과는 결과를 모름 — 다시 시도(같은 키)", () => {
  for (const kind of ["network", "timeout"] as const) {
    const f = commandFailure(new ApiError({ kind }))
    expect(f.retryable).toBe(true)
    expect(f.title).toBe("서버에 연결할 수 없어 결과를 알 수 없습니다")
  }
})

test("W3-4 서버가 시각을 받지 않음(BAD_ORDER) — 끝 시각 칸 오류", () => {
  expect(commandFailure(problem(400, "BAD_ORDER")).fields).toEqual({
    endTime: "끝나는 시각이 시작보다 늦어야 합니다",
  })
  expect(commandFailure(problem(409, "ENDED")).title).toBe(
    "이미 끝난 예약이라 바꿀 수 없습니다"
  )
  expect(commandFailure(problem(404, "RESERVATION_NOT_FOUND")).title).toBe(
    "예약을 찾을 수 없습니다. 다른 화면에서 지웠을 수 있습니다"
  )
  expect(commandFailure(new Error("x")).title).toBe(
    "요청을 처리하지 못했습니다"
  )
})

test("W3-51 점검 9 — 401이면 새 토큰을 받아 같은 인자(같은 Idempotency-Key)로 한 번 다시 보냄 · 또 401이면 실패", async () => {
  const sent: { auth: string | null; key: string | null }[] = []
  let token = "old"
  const fetch: FetchLike = async (_url, init) => {
    const h = new Headers(init.headers)
    sent.push({ auth: h.get("authorization"), key: h.get("idempotency-key") })
    const ok = h.get("authorization") === "Bearer new"
    return new Response(
      ok
        ? JSON.stringify({ reservation: { id: "r1" } })
        : JSON.stringify({
            type: "/problems/auth",
            title: "x",
            status: 401,
            code: "AUTH",
          }),
      {
        status: ok ? 201 : 401,
        headers: {
          "content-type": ok ? "application/json" : "application/problem+json",
        },
      }
    )
  }
  const client = createApiClient({
    baseUrl: "http://sim",
    token: () => token,
    fetch,
  })
  let renewed = 0
  const api = renewing(client, () => {
    renewed += 1
    token = "new"
    return Promise.resolve()
  })
  await api.createReservation(
    {
      roomId: "room-b",
      startAt: "2026-12-18T14:00:00+09:00",
      endAt: "2026-12-18T15:00:00+09:00",
    },
    "key-1"
  )
  expect(renewed).toBe(1)
  expect(sent).toEqual([
    { auth: "Bearer old", key: "key-1" },
    { auth: "Bearer new", key: "key-1" },
  ])
  token = "stale"
  const again = renewing(client, () => Promise.resolve())
  await expect(again.listReservations()).rejects.toMatchObject({
    failure: { kind: "auth" },
  })
})

test("W3-79 R1-R4 서버 거절 넷이 그 칸 오류로(errors[] — 칸 이름 startAt · endAt · minutes)", () => {
  expect(
    commandFailure(problem(400, "BAD_STEP", [{ field: "endAt", message: "x" }]))
      .fields
  ).toEqual({ endTime: "15분 단위로 넣어 주십시오" })
  expect(
    commandFailure(
      problem(400, "BAD_STEP", [
        { field: "startAt", message: "x" },
        { field: "endAt", message: "x" },
      ])
    ).fields
  ).toEqual({
    startTime: "15분 단위로 넣어 주십시오",
    endTime: "15분 단위로 넣어 주십시오",
  })
  expect(
    commandFailure(
      problem(400, "BAD_PAST", [{ field: "startAt", message: "x" }])
    ).fields
  ).toEqual({ startTime: "지난 시각은 예약할 수 없습니다" })
  expect(
    commandFailure(
      problem(400, "BAD_RANGE", [{ field: "startAt", message: "x" }])
    ).fields
  ).toEqual({ startDate: "오늘부터 7일 안만 예약할 수 있습니다" })
  expect(
    commandFailure(
      problem(400, "BAD_LENGTH", [{ field: "endAt", message: "x" }])
    ).fields
  ).toEqual({ endTime: "한 번에 4시간까지 예약합니다" })
  // 연장 — 늘릴 시간 칸
  expect(
    commandFailure(
      problem(400, "BAD_LENGTH", [{ field: "minutes", message: "x" }])
    ).fields
  ).toEqual({ minutes: "한 번에 4시간까지 예약합니다" })
  // 칸이 없으면 코드의 기본 칸
  expect(commandFailure(problem(400, "BAD_PAST")).fields).toEqual({
    startTime: "지난 시각은 예약할 수 없습니다",
  })
  expect(commandFailure(problem(400, "BAD_STEP")).retryable).toBe(false)
})

test("W3-80 체크인 · 지금 끝내기 거절 409 — 시작 전 · 풀림 · 끝남은 대화상자 글 · 끊김은 같은 키로 다시 시도", () => {
  expect(commandFailure(problem(409, "NOT_STARTED"), "checkIn").title).toBe(
    "시작 전이라 체크인할 수 없습니다"
  )
  expect(commandFailure(problem(409, "NOT_STARTED"), "finish").title).toBe(
    "시작 전이라 지금 끝낼 수 없습니다. 취소를 눌러 주십시오"
  )
  expect(commandFailure(problem(409, "RELEASED"), "checkIn").title).toBe(
    "체크인이 없어 풀린 예약이라 바꿀 수 없습니다"
  )
  expect(commandFailure(problem(409, "ENDED"), "finish").title).toBe(
    "이미 끝난 예약이라 바꿀 수 없습니다"
  )
  expect(
    commandFailure(new ApiError({ kind: "network" }), "checkIn").retryable
  ).toBe(true)
})

test("W3-72 · W3-77 체크인 · 지금 끝내기도 401이면 새 토큰으로 같은 키 한 번 다시", async () => {
  const sent: { path: string; auth: string | null; key: string | null }[] = []
  let token = "old"
  const fetch: FetchLike = async (url, init) => {
    const h = new Headers(init.headers)
    sent.push({
      path: new URL(String(url)).pathname,
      auth: h.get("authorization"),
      key: h.get("idempotency-key"),
    })
    const ok = h.get("authorization") === "Bearer new"
    return new Response(
      ok
        ? JSON.stringify({ reservation: { id: "r1" } })
        : JSON.stringify({ type: "/p", title: "x", status: 401, code: "AUTH" }),
      {
        status: ok ? 200 : 401,
        headers: {
          "content-type": ok ? "application/json" : "application/problem+json",
        },
      }
    )
  }
  const client = createApiClient({
    baseUrl: "http://sim",
    token: () => token,
    fetch,
  })
  const api = renewing(client, () => {
    token = "new"
    return Promise.resolve()
  })
  await api.checkInReservation("r1", "k-in")
  token = "old"
  await api.finishReservation("r1", "k-fin")
  expect(sent.map((s) => [s.path.split("/").at(-1), s.auth, s.key])).toEqual([
    ["check-in", "Bearer old", "k-in"],
    ["check-in", "Bearer new", "k-in"],
    ["finish", "Bearer old", "k-fin"],
    ["finish", "Bearer new", "k-fin"],
  ])
})
