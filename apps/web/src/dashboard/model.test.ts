// 판정 표 07 W1-16-W1-21 · W1-23 · W1-24 · W1-35 · W1-46 10번 · W1-55 · W1-57 · W1-61 — 관제 계산(화면 없이). 값은 core(THRESHOLDS · DEVICE_STALE_MS)를 그대로 읽는다
import {
  ANOMALY_RESOLVE_WAIT_MS,
  AnomalyLog,
  DEVICE_STALE_MS,
  OCCUPANCY_VALID_MS,
  THRESHOLDS,
} from "@vso/core"
import { expect, test } from "vitest"
import type {
  DeviceEntry,
  DeviceValues,
  OfficeData,
  RoomEntry,
} from "../types.ts"
import { messages } from "../messages.ts"
import {
  anomalyGroups,
  buildDashboard,
  clockText,
  currentReservation,
  deviceName,
  exceedText,
  fromLog,
  fromServer,
} from "./model.ts"

const T0 = Date.parse("2026-12-18T14:03:12+09:00")
const iso = (ms: number) => {
  const t = new Date(ms + 9 * 3600_000).toISOString().slice(0, 19)
  return `${t}+09:00`
}

function device(
  id: string,
  values: DeviceValues | null,
  at = T0,
  extra: Partial<DeviceEntry> = {}
): DeviceEntry {
  return {
    id,
    kind: values?.kind ?? "light",
    floorId: "f3",
    zoneId: "z-east",
    shared: false,
    demo: false,
    fault: null,
    state:
      values === null
        ? null
        : {
            values,
            stateVersion: 1,
            reportSeq: 1,
            appliedSeq: 0,
            lastReportAt: iso(at),
          },
    ...extra,
  }
}

function room(
  id: string,
  name: string,
  view: RoomEntry["occupancy"]["view"],
  lastOkAt: string | null = null
): RoomEntry {
  return {
    id,
    floorId: "f3",
    zoneId: "z-east",
    name,
    occupancy: {
      view,
      count: view === "present" ? 3 : view === "absent" ? 0 : null,
      lastOkAt,
    },
  }
}

function office(devices: DeviceEntry[], rooms: RoomEntry[]): OfficeData {
  return {
    generation: "g",
    startedAt: iso(T0),
    seedVersion: "s",
    site: "s",
    floor: { id: "f3", name: "3층" },
    zones: [],
    devices: new Map(devices.map((d) => [d.id, d])),
    rooms: new Map(rooms.map((r) => [r.id, r])),
    reservations: new Map(),
  }
}

const env = (
  temperature: number,
  humidity: number,
  pm25: number
): DeviceValues => ({
  kind: "envSensor",
  temperature,
  humidity,
  pm25,
})

test("W1-46 10번 시각은 서버가 적은 한국 시간 글에서 자른다 — 브라우저 시간대와 무관", () => {
  expect(clockText("2026-12-18T14:03:12+09:00")).toBe("14:03:12")
  expect(clockText(null)).toBeNull()
})

test("W1-16 전력 = 콘센트 watts 합 ÷ 1000 · 소수 한 자리(사람이 정할 것 1번)", () => {
  const b = buildDashboard(
    office(
      [
        device("lounge-outlet-1", { kind: "outlet", power: "on", watts: 55 }),
        device("lounge-outlet-2", {
          kind: "outlet",
          power: "on",
          watts: 1234.56,
        }),
        device("lounge-light-1", { kind: "light", power: "on" }),
      ],
      []
    )
  )
  expect(b.powerKw).toBe(1.3)
})

test("W1-17 · W1-24 끊김 = 가장 늦은 보고보다 DEVICE_STALE_MS 넘게 늦음 · 경계 값은 연결됨", () => {
  const b = buildDashboard(
    office(
      [
        device("a-1", { kind: "light", power: "on" }, T0),
        device("a-2", { kind: "light", power: "on" }, T0 - DEVICE_STALE_MS),
        device(
          "a-3",
          { kind: "light", power: "on" },
          T0 - DEVICE_STALE_MS - 1000
        ),
        device("a-4", null),
      ],
      []
    )
  )
  expect(b.rows.map((r) => r.link)).toEqual([
    "connected",
    "connected",
    "stale",
    "stale",
  ])
  expect(b.connected).toBe(2)
  expect(b.total).toBe(4)
  expect(b.rows[2]!.lastReport).toBe("14:03:06")
  expect(b.rows[3]!.lastReport).toBeNull()
  expect(b.lastUpdate).toBe("14:03:12")
})

test("W1-18 평균 = 환경 센서 값의 산술 평균 · 소수 한 자리", () => {
  const b = buildDashboard(
    office(
      [
        device("room-a-env", env(22, 40, 10)),
        device("room-b-env", env(23.15, 45, 13)),
      ],
      []
    )
  )
  expect(b.avg).toEqual({ temperature: 22.6, humidity: 42.5, pm25: 11.5 })
})

test("W1-19 · W1-20 · W1-21 재실 셋과 「재실 있는 방 n/4」", () => {
  const b = buildDashboard(
    office(
      [],
      [
        room("room-a", "회의실 A", "unknown", "2026-12-18T14:01:40+09:00"),
        room("room-b", "회의실 B", "present"),
        room("room-c", "회의실 C", "absent"),
        room("room-d", "회의실 D", "present"),
      ]
    )
  )
  expect(b.occupied).toBe(2)
  expect(b.roomCount).toBe(4)
  expect(b.rooms[0]!.occupancy).toEqual({
    view: "unknown",
    count: null,
    lastOk: "14:01:40",
  })
  expect(b.unknownRooms).toEqual([{ name: "회의실 A", lastOk: "14:01:40" }])
})

test("W1-23 임계값을 넘은 값만 이상 목록에 · 경계 값 자체는 정상 · 문구 「미세먼지 82㎍/㎥ · 기준 초과」", () => {
  const pmMax = THRESHOLDS.pm25.max!
  const b = buildDashboard(
    office(
      [
        device("room-a-env", env(22, 45, 82), T0, { roomId: "room-a" }),
        device("room-b-env", env(22, 45, pmMax), T0, { roomId: "room-b" }),
        device("lounge-outlet-1", {
          kind: "outlet",
          power: "on",
          watts: THRESHOLDS.outletWatts.max! + 1,
        }),
      ],
      [room("room-a", "회의실 A", "present")]
    )
  )
  expect(b.anomalies.map((a) => `${a.name} ${exceedText(a.exceed)}`)).toEqual([
    "회의실 A 환경 센서 미세먼지 82㎍/㎥ · 기준 초과",
    "라운지 콘센트 1 콘센트 전력 151W · 기준 초과",
  ])
  expect(b.rooms[0]!.env?.exceeds.map((e) => e.metric)).toEqual(["pm25"])
})

test("W1-35 성공 + 경고 — 끊긴 기기 수 · 알 수 없는 방", () => {
  const b = buildDashboard(
    office(
      [
        device("room-a-light-1", { kind: "light", power: "on" }, T0 - 10_000, {
          roomId: "room-a",
        }),
        device("room-a-light-2", { kind: "light", power: "on" }, T0, {
          roomId: "room-a",
        }),
      ],
      [room("room-a", "회의실 A", "unknown")]
    )
  )
  expect(b.staleCount).toBe(1)
  expect(b.rooms[0]!.stale).toBe(1)
  expect(b.unknownRooms).toEqual([{ name: "회의실 A", lastOk: null }])
})

test("기기 이름 = 자리 + 종류 + 번호", () => {
  const data = office(
    [
      device("room-a-light-1", { kind: "light", power: "on" }, T0, {
        roomId: "room-a",
      }),
      device(
        "room-a-hvac",
        { kind: "hvac", power: "on", setpoint: 24, temperature: 22 },
        T0,
        { roomId: "room-a" }
      ),
      device("lounge-outlet-7", { kind: "outlet", power: "on", watts: 1 }, T0, {
        shared: true,
      }),
    ],
    [room("room-a", "회의실 A", "absent")]
  )
  expect([...data.devices.values()].map((d) => deviceName(d, data))).toEqual([
    "회의실 A 조명 1",
    "회의실 A 냉난방",
    "라운지 콘센트 7",
  ])
})

// ── W1-55 기준 도움말 ─────────────────────────────────────────────

test("W1-55 도움말 글의 숫자는 core 값과 같다(임계값 넷 · 끊김 · 재실 · 해소 대기) · 출처 줄이 있다", () => {
  const h = messages.dashboard.help
  const nums = (text: string) =>
    (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number)
  expect(nums(h.pm25)).toContain(THRESHOLDS.pm25.max)
  expect(nums(h.humidity)).toEqual(
    expect.arrayContaining([THRESHOLDS.humidity.min, THRESHOLDS.humidity.max])
  )
  expect(nums(h.temperature)).toEqual(
    expect.arrayContaining([
      THRESHOLDS.temperature.min,
      THRESHOLDS.temperature.max,
    ])
  )
  expect(nums(h.outletWatts)).toContain(THRESHOLDS.outletWatts.max)
  expect(nums(h.stale)).toEqual(
    expect.arrayContaining([DEVICE_STALE_MS / 1000, OCCUPANCY_VALID_MS / 1000])
  )
  expect(nums(h.resolve)).toContain(ANOMALY_RESOLVE_WAIT_MS / 1000)
  // 출처 · 데모 기준 값 · 8시간 평균과의 차이
  expect(h.pm25).toContain("출처")
  expect(h.pm25).toContain("8시간 평균")
  expect(h.humidity).toContain("출처")
  expect(h.temperature).toContain("출처")
  expect(h.temperature).toContain("데모 기준 값")
  expect(h.outletWatts).toContain("데모 기준 값")
  // 값 근거(초기 데이터의 몇 배)는 화면에 싣지 않는다(D-065)
  expect(h.outletWatts).not.toContain("1.5배")
})

// ── W1-56 · W1-57 이상 기록 두 묶음 · 같은 이상 묶기 ────────────────────

function anomalyLog() {
  let clock = T0
  const timers: { at: number; fn: () => void }[] = []
  let n = 0
  const log = new AnomalyLog({
    now: () => clock,
    after: (ms, fn) => void timers.push({ at: clock + ms, fn }),
    newId: () => `a${++n}`,
  })
  const advance = (to: number) => {
    clock = to
    for (const t of timers.splice(0))
      if (t.at <= to) t.fn()
      else timers.push(t)
  }
  return { log, advance }
}

test("W1-57 다시 넘으면 새 줄 없이 「n번 다시 넘음」 · 기준 안이면 「해소 확인 중」 · 대기를 지나면 「오늘 해소됨」(한국 시간)", () => {
  const sensor = device("room-a-env-1", env(22, 50, 82), T0, {
    roomId: "room-a",
  })
  const data = office([sensor], [room("room-a", "회의실 A", "absent")])
  const { log, advance } = anomalyLog()
  const s = 1000
  log.observe(sensor, env(22, 50, 82), T0)
  let g = anomalyGroups(log.list().map(fromLog), data, T0)
  expect(g.now).toHaveLength(1)
  expect(g.now[0]!.state).toBe("over")
  expect(g.now[0]!.name).toBe("회의실 A 환경 센서 1")
  expect(g.now[0]!.text).toBe("미세먼지 82㎍/㎥ · 기준 초과 · 14:03:12부터")

  // 돌아옴 → 해소 확인 중(「지금」에 남음)
  log.observe(sensor, env(22, 50, 12), T0 + 10 * s)
  advance(T0 + 10 * s)
  g = anomalyGroups(log.list().map(fromLog), data, T0 + 10 * s)
  expect(g.now[0]!.state).toBe("waiting")
  expect(g.resolved).toHaveLength(0)

  // 대기 안에 다시 넘음 → 같은 줄 「1번 다시 넘음」 · 가장 높은 값은 91
  log.observe(sensor, env(22, 50, 91), T0 + 20 * s)
  g = anomalyGroups(log.list().map(fromLog), data, T0 + 20 * s)
  expect(g.now).toHaveLength(1)
  expect(g.now[0]!.text).toBe(
    "미세먼지 82㎍/㎥ · 기준 초과 · 14:03:12부터 · 1번 다시 넘음"
  )

  // 돌아와 대기(30초)를 지남 → 오늘 해소됨 · 넘은 때 - 해소된 때 · 가장 높음
  const back = T0 + 30 * s
  for (let t = back; t <= back + ANOMALY_RESOLVE_WAIT_MS; t += s) {
    log.observe(sensor, env(22, 50, 12), t)
    advance(t)
  }
  g = anomalyGroups(
    log.list().map(fromLog),
    data,
    back + ANOMALY_RESOLVE_WAIT_MS
  )
  expect(g.now).toHaveLength(0)
  expect(g.resolved).toHaveLength(1)
  expect(g.resolved[0]!.text).toBe(
    "미세먼지 · 14:03:12-14:03:42 · 가장 높음 91㎍/㎥ · 1번 다시 넘음"
  )

  // 해소 뒤 다시 넘으면 새 줄
  log.observe(sensor, env(22, 50, 70), back + ANOMALY_RESOLVE_WAIT_MS + s)
  g = anomalyGroups(
    log.list().map(fromLog),
    data,
    back + ANOMALY_RESOLVE_WAIT_MS + s
  )
  expect(g.now).toHaveLength(1)
  expect(g.now[0]!.id).not.toBe(g.resolved[0]!.id)
})

test("W1-56 서버 기록 — 「오늘 해소됨」은 해소된 날이 오늘(한국 시간)인 줄만 · 확인 글은 이름(역할) · 한국 시간", () => {
  const sensor = device("room-a-env-1", env(22, 50, 12), T0, {
    roomId: "room-a",
  })
  const data = office([sensor], [room("room-a", "회의실 A", "absent")])
  const base = {
    deviceId: "room-a-env-1",
    roomId: "room-a",
    metric: "pm25" as const,
    side: "high" as const,
    limit: 50,
    worstValue: 91,
    repeats: 0,
    backInRangeAt: null,
  }
  const rows = [
    {
      ...base,
      id: "open",
      startedAt: "2026-12-18T14:00:00+09:00",
      resolvedAt: null,
      ack: {
        userId: "demo-admin",
        name: "정하늘",
        role: "admin" as const,
        at: "2026-12-18T05:04:00Z",
      },
    },
    {
      ...base,
      id: "today",
      startedAt: "2026-12-18T00:10:00+09:00",
      resolvedAt: "2026-12-18T00:12:00+09:00",
      ack: null,
    },
    {
      ...base,
      id: "yesterday",
      startedAt: "2026-12-17T23:50:00+09:00",
      resolvedAt: "2026-12-17T23:59:59+09:00",
      ack: null,
    },
  ]
  const g = anomalyGroups(rows.map(fromServer), data, T0)
  expect(g.now.map((l) => l.id)).toEqual(["open"])
  // 지금 값은 1초 보고의 값(12) — 넘은 뒤 가장 큰 값(91)이 아님
  expect(g.now[0]!.text).toBe("미세먼지 12㎍/㎥ · 기준 초과 · 14:00:00부터")
  expect(g.now[0]!.ack).toBe("확인 · 정하늘(관리자) · 14:04:00")
  expect(g.resolved.map((l) => l.id)).toEqual(["today"])
  expect(g.resolved[0]!.text).toBe(
    "미세먼지 · 00:10:00-00:12:00 · 가장 높음 91㎍/㎥"
  )
})

// ── W1-61 방 카드 — 지금 예약 · 기기 수 ─────────────────────────────

function reservation(
  id: string,
  startAt: string,
  endAt: string,
  extra: Record<string, unknown> = {}
) {
  return {
    id,
    roomId: "room-a",
    revision: 1,
    cancelled: false,
    startAt,
    endAt,
    title: `예약 ${id}`,
    status: "inUse",
    ...extra,
  }
}

test("W1-61 지금 예약 = [시작, 끝) 안 · 끝난 · 취소된 · 풀린 예약은 아님 · 자정을 넘는 예약도 한 예약", () => {
  const data = office([], [room("room-a", "회의실 A", "present")])
  const now = Date.parse("2026-12-18T23:30:00+09:00")
  let current = data
  const put = (...rs: ReturnType<typeof reservation>[]) => {
    current = { ...data, reservations: new Map(rs.map((r) => [r.id, r])) }
  }
  // 자정을 넘는 예약 — 끝 시각 「00:30까지」
  put(
    reservation(
      "night",
      "2026-12-18T23:00:00+09:00",
      "2026-12-19T00:30:00+09:00"
    )
  )
  expect(currentReservation(current, "room-a", now)).toEqual({
    id: "night",
    title: "예약 night",
    end: "00:30",
  })
  // 끝난 예약(끝 시각이 지남 · 상태 ended)
  put(
    reservation(
      "done",
      "2026-12-18T22:00:00+09:00",
      "2026-12-18T23:30:00+09:00"
    ),
    reservation(
      "ended",
      "2026-12-18T23:00:00+09:00",
      "2026-12-19T00:00:00+09:00",
      { status: "ended" }
    )
  )
  expect(currentReservation(current, "room-a", now)).toBeNull()
  // 취소 · 풀림
  put(
    reservation(
      "cancelled",
      "2026-12-18T23:00:00+09:00",
      "2026-12-19T00:00:00+09:00",
      { cancelled: true, status: "cancelled" }
    ),
    reservation(
      "released",
      "2026-12-18T23:00:00+09:00",
      "2026-12-19T00:00:00+09:00",
      { status: "released" }
    )
  )
  expect(currentReservation(current, "room-a", now)).toBeNull()
  // 다른 방 예약은 아님
  put(
    reservation(
      "other",
      "2026-12-18T23:00:00+09:00",
      "2026-12-19T00:00:00+09:00",
      { roomId: "room-b" }
    )
  )
  expect(currentReservation(current, "room-a", now)).toBeNull()
})

test("W1-61 방 카드 「기기 n대 · 끊김 m대」 — 끊긴 기기도 기기 수에 든다", () => {
  const b = buildDashboard(
    office(
      [
        device("room-a-light-1", { kind: "light", power: "on" }, T0, {
          roomId: "room-a",
        }),
        device(
          "room-a-light-2",
          { kind: "light", power: "on" },
          T0 - DEVICE_STALE_MS - 1,
          { roomId: "room-a" }
        ),
        device("lounge-light-1", { kind: "light", power: "on" }, T0),
      ],
      [room("room-a", "회의실 A", "absent")]
    )
  )
  const r = b.rooms[0]!
  expect(r.devices).toBe(2)
  expect(r.stale).toBe(1)
  expect(messages.dashboard.room.deviceCount(r.devices, r.stale)).toBe(
    "2대 · 끊김 1대"
  )
})
