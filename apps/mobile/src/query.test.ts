// 판정 표 15 MB-6 · MB-7 · MB-20 · MB-21 — REST는 api `.` 클라이언트로 · 토큰은 세션 메모리에서 · 401이면 로그인 화면으로
import { queryKeys, type FetchLike } from "@vso/api"
import { QueryObserver } from "@tanstack/react-query"
import { afterEach, describe, expect, test, vi } from "vitest"
import { WAKE, wakingNow } from "./model/login.ts"
import {
  anonymousApi,
  createQueryClient,
  demoAccountsQuery,
  sessionApi,
} from "./query.ts"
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

  // 서버가 다시 뜨면 토큰 서명 열쇠가 바뀌어 옛 토큰은 곧바로 거절된다 — 앱은 새 세대를 보지 못한 채 「로그인 시간이 끝났습니다」로 나간다.
  // 다시 들어온 로그인 응답의 세대가 앞서 본 세대와 다르면 그때 「서버가 재시작되어 데모가 초기화되었습니다」(검증기록 15 §7 P-8)
  test("MB-51 처음 들어옴은 재시작 아님 · 인증 거절로 나간 뒤 다른 세대로 들어오면 재시작 · 확인하면 꺼짐", () => {
    const sessions = createSessionStore()
    sessions.signIn(session)
    expect(sessions.get()).toMatchObject({ kind: "in", restarted: false })
    sessions.signOut("expired")
    sessions.signIn({ ...session, token: "tok-2", generation: "g2" })
    expect(sessions.get()).toMatchObject({ kind: "in", restarted: true })
    sessions.ackRestarted()
    expect(sessions.get()).toMatchObject({ kind: "in", restarted: false })
  })

  test("MB-51 같은 세대로 다시 들어오면 재시작 아님 · 실시간 연결이 이미 본 세대면 두 번 알리지 않음", () => {
    const sessions = createSessionStore()
    sessions.signIn(session)
    sessions.signOut("user")
    sessions.signIn({ ...session, token: "tok-2" })
    expect(sessions.get()).toMatchObject({ kind: "in", restarted: false })
    // 들어와 있는 동안 세대가 바뀐 것을 실시간 연결이 이미 알림(「데모가 초기화되었습니다」)
    sessions.noteGeneration("g2")
    sessions.signOut("expired")
    sessions.signIn({ ...session, token: "tok-3", generation: "g2" })
    expect(sessions.get()).toMatchObject({ kind: "in", restarted: false })
  })
})

describe("로그아웃 — 앞 계정 캐시는 그 길에서 동기로(D-068)", () => {
  test("beforeSignOut은 듣는 쪽(React)보다 먼저 · 들어와 있을 때만", () => {
    const order: string[] = []
    const sessions = createSessionStore({
      beforeSignOut: () => order.push("clear"),
    })
    sessions.subscribe(() => order.push(`listen:${sessions.get().kind}`))
    sessions.signOut("user")
    expect(order).toEqual([])
    sessions.signIn(session)
    sessions.signOut("user")
    expect(order).toEqual(["listen:in", "clear", "listen:out"])
  })

  test("로그아웃 뒤 로그인 화면이 시작한 데모 계정 질의는 지워지지 않고 끝난다(세 번)", async () => {
    const client = createQueryClient()
    const sessions = createSessionStore({
      beforeSignOut: () => client.clear(),
    })
    const accounts = [
      { userId: "demo-admin", role: "admin", label: "관리자", name: "a" },
    ]
    const fetch: FetchLike = () =>
      Promise.resolve({
        status: 200,
        headers: { get: () => "application/json" },
        text: () => Promise.resolve(JSON.stringify({ accounts })),
      })
    const api = anonymousApi("https://server.test", fetch)
    for (let i = 0; i < 3; i++) {
      sessions.signIn(session)
      client.setQueryData(["vso", "user:demo-user", "reservations"], [])
      sessions.signOut("user")
      // 로그인 화면이 붙음 — 관찰자가 질의를 시작한다(그 뒤에 지우는 일이 없어야 함)
      const observer = new QueryObserver(client, demoAccountsQuery(api))
      const done = new Promise<string>((resolve) => {
        const off = observer.subscribe((r) => {
          if (r.status !== "pending") {
            off()
            resolve(r.status)
          }
        })
      })
      expect(await done).toBe("success")
      expect(
        client.getQueryData(["vso", "user:demo-user", "reservations"])
      ).toBeUndefined()
    }
  })
})

describe("데모 계정 — 무료 서버가 깨어나는 동안 다시 묻기(D-068)", () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  type Step = "hang" | "drop" | "ok" | "500"
  function scripted(steps: readonly Step[]) {
    const at: number[] = []
    const fetch: FetchLike = () => {
      at.push(Date.now())
      const step = steps[Math.min(at.length - 1, steps.length - 1)]
      if (step === "hang") return new Promise(() => {})
      if (step === "drop") return Promise.reject(new TypeError("drop"))
      return Promise.resolve({
        status: step === "ok" ? 200 : 500,
        headers: { get: () => "application/json" },
        text: () =>
          Promise.resolve(
            JSON.stringify(
              step === "ok"
                ? {
                    accounts: [
                      {
                        userId: "demo-user",
                        role: "user",
                        label: "일반 사용자",
                        name: "u",
                      },
                    ],
                  }
                : {}
            )
          ),
      })
    }
    return { fetch, at }
  }

  async function run(steps: readonly Step[], limitMs: number) {
    vi.useFakeTimers()
    const start = Date.now()
    const f = scripted(steps)
    const client = createQueryClient()
    const observer = new QueryObserver(
      client,
      demoAccountsQuery(anonymousApi("https://server.test", f.fetch))
    )
    let waking = false
    const result = new Promise<{ status: string; failures: number }>(
      (resolve) => {
        const off = observer.subscribe((r) => {
          if (wakingNow(r)) waking = true
          if (r.status !== "pending") {
            off()
            resolve({ status: r.status, failures: r.failureCount })
          }
        })
      }
    )
    await vi.advanceTimersByTimeAsync(limitMs)
    return {
      ...(await result),
      waking,
      calls: f.at.length,
      elapsed: f.at.map((t) => t - start),
    }
  }

  test("늦고(시간 초과) 끊기다가 성공하면 목록을 받는다 — 그동안 깨어나는 중", async () => {
    const r = await run(["hang", "hang", "drop", "hang", "ok"], 120_000)
    expect(r.status).toBe("success")
    expect(r.waking).toBe(true)
    expect(r.calls).toBe(5)
    // 10초 시간 초과 + 2초 · 10초 + 2초 · 곧바로 끊김 + 10초 · 10초 + 2초
    expect(r.elapsed).toEqual([0, 12_000, 24_000, 34_000, 46_000])
  })

  test("계속 시간 초과면 약 1분 남짓 뒤 오류(지금의 「다시 시도」 화면)", async () => {
    const r = await run(["hang"], 200_000)
    expect(r.status).toBe("error")
    expect(r.calls).toBe(WAKE.retries + 1)
    const total = r.elapsed.at(-1)! + 10_000
    expect(total).toBeGreaterThanOrEqual(60_000)
    expect(total).toBeLessThanOrEqual(90_000)
  })

  test("계속 곧바로 끊기면 약 1분 뒤 오류", async () => {
    const r = await run(["drop"], 200_000)
    expect(r.status).toBe("error")
    expect(r.calls).toBe(WAKE.retries + 1)
    expect(r.elapsed.at(-1)).toBeGreaterThanOrEqual(55_000)
    expect(r.elapsed.at(-1)).toBeLessThanOrEqual(90_000)
  })

  test("서버가 답한 오류(500)는 깨어나는 중이 아니다 — 전처럼 한 번만 다시", async () => {
    const r = await run(["500"], 60_000)
    expect(r.status).toBe("error")
    expect(r.calls).toBe(2)
    expect(r.waking).toBe(false)
  })
})
