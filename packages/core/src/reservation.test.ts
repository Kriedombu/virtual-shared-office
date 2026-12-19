// package.json의 test가 이 파일을 포함한 core 시험 전체를 시간대 셋(UTC · America/Los_Angeles · Pacific/Kiritimati)으로 돌린다
import { describe, expect, test } from "vitest"
import {
  BOOKING_RULE_CODES,
  checkBookingRules,
  checkRange,
  findConflict,
  isJobCurrent,
  overlaps,
  parseInstant,
  readRange,
  releaseAtOf,
  reservationStatus,
  seoulDate,
  seoulInstant,
  toSeoulIso,
  type Reservation,
} from "./reservation.ts"
import { NO_SHOW_RELEASE_MS } from "./values.ts"

const D = "2026-12-17"
const at = (time: string, date = D) => seoulInstant(date, time)
const resv = (
  id: string,
  start: string,
  end: string,
  extra: Partial<Reservation> = {}
): Reservation => ({
  id,
  roomId: "r1",
  startAt: at(start),
  endAt: at(end),
  revision: 1,
  cancelled: false,
  ...extra,
})

describe("C-8 예약 시간 다섯", () => {
  test("10-11과 11-12 → 잇단 예약을 받음(겹치지 않음)", () => {
    const a = resv("a", "10:00", "11:00")
    expect(
      findConflict([a], {
        roomId: "r1",
        startAt: at("11:00"),
        endAt: at("12:00"),
      })
    ).toBeUndefined()
    expect(overlaps(a, { startAt: at("11:00"), endAt: at("12:00") })).toBe(
      false
    )
  })

  test("10-11과 10:59-12 → 충돌", () => {
    const a = resv("a", "10:00", "11:00")
    expect(
      findConflict([a], {
        roomId: "r1",
        startAt: at("10:59"),
        endAt: at("12:00"),
      })?.id
    ).toBe("a")
  })

  test("거꾸로(종료가 시작보다 이름) · 길이 0 → 거절", () => {
    expect(readRange(`${D}T11:00:00+09:00`, `${D}T10:00:00+09:00`)).toEqual({
      ok: false,
      reason: "order",
    })
    expect(checkRange({ startAt: at("10:00"), endAt: at("10:00") })).toEqual({
      ok: false,
      reason: "order",
    })
  })

  test("자정 넘김 → 한 예약(23:00-다음 날 01:00 · 두 시간) · 다음 날 00:30-01:30과 충돌", () => {
    const v = readRange(`${D}T23:00:00+09:00`, "2026-12-18T01:00:00+09:00")
    if (!v.ok) throw new Error("자정을 넘는 예약이 거절됨")
    expect(v.range.endAt - v.range.startAt).toBe(2 * 60 * 60 * 1000)
    const night = {
      ...v.range,
      id: "n",
      roomId: "r1",
      revision: 1,
      cancelled: false,
    }
    expect(
      findConflict([night], {
        roomId: "r1",
        startAt: at("00:30", "2026-12-18"),
        endAt: at("01:30", "2026-12-18"),
      })?.id
    ).toBe("n")
    expect(seoulDate(night.startAt)).toBe("2026-12-17")
    expect(seoulDate(night.endAt)).toBe("2026-12-18")
  })

  test("시간대를 바꿔 돌려도 같은 결과(이 실행의 시간대와 상관없는 고정 값)", () => {
    // 2026-12-17 10:00 서울 = 01:00 UTC — 실행 시간대가 무엇이든 같은 수와 같은 글
    expect(at("10:00")).toBe(Date.UTC(2026, 11, 17, 1, 0, 0))
    expect(toSeoulIso(Date.UTC(2026, 11, 17, 15, 30, 0))).toBe(
      "2026-12-18T00:30:00+09:00"
    )
    expect(parseInstant("2026-12-17T01:00:00Z")).toBe(
      parseInstant("2026-12-17T10:00:00+09:00")
    )
    expect(parseInstant("2026-12-16T17:00:00-08:00")).toBe(
      parseInstant("2026-12-17T10:00:00+09:00")
    )
  })

  test("시간대가 없는 글 · 없는 날짜는 받지 않음", () => {
    expect(parseInstant("2026-12-17T10:00:00")).toBeUndefined()
    expect(parseInstant("2026-02-31T10:00:00+09:00")).toBeUndefined()
    expect(parseInstant("2026-12-17 10:00+09:00")).toBeUndefined()
    expect(readRange("2026-12-17T10:00:00", `${D}T11:00:00+09:00`)).toEqual({
      ok: false,
      reason: "format",
    })
  })

  test("변경 · 연장은 자기 자신과 겹침으로 치지 않고, 취소된 예약 · 다른 방은 보지 않음", () => {
    const a = resv("a", "10:00", "11:00")
    expect(
      findConflict([a], {
        id: "a",
        roomId: "r1",
        startAt: at("10:00"),
        endAt: at("11:30"),
      })
    ).toBeUndefined()
    expect(
      findConflict([resv("x", "10:00", "11:00", { cancelled: true })], {
        roomId: "r1",
        startAt: at("10:00"),
        endAt: at("11:00"),
      })
    ).toBeUndefined()
    expect(
      findConflict([resv("y", "10:00", "11:00", { roomId: "r2" })], {
        roomId: "r1",
        startAt: at("10:00"),
        endAt: at("11:00"),
      })
    ).toBeUndefined()
  })

  test("자동화 작업은 실행 직전에 다시 읽은 예약으로 — 취소 · 수정 순번 다름 · 세대 다름이면 하지 않음", () => {
    const r = resv("a", "10:00", "11:00", { revision: 2 })
    const job = {
      reservationId: "a",
      revision: 2,
      generation: "g",
      kind: "start",
    } as const
    expect(isJobCurrent(job, r, "g")).toBe(true)
    expect(isJobCurrent(job, { ...r, cancelled: true }, "g")).toBe(false)
    expect(isJobCurrent(job, { ...r, revision: 3 }, "g")).toBe(false)
    expect(isJobCurrent(job, r, "g2")).toBe(false)
    expect(isJobCurrent(job, undefined, "g")).toBe(false)
  })
})

describe("C-12 예약 규칙(R1-R4 · R5) · 예약 상태", () => {
  // 지금 = 서울 2026-12-17 08:00 = UTC 12-16 23:00 = 로스앤젤레스 12-16 15:00 — 실행 시간대의 날짜와 서울 날짜가 다르다
  const now = at("08:00")
  const MIN = 60_000
  const codes = (v: readonly { code: string }[]) => v.map((x) => x.code)
  const rules = (start: number, end: number, extra = {}) =>
    checkBookingRules({ range: { startAt: start, endAt: end }, now, ...extra })

  test("C-12 받는 값 — 15분 칸 · 지금 뒤 · 7일 안 · 4시간까지(23:45도 · 근무 시간 제한 없음)", () => {
    expect(rules(at("08:15"), at("12:15"))).toEqual([])
    expect(rules(at("23:45"), at("00:30", "2026-12-18"))).toEqual([])
    expect(rules(at("08:00"), at("08:15"))).toEqual([]) // 시작 = 지금(지난 시각 아님)
  })

  test("C-12 R2 BAD_STEP — 분 · 초 · 밀리초가 칸이 아님 · 칸마다 errors", () => {
    expect(rules(at("10:59"), at("12:00"))).toEqual([
      { code: "BAD_STEP", field: "startAt" },
    ])
    expect(rules(at("10:00"), at("11:00") + 1000)).toEqual([
      { code: "BAD_STEP", field: "endAt" },
    ])
    expect(codes(rules(at("10:00") + 1, at("11:00") + 1))).toEqual([
      "BAD_STEP",
      "BAD_STEP",
    ])
  })

  test("C-12 R1 BAD_PAST — 시작이 지금보다 앞", () => {
    expect(rules(at("07:45"), at("09:00"))).toEqual([
      { code: "BAD_PAST", field: "startAt" },
    ])
  })

  test("C-12 R3 BAD_RANGE — 서울 날짜로 오늘부터 7일(오늘 + 6일까지) · 실행 시간대의 날짜로 세지 않음", () => {
    expect(rules(at("23:30", "2026-12-23"), at("23:45", "2026-12-23"))).toEqual(
      []
    )
    expect(rules(at("00:00", "2026-12-24"), at("01:00", "2026-12-24"))).toEqual(
      [{ code: "BAD_RANGE", field: "startAt" }]
    )
  })

  test("C-12 R4 BAD_LENGTH — 4시간 넘음 · 연장 뒤 길이 포함", () => {
    expect(rules(at("09:00"), at("13:15"))).toEqual([
      { code: "BAD_LENGTH", field: "endAt" },
    ])
    const prev = { startAt: at("09:00"), endAt: at("12:00") }
    expect(
      rules(prev.startAt, prev.endAt + 75 * MIN, {
        previous: prev,
        extendMinutes: 75,
      })
    ).toEqual([{ code: "BAD_LENGTH", field: "minutes" }])
    expect(
      rules(prev.startAt, prev.endAt + 60 * MIN, {
        previous: prev,
        extendMinutes: 60,
      })
    ).toEqual([])
  })

  test("C-12 바꾸기 · 연장은 바뀐 값에만 — 시작을 그대로 두면 지난 시각 · 칸을 보지 않음 · 연장 분은 15의 배수", () => {
    // 시드 꼴 — 칸이 아닌 시작이 이미 지난 예약의 종료만 바꿈
    const prev = { startAt: at("07:31"), endAt: at("08:31") }
    expect(
      checkBookingRules({
        range: { startAt: prev.startAt, endAt: at("09:00") },
        now,
        previous: prev,
      })
    ).toEqual([])
    expect(
      checkBookingRules({
        range: { startAt: prev.startAt, endAt: prev.endAt + 30 * MIN },
        now,
        previous: prev,
        extendMinutes: 30,
      })
    ).toEqual([])
    expect(
      checkBookingRules({
        range: { startAt: prev.startAt, endAt: prev.endAt + 20 * MIN },
        now,
        previous: prev,
        extendMinutes: 20,
      })
    ).toEqual([{ code: "BAD_STEP", field: "minutes" }])
  })

  test("C-12 둘 이상 걸리면 계약 enum 순서(BAD_STEP → BAD_PAST → BAD_RANGE → BAD_LENGTH)", () => {
    expect(BOOKING_RULE_CODES).toEqual([
      "BAD_STEP",
      "BAD_PAST",
      "BAD_RANGE",
      "BAD_LENGTH",
    ])
    expect(codes(rules(at("07:01"), at("12:00")))).toEqual([
      "BAD_STEP",
      "BAD_PAST",
      "BAD_LENGTH",
    ])
    expect(
      codes(rules(at("10:00", "2026-12-30"), at("15:00", "2026-12-30")))
    ).toEqual(["BAD_RANGE", "BAD_LENGTH"])
  })

  test("C-12 R5 풀릴 시각 = 시작 + 10분", () => {
    expect(NO_SHOW_RELEASE_MS).toBe(10 * MIN)
    expect(releaseAtOf(at("10:00"))).toBe(at("10:10"))
  })

  test("C-12 예약 상태 — 서버 지금으로 계산", () => {
    const r = resv("a", "10:00", "11:00")
    expect(reservationStatus(r, at("09:59"))).toBe("scheduled")
    expect(reservationStatus(r, at("10:00"))).toBe("awaitingCheckIn")
    expect(
      reservationStatus(
        { ...r, checkIn: { at: at("10:01"), by: "user" } },
        at("10:05")
      )
    ).toBe("inUse")
    expect(reservationStatus(r, at("11:00"))).toBe("ended")
    expect(reservationStatus({ ...r, released: true }, at("10:10"))).toBe(
      "released"
    )
    expect(reservationStatus({ ...r, cancelled: true }, at("10:30"))).toBe(
      "cancelled"
    )
    // 풀릴 시각이 서버가 뜬 때보다 앞 — 풀지 않으므로 진행 중(S-59)
    expect(reservationStatus(r, at("10:30"), at("10:20"))).toBe("inUse")
    expect(reservationStatus(r, at("10:05"), at("10:00"))).toBe(
      "awaitingCheckIn"
    )
  })

  test("C-12 풀림 작업은 체크인한 예약 · 풀린 예약에 아무것도 하지 않음 · 풀린 예약은 겹침에서 빠짐", () => {
    const r = resv("a", "10:00", "11:00")
    const job = {
      reservationId: "a",
      revision: 1,
      generation: "g",
      kind: "release",
    } as const
    expect(isJobCurrent(job, r, "g")).toBe(true)
    expect(
      isJobCurrent(job, { ...r, checkIn: { at: 0, by: "occupancy" } }, "g")
    ).toBe(false)
    expect(isJobCurrent(job, { ...r, released: true }, "g")).toBe(false)
    expect(
      findConflict([{ ...r, released: true }], {
        roomId: "r1",
        startAt: at("10:15"),
        endAt: at("10:45"),
      })
    ).toBeUndefined()
  })
})
