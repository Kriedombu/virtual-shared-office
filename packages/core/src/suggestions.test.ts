// 판정 표 19 SG-4 - SG-7 — 승인형 제안의 꼴 · 상태 전이 · 권한 · 제안이 바꾸는 것(core 단위)
import { describe, expect, test } from "vitest"
import {
  SUGGESTION_EVENT_KINDS,
  SUGGESTION_STATUSES,
  applySuggestion,
  canDecideSuggestion,
  canViewSuggestions,
  suggestionCurrent,
  suggestionFinished,
  suggestionStale,
  withEvent,
  type AutomationRule,
  type Principal,
  type Suggestion,
} from "./index.ts"

const ROOMS = new Set(["room-a", "room-b", "room-c", "room-d"])

const empty: AutomationRule = {
  id: "rule-empty",
  name: "재실 0명 10분 — 전원 차단",
  condition: { kind: "emptyFor", minutes: 10 },
  roomIds: ["room-a", "room-b", "room-c", "room-d"],
  kinds: ["light", "hvac"],
  enabled: true,
  revision: 1,
}
const opening: AutomationRule = {
  id: "rule-opening",
  name: "영업 시작 — 조명 · 냉난방 켜기",
  condition: { kind: "openingTime", time: "09:00" },
  roomIds: ["room-a", "room-b", "room-c", "room-d"],
  kinds: ["light", "hvac"],
  enabled: true,
  revision: 2,
}

const proposed: Suggestion = {
  id: "sug-1",
  title: "재실 0명 시간을 10분에서 5분으로 줄이기",
  periodDays: 7,
  evidence: [{ label: "빈 채 켜져 있던 시간", value: 312, unit: "분" }],
  ruleId: "rule-empty",
  ruleRevision: 1,
  change: { field: "condition.minutes", before: 10, after: 5 },
  status: "proposed",
  history: [{ kind: "proposed", at: 1_000, by: null }],
}

const admin: Principal = { role: "admin", userId: "u-admin" }
const operator: Principal = {
  role: "operator",
  userId: "u-op",
  zoneIds: ["z-east"],
}
const user: Principal = { role: "user", userId: "u-user" }
const kiosk: Principal = {
  role: "kiosk",
  terminalId: "kiosk-room-a",
  kind: "door",
  roomId: "room-a",
  roomIds: ["room-a"],
  abilities: { reserve: true, checkIn: true, end: true, sensors: true },
} as unknown as Principal

describe("SG-4 제안 한 개의 꼴", () => {
  test("SG-4 상태 셋 · 이력의 때 넷 — 「승인됨」은 이력의 한 때(사람이 정할 것 4번)", () => {
    expect(SUGGESTION_STATUSES).toEqual(["proposed", "applied", "rejected"])
    expect(SUGGESTION_EVENT_KINDS).toEqual([
      "proposed",
      "approved",
      "applied",
      "rejected",
    ])
  })

  test("SG-4 전후 비교의 「지금」 — 규칙의 그 칸 값 · 조건 꼴이 다르면 없음", () => {
    expect(suggestionCurrent(empty, "condition.minutes")).toBe(10)
    expect(suggestionCurrent(empty, "condition.time")).toBeUndefined()
    expect(suggestionCurrent(opening, "condition.time")).toBe("09:00")
    expect(suggestionCurrent(empty, "kinds")).toEqual(["light", "hvac"])
    expect(suggestionCurrent(empty, "roomIds")).toHaveLength(4)
  })
})

describe("SG-5 상태 전이", () => {
  test("SG-5 제안됨만 끝나지 않음 — 적용됨 · 거절됨은 끝(되살리지 않음)", () => {
    expect(suggestionFinished(proposed)).toBe(false)
    expect(suggestionFinished({ status: "applied" })).toBe(true)
    expect(suggestionFinished({ status: "rejected" })).toBe(true)
  })

  test("SG-5 이력은 더하기만 — 승인 · 적용 두 때를 한 번에", () => {
    const by = { userId: "u-admin", name: "관리자" }
    const next = withEvent(
      proposed,
      "applied",
      { kind: "approved", at: 2_000, by },
      { kind: "applied", at: 2_000, by }
    )
    expect(next.status).toBe("applied")
    expect(next.history.map((e) => e.kind)).toEqual([
      "proposed",
      "approved",
      "applied",
    ])
    // 옛 값은 그대로(불변)
    expect(proposed.history).toHaveLength(1)
    expect(suggestionFinished(next)).toBe(true)
  })

  test("SG-16 낡은 제안 — 제안을 만든 때의 수정 순번이 지금과 다르면", () => {
    expect(suggestionStale(proposed, empty)).toBe(false)
    expect(suggestionStale(proposed, { revision: 2 })).toBe(true)
  })
})

describe("SG-6 권한", () => {
  test("SG-6 보기 = 관리자 · 운영자 · 승인 · 거절 = 관리자만 · 일반 사용자 · 단말은 보기도 거절", () => {
    expect(canViewSuggestions(admin)).toBe(true)
    expect(canViewSuggestions(operator)).toBe(true)
    expect(canViewSuggestions(user)).toBe(false)
    expect(canViewSuggestions(kiosk)).toBe(false)
    expect(canDecideSuggestion(admin)).toBe(true)
    expect(canDecideSuggestion(operator)).toBe(false)
    expect(canDecideSuggestion(user)).toBe(false)
    expect(canDecideSuggestion(kiosk)).toBe(false)
  })
})

describe("SG-7 제안이 바꾸는 것 — 규칙 꼴 안의 값만", () => {
  test("SG-7 재실 0명 분 · 영업 시작 시각 · 기기 종류 · 대상 방", () => {
    expect(applySuggestion(empty, proposed.change, ROOMS)).toEqual({
      ok: true,
      input: {
        name: empty.name,
        condition: { kind: "emptyFor", minutes: 5 },
        roomIds: empty.roomIds,
        kinds: ["light", "hvac"],
      },
    })
    const t = applySuggestion(
      opening,
      { field: "condition.time", before: "09:00", after: "08:30" },
      ROOMS
    )
    expect(t.ok && t.input.condition).toEqual({
      kind: "openingTime",
      time: "08:30",
    })
    const k = applySuggestion(
      empty,
      {
        field: "kinds",
        before: ["light", "hvac"],
        after: ["outlet", "light", "hvac"],
      },
      ROOMS
    )
    // 기기 종류는 정한 차례로(조명 · 냉난방 · 콘센트)
    expect(k.ok && k.input.kinds).toEqual(["light", "hvac", "outlet"])
    const r = applySuggestion(
      empty,
      { field: "roomIds", before: empty.roomIds, after: ["room-c"] },
      ROOMS
    )
    expect(r.ok && r.input.roomIds).toEqual(["room-c"])
  })

  test("SG-7 꼴 검사를 지나지 못하면 적용하지 않음 — 범위 밖 분 · 없는 방 · 조건 꼴이 다른 칸", () => {
    expect(
      applySuggestion(
        empty,
        { field: "condition.minutes", before: 10, after: 0 },
        ROOMS
      )
    ).toEqual({
      ok: false,
      errors: [{ field: "condition.minutes", reason: "badMinutes" }],
    })
    expect(
      applySuggestion(
        empty,
        { field: "roomIds", before: empty.roomIds, after: ["room-x"] },
        ROOMS
      )
    ).toEqual({
      ok: false,
      errors: [{ field: "roomIds", reason: "unknownRoom" }],
    })
    expect(
      applySuggestion(
        empty,
        { field: "condition.time", before: "09:00", after: "08:30" },
        ROOMS
      )
    ).toEqual({
      ok: false,
      errors: [{ field: "condition", reason: "badKind" }],
    })
  })
})
