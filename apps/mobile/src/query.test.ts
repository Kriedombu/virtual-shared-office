// 판정 표 15 MB-6 · MB-7 · MB-20 · MB-21 — REST는 api `.` 클라이언트로 · 토큰은 세션 메모리에서 · 401이면 로그인 화면으로
import { queryKeys, type FetchLike } from "@vso/api"
import { describe, expect, test } from "vitest"
import { sessionApi } from "./query.ts"
import { createSessionStore, type Session } from "./session.ts"

const session: Session = {
  token: "tok-test",
  generation: "g1",
  account: { userId: "demo-user", role: "user", label: "user", name: "user" },
}

function fakeFetch(status: number) {
  const calls: { url: string; auth: string | undefined }[] = []
  const fetch: FetchLike = (url, init) => {
    calls.push({ url, auth: init?.headers?.authorization })
    return Promise.resolve({
      status,
      headers: { get: () => "application/json" },
      text: () =>
        Promise.resolve(JSON.stringify({ generation: "g1", reservations: [] })),
    })
  }
  return { fetch, calls }
}

describe("세션 REST 클라이언트", () => {
  test("MB-7 · MB-20 주소는 /api 아래 · 토큰은 Bearer 머리글로만 · 범위 키는 user:<id>", async () => {
    const sessions = createSessionStore()
    sessions.signIn(session)
    const f = fakeFetch(200)
    const api = sessionApi("https://server.test/", session, sessions, f.fetch)
    await api.listReservations()
    expect(f.calls).toEqual([
      { url: "https://server.test/api/reservations", auth: "Bearer tok-test" },
    ])
    expect(queryKeys.reservations(api.scope())).toEqual([
      "vso",
      "user:demo-user",
      "reservations",
    ])
  })

  test("MB-21 REST 401이면 로그인 화면으로(「로그인 시간이 끝났습니다」)", async () => {
    const sessions = createSessionStore()
    sessions.signIn(session)
    const api = sessionApi(
      "https://server.test",
      session,
      sessions,
      fakeFetch(401).fetch
    )
    await expect(api.listReservations()).rejects.toMatchObject({
      failure: { kind: "auth" },
    })
    expect(sessions.get()).toEqual({ kind: "out", reason: "expired" })
  })
})

describe("세션 저장소", () => {
  test("MB-20 메모리만 · 로그아웃 까닭을 남김 · 들어와 있지 않으면 로그아웃은 아무 일도 하지 않음", () => {
    const sessions = createSessionStore()
    let calls = 0
    sessions.subscribe(() => calls++)
    sessions.signOut("expired")
    expect(sessions.get()).toEqual({ kind: "out", reason: null })
    expect(calls).toBe(0)
    sessions.signIn(session)
    sessions.signOut("restarted")
    expect(sessions.get()).toEqual({ kind: "out", reason: "restarted" })
    expect(calls).toBe(2)
  })
})
