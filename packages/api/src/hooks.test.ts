// @vitest-environment happy-dom
// 판정 표 05 A-11 · A-18(훅) — 바꾸는 요청 뒤 그 조회 키가 무효가 되어 목록이 다시 불림 · submit은 새 키 · retry는 같은 키
// React 시험 도구: @testing-library/react renderHook([추가] — 판정 표 층 「단위(React 시험 도구)」)
import { createElement, type ReactNode } from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, renderHook, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, test, vi } from "vitest"
import * as hooks from "./hooks.ts"
import {
  createApiClient,
  WAKE,
  type ApiClient,
  type FetchLike,
  type ResponseLike,
} from "./index.ts"

type Sent = { method: string; path: string; key: string | undefined }

const json = (status: number, body: unknown): ResponseLike => {
  const text = JSON.stringify(body)
  return {
    status,
    headers: {
      get: (n) =>
        n === "content-type"
          ? status >= 400
            ? "application/problem+json"
            : "application/json"
          : null,
    },
    text: () => Promise.resolve(text),
  }
}

/** 가짜 서버 — GET은 경로마다 몇 번 불렸는지 세고, 바꾸는 요청은 적어 두고 정한 상태로 답함 */
function fakeServer(commandStatus = 200) {
  const gets = new Map<string, number>()
  const sent: Sent[] = []
  const fetch: FetchLike = (url, init) => {
    const path = url.replace(/^http:\/\/sim\.test\/api/, "")
    if (init.method === "GET") {
      gets.set(path, (gets.get(path) ?? 0) + 1)
      return Promise.resolve(json(200, []))
    }
    sent.push({
      method: init.method,
      path,
      key: init.headers["idempotency-key"],
    })
    return Promise.resolve(
      commandStatus < 400
        ? json(commandStatus, {})
        : json(commandStatus, {
            type: "/problems/conflict",
            title: "겹침",
            status: commandStatus,
            code: "CONFLICT",
            detail: "겹칩니다. 다른 시간을 골라 주십시오",
          })
    )
  }
  const api: ApiClient = createApiClient({
    baseUrl: "http://sim.test",
    fetch,
    token: () => "tok",
    scope: () => "user:demo-admin",
  })
  return { api, sent, count: (path: string) => gets.get(path) ?? 0 }
}

function wrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children)
}

afterEach(cleanup)

type ListHook = (api: ApiClient) => { isSuccess: boolean }
type Cmd = { submit: (input: never) => Promise<unknown> }

// 바꾸는 요청마다 — 무효가 되어야 하는 목록(그 조회의 경로)
const CASES: {
  name: string
  command: (api: ApiClient) => Cmd
  list: ListHook
  path: string
  input: unknown
}[] = [
  {
    name: "예약 만들기",
    command: hooks.useCreateReservation,
    list: hooks.useReservations,
    path: "/reservations",
    input: {
      roomId: "r",
      title: "t",
      startAt: "2026-12-17T10:00:00+09:00",
      endAt: "2026-12-17T11:00:00+09:00",
    },
  },
  {
    name: "예약 변경",
    command: hooks.useRetimeReservation,
    list: hooks.useReservations,
    path: "/reservations",
    input: {
      id: "rsv-1",
      times: {
        startAt: "2026-12-17T10:00:00+09:00",
        endAt: "2026-12-17T11:00:00+09:00",
      },
    },
  },
  {
    name: "예약 연장",
    command: hooks.useExtendReservation,
    list: hooks.useReservations,
    path: "/reservations",
    input: { id: "rsv-1", minutes: 30 },
  },
  {
    name: "예약 취소",
    command: hooks.useCancelReservation,
    list: hooks.useReservations,
    path: "/reservations",
    input: { id: "rsv-1" },
  },
  {
    name: "체크인",
    command: hooks.useCheckInReservation,
    list: hooks.useReservations,
    path: "/reservations",
    input: { id: "rsv-1" },
  },
  {
    name: "지금 끝내기",
    command: hooks.useFinishReservation,
    list: hooks.useReservations,
    path: "/reservations",
    input: { id: "rsv-1" },
  },
  {
    name: "체크인 — 전체 상태도",
    command: hooks.useCheckInReservation,
    list: hooks.useFullState,
    path: "/state",
    input: { id: "rsv-1" },
  },
  {
    name: "지금 끝내기 — 전체 상태도",
    command: hooks.useFinishReservation,
    list: hooks.useFullState,
    path: "/state",
    input: { id: "rsv-1" },
  },
  {
    name: "키오스크 예약",
    command: hooks.useCreateKioskReservation,
    list: hooks.useReservations,
    path: "/reservations",
    input: { minutes: 30 },
  },
  {
    name: "예약 만들기 — 전체 상태도",
    command: hooks.useCreateReservation,
    list: hooks.useFullState,
    path: "/state",
    input: {
      roomId: "r",
      title: "t",
      startAt: "2026-12-17T10:00:00+09:00",
      endAt: "2026-12-17T11:00:00+09:00",
    },
  },
  {
    name: "권한",
    command: hooks.useAdminUpdateAccount,
    list: hooks.useAdminAccounts,
    path: "/admin/accounts",
    input: { userId: "demo-member", patch: { role: "admin" } },
  },
  {
    name: "단말 만들기",
    command: hooks.useAdminCreateTerminal,
    list: hooks.useAdminTerminals,
    path: "/admin/terminals",
    input: { roomId: "r", label: "단말" },
  },
  {
    name: "단말 회수",
    command: hooks.useAdminRevokeTerminal,
    list: hooks.useAdminTerminals,
    path: "/admin/terminals",
    input: { terminalId: "t-1" },
  },
  {
    name: "단말 코드 다시 내기",
    command: hooks.useAdminReissueTerminal,
    list: hooks.useAdminTerminals,
    path: "/admin/terminals",
    input: { terminalId: "t-1" },
  },
  {
    name: "권한 — 서버 상태도(AD-21 · AD-33 열린 연결이 끊김)",
    command: hooks.useAdminUpdateAccount,
    list: hooks.useAdminStatus,
    path: "/admin/status",
    input: { userId: "demo-member", patch: { role: "admin" } },
  },
  {
    name: "단말 만들기 — 서버 상태도(AD-21 단말 줄)",
    command: hooks.useAdminCreateTerminal,
    list: hooks.useAdminStatus,
    path: "/admin/status",
    input: { roomId: "r", label: "단말" },
  },
  {
    name: "단말 폐기 — 서버 상태도(AD-46 열린 연결이 끊김)",
    command: hooks.useAdminRevokeTerminal,
    list: hooks.useAdminStatus,
    path: "/admin/status",
    input: { terminalId: "t-1" },
  },
  {
    name: "단말 재발급 — 서버 상태도(AD-47 열린 연결이 끊김)",
    command: hooks.useAdminReissueTerminal,
    list: hooks.useAdminStatus,
    path: "/admin/status",
    input: { terminalId: "t-1" },
  },
  {
    name: "처음 상태로 — 서버 상태(AD-15)",
    command: hooks.useAdminReset,
    list: hooks.useAdminStatus,
    path: "/admin/status",
    input: undefined,
  },
  {
    name: "처음 상태로 — 예약 목록",
    command: hooks.useAdminReset,
    list: hooks.useReservations,
    path: "/reservations",
    input: undefined,
  },
  {
    name: "처음 상태로 — 데모 계정",
    command: hooks.useAdminReset,
    list: hooks.useDemoAccounts,
    path: "/demo-accounts",
    input: undefined,
  },
  {
    name: "예약 취소 — 오늘 회의실 사용도(A-27 풀린 수 · 예약 분)",
    command: hooks.useCancelReservation,
    list: hooks.useTodayUsage,
    path: "/usage/today",
    input: { id: "rsv-1" },
  },
  {
    name: "예약 만들기 — 오늘 회의실 사용도(A-27)",
    command: hooks.useCreateReservation,
    list: hooks.useTodayUsage,
    path: "/usage/today",
    input: {
      roomId: "r",
      title: "t",
      startAt: "2026-12-17T10:00:00+09:00",
      endAt: "2026-12-17T11:00:00+09:00",
    },
  },
  {
    name: "처음 상태로 — 오늘 회의실 사용(A-27)",
    command: hooks.useAdminReset,
    list: hooks.useTodayUsage,
    path: "/usage/today",
    input: undefined,
  },
  {
    name: "처음 상태로 — 제어 기록(A-27)",
    command: hooks.useAdminReset,
    list: hooks.useControlLog,
    path: "/admin/control-log",
    input: undefined,
  },
  {
    name: "이상 확인(A-25)",
    command: hooks.useAckAnomaly,
    list: hooks.useAnomalies,
    path: "/anomalies",
    input: { id: "anm-1" },
  },
  {
    name: "제안 승인(판정 표 19 SG-10)",
    command: hooks.useApproveSuggestion,
    list: hooks.useSuggestions,
    path: "/suggestions",
    input: { id: "sg-1" },
  },
  {
    name: "제안 승인 — 규칙 목록도(SG-10 화면 A-4 같은 값)",
    command: hooks.useApproveSuggestion,
    list: hooks.useRules,
    path: "/rules",
    input: { id: "sg-1" },
  },
  {
    name: "제안 거절(SG-12)",
    command: hooks.useRejectSuggestion,
    list: hooks.useSuggestions,
    path: "/suggestions",
    input: { id: "sg-1" },
  },
  {
    name: "장애 주입",
    command: hooks.useInjectFault,
    list: hooks.useFaults,
    path: "/faults",
    input: { scenario: "offline" },
  },
  {
    name: "장애 풀기",
    command: hooks.useClearFaults,
    list: hooks.useFaults,
    path: "/faults",
    input: {},
  },
]

/** 목록 훅과 명령 훅을 한 트리에 띄우고, 목록이 처음 불린 뒤 명령을 보낸다 */
async function runCase(
  c: (typeof CASES)[number],
  server: ReturnType<typeof fakeServer>
) {
  const { result } = renderHook(
    () => ({ list: c.list(server.api), cmd: c.command(server.api) }),
    { wrapper: wrapper() }
  )
  await waitFor(() => expect(result.current.list.isSuccess).toBe(true))
  const before = server.count(c.path)
  expect(before).toBe(1)
  await act(async () => {
    await result.current.cmd.submit(c.input as never).catch(() => undefined)
  })
  await waitFor(() => expect(server.count(c.path)).toBe(before + 1))
}

describe("A-11 바꾸는 요청 뒤 그 조회 키가 무효", () => {
  for (const c of CASES)
    test(`A-11 ${c.name} 뒤 ${c.path}가 다시 불림`, async () => {
      await runCase(c, fakeServer())
    })

  test("A-11 실패한 요청 뒤에도 다시 불림(서버가 처리했을 수 있다)", async () => {
    await runCase(CASES[0]!, fakeServer(409))
  })

  test("A-25 이상 확인이 실패해도 이상 기록이 다시 불림", async () => {
    await runCase(
      CASES.find((c) => c.name === "이상 확인(A-25)")!,
      fakeServer(409)
    )
  })
})

describe("A-18 훅의 Idempotency-Key", () => {
  test("A-18 submit은 시도마다 새 키 · retry는 마지막 시도와 같은 키", async () => {
    const server = fakeServer()
    const { result } = renderHook(
      () => hooks.useCancelReservation(server.api),
      {
        wrapper: wrapper(),
      }
    )
    await act(async () => {
      await result.current.submit({ id: "rsv-1" })
    })
    await act(async () => {
      await result.current.retry()
    })
    await act(async () => {
      await result.current.submit({ id: "rsv-1" })
    })
    const keys = server.sent.map((s) => s.key)
    expect(keys).toHaveLength(3)
    expect(keys.every((k) => typeof k === "string" && k.length > 0)).toBe(true)
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
    expect(server.sent.map((s) => s.path)).toEqual([
      "/reservations/rsv-1/cancel",
      "/reservations/rsv-1/cancel",
      "/reservations/rsv-1/cancel",
    ])
  })

  test("A-25 · A-18 이상 확인 — submit은 새 키 · retry는 같은 키", async () => {
    const server = fakeServer()
    const { result } = renderHook(() => hooks.useAckAnomaly(server.api), {
      wrapper: wrapper(),
    })
    await act(async () => {
      await result.current.submit({ id: "anm-1" })
    })
    await act(async () => {
      await result.current.retry()
    })
    await act(async () => {
      await result.current.submit({ id: "anm-1" })
    })
    const keys = server.sent.map((s) => s.key)
    expect(keys).toHaveLength(3)
    expect(keys[1]).toBe(keys[0])
    expect(keys[2]).not.toBe(keys[0])
    expect(server.sent.map((s) => s.path)).toEqual([
      "/anomalies/anm-1/ack",
      "/anomalies/anm-1/ack",
      "/anomalies/anm-1/ack",
    ])
  })

  test("A-18 앞 시도 없이 retry면 보내지 않고 거절", async () => {
    const server = fakeServer()
    const { result } = renderHook(
      () => hooks.useCancelReservation(server.api),
      {
        wrapper: wrapper(),
      }
    )
    await expect(result.current.retry()).rejects.toThrow()
    expect(server.sent).toHaveLength(0)
  })
})

// R-5 · D-123 — 로그인 화면의 데모 계정은 앱 기본 retry(false)와 달리 연결 안 됨 · 시간 초과만 깨우는 동안 다시 묻는다
describe("R-5 데모 계정 — 깨우는 동안 다시 묻기", () => {
  const accountsApi = (fail: (n: number) => "network" | "502" | "ok") => {
    let calls = 0
    const fetch: FetchLike = () => {
      calls += 1
      const r = fail(calls)
      if (r === "network")
        return Promise.reject(new TypeError("Failed to fetch"))
      if (r === "502")
        return Promise.resolve(
          json(502, {
            type: "/problems/internal",
            title: "x",
            status: 502,
            code: "INTERNAL",
            detail: "x",
          })
        )
      return Promise.resolve(json(200, { accounts: [] }))
    }
    const api = createApiClient({ baseUrl: "http://sim.test", fetch })
    return { api, calls: () => calls }
  }

  test("연결 안 됨 두 번 → 10초 간격으로 다시 → 성공 · 그동안 「깨우는 중」", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { api, calls } = accountsApi((n) => (n <= 2 ? "network" : "ok"))
      const { result } = renderHook(() => hooks.useDemoAccounts(api), {
        wrapper: wrapper(),
      })
      await waitFor(() => expect(calls()).toBe(1))
      await act(() => vi.advanceTimersByTimeAsync(WAKE.afterNetworkMs))
      await waitFor(() => expect(calls()).toBe(2))
      expect(result.current.failureCount).toBeGreaterThan(0)
      await act(() => vi.advanceTimersByTimeAsync(WAKE.afterNetworkMs))
      await waitFor(() => expect(result.current.isSuccess).toBe(true))
      expect(calls()).toBe(3)
    } finally {
      vi.useRealTimers()
    }
  })

  test("서버가 답한 오류(502)는 다시 묻지 않음 — 곧바로 오류(W1-4)", async () => {
    const { api, calls } = accountsApi(() => "502")
    const { result } = renderHook(() => hooks.useDemoAccounts(api), {
      wrapper: wrapper(),
    })
    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(calls()).toBe(1)
  })
})
