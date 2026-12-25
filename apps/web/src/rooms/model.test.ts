// 판정 표 09 W3-1 · W3-4 · W3-5 · W3-9 · W3-14 · W3-17 · W3-23 · W3-34 · W3-35 · W3-49 · W3-52 — 회의실 예약 계산(화면 없이)
// 시각은 모두 `+09:00` 글로 넣는다 — 브라우저(시험 프로세스) 시간대와 무관해야 한다(W3-5 — pnpm test가 TZ를 바꿔 다시 돈다)
import type { AutomationRecord } from "@vso/api"
import { expect, test } from "vitest"
import { automationTone, autoStateTone } from "../status.ts"
import type { DeviceEntry, OfficeData, RoomEntry } from "../types.ts"
import {
  SLOTS,
  TITLE_MAX,
  actionsOf,
  autoState,
  automationLines,
  bookableDates,
  canEdit,
  cellTimes,
  dayBars,
  clockOffset,
  currentOf,
  dayReservations,
  dayText,
  defaultTimes,
  extendChoices,
  initialSlot,
  isDate,
  isOpen,
  latestReport,
  localReservation,
  missedStart,
  myToday,
  nextOf,
  nextText,
  nowLine,
  pastTime,
  releaseMinutes,
  rowSegments,
  slotAt,
  slotBlocked,
  statusText,
  stretch,
  timeOptions,
  zoneChoices,
  rangeText,
  readForm,
  readTimes,
  roomRows,
  timesOf,
  type RoomReservation,
  reservationSignature,
} from "./model.ts"

const at = (s: string) => Date.parse(s)

const rsv = (
  id: string,
  startAt: string,
  endAt: string,
  over: Partial<RoomReservation> = {}
): RoomReservation => ({
  id,
  roomId: "room-a",
  startAt,
  endAt,
  title: "주간 회의",
  revision: 1,
  cancelled: false,
  organizer: { name: "데모 사용자" },
  createdBy: { kind: "user", id: "demo-user" },
  kioskExtensions: 0,
  automation: [],
  manualOverride: false,
  status: "scheduled",
  checkIn: null,
  ...over,
})

const device = (id: string, kind: DeviceEntry["kind"], lastReportAt: string) =>
  ({
    id,
    kind,
    floorId: "f3",
    zoneId: "z-east",
    roomId: "room-a",
    shared: false,
    demo: true,
    fault: null,
    state: {
      values:
        kind === "light"
          ? { kind: "light", power: "on" }
          : { kind: "occupancySensor", count: 3 },
      stateVersion: 1,
      reportSeq: 1,
      appliedSeq: 0,
      lastReportAt,
    },
  }) as DeviceEntry

const room = (
  id: string,
  name: string,
  view: RoomEntry["occupancy"]["view"]
): RoomEntry =>
  ({
    id,
    name,
    floorId: "f3",
    zoneId: "z-east",
    occupancy: {
      view,
      count: view === "present" ? 3 : view === "absent" ? 0 : null,
      lastOkAt: "2026-12-18T14:01:40+09:00",
    },
  }) as RoomEntry

const data: OfficeData = {
  generation: "g1",
  startedAt: "2026-12-18T10:00:00+09:00",
  seedVersion: "",
  site: "",
  floor: {},
  zones: [],
  devices: new Map([
    [
      "room-a-light-1",
      device("room-a-light-1", "light", "2026-12-18T14:03:12+09:00"),
    ],
    [
      "room-a-occ",
      device("room-a-occ", "occupancySensor", "2026-12-18T14:03:11+09:00"),
    ],
  ]),
  rooms: new Map([
    ["room-a", room("room-a", "회의실 A", "present")],
    ["room-b", room("room-b", "회의실 B", "unknown")],
  ]),
  reservations: new Map(),
}

test("W3-4 · W3-5 시간 규칙 — 입력은 Asia/Seoul로 읽어 +09:00 ISO · 끝이 시작보다 늦지 않으면 끝 시각 칸 오류", () => {
  const ok = readTimes({
    startDate: "2026-12-18",
    startTime: "14:00",
    endDate: "2026-12-18",
    endTime: "15:00",
  })
  expect(ok).toEqual({
    ok: true,
    value: {
      startAt: "2026-12-18T14:00:00+09:00",
      endAt: "2026-12-18T15:00:00+09:00",
    },
  })
  for (const endTime of ["14:00", "13:59"])
    expect(
      readTimes({
        startDate: "2026-12-18",
        startTime: "14:00",
        endDate: "2026-12-18",
        endTime,
      })
    ).toEqual({
      ok: false,
      errors: { endTime: "끝나는 시각이 시작보다 늦어야 합니다" },
    })
  // 자정을 넘는 예약 — 끝 날짜가 다음 날
  expect(
    readTimes({
      startDate: "2026-12-18",
      startTime: "23:00",
      endDate: "2026-12-19",
      endTime: "01:00",
    })
  ).toEqual({
    ok: true,
    value: {
      startAt: "2026-12-18T23:00:00+09:00",
      endAt: "2026-12-19T01:00:00+09:00",
    },
  })
  expect(
    readTimes({
      startDate: "",
      startTime: "",
      endDate: "2026-02-30",
      endTime: "9",
    })
  ).toMatchObject({ ok: false })
  expect(isDate("2026-02-30")).toBe(false)
  expect(isDate("2026-02-28")).toBe(true)
})

test("W3-4 시간 규칙 — 10:00-11:00 뒤 11:00-12:00은 겹치지 않음(지금 예약 · 다음 예약이 [시작, 끝)으로 갈림)", () => {
  const list = [
    rsv("a", "2026-12-18T10:00:00+09:00", "2026-12-18T11:00:00+09:00"),
    rsv("b", "2026-12-18T11:00:00+09:00", "2026-12-18T12:00:00+09:00"),
  ]
  expect(currentOf(list, "room-a", at("2026-12-18T10:59:59+09:00"))?.id).toBe(
    "a"
  )
  expect(currentOf(list, "room-a", at("2026-12-18T11:00:00+09:00"))?.id).toBe(
    "b"
  )
  expect(nextOf(list, "room-a", at("2026-12-18T10:30:00+09:00"))?.id).toBe("b")
  // 취소된 예약은 지금 · 다음 예약이 아님
  const cancelled = [
    rsv("c", "2026-12-18T10:00:00+09:00", "2026-12-18T11:00:00+09:00", {
      cancelled: true,
    }),
  ]
  expect(
    currentOf(cancelled, "room-a", at("2026-12-18T10:30:00+09:00"))
  ).toBeUndefined()
})

test("W3-4 · W3-52 자정을 넘는 예약은 두 날 모두에 한 예약으로 · 글은 「23:00-다음 날 01:00」", () => {
  const night = rsv(
    "n",
    "2026-12-18T23:00:00+09:00",
    "2026-12-19T01:00:00+09:00"
  )
  const other = rsv(
    "o",
    "2026-12-20T09:00:00+09:00",
    "2026-12-20T10:00:00+09:00"
  )
  expect(
    dayReservations([night, other], "room-a", "2026-12-18").map((r) => r.id)
  ).toEqual(["n"])
  expect(
    dayReservations([night, other], "room-a", "2026-12-19").map((r) => r.id)
  ).toEqual(["n"])
  expect(dayReservations([night, other], "room-b", "2026-12-18")).toEqual([])
  expect(rangeText(night.startAt, night.endAt)).toBe("23:00-다음 날 01:00")
  expect(
    rangeText("2026-12-18T14:00:00+09:00", "2026-12-18T15:00:00+09:00")
  ).toBe("14:00-15:00")
  // UTC로 적힌 값도 Asia/Seoul 글로
  expect(rangeText("2026-12-18T05:00:00Z", "2026-12-18T06:00:00Z")).toBe(
    "14:00-15:00"
  )
})

test("W3-52 제목 40자는 받고 41자는 화면이 막음(계약 maxLength 40)", () => {
  const base = {
    roomId: "room-b",
    startDate: "2026-12-18",
    startTime: "14:00",
    endDate: "2026-12-18",
    endTime: "15:00",
  }
  expect(TITLE_MAX).toBe(40)
  expect(readForm({ ...base, title: "가".repeat(40) }).ok).toBe(true)
  expect(readForm({ ...base, title: "가".repeat(41) })).toEqual({
    ok: false,
    errors: { title: "제목은 40자까지 넣습니다" },
  })
  expect(readForm({ ...base, roomId: "", title: "" })).toEqual({
    ok: false,
    errors: { roomId: "방을 골라 주십시오" },
  })
})

test("W3-1 방 표 — 재실 셋 · 지금 예약 · 다음 예약(다른 날이면 날짜) · 자동 제어 상태", () => {
  const list = [
    rsv("now", "2026-12-18T14:00:00+09:00", "2026-12-18T15:00:00+09:00"),
    rsv("later", "2026-12-19T09:00:00+09:00", "2026-12-19T10:00:00+09:00", {
      title: "내일 회의",
    }),
  ]
  const rows = roomRows(data, list, at("2026-12-18T14:03:12+09:00"))
  expect(
    rows.map((r) => [
      r.id,
      r.occupancy.view,
      r.current?.range,
      r.next?.day,
      r.auto,
    ])
  ).toEqual([
    ["room-a", "present", "14:00-15:00", "12월 19일", "active"],
    ["room-b", "unknown", undefined, undefined, "idle"],
  ])
  expect(rows[0]!.occupancy.lastOk).toBe("14:01:40")
})

test("W3-15 · W3-35 · W3-49 자동 제어 상태 — 손 조작이 앞섬 · 다시 뜬 때보다 앞에 시작해 시작 자동화가 돌지 않음", () => {
  const startedAt = at("2026-12-18T10:00:00+09:00")
  const seedB = rsv(
    "b",
    "2026-12-18T09:30:00+09:00",
    "2026-12-18T10:30:00+09:00"
  )
  expect(missedStart(seedB, startedAt)).toBe(true)
  expect(autoState(seedB, startedAt)).toBe("missed")
  // 뜬 뒤 시작한 예약 · 시작 기록이 있는 예약은 돌지 않은 것이 아님
  const after = rsv(
    "a",
    "2026-12-18T10:20:00+09:00",
    "2026-12-18T11:20:00+09:00"
  )
  expect(missedStart(after, startedAt)).toBe(false)
  const ran = rsv(
    "r",
    "2026-12-18T09:30:00+09:00",
    "2026-12-18T10:30:00+09:00",
    {
      automation: [
        {
          kind: "start",
          at: "2026-12-18T09:30:00+09:00",
          note: "",
          commands: [],
          kept: [],
        },
      ],
    }
  )
  expect(missedStart(ran, startedAt)).toBe(false)
  expect(missedStart({ ...seedB, cancelled: true }, startedAt)).toBe(false)
  expect(autoState({ ...after, manualOverride: true }, startedAt)).toBe(
    "manual"
  )
  expect(autoState(undefined, startedAt)).toBe("idle")
  // 손 조작 · 돌지 않음은 「자동 제어 중」과 다른 tone
  expect(autoStateTone("manual")).not.toBe(autoStateTone("active"))
  expect(autoStateTone("missed")).not.toBe(autoStateTone("active"))
})

test("W3-34 · W3-14 · W3-17 · W3-16 실행 기록은 서버 기록만 — 시각은 기록의 at · 이미 켜진 기기는 경고 · 다음 예약이 이어져 둠", () => {
  const records: AutomationRecord[] = [
    {
      kind: "start",
      at: "2026-12-18T14:00:00+09:00",
      note: "켬",
      commands: [{ deviceId: "room-a-light-2", commandId: "c1", power: "on" }],
      kept: ["room-a-light-1"],
    },
    {
      kind: "emptyOff",
      at: "2026-12-18T14:20:01+09:00",
      note: "",
      commands: [{ deviceId: "room-a-light-1", commandId: "c2", power: "off" }],
      kept: [],
    },
    {
      kind: "end",
      at: "2026-12-18T15:00:00+09:00",
      note: "",
      commands: [],
      kept: [],
      keptForNext: true,
    },
    {
      kind: "end",
      at: "2026-12-18T16:00:00+09:00",
      note: "",
      commands: [{ deviceId: "room-a-hvac", commandId: "c3", power: "off" }],
      kept: [],
    },
    {
      kind: "start",
      at: "2026-12-18T17:00:00+09:00",
      note: "",
      commands: [],
      kept: ["room-a-light-1"],
    },
  ]
  const lines = automationLines(records, data)
  expect(lines.map((l) => [l.kind, l.title, l.devices, l.kept])).toEqual([
    [
      "on",
      "자동으로 켰습니다 14:00:00",
      "room-a-light-2",
      "이미 켜져 있던 기기는 그대로 두었습니다 · 회의실 A 조명 1",
    ],
    [
      "empty",
      "재실 0명 10분이라 껐습니다 14:20:01",
      "회의실 A 조명 1",
      undefined,
    ],
    [
      "keptForNext",
      "다음 예약이 이어져 그대로 두었습니다 15:00:00",
      undefined,
      undefined,
    ],
    ["off", "자동으로 껐습니다 16:00:00", "room-a-hvac", undefined],
    [
      "kept",
      "이미 켜져 있던 기기는 그대로 두었습니다 17:00:00",
      "회의실 A 조명 1",
      undefined,
    ],
  ])
  // 기록이 없으면 줄도 없음 — 예약 시각에서 미루어 말하지 않는다
  expect(automationLines([], data)).toEqual([])
  expect(automationTone("kept")).toBe("warning")
  expect(automationTone("on")).toBe("success")
})

test("W3-3 · W3-9 바꾸기 단추 — 일반 사용자는 자기 예약만 · 운영자 · 관리자는 모두 · 로컬 · 끝난 · 취소된 예약은 없음", () => {
  const mine = rsv(
    "m",
    "2026-12-18T14:00:00+09:00",
    "2026-12-18T15:00:00+09:00"
  )
  const others = {
    ...mine,
    createdBy: { kind: "user" as const, id: "demo-operator" },
  }
  const kiosk = {
    ...mine,
    createdBy: { kind: "terminal" as const, id: "demo-user" },
  }
  const user = { role: "user", userId: "demo-user" }
  expect(canEdit(mine, user)).toBe(true)
  expect(canEdit(others, user)).toBe(false)
  expect(canEdit(kiosk, user)).toBe(false)
  expect(canEdit(others, { role: "operator", userId: "x" })).toBe(true)
  expect(canEdit(others, { role: "admin", userId: "x" })).toBe(true)
  expect(canEdit({ ...mine, local: true }, user)).toBe(false)
  // 서버 상태가 예약됨 · 체크인 전 · 사용 중일 때만(끝남 · 풀림 · 취소됨은 서버가 409 — 브라우저 시각으로 셈하지 않음)
  for (const status of ["scheduled", "awaitingCheckIn", "inUse"] as const)
    expect(isOpen({ ...mine, status })).toBe(true)
  for (const status of ["ended", "released", "cancelled"] as const)
    expect(isOpen({ ...mine, status })).toBe(false)
  expect(isOpen({ ...mine, cancelled: true })).toBe(false)
})

test("W3-1 서버 시각 — 가장 늦은 기기 보고 시각에 맞춘 차이(검토 모드 시계를 옮겨도 서버와 같은 「지금」)", () => {
  expect(latestReport(data)).toBe(at("2026-12-18T14:03:12+09:00"))
  expect(clockOffset(data, at("2026-12-18T14:00:00+09:00"))).toBe(192_000)
  expect(clockOffset(undefined, 5)).toBe(0)
  expect(dayText("2026-12-18", "2026-12-18")).toBe("오늘")
  expect(dayText("2026-12-20", "2026-12-18")).toBe("12월 20일")
})

test("W3-3 바꾸기 대화상자의 처음 값 · 새 예약 처음 값 · 로컬 예약(서버로 가지 않음 — W3-50)", () => {
  expect(
    timesOf({
      startAt: "2026-12-18T23:00:00+09:00",
      endAt: "2026-12-19T01:00:00+09:00",
    })
  ).toEqual({
    startDate: "2026-12-18",
    startTime: "23:00",
    endDate: "2026-12-19",
    endTime: "01:00",
  })
  // W3-78 처음 값은 다음 30분 칸부터 30분(R2)
  expect(defaultTimes("2026-12-18", at("2026-12-18T14:03:12+09:00"))).toEqual({
    startDate: "2026-12-18",
    startTime: "14:30",
    endDate: "2026-12-18",
    endTime: "15:00",
  })
  expect(
    defaultTimes("2026-12-20", at("2026-12-18T14:03:12+09:00")).startTime
  ).toBe("09:00")
  const l = localReservation(
    1,
    {
      roomId: "room-b",
      title: "",
      startAt: "2026-12-18T14:00:00+09:00",
      endAt: "2026-12-18T15:00:00+09:00",
    },
    { userId: "demo-user", name: "데모 사용자" }
  )
  expect(l).toMatchObject({
    id: "local-1",
    local: true,
    title: "회의",
    automation: [],
  })
})

test("W3-60 격자 축 — 15분 칸 96개 · Asia/Seoul 0시부터 · 처음 위치(오늘 = 지금 칸 · 다른 날 = 08:00) · 지금 시각 세로선은 오늘만", () => {
  expect(SLOTS).toBe(96)
  expect(slotAt("2026-12-18", 0)).toBe(at("2026-12-18T00:00:00+09:00"))
  expect(slotAt("2026-12-18", 56)).toBe(at("2026-12-18T14:00:00+09:00"))
  expect(slotAt("2026-12-18", 95)).toBe(at("2026-12-18T23:45:00+09:00"))
  const now = at("2026-12-18T14:03:12+09:00")
  expect(initialSlot("2026-12-18", "2026-12-18", now)).toBe(56)
  expect(initialSlot("2026-12-20", "2026-12-18", now)).toBe(32)
  expect(nowLine("2026-12-18", "2026-12-18", now)).toEqual({
    pct: ((14 * 60 + 3) / (24 * 60)) * 100,
    time: "14:03",
  })
  expect(nowLine("2026-12-19", "2026-12-18", now)).toBeUndefined()
})

test("W3-61 막대 — 실제 분대로 · 한 시간 안 30분 둘은 막대 둘 · 걸친 예약은 하나 · 자정 넘김은 두 날 · 취소 · 풀림은 그리지 않음 · 로컬은 그림", () => {
  const list = [
    rsv("a", "2026-12-18T10:00:00+09:00", "2026-12-18T10:30:00+09:00"),
    rsv("b", "2026-12-18T10:30:00+09:00", "2026-12-18T11:00:00+09:00"),
    rsv("seed", "2026-12-18T13:05:00+09:00", "2026-12-18T13:50:00+09:00"),
    rsv("night", "2026-12-18T23:00:00+09:00", "2026-12-19T01:00:00+09:00"),
    rsv("x", "2026-12-18T15:00:00+09:00", "2026-12-18T16:00:00+09:00", {
      cancelled: true,
      status: "cancelled",
    }),
    rsv("r", "2026-12-18T16:00:00+09:00", "2026-12-18T17:00:00+09:00", {
      status: "released",
    }),
    {
      ...rsv("l", "2026-12-18T18:00:00+09:00", "2026-12-18T18:30:00+09:00"),
      local: true as const,
    },
  ]
  const bars = dayBars(list, "room-a", "2026-12-18")
  expect(bars.map((b) => b.r.id)).toEqual(["a", "b", "seed", "l", "night"])
  const seed = bars.find((b) => b.r.id === "seed")!
  // 분 자리에서 시작(15분 칸으로 내리지 않음) · 덮는 칸은 13:00-14:00
  expect(seed.left).toBeCloseTo(((13 * 60 + 5) / 1440) * 100)
  expect(seed.width).toBeCloseTo((45 / 1440) * 100)
  expect([seed.from, seed.to]).toEqual([52, 56])
  // 자정 넘김 — 다음 날에도 같은 ID · 그날 안으로 잘림
  const next = dayBars(list, "room-a", "2026-12-19")
  expect(next.map((b) => [b.r.id, b.from, b.to])).toEqual([["night", 0, 4]])
  // 칸 묶음 — 30분 둘은 묶음 둘 · 빈 칸은 칸마다
  const segs = rowSegments(bars)
  const busy = segs.filter((g) => g.kind === "busy")
  expect(busy.map((g) => (g.kind === "busy" ? g.bars.length : 0))).toEqual([
    1, 1, 1, 1, 1,
  ])
  expect(segs.filter((g) => g.kind === "free").length).toBe(
    96 - busy.reduce((n, g) => n + (g.kind === "busy" ? g.to - g.from : 0), 0)
  )
})

test("W3-63 고를 수 없는 칸 · 끌어 늘리기는 4시간 · 다른 예약에서 멈춤 · 한 칸이면 끝 = 30분 뒤", () => {
  const now = at("2026-12-18T14:03:12+09:00")
  expect(slotBlocked(at("2026-12-18T14:00:00+09:00"), now)).toBe("past")
  expect(slotBlocked(at("2026-12-18T14:15:00+09:00"), now)).toBeUndefined()
  expect(slotBlocked(at("2026-12-24T23:45:00+09:00"), now)).toBeUndefined()
  expect(slotBlocked(at("2026-12-25T00:00:00+09:00"), now)).toBe("range")
  const segs = rowSegments(
    dayBars(
      [rsv("a", "2026-12-18T20:00:00+09:00", "2026-12-18T21:00:00+09:00")],
      "room-a",
      "2026-12-18"
    )
  )
  const free = () => true
  expect(stretch(segs, 60, 95, free)).toEqual({ from: 60, to: 76 })
  expect(stretch(segs, 76, 90, free)).toEqual({ from: 76, to: 80 })
  expect(stretch(segs, 62, 58, free)).toEqual({ from: 58, to: 63 })
  expect(
    cellTimes(at("2026-12-18T15:00:00+09:00"), at("2026-12-18T15:15:00+09:00"))
  ).toEqual({
    startDate: "2026-12-18",
    startTime: "15:00",
    endDate: "2026-12-18",
    endTime: "15:30",
  })
  expect(
    cellTimes(at("2026-12-18T15:00:00+09:00"), at("2026-12-18T16:15:00+09:00"))
      .endTime
  ).toBe("16:15")
  // 다음 칸이 차 있으면 한 칸(15분)만 — 겹쳐 거절되지 않게(D-094 후속 N-2)
  expect(
    cellTimes(
      at("2026-12-18T15:15:00+09:00"),
      at("2026-12-18T15:30:00+09:00"),
      at("2026-12-18T15:30:00+09:00")
    ).endTime
  ).toBe("15:30")
})

test("W3-67 구역 고르기 — 볼 수 있는 방이 있는 구역만 · 꼴이 다른 구역은 뺌", () => {
  const zoned: Pick<OfficeData, "zones" | "rooms"> = {
    zones: [
      { id: "z-east", name: "동쪽 구역" },
      { id: "z-west", name: "서쪽 구역" },
      { id: 3 },
    ],
    rooms: new Map([
      [
        "room-a",
        { ...room("room-a", "회의실 A", "present"), zoneId: "z-east" },
      ],
      [
        "room-c",
        { ...room("room-c", "회의실 C", "present"), zoneId: "z-west" },
      ],
    ]),
  }
  expect(zoneChoices(zoned, () => true)).toEqual([
    { id: "z-east", name: "동쪽 구역" },
    { id: "z-west", name: "서쪽 구역" },
  ])
  expect(zoneChoices(zoned, (id) => id === "room-c")).toEqual([
    { id: "z-west", name: "서쪽 구역" },
  ])
})

test("W3-75 · W3-62 상태 글 — 체크인 전은 서버 releaseAt − 서버 지금(분 올림 · 0 아래 없음) · 서버 status만", () => {
  const r = rsv("a", "2026-12-18T14:00:00+09:00", "2026-12-18T15:00:00+09:00", {
    status: "awaitingCheckIn",
    releaseAt: "2026-12-18T14:10:00+09:00",
  })
  expect(releaseMinutes(r, at("2026-12-18T14:03:12+09:00"))).toBe(7)
  expect(releaseMinutes(r, at("2026-12-18T14:09:00+09:00"))).toBe(1)
  expect(releaseMinutes(r, at("2026-12-18T14:09:59+09:00"))).toBe(1)
  expect(releaseMinutes(r, at("2026-12-18T14:12:00+09:00"))).toBe(0)
  expect(statusText(r, at("2026-12-18T14:03:12+09:00"))).toBe(
    "체크인 전 — 7분 뒤 자동 해제"
  )
  expect(statusText({ ...r, status: "inUse" }, 0)).toBe("사용 중")
  expect(statusText({ ...r, status: "scheduled" }, 0)).toBe("예약됨")
  expect(statusText({ ...r, status: "ended" }, 0)).toBe("끝남")
  expect(statusText({ ...r, status: "released" }, 0)).toBe("자동 해제")
  expect(statusText({ ...r, cancelled: true }, 0)).toBe("취소됨")
})

test("W3-78 R1-R4 — 폼 선택지는 15분 칸만(23:45까지) · 날짜는 오늘부터 7일 · 4시간 넘으면 끝 시각 칸 · 연장은 4시간 안만", () => {
  const opts = timeOptions()
  expect(opts.length).toBe(96)
  expect(opts.every((v) => /:(00|15|30|45)$/.test(v))).toBe(true)
  expect(opts.at(-1)).toBe("23:45")
  // 바꾸기 — 칸이 아닌 지금 값(시드)도 고를 수 있게 덧붙임
  expect(timeOptions("13:05")).toContain("13:05")
  const now = at("2026-12-18T14:03:12+09:00")
  expect(bookableDates(now)).toEqual({ min: "2026-12-18", max: "2026-12-24" })
  // 지난 칸은 고를 수 없음 — 시작은 지금 칸(14:00)부터 막고 14:15부터 · 끝은 지금과 같거나 앞이면 막음 · 다른 날은 막지 않음
  expect(pastTime("2026-12-18", "14:00", now)).toBe(true)
  expect(pastTime("2026-12-18", "14:15", now)).toBe(false)
  expect(pastTime("2026-12-18", "14:00", now, true)).toBe(true)
  expect(pastTime("2026-12-18", "14:15", now, true)).toBe(false)
  expect(pastTime("2026-12-19", "00:00", now)).toBe(false)
  expect(pastTime("", "14:00", now)).toBe(false)
  const base = { startDate: "2026-12-18", endDate: "2026-12-18" }
  expect(
    readTimes({ ...base, startTime: "15:00", endTime: "19:15" }, { now })
  ).toEqual({ ok: false, errors: { endTime: "한 번에 4시간까지 예약합니다" } })
  expect(
    readTimes({ ...base, startTime: "15:00", endTime: "19:00" }, { now }).ok
  ).toBe(true)
  expect(
    readTimes({ ...base, startTime: "15:05", endTime: "16:00" }, { now })
  ).toEqual({ ok: false, errors: { startTime: "15분 단위로 넣어 주십시오" } })
  expect(
    readTimes({ ...base, startTime: "13:00", endTime: "14:00" }, { now })
  ).toEqual({
    ok: false,
    errors: { startTime: "지난 시각은 예약할 수 없습니다" },
  })
  expect(
    readTimes(
      {
        startDate: "2026-12-26",
        startTime: "10:00",
        endDate: "2026-12-26",
        endTime: "11:00",
      },
      { now }
    )
  ).toEqual({
    ok: false,
    errors: { startDate: "오늘부터 7일 안만 예약할 수 있습니다" },
  })
  expect(
    extendChoices({
      startAt: "2026-12-18T14:00:00+09:00",
      endAt: "2026-12-18T17:00:00+09:00",
    })
  ).toEqual([30, 60])
  expect(
    extendChoices({
      startAt: "2026-12-18T14:00:00+09:00",
      endAt: "2026-12-18T17:30:00+09:00",
    })
  ).toEqual([30])
  expect(
    extendChoices({
      startAt: "2026-12-18T14:00:00+09:00",
      endAt: "2026-12-18T18:00:00+09:00",
    })
  ).toEqual([])
})

test("W3-70 · W3-72 · W3-77 내 예약 · 단추 — 오늘 내 예약만(끝남 · 취소 · 풀림 뺌) · 체크인은 체크인 전만 · 지금 끝내기는 체크인 전 · 사용 중만", () => {
  const now = at("2026-12-18T14:03:12+09:00")
  const user = { role: "user", userId: "demo-user" }
  const list = [
    rsv("b", "2026-12-18T16:00:00+09:00", "2026-12-18T17:00:00+09:00"),
    rsv("a", "2026-12-18T14:00:00+09:00", "2026-12-18T15:00:00+09:00", {
      status: "awaitingCheckIn",
    }),
    rsv("e", "2026-12-18T09:00:00+09:00", "2026-12-18T10:00:00+09:00", {
      status: "ended",
    }),
    rsv("o", "2026-12-18T15:00:00+09:00", "2026-12-18T16:00:00+09:00", {
      createdBy: { kind: "user", id: "demo-operator" },
    }),
    rsv("t", "2026-12-19T09:00:00+09:00", "2026-12-19T10:00:00+09:00"),
  ]
  expect(myToday(list, "demo-user", now).map((r) => r.id)).toEqual(["a", "b"])
  expect(actionsOf(list[1]!, user)).toEqual([
    "checkIn",
    "finish",
    "retime",
    "extend",
    "cancel",
  ])
  expect(actionsOf({ ...list[1]!, status: "inUse" }, user)).toEqual([
    "finish",
    "retime",
    "extend",
    "cancel",
  ])
  expect(actionsOf(list[0]!, user)).toEqual(["retime", "extend", "cancel"])
  expect(actionsOf(list[3]!, user)).toEqual([])
  expect(actionsOf(list[2]!, user)).toEqual([])
  // 다른 날 다음 예약은 날짜를 붙임(W3-65)
  expect(nextText(list[4]!, "2026-12-18")).toBe(
    "12월 19일 09:00-10:00 주간 회의"
  )
  expect(nextText(list[0]!, "2026-12-18")).toBe("16:00-17:00 주간 회의")
})

test("D-091 실시간 예약 사건 지문 — 수정 순번 · 같은 순번 사건 수(체크인 D-035)가 바뀌면 다름 · 차례와 상관없음", () => {
  const a = { id: "a", revision: 1 }
  const b = { id: "b", revision: 3 }
  const base = reservationSignature([a, b])
  expect(base).toBe("a:1:0,b:3:0")
  expect(reservationSignature([b, a])).toBe(base)
  expect(reservationSignature([{ ...a, revision: 2 }, b])).not.toBe(base)
  expect(reservationSignature([{ ...a, notices: 1 }, b])).not.toBe(base)
})
