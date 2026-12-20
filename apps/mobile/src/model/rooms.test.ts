// 판정 표 15 MB-38-MB-44 — M-3 예약과 QR 입장권 계산(화면 없이). 규칙 · 겹침은 서버 몫이라 여기서는 고르기 칸과 거절 글만
import { ApiError, type Reservation, type ReservationView } from "@vso/api"
import {
  BOOKING_MAX_LENGTH_MS,
  BOOKING_STEP_MS,
  seoulInstant,
  toSeoulIso,
} from "@vso/core"
import { describe, expect, test } from "vitest"
import { messages } from "../messages.ts"
import { T0 } from "../testing/office.ts"
import {
  bookingOpen,
  EXTEND_MIN,
  LENGTHS_MIN,
  byDay,
  dayChoices,
  dayLabel,
  earliestStart,
  lineOf,
  myReservations,
  roomErrorOf,
  shiftStart,
  ticketGone,
  ticketPayload,
  todayCard,
} from "./rooms.ts"

const H = 60 * 60 * 1000
const reservation = (
  id: string,
  start: number,
  end: number,
  patch: Partial<Reservation> = {}
): Reservation =>
  ({
    id,
    roomId: "room-a",
    startAt: toSeoulIso(start),
    endAt: toSeoulIso(end),
    title: "meeting",
    revision: 1,
    cancelled: false,
    organizer: { name: "user" },
    createdBy: { kind: "user", id: "demo-user" },
    kioskExtensions: 0,
    automation: [],
    manualOverride: false,
    status: "scheduled",
    checkIn: null,
    ...patch,
  }) as Reservation
const kiosk = {
  id: "k1",
  roomId: "room-a",
  mine: false,
} as unknown as ReservationView
const name = (id: string) => (id === "room-a" ? "Room A" : id)
const problem = (status: number, code: string) =>
  new ApiError({
    kind: "problem",
    status,
    problem: { type: "about:blank", title: "x", status, code },
  })

describe("MB-41 내 예약", () => {
  test("MB-41 내가 만든 · 끝나지 않은 예약만 · 시작 차례", () => {
    const list: ReservationView[] = [
      reservation("r2", T0 + 2 * H, T0 + 3 * H),
      reservation("r1", T0 + H, T0 + 2 * H),
      reservation("other", T0, T0 + H, {
        createdBy: { kind: "user", id: "demo-admin" },
      }),
      reservation("cancelled", T0, T0 + H, { cancelled: true }),
      reservation("ended", T0 - 2 * H, T0 - H, { status: "ended" }),
      reservation("terminal", T0, T0 + H, {
        createdBy: { kind: "terminal", id: "demo-user" },
      }),
      kiosk,
    ]
    expect(myReservations(list, "demo-user").map((r) => r.id)).toEqual([
      "r1",
      "r2",
    ])
  })

  test("MB-39 줄 — 방 이름 · 한국 시간 「14:00-15:00」 · 날짜 묶음", () => {
    const start = seoulInstant("2026-12-18", "15:00")
    const a = lineOf(reservation("r1", start, start + H), name)
    expect(a).toMatchObject({
      room: "Room A",
      day: "2026-12-18",
      time: "15:00-16:00",
    })
    const b = lineOf(reservation("r2", start + 24 * H, start + 25 * H), name)
    expect(byDay([a, b]).map((g) => [g.day, g.lines.length])).toEqual([
      ["2026-12-18", 1],
      ["2026-12-19", 1],
    ])
  })

  test("MB-39 「오늘」 카드 — 지금보다 늦게 끝나는 오늘 예약 가운데 가장 가까운 것", () => {
    const past = lineOf(reservation("past", T0 - 2 * H, T0 - H), name)
    const next = lineOf(reservation("next", T0 + H, T0 + 2 * H), name)
    const tomorrow = lineOf(
      reservation("tomorrow", T0 + 24 * H, T0 + 25 * H),
      name
    )
    expect(todayCard([past, next, tomorrow], T0)?.id).toBe("next")
    expect(todayCard([tomorrow], T0)).toBeUndefined()
  })
})

describe("MB-40 입장권", () => {
  test("MB-40 QR은 예약 ID와 만료 시각만", () => {
    const payload = JSON.parse(ticketPayload({ id: "r1", end: T0 })) as Record<
      string,
      unknown
    >
    expect(Object.keys(payload).sort()).toEqual(["expiresAt", "reservation"])
    expect(payload).toEqual({ reservation: "r1", expiresAt: toSeoulIso(T0) })
  })

  test("MB-42 · MB-51 세대가 바뀌어 목록에서 사라지면 쓸 수 없음 · 같은 세대거나 남아 있으면 씀", () => {
    const held = { id: "r1", generation: "g1" }
    expect(ticketGone(held, { generation: "g2", reservations: [] })).toBe(true)
    expect(
      ticketGone(held, {
        generation: "g2",
        reservations: [reservation("r1", T0, T0 + H)],
      })
    ).toBe(false)
    expect(ticketGone(held, { generation: "g1", reservations: [] })).toBe(false)
    expect(ticketGone(undefined, { generation: "g2", reservations: [] })).toBe(
      false
    )
  })
})

describe("MB-38 예약하기 칸", () => {
  test("MB-38 날짜는 오늘부터 7일 · 칩 글은 「오늘」 · 「12-19」", () => {
    const days = dayChoices(T0)
    expect(days[0]).toBe("2026-12-18")
    expect(days).toHaveLength(7)
    expect(dayLabel(days[0]!, T0)).toBe(messages.rooms.todayLabel)
    expect(dayLabel(days[1]!, T0)).toBe("12-19")
  })

  test("MB-38 오늘은 지금 뒤 첫 15분 칸부터 · 다른 날은 0시부터", () => {
    expect(earliestStart("2026-12-18", T0)).toBe(
      seoulInstant("2026-12-18", "14:15")
    )
    expect(earliestStart("2026-12-19", T0)).toBe(
      seoulInstant("2026-12-19", "00:00")
    )
  })

  test("MB-38 시작 옮기기는 그날 안 · 가장 이른 칸 뒤로만", () => {
    const lo = earliestStart("2026-12-18", T0)
    expect(shiftStart(lo, -1, "2026-12-18", T0)).toBe(lo)
    expect(shiftStart(lo, 1, "2026-12-18", T0)).toBe(lo + BOOKING_STEP_MS)
    const last = seoulInstant("2026-12-18", "23:45")
    expect(shiftStart(last, 1, "2026-12-18", T0)).toBe(last)
  })

  test("MB-38 길이는 15분 배수 · 4시간까지(core 값) · 연장은 한 칸", () => {
    expect(LENGTHS_MIN[0]).toBe(BOOKING_STEP_MS / 60_000)
    expect(LENGTHS_MIN.at(-1)).toBe(BOOKING_MAX_LENGTH_MS / 60_000)
    for (const m of LENGTHS_MIN) expect((m * 60_000) % BOOKING_STEP_MS).toBe(0)
    expect(EXTEND_MIN).toBe(BOOKING_STEP_MS / 60_000)
  })
})

describe("MB-41 · MB-42 거절 · 오류 글", () => {
  test("MB-42 서버 거절 코드 → 글 갈래", () => {
    expect(roomErrorOf(problem(409, "CONFLICT"))).toBe("overlap")
    expect(roomErrorOf(problem(409, "CANCELLED"))).toBe("gone")
    expect(roomErrorOf(problem(422, "BAD_ORDER"))).toBe("order")
    expect(roomErrorOf(problem(500, "INTERNAL"))).toBe("other")
    expect(
      roomErrorOf(
        new ApiError({ kind: "forbidden", status: 403, problem: undefined })
      )
    ).toBe("forbidden")
    expect(
      roomErrorOf(
        new ApiError({ kind: "auth", status: 401, problem: undefined })
      )
    ).toBe("auth")
    expect(roomErrorOf(new ApiError({ kind: "timeout" }))).toBe("network")
    expect(roomErrorOf(new Error("x"))).toBe("other")
  })
})

describe("MB-43 끊김 동안 예약 단추", () => {
  test("MB-43 서버 모드면 끊김 · 다시 맞추는 중에도 열림(예약은 REST) · 로컬 시뮬레이션이면 잠김 · 방 목록 전이면 잠김", () => {
    expect(bookingOpen({ mode: "server", loaded: true })).toBe(true)
    expect(bookingOpen({ mode: "local", loaded: true })).toBe(false)
    expect(bookingOpen({ mode: "server", loaded: false })).toBe(false)
  })
})
