// 판정 표 18 AR-3 - AR-6 — 자동화 규칙의 꼴 · 검사 · 권한 · 시각(Asia/Seoul 고정)
// package.json의 test가 core 시험 전체를 시간대 셋(UTC · America/Los_Angeles · Pacific/Kiritimati)으로 돌린다(AR-6)
import { describe, expect, test } from "vitest"
import {
  RULE_EMPTY_MINUTES_MAX,
  RULE_NAME_MAX,
  canManageRules,
  checkRuleInput,
  emptyCountStart,
  nextOpeningAt,
  openingDay,
  rulePower,
  seoulInstant,
  shouldTurnOffForEmpty,
  toSeoulIso,
  type OccupancyState,
  type Principal,
} from "./index.ts"

const ROOMS = new Set(["room-a", "room-b"])
const ok = {
  name: "영업 시작",
  condition: { kind: "openingTime", time: "09:00" },
  roomIds: ["room-b", "room-a", "room-a"],
  kinds: ["hvac", "light"],
}

describe("AR-3 규칙 한 개의 꼴", () => {
  test("AR-3 조건이 목표 상태를 정함 — 영업 시작 → 켜기 · 재실 0명 → 끄기", () => {
    expect(rulePower({ kind: "openingTime", time: "09:00" })).toBe("on")
    expect(rulePower({ kind: "emptyFor", minutes: 10 })).toBe("off")
  })

  test("AR-3 맞는 입력 — 방 · 종류는 겹침 없이 정한 차례로", () => {
    const v = checkRuleInput(ok, ROOMS)
    expect(v).toEqual({
      ok: true,
      input: {
        name: "영업 시작",
        condition: { kind: "openingTime", time: "09:00" },
        roomIds: ["room-a", "room-b"],
        kinds: ["light", "hvac"],
      },
    })
  })
})

describe("AR-4 꼴 검사", () => {
  const errs = (body: unknown) => {
    const v = checkRuleInput(body, ROOMS)
    return v.ok ? [] : v.errors.map((e) => `${e.field}:${e.reason}`)
  }

  test("AR-4 시각 00:00-23:59", () => {
    for (const time of ["00:00", "23:59", "09:30"])
      expect(errs({ ...ok, condition: { kind: "openingTime", time } })).toEqual(
        []
      )
    for (const time of ["24:00", "9:00", "09:60", "0900", ""])
      expect(errs({ ...ok, condition: { kind: "openingTime", time } })).toEqual(
        ["condition.time:badTime"]
      )
  })

  test("AR-4 분은 정수 1-240", () => {
    const at = (minutes: unknown) =>
      errs({ ...ok, condition: { kind: "emptyFor", minutes } })
    expect(at(1)).toEqual([])
    expect(at(RULE_EMPTY_MINUTES_MAX)).toEqual([])
    for (const m of [0, -1, 1.5, RULE_EMPTY_MINUTES_MAX + 1, "10", null])
      expect(at(m)).toEqual(["condition.minutes:badMinutes"])
  })

  test("AR-4 이름 1-40자(앞뒤 공백 뺌)", () => {
    expect(errs({ ...ok, name: "가".repeat(RULE_NAME_MAX) })).toEqual([])
    expect(errs({ ...ok, name: "가".repeat(RULE_NAME_MAX + 1) })).toEqual([
      "name:tooLong",
    ])
    expect(errs({ ...ok, name: "   " })).toEqual(["name:required"])
    expect(errs({ ...ok, name: 3 })).toEqual(["name:required"])
  })

  test("AR-4 대상 방 하나 이상 · 없는 방 · 센서 · 모르는 조건 거절", () => {
    expect(errs({ ...ok, roomIds: [] })).toEqual(["roomIds:required"])
    expect(errs({ ...ok, roomIds: ["room-x"] })).toEqual([
      "roomIds:unknownRoom",
    ])
    expect(errs({ ...ok, kinds: ["occupancySensor"] })).toEqual([
      "kinds:badDeviceKind",
    ])
    expect(errs({ ...ok, kinds: [] })).toEqual(["kinds:required"])
    expect(errs({ ...ok, condition: { kind: "toggle" } })).toEqual([
      "condition:badKind",
    ])
    expect(errs(null)).toEqual([
      "name:required",
      "condition:badKind",
      "roomIds:required",
      "kinds:required",
    ])
  })
})

describe("AR-5 권한 규칙", () => {
  test("AR-5 관리자 · 운영자만", () => {
    const ps: [Principal, boolean][] = [
      [{ role: "admin", userId: "a" }, true],
      [{ role: "operator", userId: "o", zoneIds: [] }, true],
      [{ role: "user", userId: "u" }, false],
      [
        {
          role: "kiosk",
          terminalId: "t",
          kind: "door",
          roomId: "room-a",
          roomIds: ["room-a"],
          abilities: { instant: true, extend: true, cancel: true },
        },
        false,
      ],
    ]
    for (const [p, want] of ps) expect(canManageRules(p), p.role).toBe(want)
  })
})

describe("AR-6 시각 계산은 Asia/Seoul 고정", () => {
  test("AR-6 「09:00」의 다음 실행 — 지나기 전이면 오늘 · 지났으면(같은 때 포함) 다음 날", () => {
    const before = seoulInstant("2026-12-21", "08:59:59")
    const at = seoulInstant("2026-12-21", "09:00:00")
    expect(toSeoulIso(nextOpeningAt("09:00", before))).toBe(
      "2026-12-21T09:00:00+09:00"
    )
    expect(toSeoulIso(nextOpeningAt("09:00", at))).toBe(
      "2026-12-22T09:00:00+09:00"
    )
    // 한국 자정 바로 앞 — 운영체제 시간대로 읽으면 날짜가 갈린다
    const lateNight = seoulInstant("2026-12-31", "23:30:00")
    expect(toSeoulIso(nextOpeningAt("00:10", lateNight))).toBe(
      "2027-01-01T00:10:00+09:00"
    )
    expect(openingDay(nextOpeningAt("00:10", lateNight))).toBe("2027-01-01")
  })
})

describe("사람이 정할 것 8번 · AR-19 · AR-21 — 0명 셈의 시작과 지속 분", () => {
  const absent = (emptySince: number, lastOkAt: number): OccupancyState => ({
    roomId: "room-a",
    generation: "g",
    reportSeq: 1,
    count: 0,
    lastOkAt,
    connected: true,
    emptySince,
  })

  test("셈의 시작은 「0명」 시작과 countFrom 가운데 늦은 쪽", () => {
    expect(emptyCountStart(absent(1000, 1000))).toBe(1000)
    expect(emptyCountStart(absent(1000, 1000), 5000)).toBe(5000)
    expect(emptyCountStart(undefined, 5000)).toBeUndefined()
  })

  test("지속 분 · 셈 시작을 따름 — 기본은 10분", () => {
    const min = 60_000
    const s = absent(0, 30 * min)
    expect(shouldTurnOffForEmpty(s, 30 * min)).toBe(true)
    expect(shouldTurnOffForEmpty(s, 30 * min, 31 * min)).toBe(false)
    expect(shouldTurnOffForEmpty(s, 30 * min, 10 * min, 25 * min)).toBe(false)
    expect(shouldTurnOffForEmpty(s, 30 * min, 5 * min, 25 * min)).toBe(true)
  })
})
