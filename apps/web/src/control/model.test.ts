// 판정 표 08 W2-1 · W2-2 · W2-6 · W2-7 · W2-46 · W2-47 · W2-54 · W2-55 · W2-18 · W2-19 · W2-21 · W2-24 · W2-25 · W2-38 — 도면 제어 계산(화면 없이)
// 명령 기록은 core 전이 함수(sendCommand · stepCommand)로 만든다 — 손으로 상태를 적지 않는다
import {
  DEVICE_STALE_MS,
  SETPOINT_MAX,
  SETPOINT_MIN,
  THRESHOLDS,
  sendCommand,
  stepCommand,
  type CommandEvent,
} from "@vso/core"
import { expect, test } from "vitest"
import { commandTone, occupancyTone, powerTone } from "../status.ts"
import type {
  CommandRecord,
  DeviceEntry,
  DeviceKind,
  DeviceValues,
  OfficeData,
  RoomEntry,
  Target,
} from "../types.ts"
import {
  HISTORY,
  POWER_DOT,
  SLOT,
  actionText,
  commandView,
  controlRows,
  deviceCommands,
  failureOf,
  floorName,
  msClock,
  parseSetpoint,
  planLayout,
  reportedOf,
  roomPaints,
  roomSummary,
  roomTargets,
} from "./model.ts"

const T0 = Date.parse("2026-12-18T14:03:12+09:00")
const iso = (ms: number) =>
  `${new Date(ms + 9 * 3600_000).toISOString().slice(0, 19)}+09:00`

const VALUES: Readonly<Record<DeviceKind, DeviceValues>> = {
  light: { kind: "light", power: "off" },
  hvac: { kind: "hvac", power: "off", setpoint: 22, temperature: 23.4 },
  outlet: { kind: "outlet", power: "off", watts: 0 },
  envSensor: {
    kind: "envSensor",
    temperature: 23.4,
    humidity: 41,
    pm25: 12,
  },
  occupancySensor: { kind: "occupancySensor", count: 0 },
}

function device(
  id: string,
  kind: DeviceKind,
  zoneId: string,
  roomId?: string,
  values: DeviceValues | null = VALUES[kind]
): DeviceEntry {
  return {
    id,
    kind,
    floorId: "f3",
    zoneId,
    ...(roomId === undefined ? {} : { roomId }),
    shared: roomId === undefined,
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
            lastReportAt: iso(T0),
          },
  }
}

const room = (id: string, name: string, zoneId: string): RoomEntry => ({
  id,
  floorId: "f3",
  zoneId,
  name,
  occupancy: { view: "absent", count: 0, lastOkAt: null },
})

/** 시드와 같은 꼴 — 방 넷(동 A · B · 서 C · D) × 7대 + 라운지 32대(반씩) = 60대 */
function seedLike(): OfficeData {
  const rooms = [
    room("room-a", "회의실 A", "z-east"),
    room("room-b", "회의실 B", "z-east"),
    room("room-c", "회의실 C", "z-west"),
    room("room-d", "회의실 D", "z-west"),
  ]
  const devices: DeviceEntry[] = []
  for (const r of rooms)
    devices.push(
      device(`${r.id}-light-1`, "light", r.zoneId, r.id),
      device(`${r.id}-light-2`, "light", r.zoneId, r.id),
      device(`${r.id}-hvac`, "hvac", r.zoneId, r.id),
      device(`${r.id}-outlet-1`, "outlet", r.zoneId, r.id),
      device(`${r.id}-outlet-2`, "outlet", r.zoneId, r.id),
      device(`${r.id}-env`, "envSensor", r.zoneId, r.id),
      device(`${r.id}-occ`, "occupancySensor", r.zoneId, r.id)
    )
  const lounge: [DeviceKind, number][] = [
    ["light", 12],
    ["hvac", 4],
    ["outlet", 12],
    ["envSensor", 4],
  ]
  for (const [kind, n] of lounge)
    for (let i = 1; i <= n; i += 1)
      devices.push(
        device(`lounge-${kind}-${i}`, kind, i <= n / 2 ? "z-east" : "z-west")
      )
  return {
    generation: "g1",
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

/** core 전이로 명령 기록을 만든다 */
function command(
  id: string,
  target: Target,
  events: readonly CommandEvent[],
  at = T0
): CommandRecord {
  let rec = sendCommand({
    commandId: id,
    deviceId: "room-a-light-1",
    target,
    generation: "g1",
    at,
  })
  for (const e of events) rec = stepCommand(rec, e)
  return rec
}
const accepted = (seq: number, at = T0 + 100): CommandEvent => ({
  type: "accepted",
  at,
  generation: "g1",
  seq,
})
const response = (seq: number, ok = true, at = T0 + 200): CommandEvent => ({
  type: "response",
  at,
  generation: "g1",
  seq,
  ok,
})
const report = (appliedSeq: number, at = T0 + 300): CommandEvent => ({
  type: "report",
  at,
  generation: "g1",
  appliedSeq,
})

test("W2-1 기기 표시는 보고한 상태에서만 — 켜짐 · 꺼짐 · 보고 없음 · 센서는 값 첫 마디", () => {
  const on = device("x", "light", "z-east", "room-a", {
    kind: "light",
    power: "on",
  })
  expect(reportedOf(on)).toMatchObject({
    power: "on",
    short: "켜짐",
    lastReport: "14:03:12",
  })
  expect(reportedOf(device("x", "light", "z-east"))).toMatchObject({
    power: "off",
    short: "꺼짐",
  })
  expect(reportedOf(device("x", "light", "z-east", undefined, null))).toEqual({
    power: "none",
    short: "보고 없음",
    values: null,
    lastReport: null,
    dot: "dash",
  })
  expect(reportedOf(device("x", "envSensor", "z-east")).short).toBe("23.4℃")
  expect(reportedOf(device("x", "envSensor", "z-east")).power).toBe("none")
})

test("W2-1 명령 진행은 기기 표시를 바꾸지 않는다 — 응답 성공이어도 보고가 꺼짐이면 표시는 꺼짐", () => {
  const off = reportedOf(device("x", "light", "z-east"))
  const rec = command("c1", { power: "on" }, [accepted(1), response(1)])
  const v = commandView(rec, off)
  expect(v.status).toBe("responded")
  expect(off.short).toBe("꺼짐")
  expect(v.note).toEqual({ kind: "responded" })
})

test("W2-2 명령 상태 일곱은 글이 모두 다르고 「응답 성공」은 「반영 확인」(켜짐과 같은 success)과 다른 tone", () => {
  const statuses = [
    "sent",
    "accepted",
    "responded",
    "applied",
    "failed",
    "timedOut",
    "unknown",
  ] as const
  const texts = statuses.map((s) =>
    commandView(
      { ...command("c", { power: "on" }, []), status: s },
      undefined
    ).text.replace(/ \d{2}:\d{2}:\d{2}$/, "")
  )
  expect(new Set(texts).size).toBe(7)
  expect(commandTone("responded")).toBe("info")
  expect(commandTone("applied")).toBe("success")
  expect(commandTone("responded")).not.toBe(powerTone("on"))
  expect(commandTone("failed")).toBe("danger")
  expect(commandTone("timedOut")).toBe("warning")
  expect(commandTone("unknown")).toBe("neutral")
  // 보냄 · 접수됨 · 응답 성공은 처리 중(도는 표시)
  expect(
    statuses.filter(
      (s) =>
        commandView(
          { ...command("c", { power: "on" }, []), status: s },
          undefined
        ).busy
    )
  ).toEqual(["sent", "accepted", "responded"])
})

test("W2-2 진행 글 = 목표 + 상태 + 이 화면 시계(한국 시간 hh:mm:ss)", () => {
  const rec = command("c1", { power: "on" }, [
    accepted(1),
    response(1),
    report(1, T0 + 3000),
  ])
  expect(commandView(rec, undefined).text).toBe("켜기 — 반영 확인 14:03:15")
  expect(msClock(Date.parse("2026-12-18T23:59:59+09:00"))).toBe("23:59:59")
  expect(actionText({ setpoint: 21 })).toBe("21도로")
  expect(actionText({ power: "off" })).toBe("끄기")
})

test("W2-6 설정 온도 — 16 · 30 정수만 · 15 · 31 · 소수 · 글은 막음", () => {
  const p = (s: string) => parseSetpoint(s, SETPOINT_MIN, SETPOINT_MAX)
  expect(p("16")).toBe(16)
  expect(p(" 30 ")).toBe(30)
  expect(p("15")).toBeUndefined()
  expect(p("31")).toBeUndefined()
  expect(p("21.5")).toBeUndefined()
  expect(p("2e1")).toBeUndefined()
  expect(p("")).toBeUndefined()
  expect(p("스물")).toBeUndefined()
})

test("W2-7 도면 배치 — 기기 60대 모두 자리 · 한 칸에 하나 · 방은 서쪽 먼저 · 같은 입력 같은 배치", () => {
  const data = seedLike()
  const plan = planLayout(data)
  expect(plan.order).toHaveLength(60)
  expect(new Set(plan.order).size).toBe(60)
  expect(plan.spots.size).toBe(60)
  expect(plan.rooms.map((r) => r.id)).toEqual([
    "room-c",
    "room-d",
    "room-a",
    "room-b",
  ])
  expect(plan.lounge.deviceIds).toHaveLength(32)
  // 어느 두 표시도 칸 하나(SLOT) 안에서 겹치지 않음 — 가운데 사이가 칸 크기 이상
  const pts = [...plan.spots.values()]
  for (let i = 0; i < pts.length; i += 1)
    for (let j = i + 1; j < pts.length; j += 1) {
      const a = pts[i]!
      const b = pts[j]!
      expect(
        Math.abs(a.x - b.x) >= SLOT.width - 1e-9 ||
          Math.abs(a.y - b.y) >= SLOT.height - 1e-9
      ).toBe(true)
    }
  // 모든 점이 도면 안
  for (const p of pts) {
    expect(p.x).toBeGreaterThan(0)
    expect(p.x).toBeLessThan(plan.width)
    expect(p.y).toBeGreaterThan(0)
    expect(p.y).toBeLessThan(plan.height)
  }
  // 라운지 서쪽 기기는 왼쪽 반 · 동쪽은 오른쪽 반
  for (const id of plan.lounge.deviceIds) {
    const d = data.devices.get(id)!
    const x = plan.spots.get(id)!.x
    expect(
      d.zoneId === "z-west" ? x < plan.width / 2 : x > plan.width / 2
    ).toBe(true)
  }
  expect(planLayout(seedLike())).toEqual(plan)
  expect(floorName(data)).toBe("3층")
  expect(floorName({ ...data, floor: null })).toBe("층")
})

test("W2-7 표 보기 — 도면과 같은 기기 · 같은 차례 · 같은 보고 상태", () => {
  const data = seedLike()
  const plan = planLayout(data)
  const rows = controlRows(data, plan)
  expect(rows.map((r) => r.id)).toEqual(plan.order)
  for (const r of rows)
    expect(r.reported).toEqual(reportedOf(data.devices.get(r.id)!))
  expect(rows.find((r) => r.id === "lounge-light-7")?.name).toBe(
    "라운지 조명 7"
  )
})

test("W2-18 시간 초과 뒤 늦은 응답 — 상태는 시간 초과 그대로 · 「늦은 응답 받음」 표시", () => {
  const rec = command("c1", { power: "on" }, [
    accepted(1),
    { type: "tick", at: T0 + 100 + 5000 },
    response(1, true, T0 + 8100),
  ])
  const v = commandView(rec, reportedOf(device("x", "light", "z-east")))
  expect(v.status).toBe("timedOut")
  expect(v.lateResponse).toBe(true)
  expect(v.canRetry).toBe(true)
})

test("W2-19 시간 초과인데 기기는 켜짐 — 경고 글에 지금 보고한 상태", () => {
  const rec = command("c1", { power: "on" }, [
    accepted(1),
    { type: "tick", at: T0 + 5100 },
  ])
  const on = reportedOf(
    device("x", "light", "z-east", undefined, { kind: "light", power: "on" })
  )
  expect(commandView(rec, on).note).toEqual({
    kind: "timedOut",
    reported: "켜짐",
  })
})

test("W2-21 뒤 명령이 결과를 덮음 — 반영 확인을 낸 보고의 순번이 내 순번보다 크면 성공 + 경고", () => {
  const first = command("a", { power: "on" }, [accepted(1), report(2)])
  const second = command("b", { power: "off" }, [accepted(2), report(2)])
  expect(commandView(first, undefined).note).toEqual({ kind: "superseded" })
  expect(commandView(second, undefined).note).toBeUndefined()
})

test("W2-24 · W2-25 실패 까닭 — 브로커 발행 거절(PUBACK 135)과 FORBIDDEN은 권한 · 기기 실패 · 없는 기기 · 목표 값 · 세대", () => {
  expect(failureOf("publish-135")).toBe("forbidden")
  expect(failureOf("FORBIDDEN")).toBe("forbidden")
  expect(failureOf("UNKNOWN_DEVICE")).toBe("unknownDevice")
  expect(failureOf("INVALID_TARGET")).toBe("invalidTarget")
  expect(failureOf("GENERATION_MISMATCH")).toBe("generation")
  expect(failureOf("fault")).toBe("device")
  expect(failureOf("unsupported")).toBe("device")
  expect(failureOf("device")).toBe("device")
  expect(failureOf("INTERNAL")).toBe("server")
  expect(failureOf(undefined)).toBe("server")
  const rejected = command("c", { power: "on" }, [
    { type: "rejected", at: T0 + 10, reason: "publish-135" },
  ])
  expect(commandView(rejected, undefined).note).toEqual({
    kind: "failed",
    failure: "forbidden",
  })
  const deviceFail = command("c", { power: "on" }, [
    accepted(1),
    { ...response(1, false), reason: "fault" } as CommandEvent,
  ])
  expect(commandView(deviceFail, undefined).note).toEqual({
    kind: "failed",
    failure: "device",
  })
})

test("W2-35 로컬 명령은 「로컬 시뮬레이션」 · 다시 시도 없음", () => {
  const rec = command("l1", { power: "on" }, [])
  const v = commandView({ ...rec, status: "applied" }, undefined, true)
  expect(v.note).toEqual({ kind: "local" })
  expect(v.canRetry).toBe(false)
})

test("W2-38 최근 명령 기록 — 그 기기만 · 새것부터 다섯", () => {
  const server = new Map<string, CommandRecord>()
  for (let i = 0; i < 7; i += 1)
    server.set(`c${i}`, command(`c${i}`, { power: "on" }, [], T0 + i))
  server.set("other", {
    ...command("other", { power: "on" }, [], T0 + 100),
    deviceId: "room-b-light-1",
  })
  const local = new Map<string, CommandRecord>([
    ["l1", command("l1", { power: "off" }, [], T0 + 50)],
  ])
  const h = deviceCommands("room-a-light-1", server, local)
  expect(HISTORY).toBe(5)
  expect(h.map((x) => x.rec.commandId)).toEqual(["l1", "c6", "c5", "c4", "c3"])
  expect(h[0]!.local).toBe(true)
})

test("W2-7 상태 점 모양 — 켜짐 채운 점 · 꺼짐 빈 점 · 보고 없음 줄표 · 보고가 있는 센서는 채운 점(색만으로 말하지 않음)", () => {
  expect(POWER_DOT).toEqual({ on: "filled", off: "hollow", none: "dash" })
  const on = device("x", "light", "z-east", "room-a", {
    kind: "light",
    power: "on",
  })
  expect(reportedOf(on).dot).toBe("filled")
  expect(reportedOf(device("x", "light", "z-east")).dot).toBe("hollow")
  expect(reportedOf(device("x", "light", "z-east", undefined, null)).dot).toBe(
    "dash"
  )
  expect(reportedOf(device("x", "envSensor", "z-east")).dot).toBe("filled")
  expect(
    reportedOf(device("x", "envSensor", "z-east", undefined, null)).dot
  ).toBe("dash")
})

/** 시드 꼴 데이터의 기기 하나를 바꿈 — 값 · 마지막 보고 시각 · 보고 없음 */
function withDevice(
  data: OfficeData,
  id: string,
  patch: { values?: DeviceValues; lastReportMs?: number; none?: true }
): OfficeData {
  const d = data.devices.get(id)!
  const next: DeviceEntry = patch.none
    ? { ...d, state: null }
    : {
        ...d,
        state: {
          ...d.state!,
          ...(patch.values === undefined ? {} : { values: patch.values }),
          ...(patch.lastReportMs === undefined
            ? {}
            : { lastReportAt: iso(patch.lastReportMs) }),
        },
      }
  return { ...data, devices: new Map([...data.devices, [id, next]]) }
}

test("W2-46 레이어 「상태」 — 기준 넘음 warning > 끊김 · 보고 없음 neutral > 정상 칠 없음 · 라운지 한 구역 · 같은 입력 같은 결과", () => {
  let data = seedLike()
  const over = { ...VALUES.envSensor, pm25: THRESHOLDS.pm25.max! + 30 }
  const hot = {
    ...VALUES.envSensor,
    temperature: THRESHOLDS.temperature.max! + 3,
  }
  const stale = T0 - DEVICE_STALE_MS - 1_000
  // 회의실 A — 기준 넘음 하나 + 끊김 하나 → 가장 나쁜 것(기준 넘음)
  data = withDevice(data, "room-a-env", { values: over })
  data = withDevice(data, "room-a-occ", { lastReportMs: stale })
  // 회의실 B — 끊김 둘 · 회의실 C — 보고 없음 하나(끊김과 같은 neutral) · 회의실 D — 정상
  data = withDevice(data, "room-b-occ", { lastReportMs: stale })
  data = withDevice(data, "room-b-light-1", { lastReportMs: stale })
  data = withDevice(data, "room-c-light-2", { none: true })
  // 라운지 — 환경 센서 하나 온도 넘음
  data = withDevice(data, "lounge-envSensor-1", { values: hot })
  const plan = planLayout(data)
  const paints = roomPaints(data, plan, "status")
  expect(paints.get("room-a")).toEqual({
    tone: "warning",
    text: "기준 초과 1",
    kind: "over",
  })
  expect(paints.get("room-b")).toEqual({
    tone: "neutral",
    text: "끊김 2",
    kind: "stale",
  })
  expect(paints.get("room-c")).toEqual({
    tone: "neutral",
    text: "끊김 1",
    kind: "stale",
  })
  expect(paints.get("room-d")).toEqual({
    tone: undefined,
    text: "정상",
    kind: "normal",
  })
  expect(paints.get(plan.lounge.id)).toMatchObject({
    tone: "warning",
    text: "기준 초과 1",
  })
  // 같은 입력 같은 결과
  expect(roomPaints(data, planLayout(data), "status")).toEqual(paints)
})

test("W2-47 레이어 「재실」 — 있음 info · 없음 success · 알 수 없음 neutral + 마지막 정상 보고 · 라운지 칠 없음 「재실 센서 없음」", () => {
  const base = seedLike()
  const occ = (
    id: string,
    occupancy: RoomEntry["occupancy"]
  ): [string, RoomEntry] => [id, { ...base.rooms.get(id)!, occupancy }]
  const data: OfficeData = {
    ...base,
    rooms: new Map([
      occ("room-a", { view: "present", count: 2, lastOkAt: iso(T0) }),
      occ("room-b", { view: "absent", count: 0, lastOkAt: iso(T0) }),
      occ("room-c", { view: "unknown", count: null, lastOkAt: iso(T0) }),
      occ("room-d", { view: "unknown", count: null, lastOkAt: null }),
    ]),
  }
  const plan = planLayout(data)
  const paints = roomPaints(data, plan, "occupancy")
  expect(paints.get("room-a")).toEqual({
    tone: occupancyTone("present"),
    text: "재실 있음",
    kind: "present",
  })
  expect(paints.get("room-a")?.tone).toBe("info")
  expect(paints.get("room-b")).toEqual({
    tone: "success",
    text: "재실 없음",
    kind: "absent",
  })
  expect(paints.get("room-c")).toEqual({
    tone: "neutral",
    text: "알 수 없음 · 마지막 정상 보고 14:03:12",
    kind: "unknown",
  })
  expect(paints.get("room-d")?.text).toBe("알 수 없음 · 마지막 정상 보고 없음")
  // 「알 수 없음」을 「재실 없음」처럼 그리지 않음
  expect(paints.get("room-c")?.tone).not.toBe(paints.get("room-b")?.tone)
  expect(paints.get(plan.lounge.id)).toEqual({
    tone: undefined,
    text: "재실 센서 없음",
    kind: "noSensor",
  })
})

test("W2-54 방 단위 대상 — 조명 · 냉난방 · 콘센트만(센서 뺌) · 도면 차례 · 범위에 보이는 기기만 · 라운지는 한 구역", () => {
  const data = seedLike()
  const plan = planLayout(data)
  const roomA = plan.rooms.find((r) => r.id === "room-a")!
  expect(roomTargets(roomA, data)).toEqual([
    "room-a-light-1",
    "room-a-light-2",
    "room-a-hvac",
    "room-a-outlet-1",
    "room-a-outlet-2",
  ])
  const lounge = roomTargets(plan.lounge, data)
  expect(lounge).toHaveLength(28)
  expect(lounge.some((id) => id.includes("envSensor"))).toBe(false)
  expect(lounge).toEqual(
    plan.lounge.deviceIds.filter((id) => !id.includes("envSensor"))
  )
  // 내 범위에 없는 기기(전체 상태에 없음)는 대상이 아님
  const devices = new Map(data.devices)
  devices.delete("room-a-hvac")
  expect(roomTargets(roomA, { ...data, devices })).not.toContain("room-a-hvac")
})

test("W2-55 방 단위 요약 — 반영 확인 · 실패(서버 거절 · 보내기 거절 포함) · 시간 초과 · 알 수 없음 · 끝나지 않은 것", () => {
  expect(
    roomSummary(["applied", "applied", "failed", "refused", "timedOut"])
  ).toEqual({ applied: 2, failed: 2, timedOut: 1, unknown: 0, pending: 0 })
  expect(roomSummary(["sent", "accepted", "responded", "unknown"])).toEqual({
    applied: 0,
    failed: 0,
    timedOut: 0,
    unknown: 1,
    pending: 3,
  })
})
