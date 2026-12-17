import { describe, expect, test } from "vitest"
import { lookup } from "../__fixtures__/office.ts"
import { NO_ROOMS, type Principal } from "../permission.ts"
import {
  createIntake,
  intakeCommand,
  pruneIntake,
  takeNext,
  type IntakeFault,
  type IntakeInput,
  type IntakeStore,
} from "./intake.ts"

const G = "gen-a"
const admin: Principal = { role: "admin", userId: "u-admin" }
const input = (extra: Partial<IntakeInput> = {}): IntakeInput => ({
  principal: admin,
  permission: NO_ROOMS,
  device: lookup.device,
  now: 1000,
  ...extra,
})
const req = (
  commandId: string,
  target: unknown = { power: "on" },
  deviceId = "r1-light"
) => ({
  commandId,
  deviceId,
  target,
  generation: G,
})

function snapshot(store: IntakeStore) {
  return {
    seq: [...store.seqByDevice],
    records: [...store.records],
    queues: [...store.queues].map(([k, v]) => [k, [...v]]),
  }
}

describe("C-6 접수 다섯 단계 사이마다 실패 주입", () => {
  for (const step of [1, 2, 3, 4, 5] as IntakeFault[]) {
    test(`${step}단계 뒤 실패 → 순번 · 접수 기록 · 명령 줄 모두 그대로`, () => {
      const store = createIntake(G)
      intakeCommand(store, req("c0"), input())
      const before = snapshot(store)
      expect(() =>
        intakeCommand(
          store,
          req("c1", { power: "off" }),
          input({ faultAfterStep: step })
        )
      ).toThrow(`${step}단계`)
      expect(snapshot(store)).toEqual(before)
      // 실패한 명령의 순번이 비어 있지 않다 — 다시 오면 2번을 받는다
      const again = intakeCommand(store, req("c1", { power: "off" }), input())
      expect(again).toMatchObject({
        ok: true,
        acceptance: { seq: 2 },
        duplicate: false,
      })
    })
  }

  test("이미 본 명령 ID에서 실패를 넣어도 아무것도 바뀌지 않음", () => {
    const store = createIntake(G)
    intakeCommand(store, req("c1"), input())
    const before = snapshot(store)
    for (const step of [1, 2] as IntakeFault[]) {
      expect(() =>
        intakeCommand(store, req("c1"), input({ faultAfterStep: step }))
      ).toThrow()
    }
    expect(snapshot(store)).toEqual(before)
  })
})

describe("C-7 같은 명령 ID 같은 내용 / 다른 내용", () => {
  test("같은 내용 → 처음 결과 그대로(순번 · 줄 늘지 않음)", () => {
    const store = createIntake(G)
    const first = intakeCommand(store, req("c1"), input({ now: 1000 }))
    const second = intakeCommand(store, req("c1"), input({ now: 9000 }))
    if (!first.ok || !second.ok) throw new Error("접수 실패")
    expect(second.acceptance).toBe(first.acceptance)
    expect(second.duplicate).toBe(true)
    expect(store.seqByDevice.get("r1-light")).toBe(1)
    expect(store.queues.get("r1-light")).toEqual(["c1"])
  })

  test("다른 내용(목표 값 · 기기) → 거절 · 아무것도 바뀌지 않음", () => {
    const store = createIntake(G)
    intakeCommand(store, req("c1"), input())
    const before = snapshot(store)
    expect(intakeCommand(store, req("c1", { power: "off" }), input())).toEqual({
      ok: false,
      reason: "conflict",
    })
    expect(
      intakeCommand(store, req("c1", { power: "on" }, "lounge-light"), input())
    ).toEqual({ ok: false, reason: "conflict" })
    expect(snapshot(store)).toEqual(before)
  })

  test("접수 앞의 검사 — 세대 다름 · 없는 기기 · 뒤집기 명령 · 권한 없음은 거절", () => {
    const store = createIntake(G)
    expect(
      intakeCommand(store, { ...req("c1"), generation: "gen-old" }, input())
    ).toEqual({ ok: false, reason: "generation" })
    expect(
      intakeCommand(store, req("c2", { power: "on" }, "nope"), input())
    ).toEqual({ ok: false, reason: "unknownDevice" })
    expect(intakeCommand(store, req("c3", { toggle: true }), input())).toEqual({
      ok: false,
      reason: "malformed",
    })
    expect(intakeCommand(store, req("c4", { setpoint: 24 }), input())).toEqual({
      ok: false,
      reason: "malformed",
    })
    const kiosk: Principal = { role: "kiosk", terminalId: "t1", roomId: "r1" }
    expect(
      intakeCommand(store, req("c5"), input({ principal: kiosk }))
    ).toEqual({ ok: false, reason: "forbidden" })
    expect(store.records.size).toBe(0)
    expect(store.seqByDevice.size).toBe(0)
  })

  test("명령 줄은 순번대로 꺼내고, 중복 기록은 10분 뒤 지운다(줄에 남은 것은 두기)", () => {
    const store = createIntake(G)
    intakeCommand(store, req("c1"), input({ now: 0 }))
    intakeCommand(store, req("c2", { power: "off" }), input({ now: 1 }))
    expect(takeNext(store, "r1-light")?.seq).toBe(1)
    expect(pruneIntake(store, 10 * 60 * 1000 + 1)).toBe(1)
    expect([...store.records.keys()]).toEqual(["c2"])
    expect(takeNext(store, "r1-light")?.seq).toBe(2)
    expect(takeNext(store, "r1-light")).toBeUndefined()
  })
})
