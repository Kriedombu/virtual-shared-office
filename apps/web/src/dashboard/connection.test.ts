// 판정 표 07 W1-36 · W1-38 — 끊김 판정(다시 붙어 보는 동안도 끊김 · 이어진 뒤 맞추는 중은 끊김 아님)
import { expect, test } from "vitest"
import type { RealtimeSnapshot } from "../types.ts"
import { isDisconnected } from "./connection.ts"

const server = { kind: "server" } as RealtimeSnapshot["mode"]
const local = { kind: "local", reason: "timeout" } as RealtimeSnapshot["mode"]
const data = {} as NonNullable<RealtimeSnapshot["data"]>

test("W1-36 끊긴 뒤 기다림 · 다시 붙어 보는 동안 모두 끊김(「서버 연결」로 깜박이지 않음)", () => {
  expect(isDisconnected({ mode: server, phase: "waiting", data })).toBe(true)
  expect(isDisconnected({ mode: server, phase: "connecting", data })).toBe(true)
})

test("W1-38 이어진 뒤 맞추는 단계 · 실시간은 끊김 아님", () => {
  for (const phase of [
    "subscribing",
    "awaitingGeneration",
    "fetching",
    "verifying",
    "live",
  ] as const)
    expect(isDisconnected({ mode: server, phase, data }), phase).toBe(false)
})

test("W1-36 처음 붙는 중(받은 데이터 없음)은 끊김이 아니라 로딩 · 로컬 모드는 끊김 줄이 아님", () => {
  expect(
    isDisconnected({ mode: server, phase: "connecting", data: undefined })
  ).toBe(false)
  expect(isDisconnected({ mode: local, phase: "waiting", data })).toBe(false)
})
