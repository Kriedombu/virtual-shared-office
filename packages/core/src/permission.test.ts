import { describe, expect, test } from "vitest"
import { devices, F1, lookup } from "./__fixtures__/office.ts"
import {
  authorizePublish,
  authorizeSubscribe,
  canAckAnomaly,
  canControlDevice,
  canKioskAct,
  canViewDevice,
  KIOSK_ABILITIES,
  NO_ROOMS,
  type KioskAbilities,
  type Connection,
  type PermissionContext,
  type Principal,
} from "./permission.ts"

// 역할 넷 — 일반 사용자는 r1을 예약했고 지금 예약 중, 사용자2는 r2를 예약했지만 아직 시작 전
const who: Record<string, { p: Principal; ctx: PermissionContext }> = {
  admin: { p: { role: "admin", userId: "a" }, ctx: NO_ROOMS },
  operator: {
    p: { role: "operator", userId: "o", zoneIds: ["z1"] },
    ctx: NO_ROOMS,
  },
  user: {
    p: { role: "user", userId: "u" },
    ctx: { reservedRoomIds: new Set(["r1"]), activeRoomIds: new Set(["r1"]) },
  },
  user2: {
    p: { role: "user", userId: "u2" },
    ctx: { reservedRoomIds: new Set(["r2"]), activeRoomIds: new Set() },
  },
  kiosk: {
    p: {
      role: "kiosk",
      terminalId: "t1",
      roomId: "r1",
      abilities: { instant: true, extend: true, cancel: true },
    },
    ctx: NO_ROOMS,
  },
}

// 승인된 역할 × 토픽 표(D-010 3번)를 기기 범위로 펼친 기대 — V 볼 수 있음 · C 제어할 수 있음 · - 없음
// 기기 순서: r1-light · r1-occ · r2-hvac · lounge-light · lounge-outlet · lounge-env
const expected: Record<string, string[]> = {
  admin: ["VC", "V", "VC", "VC", "VC", "V"],
  operator: ["VC", "V", "V", "VC", "V", "V"], // 맡은 구역 z1만 제어
  user: ["VC", "V", "-", "V", "V", "V"], // 공용 기기 + 예약한 방 보기 · 예약 중인 방만 제어
  user2: ["-", "-", "V", "V", "V", "V"], // 예약한 방은 보지만 시작 전이라 제어 없음
  kiosk: ["-", "-", "-", "-", "-", "-"], // 기기 없음 — 맡은 방의 재실 · 예약만
}

describe("C-10 권한 규칙: 역할 넷 × 기기 범위 × 동작", () => {
  for (const [name, { p, ctx }] of Object.entries(who)) {
    devices.forEach((d, i) => {
      const want = expected[name]?.[i] ?? "?"
      test(`${name} × ${d.id} → ${want}`, () => {
        const got =
          `${canViewDevice(p, d, ctx) ? "V" : ""}${canControlDevice(p, d, ctx) ? "C" : ""}` ||
          "-"
        expect(got).toBe(want)
      })
    })
  }

  // C-13 이상 확인(판정 표 07 사람이 정할 것 13번) — A 확인할 수 있음 · - 없음. 기기 순서는 위와 같다
  const ackExpected: Record<string, string[]> = {
    admin: ["A", "A", "A", "A", "A", "A"],
    operator: ["A", "A", "-", "A", "-", "-"], // 맡은 구역 z1의 기기만(센서 포함)
    user: ["-", "-", "-", "-", "-", "-"], // 볼 수는 있어도 확인은 없음
    user2: ["-", "-", "-", "-", "-", "-"],
    kiosk: ["-", "-", "-", "-", "-", "-"],
  }
  for (const [name, { p }] of Object.entries(who)) {
    devices.forEach((d, i) => {
      const want = ackExpected[name]?.[i] ?? "?"
      test(`C-13 ${name} × ${d.id} 이상 확인 → ${want}`, () => {
        expect(canAckAnomaly(p, d) ? "A" : "-").toBe(want)
      })
    })
  }

  const conn = (name: string, connectionId = "c-1"): Connection => ({
    principal: who[name]!.p,
    connectionId,
  })
  const sub = (name: string, filter: string, connectionId?: string) =>
    authorizeSubscribe(conn(name, connectionId), filter, lookup, who[name]!.ctx)
  const pub = (name: string, topic: string, retain = false) =>
    authorizePublish(conn(name), topic, retain, lookup, who[name]!.ctx)

  test("모든 역할: `#` · `vso/#` · `+/…` · 남의 응답 토픽 거절 · 세대 알림 구독 허용", () => {
    for (const name of Object.keys(who)) {
      expect(sub(name, "#")).toEqual({ ok: false, reason: "wildcard" })
      expect(sub(name, "vso/#")).toEqual({ ok: false, reason: "wildcard" })
      expect(sub(name, "+/state/f1/r1-light")).toEqual({
        ok: false,
        reason: "wildcard",
      })
      expect(sub(name, "vso/state/+/r1-light")).toEqual({
        ok: false,
        reason: "wildcard",
      })
      expect(sub(name, "vso/resp/c-other/#")).toEqual({
        ok: false,
        reason: "scope",
      })
      expect(sub(name, "vso/resp/c-1/#")).toEqual({ ok: true })
      expect(sub(name, "vso/gen")).toEqual({ ok: true })
      expect(sub(name, "vso/cmd/r1-light")).toEqual({
        ok: false,
        reason: "serverOnly",
      })
      expect(sub(name, "vso/dev/report/r1-light")).toEqual({
        ok: false,
        reason: "internal",
      })
    }
  })

  test("와일드카드 허용 꼴 `vso/state/{층}/+`는 관리자 · 운영자만", () => {
    expect(sub("admin", `vso/state/${F1}/+`)).toEqual({ ok: true })
    expect(sub("operator", `vso/state/${F1}/+`)).toEqual({ ok: true })
    expect(sub("user", `vso/state/${F1}/+`)).toEqual({
      ok: false,
      reason: "wildcard",
    })
    expect(sub("kiosk", `vso/state/${F1}/+`)).toEqual({
      ok: false,
      reason: "wildcard",
    })
    expect(sub("admin", "vso/state/f9/+")).toEqual({
      ok: false,
      reason: "unknownTopic",
    })
    expect(sub("admin", "vso/occupancy/+")).toEqual({
      ok: false,
      reason: "wildcard",
    })
  })

  test("기기 범위 밖의 상태 토픽은 구독하지 못함", () => {
    expect(sub("user", `vso/state/${F1}/r1-light`)).toEqual({ ok: true })
    expect(sub("user", `vso/state/${F1}/r2-hvac`)).toEqual({
      ok: false,
      reason: "scope",
    })
    expect(sub("kiosk", `vso/state/${F1}/lounge-light`)).toEqual({
      ok: false,
      reason: "scope",
    })
    expect(sub("admin", "vso/state/f9/r1-light")).toEqual({
      ok: false,
      reason: "unknownDevice",
    })
  })

  test("키오스크는 맡은 방의 재실 · 예약만", () => {
    expect(sub("kiosk", "vso/occupancy/r1")).toEqual({ ok: true })
    expect(sub("kiosk", "vso/reservation/r1")).toEqual({ ok: true })
    expect(sub("kiosk", "vso/occupancy/r2")).toEqual({
      ok: false,
      reason: "scope",
    })
    expect(sub("user", "vso/reservation/r2")).toEqual({ ok: true })
  })

  test("발행: 명령 토픽만 · 제어 권한이 있을 때만 · 보관 표시는 거절", () => {
    expect(pub("user", "vso/cmd/r1-light")).toEqual({ ok: true })
    expect(pub("user", "vso/cmd/r1-light", true)).toEqual({
      ok: false,
      reason: "retain",
    })
    expect(pub("user", "vso/cmd/r2-hvac")).toEqual({
      ok: false,
      reason: "scope",
    })
    expect(pub("operator", "vso/cmd/r2-hvac")).toEqual({
      ok: false,
      reason: "scope",
    })
    expect(pub("kiosk", "vso/cmd/r1-light")).toEqual({
      ok: false,
      reason: "scope",
    })
    expect(pub("admin", "vso/cmd/lounge-env")).toEqual({
      ok: false,
      reason: "scope",
    }) // 센서는 제어 대상이 아님
    expect(pub("admin", "vso/cmd/nope")).toEqual({
      ok: false,
      reason: "unknownDevice",
    })
    expect(pub("admin", `vso/state/${F1}/r1-light`)).toEqual({
      ok: false,
      reason: "serverOnly",
    })
    expect(pub("admin", "vso/gen", true)).toEqual({
      ok: false,
      reason: "serverOnly",
    })
    expect(pub("admin", "vso/resp/c-1/x")).toEqual({
      ok: false,
      reason: "serverOnly",
    })
    expect(pub("admin", "vso/dev/cmd/r1-light")).toEqual({
      ok: false,
      reason: "internal",
    })
    expect(pub("admin", "vso/cmd/+")).toEqual({ ok: false, reason: "wildcard" })
  })
})

// 판정 표 10 AD-49(「사람이 정할 것」 2번) — 단말의 할 수 있는 일을 core 권한 규칙이 읽는다
describe("AD-49 키오스크의 할 수 있는 일", () => {
  const kiosk = (abilities: KioskAbilities): Principal => ({
    role: "kiosk",
    terminalId: "t1",
    roomId: "r1",
    abilities,
  })
  const none: KioskAbilities = { instant: false, extend: false, cancel: false }

  test("AD-49 맡은 방에서 켠 일만 된다 — 하나씩 켜면 그 일만 · 맡지 않은 방은 켜도 안 됨 · 사람 계정은 이 규칙으로 되지 않음", () => {
    expect(KIOSK_ABILITIES).toEqual(["instant", "extend", "cancel"])
    for (const on of KIOSK_ABILITIES) {
      const p = kiosk({ ...none, [on]: true })
      const got = KIOSK_ABILITIES.filter((a) => canKioskAct(p, a, "r1"))
      expect({ on, got }).toEqual({ on, got: [on] })
      expect(canKioskAct(p, on, "r2")).toBe(false)
    }
    expect(KIOSK_ABILITIES.some((a) => canKioskAct(kiosk(none), a, "r1"))).toBe(
      false
    )
    for (const p of [who.admin!.p, who.operator!.p, who.user!.p])
      expect(KIOSK_ABILITIES.some((a) => canKioskAct(p, a, "r1"))).toBe(false)
  })

  test("AD-49 할 수 있는 일은 기기 · 토픽 범위를 바꾸지 않음 — 모두 켜도 기기 제어 · 발행 없음 · 모두 꺼도 맡은 방 구독은 그대로", () => {
    const all = kiosk({ instant: true, extend: true, cancel: true })
    const off = kiosk(none)
    for (const p of [all, off]) {
      const conn: Connection = { principal: p, connectionId: "k-1" }
      expect(devices.some((d) => canControlDevice(p, d, NO_ROOMS))).toBe(false)
      expect(devices.some((d) => canViewDevice(p, d, NO_ROOMS))).toBe(false)
      for (const d of devices)
        expect(
          authorizePublish(conn, `vso/cmd/${d.id}`, false, lookup, NO_ROOMS).ok
        ).toBe(false)
      expect(
        authorizePublish(conn, "vso/reservation/r1", false, lookup, NO_ROOMS).ok
      ).toBe(false)
      expect(
        authorizeSubscribe(conn, "vso/reservation/r1", lookup, NO_ROOMS).ok
      ).toBe(true)
      expect(
        authorizeSubscribe(conn, "vso/occupancy/r2", lookup, NO_ROOMS).ok
      ).toBe(false)
    }
  })
})
