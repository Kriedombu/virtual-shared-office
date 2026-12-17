// 재전송 정책(D-010 8번) — 같은 세대로 다시 붙었을 때만 · 원래 명령 ID와 내용 그대로 · 1번 · 처음 발행에서 30초 안
// 30초는 서버 접수 기록 · 기기 처리 기록을 지우는 10분(DEDUP_TTL_MS)보다 짧다 — 지운 뒤에는 다시 보내지 않는다(설계 초안 5-5 조건)
import {
  isTerminal,
  RESEND_MAX,
  RESEND_WINDOW_MS,
  type CommandRecord,
} from "@vso/core"

export type ResendContext = {
  readonly now: number
  /** 다시 맞춘 세대 */
  readonly generation: string
  /** 이 명령을 다시 보낸 횟수 */
  readonly resentCount: number
  /** 지금 연결에서 이미 발행했는지(다시 붙은 것이 아니면 보내지 않음) */
  readonly publishedOnThisConnection: boolean
}

export function shouldResend(rec: CommandRecord, ctx: ResendContext): boolean {
  if (isTerminal(rec.status)) return false
  if (rec.generation !== ctx.generation) return false
  if (ctx.publishedOnThisConnection) return false
  if (ctx.resentCount >= RESEND_MAX) return false
  return ctx.now - rec.sentAt < RESEND_WINDOW_MS
}
