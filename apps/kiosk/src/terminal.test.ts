// 키오스크 체험 시작 — 무료 서버가 깨어나는 동안 저절로 다시(R-5 · D-123 · @vso/api wake.ts)
import { ApiError, WAKE, type ApiClient } from "@vso/api"
import { describe, expect, test } from "vitest"
import {
  TerminalStore,
  type CredentialStore,
  type TerminalState,
} from "./terminal.ts"

const memory = (): CredentialStore => {
  let v: string | undefined
  return {
    read: () => Promise.resolve(v),
    write: (x) => {
      v = x
      return Promise.resolve()
    },
    remove: () => {
      v = undefined
      return Promise.resolve()
    },
  }
}

const issued = {
  token: "t",
  expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  generation: "g1",
  terminal: { id: "trial-door", kind: "door", trial: true, seed: true },
}

/** 차례마다 실패(ApiError) 또는 성공 */
function setup(outcomes: readonly (ApiError | "ok")[]) {
  let calls = 0
  const api = {
    startTrialTerminal: () => {
      const o = outcomes[Math.min(calls, outcomes.length - 1)]
      calls += 1
      return o === "ok" ? Promise.resolve(issued) : Promise.reject(o)
    },
  } as unknown as ApiClient
  const waits: number[] = []
  const seen: TerminalState[] = []
  const store = new TerminalStore({
    api,
    store: memory(),
    sleep: (ms) => {
      waits.push(ms)
      return Promise.resolve()
    },
  })
  store.subscribe(() => seen.push(store.get()))
  return { store, waits, seen, calls: () => calls }
}

const network = new ApiError({ kind: "network" })
const timeout = new ApiError({ kind: "timeout" })
const server = new ApiError({ kind: "unexpected", status: 502 })

describe("R-5 키오스크 체험 시작 — 깨우는 동안 다시", () => {
  test("끊김 · 시간 초과 뒤 다시 → 체험 단말로 시작 · 그동안 단추는 처리 중 + 「깨우는 중」", async () => {
    const { store, waits, seen, calls } = setup([network, timeout, "ok"])
    await store.startTrial("door")
    expect(calls()).toBe(3)
    expect(waits).toEqual([WAKE.afterNetworkMs, WAKE.afterTimeoutMs])
    expect(
      seen.some(
        (s) => s.kind === "none" && s.busy === "door" && s.waking === true
      )
    ).toBe(true)
    expect(store.get()).toMatchObject({ kind: "ready", trialStarted: true })
  })

  test("깨어나지 않으면 WAKE.retries번 다시 묻고 「서버에 연결할 수 없습니다」", async () => {
    const { store, calls } = setup([network])
    await store.startTrial("floor")
    expect(calls()).toBe(WAKE.retries + 1)
    expect(store.get()).toEqual({ kind: "none", rejection: "unreachable" })
  })

  test("서버가 답한 오류(502)는 다시 묻지 않음", async () => {
    const { store, waits, calls } = setup([server])
    await store.startTrial("door")
    expect(calls()).toBe(1)
    expect(waits).toEqual([])
    expect(store.get()).toEqual({ kind: "none", rejection: "unreachable" })
  })
})
