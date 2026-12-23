// 판정 표 18 AR-28 · AR-29 · AR-35 · AR-40 점검 10(자동화 규칙 칸 글)
// 판정 표 10 AD-12 · AD-18(한국 시간) · AD-20(장애 기록) · AD-32(권한 표 = core 규칙) · AD-43 · AD-53 점검 10(코드 남은 시간)
import type { DeviceEntry, OfficeData } from "@vso/realtime/browser"
import { checkRuleInput } from "@vso/core"
import { expect, test } from "vitest"
import {
  CODE_TTL_MS,
  codeDue,
  codeNow,
  controlActorText,
  controlCauseText,
  controlDeviceName,
  controlReasonText,
  controlTargetText,
  deviceCounts,
  filterControl,
  faultRows,
  permissionRows,
  ruleActionText,
  ruleConditionText,
  ruleFieldMessages,
  ruleRunText,
  ruleTargetText,
  seoulHm,
  seoulHms,
  serverNow,
  suggestionCompare,
  suggestionDone,
  suggestionRan,
  suggestionValueText,
  usageMinutesText,
  usageRatio,
  usageTotals,
  zoneSummary,
  zonesOf,
} from "./model.ts"
import type {
  AutomationRule,
  ControlEntry,
  FaultBoard,
  RoomUsage,
  RoomUsageReport,
  Suggestion,
} from "./types.ts"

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

test("AD-20 장애 기록 — 켜 두고 아직 걸리지 않은 것이 위 · 걸린 기록은 새것이 위 · 한 장애의 단계는 한 줄(처음 걸린 때) · 시나리오 이름은 화면 글 표", () => {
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
    [undefined, "demo-2", "10초 끊겼다 돌아옴", "지정 시나리오"],
    ["14:00:02", "demo-4", "무작위(시드 7)", "무작위"],
    ["14:00:01", "demo-1", "10초 끊겼다 돌아옴", "지정 시나리오"],
  ])
})

test("AD-20 · D-065 장애 이름은 messages 표의 글 — 서버 글의 괄호 근거 설명을 싣지 않음 · 모르는 이름만 서버 글", () => {
  const log = (name: string) => ({
    at: "2026-12-18T14:00:01+09:00",
    deviceId: `d-${name}`,
    step: { kind: "sensorSilence", ms: 1 },
    source: { kind: "scenario", name },
    condition: "c",
  })
  const board = {
    scenarios: [
      {
        name: "long-sensor-silence",
        label: "15분 보고 멈춤(재실 0명 끄기 10분보다 김)",
      },
      {
        name: "late-zero",
        label: "0명 보고를 35초 늦춰 보냄(늦은 보고 한도 30초 넘음)",
      },
      {
        name: "late-old-report",
        label: "지금 보고를 5초 뒤 다시 보냄(옛 보고의 늦은 도착)",
      },
      { name: "new-one", label: "서버만 아는 시나리오" },
    ],
    active: [],
    log: ["long-sensor-silence", "late-zero", "late-old-report", "new-one"].map(
      log
    ),
  } as unknown as FaultBoard
  const names = faultRows(board).map((r) => r.scenario)
  expect(names).toEqual(
    expect.arrayContaining([
      "센서 15분 침묵",
      "0명 보고를 35초 늦춰 보냄",
      "옛 보고가 5초 뒤 다시 옴",
      "서버만 아는 시나리오",
    ])
  )
  for (const n of names) expect(n).not.toMatch(/보다 김|한도|늦은 도착/)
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

// ── 자동화 규칙(판정 표 18) ─────────────────────────────────────

const roomsOffice: OfficeData = {
  ...office([]),
  rooms: new Map(
    (
      [
        ["room-a", "회의실 A"],
        ["room-b", "회의실 B"],
        ["room-c", "회의실 C"],
        ["room-d", "회의실 D"],
      ] as const
    ).map(([id, name]) => [id, { id, name } as never])
  ),
}

test("AR-29 조건 · 동작 · 대상 칸 — 기기 종류는 정한 차례 · 방은 서버 방 차례 · 방 넷 모두", () => {
  expect(
    ruleConditionText({ condition: { kind: "openingTime", time: "09:00" } })
  ).toBe("영업 시작 매일 09:00")
  expect(
    ruleConditionText({ condition: { kind: "emptyFor", minutes: 10 } })
  ).toBe("재실 0명 10분")
  expect(ruleActionText({ kinds: ["hvac", "light"], power: "on" })).toBe(
    "조명 · 냉난방 켜기"
  )
  expect(ruleActionText({ kinds: ["outlet"], power: "off" })).toBe(
    "콘센트 끄기"
  )
  expect(
    ruleTargetText(
      { roomIds: ["room-d", "room-b", "room-a", "room-c"] },
      roomsOffice
    )
  ).toBe("회의실 A · 회의실 B · 회의실 C · 회의실 D")
  // 방 이름을 아직 모르면(다시 맞추는 중) 내부 ID 대신 앱 문구
  expect(ruleTargetText({ roomIds: ["room-x"] }, undefined)).toBe("회의실")
})

test("AR-28 마지막 실행은 서버 실행 기록에서만 — 없으면 「아직 돌지 않았습니다」 · 바꾼 방 수 · 바꾼 것이 없으면 그렇게", () => {
  expect(ruleRunText(null, "on")).toBe("아직 돌지 않았습니다")
  const run = {
    at: "2026-12-21T09:00:00+09:00",
    ruleRevision: 1,
    rooms: [
      {
        roomId: "room-a",
        note: "",
        kept: [],
        commands: [{ deviceId: "a-light", commandId: "c1", power: "on" }],
      },
      { roomId: "room-b", note: "", kept: ["b-light"], commands: [] },
    ],
  } as const
  const text = ruleRunText(
    {
      ...run,
      rooms: run.rooms.map((r) => ({
        ...r,
        kept: [...r.kept],
        commands: [...r.commands],
      })),
    },
    "on"
  )
  expect(text).toContain("12월 21일")
  expect(text).toContain("9:00")
  expect(text).toContain("방 1곳 켬")
  expect(
    ruleRunText({ at: run.at, ruleRevision: 1, rooms: [] }, "off")
  ).toContain("바꾼 기기 없음")
})

test("AR-40 점검 10 마지막 실행 시각은 한국 시간 — UTC로 적힌 기록도 서울 시각으로", () => {
  const text = ruleRunText(
    { at: "2026-12-21T00:00:00Z", ruleRevision: 1, rooms: [] },
    "on"
  )
  expect(text).toContain("12월 21일")
  expect(text).toContain("9:00")
})

test("AR-35 화면 검사는 core 한 곳 — 0분 · 빈 이름 · 대상 방 없음이 칸 오류 문장으로", () => {
  const v = checkRuleInput(
    {
      name: " ",
      condition: { kind: "emptyFor", minutes: 0 },
      roomIds: [],
      kinds: ["light"],
    },
    new Set(["room-a"])
  )
  expect(v.ok).toBe(false)
  const errors = v.ok ? {} : ruleFieldMessages(v.errors)
  expect(errors["condition.minutes"]).toContain(
    "재실 0명 시간은 1분 이상이어야 합니다"
  )
  expect(errors.name).toContain("규칙 이름이 비었습니다")
  expect(errors.roomIds).toContain("대상 방이 없습니다")
  expect(errors.kinds).toBeUndefined()
})

// ── 승인형 제안(판정 표 19 SG-17 · SG-20) ──

const EMPTY_RULE: AutomationRule = {
  id: "rule-empty",
  name: "재실 0명 10분 — 전원 차단",
  condition: { kind: "emptyFor", minutes: 10 },
  power: "off",
  roomIds: ["room-a", "room-b", "room-c", "room-d"],
  kinds: ["light", "hvac"],
  enabled: true,
  revision: 1,
  lastRun: null,
}
const PROPOSED: Suggestion = {
  id: "sg-empty-minutes",
  title: "빈 방 제안",
  periodDays: 7,
  evidence: [{ label: "켜진 시간", value: 46, unit: "분" }],
  ruleId: "rule-empty",
  ruleRevision: 1,
  change: { field: "condition.minutes", before: 10, after: 5 },
  status: "proposed",
  stale: false,
  history: [{ kind: "proposed", at: "2026-12-22T08:20:00+09:00", by: null }],
}
const ADMIN = { userId: "demo-admin", name: "관리자" }
const APPLIED: Suggestion = {
  ...PROPOSED,
  status: "applied",
  history: [
    ...PROPOSED.history,
    { kind: "approved", at: "2026-12-22T08:21:00+09:00", by: ADMIN },
    { kind: "applied", at: "2026-12-22T08:21:00+09:00", by: ADMIN },
  ],
}

test("SG-20 칸 값의 글 — 분 · 시각 · 기기 종류(정한 차례) · 방(서버 방 차례)", () => {
  expect(suggestionValueText("condition.minutes", 5, roomsOffice)).toBe("5분")
  expect(suggestionValueText("condition.time", "08:30", roomsOffice)).toBe(
    "08:30"
  )
  expect(
    suggestionValueText("kinds", ["outlet", "light", "hvac"], roomsOffice)
  ).toBe("조명 · 냉난방 · 콘센트")
  expect(
    suggestionValueText("roomIds", ["room-c", "room-a"], roomsOffice)
  ).toBe("회의실 A · 회의실 C")
})

test("SG-20 전후 비교 — 제안됨은 「지금」(규칙 목록 응답의 지금 값) ↔ 「제안」 · 적용됨은 「적용 전」 ↔ 「적용 뒤」 · 거절됨은 「제안 때」 ↔ 「제안」", () => {
  const now = suggestionCompare(PROPOSED, EMPTY_RULE, roomsOffice)
  expect([now.leftLabel, now.rightLabel]).toEqual(["지금", "제안"])
  expect(now.items[1]).toMatchObject({
    label: "재실 0명 시간",
    left: "10분",
    right: "5분",
    state: "different",
  })
  // 사람이 규칙을 15분으로 고친 뒤(낡은 제안) — 「지금」은 제안의 「전」이 아니라 규칙의 지금 값
  const fixed = suggestionCompare(
    { ...PROPOSED, stale: true },
    {
      ...EMPTY_RULE,
      condition: { kind: "emptyFor", minutes: 15 },
      revision: 2,
    },
    roomsOffice
  )
  expect(fixed.items[1]).toMatchObject({ left: "15분", right: "5분" })
  const after = suggestionCompare(
    APPLIED,
    { ...EMPTY_RULE, condition: { kind: "emptyFor", minutes: 5 }, revision: 2 },
    roomsOffice
  )
  expect([after.leftLabel, after.rightLabel]).toEqual(["적용 전", "적용 뒤"])
  expect(after.items[1]).toMatchObject({ left: "10분", right: "5분" })
  // 거절한 제안은 적용한 적이 없다 — 「적용 전 · 뒤」가 아니라 제안할 때의 값과 제안 값
  const rejected = suggestionCompare(
    {
      ...PROPOSED,
      status: "rejected",
      history: [
        ...PROPOSED.history,
        { kind: "rejected", at: "2026-12-22T08:21:00+09:00", by: ADMIN },
      ],
    },
    EMPTY_RULE,
    roomsOffice
  )
  expect([rejected.leftLabel, rejected.rightLabel]).toEqual(["제안 때", "제안"])
  expect(rejected.items[1]).toMatchObject({ left: "10분", right: "5분" })
  // 규칙을 모르면(없어짐) 이름은 앱 문구 · 지금 값 없음
  expect(
    suggestionCompare(PROPOSED, undefined, roomsOffice).items
  ).toMatchObject([
    { left: "없어진 규칙" },
    { left: undefined, state: "onlyRight" },
  ])
})

test("SG-10 처리됨 줄 — 마지막 때의 결과 · 누가 · 한국 시간 / 제안됨은 없음", () => {
  expect(suggestionDone(PROPOSED)).toBeUndefined()
  expect(suggestionDone(APPLIED)).toMatchObject({
    result: "적용됨",
    who: "관리자",
    at: "2026-12-22T08:21:00+09:00",
  })
  expect(suggestionDone(APPLIED)?.when).toMatch(/12월 22일 오전 8:21/)
})

test("SG-17 「적용한 규칙으로 돌았습니다」는 서버 실행 기록의 수정 순번이 적용 뒤 값이고 적용 뒤에 돌았을 때만", () => {
  const rule = (ruleRevision: number, at: string): AutomationRule => ({
    ...EMPTY_RULE,
    revision: 2,
    lastRun: { at, ruleRevision, rooms: [] },
  })
  expect(
    suggestionRan(PROPOSED, rule(2, "2026-12-22T08:30:00+09:00"))
  ).toBeUndefined()
  expect(suggestionRan(APPLIED, { ...EMPTY_RULE, revision: 2 })).toBeUndefined()
  // 옛 수정 순번으로 돈 기록 · 적용 앞의 기록은 「돌았음」이 아님
  expect(
    suggestionRan(APPLIED, rule(1, "2026-12-22T08:30:00+09:00"))
  ).toBeUndefined()
  expect(
    suggestionRan(APPLIED, rule(2, "2026-12-22T08:00:00+09:00"))
  ).toBeUndefined()
  expect(suggestionRan(APPLIED, rule(2, "2026-12-22T08:30:00+09:00"))).toMatch(
    /12월 22일 오전 8:30/
  )
})

// ── 오늘 회의실 사용(A-7 · 판정 표 10 AD-71 · D-083) ─────────────────

const usageRoom = (
  over: Partial<RoomUsage> & { readonly roomId: string }
): RoomUsage => ({
  name: over.roomId,
  reservations: 0,
  reservedMinutes: 0,
  presentMinutes: 0,
  releasedCount: 0,
  ...over,
})

test("AD-71 합계는 방 넷의 합 · 예약 대비 재실은 예약 시간이 있을 때만(막대는 예약 시간까지 · 글은 100% 넘을 수 있음)", () => {
  const report: RoomUsageReport = {
    generation: "g",
    startedAt: "2026-12-17T09:00:00+09:00",
    date: "2026-12-17",
    since: "2026-12-17T09:00:00+09:00",
    until: "2026-12-17T11:00:00+09:00",
    rooms: [
      usageRoom({ roomId: "room-a", reservedMinutes: 10, releasedCount: 1 }),
      usageRoom({ roomId: "room-b", reservedMinutes: 60, presentMinutes: 45 }),
      usageRoom({ roomId: "room-c", releasedCount: 1 }),
      usageRoom({ roomId: "room-d", reservedMinutes: 20, presentMinutes: 30 }),
    ],
  }
  expect(usageTotals(report)).toEqual({
    reserved: 90,
    present: 75,
    released: 2,
  })
  expect(usageRatio(report.rooms[0]!)).toEqual({ value: 0, max: 10, pct: 0 })
  expect(usageRatio(report.rooms[1]!)).toEqual({ value: 45, max: 60, pct: 75 })
  expect(usageRatio(report.rooms[2]!)).toBeUndefined()
  expect(usageRatio(report.rooms[3]!)).toEqual({ value: 20, max: 20, pct: 150 })
  expect([0, 45, 60, 135].map(usageMinutesText)).toEqual([
    "0분",
    "45분",
    "1시간",
    "2시간 15분",
  ])
  expect(seoulHm("2026-12-17T02:05:09Z")).toBe("11:05")
})

// ── 제어 기록(A-8 · 판정 표 10 AD-73 · D-083) ────────────────────────

const entry = (over: Partial<ControlEntry> & { readonly id: string }) =>
  ({
    at: "2026-12-17T10:00:00+09:00",
    actor: {
      kind: "person",
      id: "demo-admin",
      name: "정하늘",
      role: "admin",
    },
    cause: null,
    deviceId: "room-a-light-1",
    deviceKind: "light",
    roomId: "room-a",
    target: { power: "on" },
    commandId: "c-1",
    seq: 1,
    result: "applied",
    reason: null,
    resultAt: "2026-12-17T10:00:01+09:00",
    ...over,
  }) as ControlEntry

test("AD-73 누가 · 이유 · 기기 · 목표 · 실패 이유 글 — 서버 코드는 그대로 싣지 않음", () => {
  const person = entry({ id: "1" })
  const auto = entry({
    id: "2",
    actor: {
      kind: "automation",
      id: "system-automation",
      name: null,
      role: null,
    },
    cause: {
      kind: "openingTime",
      reservationId: null,
      reservationTitle: null,
      ruleId: "rule-opening",
      ruleName: "영업 시작",
    },
    target: { power: "off" },
  })
  const kiosk = entry({
    id: "3",
    actor: { kind: "terminal", id: "kiosk-room-a", name: null, role: null },
    deviceId: "lounge-hvac-2",
    deviceKind: "hvac",
    roomId: null,
    target: { setpoint: 23 },
    result: "failed",
    reason: "fault",
  })
  expect([person, auto, kiosk].map(controlActorText)).toEqual([
    "정하늘 · 관리자",
    "자동화",
    "단말",
  ])
  expect(controlCauseText(person)).toBeUndefined()
  expect(controlCauseText(auto)).toBe("영업 시작 · 영업 시작")
  expect(
    controlCauseText(
      entry({
        id: "4",
        cause: {
          kind: "release",
          reservationId: "rsv-x",
          reservationTitle: null,
          ruleId: null,
          ruleName: null,
        },
      })
    )
  ).toBe("예약 자동 해제 · 이름 없음")
  expect([person, auto, kiosk].map(controlTargetText)).toEqual([
    "켜기",
    "끄기",
    "설정 온도 23°C",
  ])
  expect(controlDeviceName(person, roomsOffice)).toBe("회의실 A 조명 1")
  expect(controlDeviceName(kiosk, roomsOffice)).toBe("라운지 냉난방 2")
  expect(controlReasonText(person)).toBeUndefined()
  expect(controlReasonText(kiosk)).toBe("기기가 실패로 답했습니다")
  expect(controlReasonText(entry({ id: "5", reason: "FORBIDDEN" }))).toBe(
    "권한이 없어 서버가 받지 않았습니다"
  )
  expect(controlReasonText(entry({ id: "6", reason: "SOMETHING_NEW" }))).toBe(
    "기기가 실패로 답했습니다"
  )
})

test("AD-72 거르기 — 기간(서버 시각 어림 기준) · 누가 · 검색(기기 · 누가 · 이유) · 차례는 서버 그대로", () => {
  const now = Date.parse("2026-12-17T10:30:00+09:00")
  const rows = [
    entry({ id: "new", at: "2026-12-17T10:25:00+09:00" }),
    entry({
      id: "auto",
      at: "2026-12-17T10:00:00+09:00",
      actor: {
        kind: "automation",
        id: "system-automation",
        name: null,
        role: null,
      },
      cause: {
        kind: "start",
        reservationId: "rsv-seed-1",
        reservationTitle: "주간 회의",
        ruleId: null,
        ruleName: null,
      },
    }),
    entry({
      id: "old",
      at: "2026-12-17T08:00:00+09:00",
      deviceKind: "outlet",
      deviceId: "room-b-outlet-3",
      roomId: "room-b",
    }),
  ]
  const ids = (o: Partial<Parameters<typeof filterControl>[1]>) =>
    filterControl(rows, {
      period: "all",
      actor: undefined,
      query: "",
      now,
      data: roomsOffice,
      ...o,
    }).map((e) => e.id)
  expect(ids({})).toEqual(["new", "auto", "old"])
  expect(ids({ period: "tenMinutes" })).toEqual(["new"])
  expect(ids({ period: "hour" })).toEqual(["new", "auto"])
  expect(ids({ actor: "automation" })).toEqual(["auto"])
  expect(ids({ query: "주간 회의" })).toEqual(["auto"])
  expect(ids({ query: "콘센트" })).toEqual(["old"])
  expect(ids({ query: " 정하늘 " })).toEqual(["new", "old"])
})
