import { describe, expect, test } from "vitest"
import { lookup } from "../__fixtures__/office.ts"
import { NO_ROOMS, type Principal } from "../permission.ts"
import {
  createIntake,
  intakeCommand,
  pruneIntake,
  recordKey,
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
    expect(store.queues.get("r1-light")).toEqual([recordKey(admin, "c1")])
  })

  test("다른 내용(목표 값 · 기기) → 거절 · 아무것도 바뀌지 않음", () => {
    const store = createIntake(G)
    intakeCommand(store, req("c1"), input())
    const before = snapshot(store)
    expect(intakeCommand(store, req("c1", { power: "off" }), input())).toEqual({
      ok: false,
      reason: "IDEMPOTENCY_KEY_REUSED",
    })
    expect(
      intakeCommand(store, req("c1", { power: "on" }, "lounge-light"), input())
    ).toEqual({ ok: false, reason: "IDEMPOTENCY_KEY_REUSED" })
    expect(snapshot(store)).toEqual(before)
  })

  test("접수 앞의 검사 — 세대 다름 · 없는 기기 · 뒤집기 명령 · 권한 없음은 거절", () => {
    const store = createIntake(G)
    expect(
      intakeCommand(store, { ...req("c1"), generation: "gen-old" }, input())
    ).toEqual({ ok: false, reason: "GENERATION_MISMATCH" })
    expect(
      intakeCommand(store, req("c2", { power: "on" }, "nope"), input())
    ).toEqual({ ok: false, reason: "UNKNOWN_DEVICE" })
    expect(intakeCommand(store, req("c3", { toggle: true }), input())).toEqual({
      ok: false,
      reason: "INVALID_TARGET",
    })
    expect(intakeCommand(store, req("c4", { setpoint: 24 }), input())).toEqual({
      ok: false,
      reason: "INVALID_TARGET",
    })
    const kiosk: Principal = {
      role: "kiosk",
      terminalId: "t1",
      kind: "door",
      roomId: "r1",
      roomIds: ["r1"],
      abilities: { instant: true, extend: true, cancel: true },
    }
    expect(
      intakeCommand(store, req("c5"), input({ principal: kiosk }))
    ).toEqual({ ok: false, reason: "FORBIDDEN" })
    // 세대가 다른 요청은 기록하지 않고, 나머지 거절은 처음 결과로 기록한다(B-10) — 순번은 오르지 않는다
    expect(store.records.size).toBe(4)
    expect(store.seqByDevice.size).toBe(0)
  })

  test("명령 줄은 순번대로 꺼내고, 중복 기록은 10분 뒤 지운다(줄에 남은 것은 두기)", () => {
    const store = createIntake(G)
    intakeCommand(store, req("c1"), input({ now: 0 }))
    intakeCommand(store, req("c2", { power: "off" }), input({ now: 1 }))
    expect(takeNext(store, "r1-light")?.seq).toBe(1)
    expect(pruneIntake(store, 10 * 60 * 1000 + 1)).toBe(1)
    expect([...store.records.keys()]).toEqual([recordKey(admin, "c2")])
    expect(takeNext(store, "r1-light")?.seq).toBe(2)
    expect(takeNext(store, "r1-light")).toBeUndefined()
  })
})

describe("B-8-B-11 같은 요청 기록 — backend `src/idempotency.ts` 꼴", () => {
  const operator: Principal = {
    role: "operator",
    userId: "u-operator",
    zoneIds: [],
  }

  test("B-8 범위 = 주체: 다른 주체가 같은 명령 ID로 보내면 남의 처음 결과를 받지 않고 따로 판정", () => {
    const store = createIntake(G)
    const first = intakeCommand(store, req("c1"), input())
    expect(first).toMatchObject({ ok: true, duplicate: false })
    // 권한 없는 주체 — 관리자의 접수 결과(duplicate)가 아니라 자기 판정(권한 없음)
    expect(
      intakeCommand(store, req("c1"), input({ principal: operator }))
    ).toEqual({ ok: false, reason: "FORBIDDEN" })
    // 권한 있는 다른 주체 — 따로 접수(순번 2 · 기록 열쇠가 다름)
    const other: Principal = { role: "admin", userId: "u-admin-2" }
    const second = intakeCommand(store, req("c1"), input({ principal: other }))
    if (!first.ok || !second.ok) throw new Error("접수 실패")
    expect(second.duplicate).toBe(false)
    expect(second.acceptance.seq).toBe(2)
    expect(second.acceptance.key).not.toBe(first.acceptance.key)
    expect(store.queues.get("r1-light")).toEqual([
      recordKey(admin, "c1"),
      recordKey(other, "c1"),
    ])
  })

  test("B-9 같은 키 · 다른 내용 → IDEMPOTENCY_KEY_REUSED · 키 순서가 다른 목표 값도 다른 내용", () => {
    const store = createIntake(G)
    intakeCommand(store, req("c1", { power: "on" }), input())
    expect(intakeCommand(store, req("c1", { power: "off" }), input())).toEqual({
      ok: false,
      reason: "IDEMPOTENCY_KEY_REUSED",
    })
    // 거절로 기록된 키도 같다
    intakeCommand(
      store,
      req("c2", { setpoint: 24, power: "on" }, "r2-hvac"),
      input({ principal: operator })
    )
    expect(
      intakeCommand(
        store,
        req("c2", { power: "on", setpoint: 24 }, "r2-hvac"),
        input({ principal: operator })
      )
    ).toEqual({ ok: false, reason: "IDEMPOTENCY_KEY_REUSED" })
  })

  test("B-10 처음 결과가 거절이어도 기록 — 같은 키로 다시 보내면 처음 거절 그대로(그새 바뀐 사실로 다시 판정하지 않음)", () => {
    const store = createIntake(G)
    const user: Principal = { role: "user", userId: "u-user" }
    expect(intakeCommand(store, req("c1"), input({ principal: user }))).toEqual(
      {
        ok: false,
        reason: "FORBIDDEN",
      }
    )
    // 그 뒤 예약이 시작돼 제어할 수 있게 됐어도 같은 키는 처음 거절 그대로
    const active = {
      reservedRoomIds: new Set(["r1"]),
      activeRoomIds: new Set(["r1"]),
    }
    expect(
      intakeCommand(
        store,
        req("c1"),
        input({ principal: user, permission: active })
      )
    ).toEqual({ ok: false, reason: "FORBIDDEN" })
    expect(store.seqByDevice.size).toBe(0)
    // 새 시도는 새 키 — 접수된다
    expect(
      intakeCommand(
        store,
        req("c2"),
        input({ principal: user, permission: active })
      )
    ).toMatchObject({ ok: true, acceptance: { seq: 1 } })
  })

  test("B-10 세대가 다른 요청은 기록하지 않음 · 거절 기록도 10분 뒤 지움", () => {
    const store = createIntake(G)
    expect(
      intakeCommand(store, { ...req("c1"), generation: "gen-old" }, input())
    ).toEqual({ ok: false, reason: "GENERATION_MISMATCH" })
    expect(store.records.size).toBe(0)
    // 같은 키를 지금 세대로 보내면 새로 처리
    expect(intakeCommand(store, req("c1"), input())).toMatchObject({
      ok: true,
      duplicate: false,
    })
    intakeCommand(
      store,
      req("c9", { power: "on" }, "nope"),
      input({ now: 1000 })
    )
    expect(pruneIntake(store, 1000 + 10 * 60 * 1000)).toBe(1)
    expect(store.records.has(recordKey(admin, "c9"))).toBe(false)
  })

  test("B-11 접수가 도중에 실패해 되돌려지면 키도 남지 않음 → 같은 키로 다시 보내면 새로 처리", () => {
    for (const step of [1, 2, 3, 4, 5] as IntakeFault[]) {
      const store = createIntake(G)
      expect(() =>
        intakeCommand(store, req("c1"), input({ faultAfterStep: step }))
      ).toThrow()
      expect(store.records.has(recordKey(admin, "c1"))).toBe(false)
      expect(intakeCommand(store, req("c1"), input())).toMatchObject({
        ok: true,
        duplicate: false,
        acceptance: { seq: 1 },
      })
    }
  })
})
