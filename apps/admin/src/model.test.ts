// 판정 표 10 AD-12 · AD-18(한국 시간) · AD-20(장애 기록) · AD-32(권한 표 = core 규칙) · AD-43 · AD-53 점검 10(코드 남은 시간)
import type { DeviceEntry, OfficeData } from "@vso/realtime/browser"
import { expect, test } from "vitest"
import {
  CODE_TTL_MS,
  codeDue,
  codeNow,
  deviceCounts,
  faultRows,
  permissionRows,
  seoulHms,
  serverNow,
  zoneSummary,
  zonesOf,
} from "./model.ts"
import type { FaultBoard } from "./types.ts"

const device = (
  id: string,
  over: Partial<DeviceEntry> = {}
): [string, DeviceEntry] => [
  id,
  {
    id,
    kind: "light",
    floorId: "f1",
    zoneId: "z-east",
    shared: false,
    demo: false,
    state: null,
    fault: null,
    ...over,
  } as DeviceEntry,
]

const office = (devices: [string, DeviceEntry][]): OfficeData => ({
  generation: "3f9a0000",
  startedAt: "2026-12-18T14:00:05+09:00",
  seedVersion: 1,
  site: null,
  floor: null,
  zones: [
    { id: "z-east", name: "동쪽 구역" },
    { id: "z-west", name: "서쪽 구역" },
  ],
  devices: new Map(devices),
  rooms: new Map(),
  reservations: new Map(),
})

const data = office([
  device("a-light", { roomId: "room-a" }),
  device("w-light", { zoneId: "z-west" }),
  device("lobby", { shared: true, kind: "sensor" as DeviceEntry["kind"] }),
  device("demo-1", { demo: true }),
])
const zones = zonesOf(data)

test("AD-12 · AD-18 시각은 한국 시간 「HH:MM:SS」(받은 글의 시간대와 관계없이)", () => {
  expect(seoulHms("2026-12-18T14:00:05+09:00")).toBe("14:00:05")
  expect(seoulHms("2026-12-18T05:00:05Z")).toBe("14:00:05")
  expect(seoulHms(null)).toBeUndefined()
  expect(seoulHms("x")).toBeUndefined()
})

test("AD-22 기기 수 · 시연용 수", () => {
  expect(deviceCounts(data)).toEqual({ all: 4, demo: 1 })
})

test("AD-32 권한 표는 core 규칙 결과 — 관리자 모두 · 운영자 맡은 구역만 · 일반 사용자 공용 보기와 예약 중인 방", () => {
  const rows = (role: "admin" | "operator" | "user", zoneIds: string[] = []) =>
    Object.fromEntries(
      permissionRows({ userId: "u", role, zoneIds }, data, zones).map((r) => [
        r.id,
        r.isOn,
      ])
    )
  expect(rows("admin")).toEqual({
    "view-all": true,
    "view-shared": true,
    "control-z-east": true,
    "control-z-west": true,
    "control-reserved": true,
    "ack-z-east": true,
    "ack-z-west": true,
  })
  expect(rows("operator", ["z-east"])).toEqual({
    "view-all": true,
    "view-shared": true,
    "control-z-east": true,
    "control-z-west": false,
    "control-reserved": true,
    "ack-z-east": true,
    "ack-z-west": false,
  })
  expect(rows("user")).toEqual({
    "view-all": false,
    "view-shared": true,
    "control-z-east": false,
    "control-z-west": false,
    "control-reserved": true,
    "ack-z-east": false,
    "ack-z-west": false,
  })
})

test("AD-32 구역 요약", () => {
  expect(zoneSummary({ role: "admin", zoneIds: [] }, zones)).toBe("모든 구역")
  expect(zoneSummary({ role: "operator", zoneIds: ["z-east"] }, zones)).toBe(
    "동쪽 구역"
  )
  expect(zoneSummary({ role: "user", zoneIds: [] }, zones)).toBe("구역 없음")
})

test("AD-43 · AD-53 점검 10 코드 남은 시간은 서버 시각 기준 · 끝 시각은 한국 시간", () => {
  const end = "2026-12-18T14:10:00+09:00"
  const at = (iso: string) => Date.parse(iso)
  expect(codeDue(end, at("2026-12-18T14:00:00+09:00"))).toEqual({
    text: "10분 0초 남음 · 14:10:00까지",
    tone: "later",
  })
  expect(codeDue(end, at("2026-12-18T14:09:30+09:00")).tone).toBe("today")
  expect(codeDue(end, at("2026-12-18T14:10:00+09:00"))).toEqual({
    text: "만료되었습니다 · 14:10:00",
    tone: "over",
  })
})

test("AD-45 서버 시각 어림 = 마지막 보고 + 받은 뒤 흐른 시간(시험 시계를 옮긴 서버)", () => {
  const d = office([
    device("x", {
      state: {
        lastReportAt: "2026-12-18T14:00:00+09:00",
      } as DeviceEntry["state"],
    }),
  ])
  const received = 1_000_000
  expect(serverNow(d, received, received + 5_000)).toBe(
    Date.parse("2026-12-18T14:00:05+09:00")
  )
  expect(serverNow(undefined, received, 42)).toBe(42)
})

test("AD-20 장애 기록 — 켜 두고 아직 걸리지 않은 것이 위 · 걸린 기록은 새것이 위 · 한 장애의 단계는 한 줄(처음 걸린 때) · 시나리오 이름은 서버 글", () => {
  const board: FaultBoard = {
    scenarios: [{ name: "drop-and-return", label: "10초 끊겼다 돌아옴" }],
    active: [
      {
        deviceId: "demo-2",
        fault: {
          source: { kind: "scenario", name: "drop-and-return" },
          remaining: 1,
        },
      },
      { deviceId: "demo-3", fault: null },
      {
        deviceId: "demo-1",
        fault: {
          source: { kind: "scenario", name: "drop-and-return" },
          remaining: 1,
        },
      },
    ],
    log: [
      {
        at: "2026-12-18T14:00:01+09:00",
        deviceId: "demo-1",
        step: { kind: "disconnect", ms: 10000 },
        source: { kind: "scenario", name: "drop-and-return" },
        condition: "10000ms 끊김",
      },
      {
        at: "2026-12-18T14:00:02+09:00",
        deviceId: "demo-4",
        step: { kind: "duplicateResponse" },
        source: { kind: "random", seed: 7, seeded: true },
        condition: "c",
      },
      {
        at: "2026-12-18T14:00:11+09:00",
        deviceId: "demo-1",
        step: { kind: "delayResponse", ms: 0 },
        source: { kind: "scenario", name: "drop-and-return" },
        condition: "돌아옴",
      },
    ],
  } as FaultBoard
  expect(
    faultRows(board).map((r) => [r.at, r.deviceId, r.scenario, r.source])
  ).toEqual([
    [undefined, "demo-2", "10초 끊겼다 돌아옴", "이름 붙인 시나리오"],
    ["14:00:02", "demo-4", "무작위(시드 7)", "무작위"],
    ["14:00:01", "demo-1", "10초 끊겼다 돌아옴", "이름 붙인 시나리오"],
  ])
})

test("AD-43 · AD-53 코드 남은 시간은 수명보다 길게 보이지 않음 — 늦은 서버 시각 어림을 내준 시각으로 받침", () => {
  const end = "2026-12-18T14:10:00+09:00"
  const issued = Date.parse(end) - CODE_TTL_MS
  const wall = 5_000_000
  // 어림이 1초 늦음(마지막 보고가 응답 1초 전) → 받친 값 = 내준 시각 + 흐른 0.2초
  expect(codeNow(end, wall, issued - 1_000, wall + 200)).toBe(issued + 200)
  expect(
    codeDue(end, codeNow(end, wall, issued - 1_000, wall + 200)).text
  ).toBe("10분 0초 남음 · 14:10:00까지")
  // 시험 시계를 앞으로 옮긴 서버 — 어림이 더 크면 어림을 따른다(AD-45)
  expect(codeNow(end, wall, issued + 9 * 60_000, wall + 200)).toBe(
    issued + 9 * 60_000
  )
  expect(codeNow("시각 아님", wall, 7, wall)).toBe(7)
})
