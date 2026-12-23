// 판정 표 02 C-14 · C-15 — 오늘 회의실 사용(업계 대조 B12)의 셈 · 제어 기록(I7)의 결과 · 두 화면의 권한(core 단위)
import { describe, expect, test } from "vitest"
import {
  CONTROL_LOG_LIMIT,
  addPresence,
  canViewControlLog,
  canViewRoomUsage,
  controlResultOf,
  dayWindow,
  presentMs,
  roomUsage,
  seoulInstant,
  sendCommand,
  stepCommand,
  type PresenceMark,
  type Principal,
  type UsageReservation,
} from "./index.ts"

const MIN = 60_000
const at = (time: string, date = "2026-12-23") => seoulInstant(date, time)

describe("C-14 오늘 회의실 사용 — 오늘(Asia/Seoul) · 세대 안 · 예약 분 · 재실 있음 분 · 풀린 예약 수", () => {
  test("C-14 오늘 경계는 Asia/Seoul 00:00 — 세대가 어제 떴으면 오늘 00:00부터 · 오늘 떴으면 뜬 때부터", () => {
    const now = at("10:30")
    const w = dayWindow(now, at("04:00", "2026-12-22"))
    expect(w.date).toBe("2026-12-23")
    expect(w.since).toBe(at("00:00"))
    expect(w.until).toBe(now)
    expect(w.dayEnd - w.dayStart).toBe(24 * 60 * MIN)
    expect(dayWindow(now, at("04:00")).since).toBe(at("04:00"))
    // 한국 시간 00:30은 UTC로 전날 15:30 — 운영체제 시간대가 아니라 서울 날짜
    expect(dayWindow(at("00:30"), at("04:00", "2026-12-22")).date).toBe(
      "2026-12-23"
    )
  })

  test("C-14 재실 있음 분 — 바뀐 점마다 다음 점까지 · 어제에서 이어진 있음은 오늘 00:00부터", () => {
    const marks: PresenceMark[] = [
      { at: at("23:50", "2026-12-22"), present: true },
      { at: at("00:20"), present: false },
      { at: at("01:00"), present: true },
    ]
    const w = dayWindow(at("01:15"), at("04:00", "2026-12-22"))
    expect(presentMs(marks, w.since, w.until)).toBe(35 * MIN)
    expect(roomUsage([], marks, w).presentMinutes).toBe(35)
  })

  test("C-14 예약 분 — 지난 몫만 · 취소는 뺌 · 풀린 예약은 풀린 때(시작 + 10분)까지 · 풀린 수 · 오늘 예약 수(남은 것 포함)", () => {
    const r = (
      start: string,
      end: string,
      extra: Partial<UsageReservation> = {}
    ): UsageReservation => ({
      roomId: "room-a",
      startAt: at(start),
      endAt: at(end),
      cancelled: false,
      released: false,
      ...extra,
    })
    const w = dayWindow(at("11:00"), at("04:00"))
    const u = roomUsage(
      [
        r("09:00", "10:00"),
        r("10:30", "11:30"),
        r("08:00", "09:00", { cancelled: true }),
        r("07:00", "08:00", { released: true }),
        r("15:00", "16:00"),
      ],
      [],
      w
    )
    expect(u).toEqual({
      reservations: 4,
      reservedMinutes: 60 + 30 + 10,
      presentMinutes: 0,
      releasedCount: 1,
    })
    // 뜬 때보다 앞선 몫은 세지 않음(세대 안)
    const late = dayWindow(at("11:00"), at("09:30"))
    expect(roomUsage([r("09:00", "10:00")], [], late).reservedMinutes).toBe(30)
  })

  test("C-14 재실 점 쌓기 — 같은 값은 더하지 않음 · 오늘 앞의 점은 오늘 첫 상태를 정하는 하나만", () => {
    let marks: readonly PresenceMark[] = []
    marks = addPresence(marks, { at: at("20:00", "2026-12-22"), present: true })
    marks = addPresence(marks, { at: at("20:01", "2026-12-22"), present: true })
    marks = addPresence(marks, {
      at: at("21:00", "2026-12-22"),
      present: false,
    })
    expect(marks.length).toBe(2)
    marks = addPresence(marks, { at: at("09:00"), present: true })
    expect(marks).toEqual([
      { at: at("21:00", "2026-12-22"), present: false },
      { at: at("09:00"), present: true },
    ])
  })
})

describe("C-15 제어 기록의 결과 · 두 화면의 권한", () => {
  const G = "gen-1"
  const accepted = (t: number) =>
    stepCommand(
      sendCommand({
        commandId: "c-1",
        deviceId: "room-a-light-1",
        target: { power: "on" },
        generation: G,
        at: t,
      }),
      { type: "accepted", at: t, generation: G, seq: 1 }
    )

  test("C-15 결과 — 접수됨 → 응답 성공 → 반영 확인 · 기기 실패는 까닭과 함께 · 기다림이 지나면 시간 초과(그 끝 때)", () => {
    const t0 = at("10:00")
    const a = accepted(t0)
    expect(controlResultOf(a, t0 + 1000)).toEqual({
      result: "accepted",
      at: t0,
      reason: null,
    })
    expect(controlResultOf(a, t0 + 60_000)).toEqual({
      result: "timedOut",
      at: t0 + 5_000,
      reason: null,
    })
    const responded = stepCommand(a, {
      type: "response",
      at: t0 + 300,
      generation: G,
      seq: 1,
      ok: true,
    })
    const applied = stepCommand(responded, {
      type: "report",
      at: t0 + 900,
      generation: G,
      appliedSeq: 1,
    })
    expect(controlResultOf(applied, t0 + 60_000)).toMatchObject({
      result: "applied",
      at: t0 + 900,
    })
    const failed = stepCommand(a, {
      type: "response",
      at: t0 + 300,
      generation: G,
      seq: 1,
      ok: false,
      reason: "deviceError",
    })
    expect(controlResultOf(failed, t0 + 60_000)).toEqual({
      result: "failed",
      at: t0 + 300,
      reason: "deviceError",
    })
  })

  test("C-15 권한 — 오늘 사용은 관리자 · 운영자 · 제어 기록은 관리자만 · 일반 사용자 · 키오스크는 둘 다 없음", () => {
    const people: [Principal, boolean, boolean][] = [
      [{ role: "admin", userId: "a" }, true, true],
      [{ role: "operator", userId: "o", zoneIds: ["z1"] }, true, false],
      [{ role: "user", userId: "u" }, false, false],
      [
        {
          role: "kiosk",
          terminalId: "k",
          kind: "door",
          roomId: "room-a",
          roomIds: ["room-a"],
          abilities: { instant: true, extend: true, cancel: true },
        },
        false,
        false,
      ],
    ]
    for (const [p, usage, log] of people) {
      expect([p.role, canViewRoomUsage(p)]).toEqual([p.role, usage])
      expect([p.role, canViewControlLog(p)]).toEqual([p.role, log])
    }
    expect(CONTROL_LOG_LIMIT).toBe(100)
  })
})
