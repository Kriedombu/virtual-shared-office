// 자동화 규칙(판정 표 18 AR-3 - AR-6 · 플랜 3장 18번 515행 · D-059)
// - 규칙 = 조건 하나 → 목표 상태(켜기 · 끄기) → 대상 방 · 대상 기기 종류. 뒤집기 명령은 없다(241 · 530행)
// - 조건 꼴 둘: 「영업 시작 시간」(시각 HH:MM · Asia/Seoul · 매일) → 켜기 · 「재실 0명」(지속 분) → 끄기(짝은 515행 두 줄만 — 사람이 정할 것 3번)
// - 서버(apps/simulator)와 화면(apps/admin)이 같은 검사를 쓴다(AR-4) — 문장은 부르는 쪽이 정하고 여기는 칸 · 까닭 코드만 낸다
import type { Power } from "./domain.ts"
import type { Principal } from "./permission.ts"
import { seoulDate, seoulInstant } from "./reservation.ts"
import { EMPTY_OFF_AFTER_MS } from "./values.ts"

/** 규칙이 켜고 끄는 기기 종류 — 제어할 수 있는 것만(센서는 제어 대상 아님 — D-014) */
export const RULE_DEVICE_KINDS = ["light", "hvac", "outlet"] as const
export type RuleDeviceKind = (typeof RULE_DEVICE_KINDS)[number]

/** 조건의 꼴(계약 `RuleCondition`의 `kind` 차례) */
export const RULE_CONDITION_KINDS = ["openingTime", "emptyFor"] as const
export type RuleConditionKind = (typeof RULE_CONDITION_KINDS)[number]

export type RuleCondition =
  | { readonly kind: "openingTime"; readonly time: string }
  | { readonly kind: "emptyFor"; readonly minutes: number }

export type AutomationRule = {
  readonly id: string
  readonly name: string
  readonly condition: RuleCondition
  readonly roomIds: readonly string[]
  readonly kinds: readonly RuleDeviceKind[]
  readonly enabled: boolean
  /** 수정 순번 — 저장 · 켜고 끔마다 오른다. 저장에 실어 보낸 값이 다르면 거절(사람이 정할 것 5번) */
  readonly revision: number
}

/** 이름 길이(예약 제목 한도와 같게 — 사람이 정할 것 12번) */
export const RULE_NAME_MAX = 40
/** 재실 0명 지속 분의 범위(사람이 정할 것 12번) */
export const RULE_EMPTY_MINUTES_MIN = 1
export const RULE_EMPTY_MINUTES_MAX = 240

/** 조건이 정하는 목표 상태 — 영업 시작이면 켜기 · 재실 0명이면 끄기 */
export function rulePower(condition: RuleCondition): Power {
  return condition.kind === "openingTime" ? "on" : "off"
}

/** 칸 오류의 까닭 코드 — 화면 · 서버가 각자 문장으로 바꾼다 */
export type RuleFieldReason =
  | "required"
  | "tooLong"
  | "badKind"
  | "badTime"
  | "badMinutes"
  | "unknownRoom"
  | "badDeviceKind"

export type RuleFieldError = {
  /** 본문의 칸 이름 — `name` · `condition` · `condition.time` · `condition.minutes` · `roomIds` · `kinds` */
  readonly field: string
  readonly reason: RuleFieldReason
}

/** 규칙 입력(만들기 · 고치기 본문 — 켜짐 · 수정 순번은 따로) */
export type RuleInput = {
  readonly name: string
  readonly condition: RuleCondition
  readonly roomIds: readonly string[]
  readonly kinds: readonly RuleDeviceKind[]
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

/**
 * 규칙 입력 꼴 검사(AR-4) — 칸마다 첫 까닭 하나. 아무 값(본문 JSON)을 받아 맞으면 `input`을 돌려준다.
 * 방은 `roomIds`(지금 방 목록)에 있어야 하고 기기 종류는 조명 · 냉난방 · 콘센트만이다
 */
export function checkRuleInput(
  body: unknown,
  roomIds: ReadonlySet<string>
):
  | { readonly ok: true; readonly input: RuleInput }
  | { readonly ok: false; readonly errors: readonly RuleFieldError[] } {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<
    string,
    unknown
  >
  const errors: RuleFieldError[] = []

  const name = typeof b.name === "string" ? b.name.trim() : ""
  if (name.length === 0) errors.push({ field: "name", reason: "required" })
  else if ([...name].length > RULE_NAME_MAX)
    errors.push({ field: "name", reason: "tooLong" })

  let condition: RuleCondition | undefined
  const c = (
    typeof b.condition === "object" && b.condition !== null ? b.condition : {}
  ) as Record<string, unknown>
  if (c.kind === "openingTime") {
    if (typeof c.time === "string" && TIME_RE.test(c.time))
      condition = { kind: "openingTime", time: c.time }
    else errors.push({ field: "condition.time", reason: "badTime" })
  } else if (c.kind === "emptyFor") {
    const m = c.minutes
    if (
      typeof m === "number" &&
      Number.isInteger(m) &&
      m >= RULE_EMPTY_MINUTES_MIN &&
      m <= RULE_EMPTY_MINUTES_MAX
    )
      condition = { kind: "emptyFor", minutes: m }
    else errors.push({ field: "condition.minutes", reason: "badMinutes" })
  } else errors.push({ field: "condition", reason: "badKind" })

  const rooms = Array.isArray(b.roomIds) ? b.roomIds : undefined
  if (rooms === undefined || rooms.length === 0)
    errors.push({ field: "roomIds", reason: "required" })
  else if (!rooms.every((r) => typeof r === "string" && roomIds.has(r)))
    errors.push({ field: "roomIds", reason: "unknownRoom" })

  const kinds = Array.isArray(b.kinds) ? b.kinds : undefined
  if (kinds === undefined || kinds.length === 0)
    errors.push({ field: "kinds", reason: "required" })
  else if (
    !kinds.every((k) => (RULE_DEVICE_KINDS as readonly unknown[]).includes(k))
  )
    errors.push({ field: "kinds", reason: "badDeviceKind" })

  if (errors.length > 0 || condition === undefined) return { ok: false, errors }
  return {
    ok: true,
    input: {
      name,
      condition,
      // 같은 값이 두 번 와도 한 번 · 차례는 정한 차례(같은 입력 같은 결과)
      roomIds: [...new Set(rooms as string[])].sort(),
      kinds: RULE_DEVICE_KINDS.filter((k) => (kinds as unknown[]).includes(k)),
    },
  }
}

/** 규칙을 보고 바꿀 수 있는 주체 — 관리자 · 운영자(AR-5 · 플랜 338행) */
export function canManageRules(p: Principal): boolean {
  return p.role === "admin" || p.role === "operator"
}

/**
 * 「영업 시작 시간」의 다음 실행 시각(AR-6) — `now` 뒤(같은 때 포함 안 함)의 가장 이른 그 시각(Asia/Seoul 고정).
 * 지금이 오늘 그 시각을 지났으면 다음 날 — 오늘 이미 지난 시각으로 고치면 오늘은 돌지 않는다(AR-17)
 */
export function nextOpeningAt(time: string, now: number): number {
  const today = seoulInstant(seoulDate(now), `${time}:00`)
  if (today > now) return today
  return seoulInstant(seoulDate(today + 24 * 60 * 60 * 1000), `${time}:00`)
}

/** 「영업 시작 시간」 하루 한 번의 열쇠 — 그 시각의 Asia/Seoul 날짜(AR-18) */
export function openingDay(at: number): string {
  return seoulDate(at)
}

/** 재실 0명 규칙의 끄기까지 시간(ms) */
export function emptyAfterMs(condition: RuleCondition): number {
  return condition.kind === "emptyFor"
    ? condition.minutes * 60 * 1000
    : EMPTY_OFF_AFTER_MS
}
