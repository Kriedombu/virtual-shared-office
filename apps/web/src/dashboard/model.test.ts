// 판정 표 07 W1-16-W1-21 · W1-23 · W1-24 · W1-35 · W1-46 10번 — 관제 계산(화면 없이). 값은 core(THRESHOLDS · DEVICE_STALE_MS)를 그대로 읽는다
import { DEVICE_STALE_MS, THRESHOLDS } from "@vso/core"
import { expect, test } from "vitest"
import type {
  DeviceEntry,
  DeviceValues,
  OfficeData,
  RoomEntry,
} from "../types.ts"
import { buildDashboard, clockText, deviceName, exceedText } from "./model.ts"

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

test("W1-23 임계값을 넘은 값만 이상 목록에 · 경계 값 자체는 정상 · 문구 「미세먼지 82㎍/㎥ · 기준 넘음」", () => {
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
    "회의실 A 환경 센서 미세먼지 82㎍/㎥ · 기준 넘음",
    "라운지 콘센트 1 콘센트 전력 151W · 기준 넘음",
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
