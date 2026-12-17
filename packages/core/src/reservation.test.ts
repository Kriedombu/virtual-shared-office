// package.json의 test가 이 파일을 포함한 core 시험 전체를 시간대 셋(UTC · America/Los_Angeles · Pacific/Kiritimati)으로 돌린다
import { describe, expect, test } from "vitest"
import {
  checkRange,
  findConflict,
  isJobCurrent,
  overlaps,
  parseInstant,
  readRange,
  seoulDate,
  seoulInstant,
  toSeoulIso,
  type Reservation,
} from "./reservation.ts"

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
