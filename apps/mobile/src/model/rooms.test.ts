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
  actionsOf,
  inNoticeWindow,
  myIds,
  syncSignature,
  viewScope,
  releaseCandidates,
  releaseMinutes,
  releaseNoticeKey,
  roomErrorOf,
  serverNowOf,
  shiftStart,
  statusOf,
  statusView,
  ticketGone,
  ticketPayload,
  todayCard,
  RELEASE_NOTICE_MS,
} from "./rooms.ts"

const H = 60 * 60 * 1000
const M = 60 * 1000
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
    expect(myReservations(list, "demo-user", T0).map((r) => r.id)).toEqual([
      "r1",
      "r2",
    ])
  })

  test("MB-39 줄 — 방 이름 · 한국 시간 「14:00-15:00」 · 날짜 묶음", () => {
    const start = seoulInstant("2026-12-18", "15:00")
    const a = lineOf(reservation("r1", start, start + H), name, T0)
    expect(a).toMatchObject({
      room: "Room A",
      day: "2026-12-18",
      time: "15:00-16:00",
    })
    const b = lineOf(
      reservation("r2", start + 24 * H, start + 25 * H),
      name,
      T0
    )
    expect(byDay([a, b]).map((g) => [g.day, g.lines.length])).toEqual([
      ["2026-12-18", 1],
      ["2026-12-19", 1],
    ])
  })

  test("MB-39 「오늘」 카드 — 지금보다 늦게 끝나는 오늘 예약 가운데 가장 가까운 것", () => {
    const past = lineOf(reservation("past", T0 - 2 * H, T0 - H), name, T0)
    const next = lineOf(reservation("next", T0 + H, T0 + 2 * H), name, T0)
    const tomorrow = lineOf(
      reservation("tomorrow", T0 + 24 * H, T0 + 25 * H),
      name,
      T0
    )
    expect(todayCard([past, next, tomorrow], T0)?.id).toBe("next")
    expect(todayCard([tomorrow], T0)).toBeUndefined()
    // 자동 해제된 예약은 「오늘」 카드가 되지 않음(입장권 없음 — MB-74)
    const released = lineOf(
      reservation("released", T0 - M, T0 + H, { status: "released" }),
      name,
      T0
    )
    expect(todayCard([released, next], T0)?.id).toBe("next")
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

  test("MB-38 오늘 남은 칸이 없으면(23:45 뒤) 날짜는 내일부터 — 「오늘 00:00」 · 지난 칸으로 옮기기 없음(D-091)", () => {
    const late = seoulInstant("2026-12-18", "23:52")
    const days = dayChoices(late)
    expect(days[0]).toBe("2026-12-19")
    expect(dayLabel(days[0]!, late)).toBe("12-19")
    const lo = earliestStart(days[0]!, late)
    expect(lo).toBe(seoulInstant("2026-12-19", "00:00"))
    expect(shiftStart(lo, -1, days[0]!, late)).toBe(lo)
    // 23:45 칸이 남은 23:44까지는 오늘이 있음
    expect(dayChoices(seoulInstant("2026-12-18", "23:44"))[0]).toBe(
      "2026-12-18"
    )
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

  test("MB-75 체크인 · 지금 끝내기 거절 글 — 시작 전(op마다 다름) · 자동 해제 · 끝남", () => {
    expect(roomErrorOf(problem(409, "NOT_STARTED"), "checkIn")).toBe(
      "notStarted"
    )
    expect(roomErrorOf(problem(409, "NOT_STARTED"), "finish")).toBe(
      "notStartedFinish"
    )
    expect(roomErrorOf(problem(409, "RELEASED"), "checkIn")).toBe("released")
    expect(roomErrorOf(problem(409, "ENDED"), "finish")).toBe("gone")
    expect(messages.rooms.errors.notStartedFinish).toContain(
      messages.rooms.cancel
    )
  })
})

describe("MB-73 - MB-78 체크인 · 자동 해제 · 지금 끝내기 · 풀리기 전 알림", () => {
  const start = T0 + 15 * M
  const end = start + H

  test("MB-73 상태는 서버 응답 + 서버 시각 — 시작 · 끝만 시각으로 옮기고 체크인 · 자동 해제 · 취소는 서버 값", () => {
    const r = reservation("r", start, end)
    expect(statusOf(r, T0)).toBe("scheduled")
    // 목록을 받은 뒤 시작이 지나면 다시 받지 않아도 「체크인 전」
    expect(statusOf(r, start)).toBe("awaitingCheckIn")
    expect(statusOf(r, start + 20 * M)).toBe("awaitingCheckIn")
    expect(
      statusOf(
        reservation("r", start, end, {
          checkIn: { at: toSeoulIso(start + M), by: "user" },
        }),
        start + 2 * M
      )
    ).toBe("inUse")
    // 서버가 뜬 때 이미 진행 중이던 예약 — 서버가 inUse라 하면 그대로(S-59)
    expect(
      statusOf(reservation("r", start, end, { status: "inUse" }), start + M)
    ).toBe("inUse")
    expect(
      statusOf(reservation("r", start, end, { status: "released" }), start + M)
    ).toBe("released")
    expect(statusOf(r, end)).toBeUndefined()
    expect(
      statusOf(reservation("r", start, end, { cancelled: true }), T0)
    ).toBe(undefined)
    // 내 예약 목록: 자동 해제는 그 시간이 끝날 때까지 남고 · 끝나면 빠짐
    const released = reservation("rel", start, end, { status: "released" })
    expect(myReservations([released], "demo-user", start + M)).toHaveLength(1)
    expect(myReservations([released], "demo-user", end)).toHaveLength(0)
  })

  test("MB-73 서버 시각 — 가장 늦은 보고 + 그 뒤 흐른 휴대폰 시간 · 보고 없으면 휴대폰 시계", () => {
    expect(serverNowOf(1_000, null, 0)).toBe(1_000)
    expect(serverNowOf(10_000, 500_000, 9_000)).toBe(501_000)
    // 받은 때보다 휴대폰 시계가 앞이면(시계를 돌림) 되돌아가지 않음
    expect(serverNowOf(8_000, 500_000, 9_000)).toBe(500_000)
  })

  test("MB-74 「체크인 전 — n분 뒤 자동 해제」 — n은 풀릴 시각(서버 값 · 없으면 시작 + 10분) − 서버 지금 · 분 올림 · 0 아래 없음", () => {
    const l = lineOf(reservation("r", start, end), name, start + M)
    expect(l.releaseAt).toBe(start + 10 * M)
    expect(statusView(l, start + M)).toEqual({
      text: "체크인 전 — 9분 뒤 자동 해제",
      tone: "warning",
    })
    expect(releaseMinutes(start + 10 * M, start + M + 1)).toBe(9)
    expect(releaseMinutes(start + 10 * M, start + 10 * M + 5)).toBe(0)
    const served = lineOf(
      reservation("r", start, end, {
        status: "awaitingCheckIn",
        releaseAt: toSeoulIso(start + 7 * M),
      }),
      name,
      start + M
    )
    expect(served.releaseAt).toBe(start + 7 * M)
    const kinds = (["scheduled", "inUse", "released"] as const).map((st) =>
      statusView({ ...l, status: st }, start)
    )
    expect(kinds).toEqual([
      { text: "예약됨", tone: "neutral" },
      { text: "사용 중", tone: "info" },
      { text: "자동 해제", tone: "neutral" },
    ])
  })

  test("MB-75 · MB-76 단추 — 체크인은 체크인 전에만 · 지금 끝내기는 시작 뒤에만(시작 전은 취소) · 자동 해제는 없음", () => {
    expect(actionsOf({ status: "scheduled" })).toEqual(["extend", "cancel"])
    expect(actionsOf({ status: "awaitingCheckIn" })).toEqual([
      "checkIn",
      "finish",
      "extend",
      "cancel",
    ])
    expect(actionsOf({ status: "inUse" })).toEqual([
      "finish",
      "extend",
      "cancel",
    ])
    expect(actionsOf({ status: "released" })).toEqual([])
  })

  test("MB-74 다시 받기 지문 — 내 예약(REST ID)의 수정 순번 · 같은 순번 사건 수(재실 체크인) · 목록에 없는 새 예약은 바꿈 · 목록에 있는 남의 예약은 바꾸지 않음", () => {
    const a = reservation("a", start, end)
    const other = reservation("o", start, end, {
      createdBy: { kind: "user", id: "demo-admin" },
    })
    const list = [a, other]
    expect([...myIds(list, "demo-user")]).toEqual(["a"])
    const base = syncSignature([a, other], list, "demo-user")
    expect(base).toBe("a:1:0")
    // 순번이 오른 사건(공개용 꼴 — 만든 사람 없음)으로 갈아 끼워져도 내 예약으로 셈
    const event = { id: "a", roomId: "room-a", revision: 2, cancelled: false }
    expect(syncSignature([event, other], list, "demo-user")).toBe("a:2:0")
    // 같은 순번 사건(체크인 — D-035) → 실시간 클라이언트가 notices를 올림
    expect(
      syncSignature([{ ...a, notices: 1 }, other], list, "demo-user")
    ).toBe("a:1:1")
    // 목록에 있는 남의 예약은 순번 · 사건 수가 바뀌어도 그대로
    expect(
      syncSignature(
        [a, { ...other, revision: 5, notices: 3 }],
        list,
        "demo-user"
      )
    ).toBe(base)
    // 목록에 없는 새 예약(다른 기기에서 만듦 — 사건 꼴) → 바뀜 · 다시 받은 뒤 남의 것이면 빠짐
    const fresh = { id: "n", roomId: "room-b", revision: 1, cancelled: false }
    expect(syncSignature([a, other, fresh], list, "demo-user")).toBe(
      "a:1:0,n:1:0"
    )
    const theirs = reservation("n", start, end, {
      createdBy: { kind: "user", id: "demo-admin" },
    })
    expect(
      syncSignature([a, other, fresh], [...list, theirs], "demo-user")
    ).toBe(base)
    expect(syncSignature([null, 3], list, "demo-user")).toBe("")
  })

  test("D-091 보이는 방 — 끝나지 않은 · 취소 · 자동 해제 아닌 내 예약의 방(서버 「예약한 방」) · 차례 무관", () => {
    const list = [
      reservation("a", start, end),
      reservation("b", start, end, { roomId: "room-b" }),
      reservation("c", start, end, { roomId: "room-c", cancelled: true }),
      reservation("d", start, end, { roomId: "room-d", status: "released" }),
      reservation("e", start - 2 * H, start - H, { roomId: "room-e" }),
      reservation("o", start, end, {
        roomId: "room-f",
        createdBy: { kind: "user", id: "demo-admin" },
      }),
    ]
    expect(viewScope(list, "demo-user", start)).toBe("room-a,room-b")
    expect(viewScope([...list].reverse(), "demo-user", start)).toBe(
      "room-a,room-b"
    )
    expect(viewScope(list, "demo-user", end)).toBe("")
  })

  test("MB-77 풀리기 전 알림 후보 — 내가 만든 · 취소 · 체크인 · 사용 중 · 끝 · 자동 해제 아님 · 꼴 모르는 값은 건넘", () => {
    const mine = reservation("mine", start, end)
    const list: unknown[] = [
      mine,
      reservation("other", start, end, {
        createdBy: { kind: "user", id: "demo-admin" },
      }),
      reservation("cancelled", start, end, { cancelled: true }),
      reservation("checked", start, end, {
        checkIn: { at: toSeoulIso(start), by: "occupancy" },
      }),
      reservation("used", start, end, { status: "inUse" }),
      reservation("released", start, end, { status: "released" }),
      reservation("terminal", start, end, {
        createdBy: { kind: "terminal", id: "demo-user" },
      }),
      null,
      "x",
      { id: 1 },
    ]
    const c = releaseCandidates(list, "demo-user")
    expect(c).toEqual([
      {
        id: "mine",
        roomId: "room-a",
        startAt: start,
        releaseAt: start + 10 * M,
      },
    ])
    const one = c[0]!
    // 때 — 풀릴 시각 − 5분 ≤ 지금 < 풀릴 시각
    expect(inNoticeWindow(one, one.releaseAt - RELEASE_NOTICE_MS - 1)).toBe(
      false
    )
    expect(inNoticeWindow(one, one.releaseAt - RELEASE_NOTICE_MS)).toBe(true)
    expect(inNoticeWindow(one, one.releaseAt - 1)).toBe(true)
    expect(inNoticeWindow(one, one.releaseAt)).toBe(false)
    expect(RELEASE_NOTICE_MS).toBe(5 * M)
    // 한 번만 — 세대마다 다른 열쇠
    expect(releaseNoticeKey("g1", "mine")).not.toBe(
      releaseNoticeKey("g2", "mine")
    )
  })

  test("MB-77 알림 글 — 웹 토스트와 같은 글 · 「자동 해제」(옛 말 「풀림」을 쓰지 않음)", () => {
    expect(messages.rooms.releaseSoon("10:00", "회의실 A")).toBe(
      "10:00 회의실 A 예약이 5분 뒤 자동 해제됩니다. 체크인을 눌러 주십시오"
    )
    expect(messages.rooms.checkedIn("10:03", "회의실 A")).toBe(
      "10:03 회의실 A에 체크인했습니다"
    )
  })
})

describe("MB-43 끊김 동안 예약 단추", () => {
  test("MB-43 서버 모드면 끊김 · 다시 맞추는 중에도 열림(예약은 REST) · 오프라인 모드이면 잠김 · 방 목록 전이면 잠김", () => {
    expect(bookingOpen({ mode: "server", loaded: true })).toBe(true)
    expect(bookingOpen({ mode: "local", loaded: true })).toBe(false)
    expect(bookingOpen({ mode: "server", loaded: false })).toBe(false)
  })
})
