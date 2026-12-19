// 판정 표 11 KI-41 · KI-42 · KI-43 · KI-58 — 연결 모드 표시 · 예약 단추 잠금의 까닭(사람이 정할 것 7번)
import { expect, test } from "vitest"
import { connectionView, lockOf } from "./connection.ts"
import type { LiveState } from "./live.ts"

const AT = Date.parse("2026-12-20T14:03:12+09:00")

type S = Pick<LiveState, "snap" | "renewing" | "receivedAt">
const state = (snap: object, extra: Partial<S> = {}): S =>
  ({
    snap: {
      mode: { kind: "server" },
      phase: "live",
      syncing: false,
      data: {},
      connection: {},
      ...snap,
    },
    renewing: false,
    receivedAt: undefined,
    ...extra,
  }) as unknown as S

test("KI-41 끊김 — 잠금 offline · 모드 표시에 다시 붙기 남은 초와 마지막 수신 시각(한국 시간)", () => {
  const s = state(
    { phase: "waiting", connection: { nextRetryAt: AT + 4_000 } },
    { receivedAt: AT - 9_000 }
  )
  expect(lockOf(s)).toBe("offline")
  const v = connectionView(s, AT)
  expect(v.kind).toBe("offline")
  if (v.kind !== "offline") return
  expect(v.title).toBe("네트워크가 끊겼습니다")
  expect(v.reason).toBe("마지막 수신 14:03:03 ·")
  expect(v.retryInMs).toBe(4_000)
  expect(v.retryText(4)).toBe("다시 연결하는 중입니다(4초 뒤)")
})

test("KI-42 다시 맞추는 중 — 잠금 syncing(모드 표시는 서버 연결) · 갱신으로 곧바로 다시 붙는 중도 끊김이 아니라 맞추는 중", () => {
  const s = state({ phase: "syncing", syncing: true })
  expect(lockOf(s)).toBe("syncing")
  expect(connectionView(s, AT).kind).toBe("server")
  const renew = state({ phase: "connecting" }, { renewing: true })
  expect(lockOf(renew)).toBe("syncing")
  expect(connectionView(renew, AT).kind).toBe("server")
})

test("KI-43 로컬 — 잠금 local · 까닭 글", () => {
  const s = state({ mode: { kind: "local", reason: "network" } })
  expect(lockOf(s)).toBe("local")
  const v = connectionView(s, AT)
  expect(v.kind).toBe("local")
  if (v.kind !== "local") return
  expect(v.title).toBe("로컬 시뮬레이션")
  expect(v.note).toBe("이 화면의 예약 정보는 실제와 다를 수 있습니다")
})

test("연결됨 — 잠금 없음", () => {
  expect(lockOf(state({}))).toBeUndefined()
  expect(connectionView(state({}), AT)).toEqual({
    kind: "server",
    title: "서버 연결",
  })
})
