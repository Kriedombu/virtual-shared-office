import { createApiClient, type FetchLike } from "@vso/api"
import { expect, test } from "vitest"
import { renewing } from "./renewing.ts"

test("W1-58 · W1-60 이상 기록 목록 · 확인도 401이면 새 토큰으로 같은 키 한 번 다시(예약과 같은 감싸기)", async () => {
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
        ? JSON.stringify({ anomalies: [] })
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
  await api.listAnomalies()
  token = "old"
  await api.ackAnomaly("anm-1", "k-ack")
  expect(sent.map((s) => [s.path.split("/").at(-1), s.auth, s.key])).toEqual([
    ["anomalies", "Bearer old", null],
    ["anomalies", "Bearer new", null],
    ["ack", "Bearer old", "k-ack"],
    ["ack", "Bearer new", "k-ack"],
  ])
})
