// 판정 표 10 AD-15 · AD-16 · AD-24 — 「처음 상태로」 한 시도(사람이 정할 것 7번 · D-021)와 관리자 REST 401 다시 보내기(AD-40 · AD-52 같은 키)
import { ApiError, createApiClient, type FetchLike } from "@vso/api"
import { expect, test } from "vitest"
import { renewing } from "./renewing.ts"
import { runReset, type Attempt } from "./screens/reset.ts"

const attempt = (before = "g1"): Attempt => ({
  key: "k1",
  before,
  connections: 3,
  sent: false,
})

/** 흉내 서버 — 세대 · 유효 토큰 · 받은 요청 */
function server() {
  const s = {
    generation: "g1",
    valid: "t1",
    token: "t1",
    resets: [] as string[],
    states: 0,
  }
  const auth = () =>
    new ApiError({ kind: "auth", status: 401, problem: undefined })
  const raw = {
    getState: async () => {
      s.states++
      if (s.token !== s.valid) throw auth()
      return { generation: s.generation } as Awaited<
        ReturnType<Parameters<typeof runReset>[1]["getState"]>
      >
    },
    adminReset: async (key: string) => {
      s.resets.push(key)
      if (s.token !== s.valid) throw auth()
      s.generation = `g${s.resets.length + 1}`
      s.valid = `t-${s.generation}`
      return { generation: s.generation, startedAt: "x" }
    },
  }
  const renew = async () => {
    s.token = s.valid
  }
  return { s, raw, renew }
}

test("AD-15 한 번 보내 새 세대", async () => {
  const { s, raw, renew } = server()
  expect(await runReset(attempt(), raw, renew)).toBe("g2")
  expect(s.resets).toEqual(["k1"])
})

test("AD-16 응답만 끊긴 뒤 다시 시도 — 세대가 이미 바뀌었으면 다시 보내지 않고 성공(세대 한 번만)", async () => {
  const { s, raw, renew } = server()
  const a = attempt()
  // 서버는 처리했으나 응답이 끊김
  const lost = {
    ...raw,
    adminReset: async (key: string) => {
      await raw.adminReset(key)
      throw new ApiError({ kind: "network" })
    },
  }
  await expect(runReset(a, lost, renew)).rejects.toThrow()
  // 다시 시도 — 옛 토큰으로 상태 401 → 새 토큰 → 세대가 다름 → 성공
  expect(await runReset(a, raw, renew)).toBe("g2")
  expect(s.resets).toEqual(["k1"])
})

test("AD-16 같은 키로 다시 보내 401(앞 세대 토큰)이면 새 토큰을 받고 세대가 바뀌었으면 성공", async () => {
  const { s, raw, renew } = server()
  // 다른 곳에서 처음 상태로가 돌아 이 탭의 토큰이 앞 세대가 됨
  s.generation = "g9"
  s.valid = "t-g9"
  expect(await runReset(attempt(), raw, renew)).toBe("g9")
  expect(s.resets).toEqual(["k1"])
})

test("AD-16 401인데 세대가 그대로면(토큰이 끝났을 뿐) 같은 키로 한 번 더", async () => {
  const { s, raw, renew } = server()
  s.valid = "t1b"
  expect(await runReset(attempt(), raw, renew)).toBe("g3")
  expect(s.resets).toEqual(["k1", "k1"])
})

test("AD-24 500이면 던지고 세대는 그대로 · 다시 시도는 세대를 보고 같은 키로", async () => {
  const { s, raw, renew } = server()
  const a = attempt()
  const failing = {
    ...raw,
    adminReset: async () => {
      throw new ApiError({
        kind: "problem",
        status: 500,
        problem: {
          type: "/problems/x",
          title: "x",
          status: 500,
          code: "INTERNAL",
        },
      })
    },
  }
  await expect(runReset(a, failing, renew)).rejects.toThrow()
  expect(s.generation).toBe("g1")
  expect(await runReset(a, raw, renew)).toBe("g2")
  expect(s.resets).toEqual(["k1"])
  expect(s.states).toBe(1)
})

test("AD-5 점검 9 · AD-40 관리자 REST가 401이면 새 토큰으로 같은 인자(같은 Idempotency-Key) 한 번 더", async () => {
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
        ? JSON.stringify({
            account: {
              userId: "demo-operator",
              role: "operator",
              zoneIds: [],
              label: "운영자",
              name: "x",
            },
            disconnected: 1,
          })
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
  await api.adminUpdateAccount("demo-operator", { zoneIds: [] }, "k-acc")
  expect(sent.map((x) => [x.path, x.auth, x.key])).toEqual([
    ["/api/admin/accounts/demo-operator", "Bearer old", "k-acc"],
    ["/api/admin/accounts/demo-operator", "Bearer new", "k-acc"],
  ])
})
