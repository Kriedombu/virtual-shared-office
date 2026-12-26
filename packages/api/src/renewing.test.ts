// D-113 — 401이면 새 토큰으로 한 번 다시: 클라이언트의 연산 모두(NOT_RENEWED만 뺌)를 감싸는지 · 같은 인자로 다시 보내는지
import { describe, expect, test } from "vitest"
import { ApiError, createApiClient, type FetchLike } from "./client.ts"
import { NOT_RENEWED, renewing } from "./renewing.ts"

const real = createApiClient({ baseUrl: "http://sim" })
const operations = Object.keys(real).filter(
  (k) => typeof (real as Record<string, unknown>)[k] === "function"
)

describe("renewing — 감싸는 연산", () => {
  test("NOT_RENEWED의 이름은 모두 클라이언트에 있음(이름이 바뀌어 빼기가 헛도는 것을 막음)", () => {
    for (const name of NOT_RENEWED) expect(Object.keys(real)).toContain(name)
  })

  test("빼지 않은 연산은 모두 401 한 번 뒤 renew → 같은 인자로 다시 · 뺀 연산은 다시 보내지 않음", async () => {
    const calls: Record<string, unknown[][]> = {}
    const fake = Object.fromEntries(
      operations.map((name) => [
        name,
        (...a: unknown[]) => {
          ;(calls[name] ??= []).push(a)
          return calls[name].length === 1
            ? Promise.reject(
                new ApiError({ kind: "auth", status: 401, problem: undefined })
              )
            : Promise.resolve(name)
        },
      ])
    ) as unknown as typeof real
    let renewed = 0
    const api = renewing(fake, () => {
      renewed += 1
      return Promise.resolve()
    }) as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>
    const skip = new Set<string>(NOT_RENEWED)
    const wrapped = operations.filter((n) => !skip.has(n))
    expect(wrapped.length).toBe(operations.length - NOT_RENEWED.length)
    expect(wrapped.length).toBeGreaterThanOrEqual(30)
    for (const name of wrapped) {
      await expect(api[name]!("a", "k")).resolves.toBe(name)
      expect(calls[name], name).toEqual([
        ["a", "k"],
        ["a", "k"],
      ])
    }
    expect(renewed).toBe(wrapped.length)
    for (const name of operations.filter((n) => skip.has(n))) {
      await expect(Promise.resolve(api[name]!("a"))).rejects.toBeInstanceOf(
        ApiError
      )
      expect(calls[name]).toHaveLength(1)
    }
    expect(renewed).toBe(wrapped.length)
  })

  test("401이 아닌 실패(권한 403 · 문제 응답 · 끊김)는 다시 보내지 않음", async () => {
    let n = 0
    const fake = {
      ...real,
      listRules: () => {
        n += 1
        return Promise.reject(
          new ApiError({ kind: "forbidden", status: 403, problem: undefined })
        )
      },
    }
    let renewed = 0
    const api = renewing(fake, () => {
      renewed += 1
      return Promise.resolve()
    })
    await expect(api.listRules()).rejects.toBeInstanceOf(ApiError)
    expect([n, renewed]).toEqual([1, 0])
  })
})

test("AR-37 규칙 저장 · 켜고 끄기도 401이면 새 토큰 · 같은 Idempotency-Key로 한 번 다시(가짜 fetch)", async () => {
  const sent: { method: string; auth: string | null; key: string | null }[] = []
  let token = "old"
  const fetch: FetchLike = async (_url, init) => {
    const h = (init.headers ?? {}) as Record<string, string>
    const auth = h.authorization ?? null
    sent.push({
      method: init.method ?? "GET",
      auth,
      key: h["idempotency-key"] ?? null,
    })
    const ok = auth === "Bearer new"
    const text = ok
      ? JSON.stringify({ id: "rule-1" })
      : JSON.stringify({ type: "/p", title: "x", status: 401, code: "AUTH" })
    const type = ok ? "application/json" : "application/problem+json"
    return {
      status: ok ? 200 : 401,
      headers: { get: (n: string) => (n === "content-type" ? type : null) },
      text: () => Promise.resolve(text),
    }
  }
  const api = renewing(
    createApiClient({ baseUrl: "http://sim", token: () => token, fetch }),
    () => {
      token = "new"
      return Promise.resolve()
    }
  )
  await api.updateRule("rule-1", {} as never, "k-save")
  token = "old"
  await api.setRuleEnabled("rule-1", { enabled: false } as never, "k-off")
  expect(sent.map((s) => [s.method, s.auth, s.key])).toEqual([
    ["PUT", "Bearer old", "k-save"],
    ["PUT", "Bearer new", "k-save"],
    ["PUT", "Bearer old", "k-off"],
    ["PUT", "Bearer new", "k-off"],
  ])
})
