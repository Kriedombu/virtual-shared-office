// 승인형 제안(판정 표 19 SG-4 - SG-7 · 플랜 3장 19번 516행 「모의 분석 결과를 『제안 → 관리자 승인 → 규칙 적용』으로」)
// - 제안 = 모의 분석 결과(시드에 고정 — 사람이 정할 것 1번) 하나가 규칙 하나의 칸 하나를 바꾸자는 것. 새 규칙을 만드는 제안은 없다(3번)
// - 상태 셋: 제안됨 → 적용됨 / 제안됨 → 거절됨. 승인과 적용은 서버가 한 덩어리로 한다 — 「승인됨」은 머무는 상태가 아니라 이력의 한 때(4번)
// - 끝난 제안(적용됨 · 거절됨)은 되살리지 않는다(SG-5) · 제안을 만든 때의 규칙 수정 순번이 지금과 다르면 승인을 막는다(SG-16 · 5번)
// - 승인 · 거절은 관리자만 · 운영자는 보기만(SG-6) — 화면 잠금은 권한이 아니다. 서버가 이 함수로 다시 본다
import type { Principal } from "./permission.ts"
import {
  checkRuleInput,
  type AutomationRule,
  type RuleDeviceKind,
  type RuleFieldError,
  type RuleInput,
} from "./rules.ts"

/** 목록에 보이는 상태(계약 `SuggestionStatus` 차례) */
export const SUGGESTION_STATUSES = ["proposed", "applied", "rejected"] as const
export type SuggestionStatus = (typeof SUGGESTION_STATUSES)[number]

/** 이력의 때(계약 `SuggestionEventKind` 차례) — 승인 · 적용은 한 번에 두 때 */
export const SUGGESTION_EVENT_KINDS = [
  "proposed",
  "approved",
  "applied",
  "rejected",
] as const
export type SuggestionEventKind = (typeof SUGGESTION_EVENT_KINDS)[number]

/** 제안이 바꾸는 칸(규칙 꼴 안의 값만 — SG-7 · 사람이 정할 것 3번) */
export const SUGGESTION_FIELDS = [
  "condition.minutes",
  "condition.time",
  "roomIds",
  "kinds",
] as const
export type SuggestionField = (typeof SUGGESTION_FIELDS)[number]

export type SuggestionChange =
  | {
      readonly field: "condition.minutes"
      readonly before: number
      readonly after: number
    }
  | {
      readonly field: "condition.time"
      readonly before: string
      readonly after: string
    }
  | {
      readonly field: "roomIds"
      readonly before: readonly string[]
      readonly after: readonly string[]
    }
  | {
      readonly field: "kinds"
      readonly before: readonly RuleDeviceKind[]
      readonly after: readonly RuleDeviceKind[]
    }

/** 근거 수치 한 줄 — 가상 운영 데이터(SG-2) */
export type SuggestionEvidence = {
  readonly label: string
  readonly value: number
  readonly unit: string
}

export type SuggestionEvent = {
  readonly kind: SuggestionEventKind
  /** 서버 시계 ms */
  readonly at: number
  /** 누가 — 제안(모의 분석)은 사람이 아니라 없음 */
  readonly by: { readonly userId: string; readonly name: string } | null
}

export type Suggestion = {
  readonly id: string
  readonly title: string
  /** 근거 기간(일) — 「지난 n일(가상)」 */
  readonly periodDays: number
  readonly evidence: readonly SuggestionEvidence[]
  readonly ruleId: string
  /** 제안을 만든 때의 규칙 수정 순번 — 지금과 다르면 낡은 제안(SG-16) */
  readonly ruleRevision: number
  readonly change: SuggestionChange
  readonly status: SuggestionStatus
  readonly history: readonly SuggestionEvent[]
}

/** 제안을 보는 주체 — 관리자 · 운영자(SG-6 · 화면 정리 A-6) */
export function canViewSuggestions(p: Principal): boolean {
  return p.role === "admin" || p.role === "operator"
}

/** 제안을 승인 · 거절하는 주체 — 관리자만(플랜 516행 「관리자 승인」 · SG-6) */
export function canDecideSuggestion(p: Principal): boolean {
  return p.role === "admin"
}

/** 끝난 제안인가(SG-5) — 적용됨 · 거절됨은 다시 승인 · 거절하지 않는다 */
export function suggestionFinished(s: Pick<Suggestion, "status">): boolean {
  return s.status !== "proposed"
}

/** 낡은 제안인가(SG-16) — 제안을 만든 뒤 규칙이 바뀜(수정 순번이 다름) */
export function suggestionStale(
  s: Pick<Suggestion, "ruleRevision">,
  rule: Pick<AutomationRule, "revision">
): boolean {
  return s.ruleRevision !== rule.revision
}

/** 규칙의 지금 값에서 제안 칸의 값 — 전후 비교의 「지금」 */
export function suggestionCurrent(
  rule: Pick<AutomationRule, "condition" | "roomIds" | "kinds">,
  field: SuggestionField
): number | string | readonly string[] | undefined {
  switch (field) {
    case "condition.minutes":
      return rule.condition.kind === "emptyFor"
        ? rule.condition.minutes
        : undefined
    case "condition.time":
      return rule.condition.kind === "openingTime"
        ? rule.condition.time
        : undefined
    case "roomIds":
      return rule.roomIds
    case "kinds":
      return rule.kinds
  }
}

/**
 * 규칙에 제안을 얹은 새 입력(SG-7 · SG-10) — 규칙 꼴 검사(`checkRuleInput`)를 지나야 한다.
 * 칸이 규칙의 조건 꼴과 맞지 않으면(재실 0명 규칙에 시각) `condition` 칸 오류
 */
export function applySuggestion(
  rule: Pick<AutomationRule, "name" | "condition" | "roomIds" | "kinds">,
  change: SuggestionChange,
  roomIds: ReadonlySet<string>
):
  | { readonly ok: true; readonly input: RuleInput }
  | { readonly ok: false; readonly errors: readonly RuleFieldError[] } {
  const base = {
    name: rule.name,
    condition: rule.condition as unknown,
    roomIds: rule.roomIds as unknown,
    kinds: rule.kinds as unknown,
  }
  switch (change.field) {
    case "condition.minutes":
      if (rule.condition.kind !== "emptyFor")
        return {
          ok: false,
          errors: [{ field: "condition", reason: "badKind" }],
        }
      base.condition = { kind: "emptyFor", minutes: change.after }
      break
    case "condition.time":
      if (rule.condition.kind !== "openingTime")
        return {
          ok: false,
          errors: [{ field: "condition", reason: "badKind" }],
        }
      base.condition = { kind: "openingTime", time: change.after }
      break
    case "roomIds":
      base.roomIds = change.after
      break
    case "kinds":
      base.kinds = change.after
      break
  }
  return checkRuleInput(base, roomIds)
}

/** 이력 한 때 더하기 — 새 배열(불변) */
export function withEvent(
  s: Suggestion,
  status: SuggestionStatus,
  ...events: readonly SuggestionEvent[]
): Suggestion {
  return { ...s, status, history: [...s.history, ...events] }
}
