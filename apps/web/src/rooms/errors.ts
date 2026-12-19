// W-3 예약 명령의 실패 → 대화상자 안 거절 글(판정 표 09 W3-6 · W3-8 · W3-9) — 화면 없는 함수(errors.test.ts)
// - 409 CONFLICT는 「같은 시간에 이미 예약이 있습니다…」 — 화면의 사전 검사에 기대지 않고 서버 한 덩어리의 답을 그대로(S-29)
// - 403은 서버 거절을 보인다(일반 사용자는 자기 예약만 — D-017)
// - 끊김 · 시간 초과는 결과를 모른다 → 「다시 시도」는 같은 Idempotency-Key로(서버가 한 번만 처리 — D-020 · A-18)
import { isApiError } from "@vso/api"
import { messages } from "../messages.ts"
import { BOOKING_RULE_CODES, type BookingRuleCode } from "@vso/core"
import { RULE_TEXT, ruleField, type FormErrors } from "./model.ts"

const e = messages.rooms.errors

export type CommandFailure = {
  readonly title: string
  readonly detail: string | undefined
  /** 같은 키로 다시 보내도 되는 실패(결과를 모름) */
  readonly retryable: boolean
  /** 시각 칸에 붙일 오류(서버가 시각을 받지 않음) */
  readonly fields: FormErrors | undefined
}

const plain = (title: string, detail?: string): CommandFailure => ({
  title,
  detail,
  retryable: false,
  fields: undefined,
})

const isRuleCode = (code: string | undefined): code is BookingRuleCode =>
  (BOOKING_RULE_CODES as readonly string[]).includes(code ?? "")

/** 400 R1-R4 — 서버가 준 칸(`errors[]`)마다 폼 칸 오류(W3-79). 칸이 없으면 코드의 기본 칸 */
function ruleFields(
  code: BookingRuleCode,
  errors: readonly { readonly field: string }[] | undefined
): FormErrors {
  const out: FormErrors = {}
  const fields = errors?.length ? errors.map((x) => x.field) : [undefined]
  for (const f of fields) out[ruleField(code, f)] ??= RULE_TEXT[code]
  return out
}

/** op: 체크인 · 지금 끝내기는 시작 전 거절 글이 다르다(W3-80) */
export function commandFailure(
  err: unknown,
  op?: "checkIn" | "finish"
): CommandFailure {
  if (!isApiError(err)) return plain(e.failed)
  const f = err.failure
  switch (f.kind) {
    case "network":
    case "timeout":
      return {
        title: e.network,
        detail: e.networkNote,
        retryable: true,
        fields: undefined,
      }
    case "auth":
      return plain(e.auth)
    case "forbidden":
      return plain(e.forbidden, e.forbiddenNote)
    case "unexpected":
      return plain(e.failed)
    case "problem": {
      const detail = f.problem.detail
      switch (err.code) {
        case "CONFLICT":
          return plain(e.conflict)
        case "ENDED":
          return plain(e.ended)
        case "CANCELLED":
          return plain(e.cancelled)
        case "RELEASED":
          return plain(e.released)
        case "NOT_STARTED":
          return plain(op === "finish" ? e.notStartedFinish : e.notStarted)
        case "BAD_ORDER":
          return {
            ...plain(e.badInput, detail),
            fields: { endTime: messages.rooms.form.order },
          }
        case "BAD_TIME":
          return {
            ...plain(e.badInput, detail),
            fields: { startTime: messages.rooms.form.timeMissing },
          }
        default:
          if (isRuleCode(err.code))
            return {
              ...plain(e.badInput, detail),
              fields: ruleFields(err.code, f.problem.errors),
            }
          return f.status === 404 ? plain(e.notFound) : plain(e.failed, detail)
      }
    }
  }
}
