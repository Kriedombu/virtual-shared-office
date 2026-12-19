// 제어 상태 모델 — 명령 상태 일곱과 전이(설계 초안 5-2 · 플랜 3장 2번)
// 화면이 낸 명령 하나의 진행을 계산한다. 기기 표시는 이 상태와 상관없이 기기 보고(DeviceState)만 따른다
import type { Target } from "./domain.ts"
import {
  ACCEPT_TIMEOUT_MS,
  APPLY_TIMEOUT_MS,
  DEVICE_RESPONSE_TIMEOUT_MS,
} from "./values.ts"

/**
 * - sent 보냄: 화면이 발행했다. 서버가 받았는지는 아직 모른다
 * - accepted 접수됨: 서버가 권한과 꼴을 확인하고 순번을 붙여 기기로 넘겼다
 * - responded 응답 성공: 기기가 「받았다」고 답했다 — 기기 상태가 바뀌었다는 뜻이 아니다
 * - applied 반영 확인(끝) · failed 실패(끝) · timedOut 시간 초과(끝) · unknown 알 수 없음(끝)
 */
export type CommandStatus =
  | "sent"
  | "accepted"
  | "responded"
  | "applied"
  | "failed"
  | "timedOut"
  | "unknown"

export const TERMINAL_STATUSES: ReadonlySet<CommandStatus> = new Set([
  "applied",
  "failed",
  "timedOut",
  "unknown",
])

export function isTerminal(status: CommandStatus): boolean {
  return TERMINAL_STATUSES.has(status)
}

/** 명령별 기록 — 명령 ID · 기기 · 목표 값 · 명령 순번 · 상태 · 낸 서버 세대 */
export type CommandRecord = {
  readonly commandId: string
  readonly deviceId: string
  readonly target: Target
  /** 화면이 발행할 때 알고 있던 서버 세대 */
  readonly generation: string
  /** 서버가 붙인 명령 순번 — 접수 결과(또는 응답)를 받기 전에는 없음 */
  readonly seq?: number
  readonly status: CommandStatus
  /** 지금 상태가 된 때(ms) — 단계마다의 기다리는 시간은 여기서 잰다 */
  readonly statusAt: number
  readonly sentAt: number
  /** 실패 까닭(서버 거절 · 기기 실패) */
  readonly reason?: string
  /**
   * 반영 확인을 낸 보고의 「마지막으로 적용한 명령 순번」. 내 순번보다 크면 반영을 확인했을 때 이미 뒤 명령이 적용돼 있었다 —
   * 기기가 내 명령을 superseded로 넘겼거나(앞 명령이 늦게 닿음 — D-014) 뒤 명령이 결과를 덮었다(판정 표 08 W2-21 「성공 + 경고」)
   */
  readonly confirmedSeq?: number
  /** 끝난 뒤에 온 사건 · 버린 사건 — 상태는 바꾸지 않고 기록만 한다 */
  readonly ignored: readonly IgnoredEvent[]
}

export type IgnoredEvent = {
  readonly event: CommandEvent["type"]
  readonly at: number
  readonly why: IgnoreReason
}

export type IgnoreReason =
  | "terminal" // 끝난 명령 — 되살리지 않는다
  | "generation" // 세대가 다른 사건
  | "seq" // 순번이 이 명령과 맞지 않음
  | "duplicate" // 이미 지난 단계의 사건이 또 옴
  | "notApplicable" // 이 상태에서는 뜻이 없음

/** 사건 — 서버의 접수 결과 · 명령 응답 · 기기 상태 보고 · 시간 · 세대 바뀜 */
export type CommandEvent =
  | {
      readonly type: "accepted"
      readonly at: number
      readonly generation: string
      readonly seq: number
    }
  | { readonly type: "rejected"; readonly at: number; readonly reason: string }
  | {
      readonly type: "response"
      readonly at: number
      readonly generation: string
      readonly seq: number
      readonly ok: boolean
      readonly reason?: string
    }
  | {
      readonly type: "report"
      readonly at: number
      readonly generation: string
      readonly appliedSeq: number
    }
  | { readonly type: "tick"; readonly at: number }
  | {
      readonly type: "generationChanged"
      readonly at: number
      readonly generation: string
    }

export function sendCommand(input: {
  commandId: string
  deviceId: string
  target: Target
  generation: string
  at: number
}): CommandRecord {
  return {
    commandId: input.commandId,
    deviceId: input.deviceId,
    target: input.target,
    generation: input.generation,
    status: "sent",
    statusAt: input.at,
    sentAt: input.at,
    ignored: [],
  }
}

/**
 * 반영 확인 — 안 2-b(D-010 1번)
 * 같은 세대의 기기 보고가 「마지막으로 적용한 명령 순번 ≥ 내 순번」이면 내 명령이 반영됐다.
 * 기기가 같은 기기의 명령을 순번대로 하나씩 처리한다는 전제에 기댄다(기기 쪽 명령 줄).
 * 값을 견주지 않으므로, 남이나 자동화가 같은 값으로 바꾼 것(내 순번보다 앞선 적용)을 내 반영으로 보지 않는다
 */
export function isAppliedBy(
  record: Pick<CommandRecord, "generation" | "seq" | "status">,
  report: { generation: string; appliedSeq: number }
): boolean {
  if (record.seq === undefined) return false
  if (record.status === "failed") return false
  return (
    report.generation === record.generation && report.appliedSeq >= record.seq
  )
}

function ignore(
  record: CommandRecord,
  event: CommandEvent,
  why: IgnoreReason
): CommandRecord {
  return {
    ...record,
    ignored: [...record.ignored, { event: event.type, at: event.at, why }],
  }
}

function move(
  record: CommandRecord,
  status: CommandStatus,
  at: number,
  extra: Partial<CommandRecord> = {}
): CommandRecord {
  return { ...record, ...extra, status, statusAt: at }
}

/** 단계마다 기다리는 시간 */
export function timeoutFor(status: CommandStatus): number | undefined {
  if (status === "sent") return ACCEPT_TIMEOUT_MS
  if (status === "accepted") return DEVICE_RESPONSE_TIMEOUT_MS
  if (status === "responded") return APPLY_TIMEOUT_MS
  return undefined
}

/**
 * 전이 함수 — 앞으로만 간다(뒤 단계 사건이 먼저 와도 건너뛰어 간다). 뒤로 가지 않는다.
 * 끝난 명령은 무엇이 와도 그대로이고 그 사건은 기록만 한다
 */
export function stepCommand(
  record: CommandRecord,
  event: CommandEvent
): CommandRecord {
  if (isTerminal(record.status)) return ignore(record, event, "terminal")

  switch (event.type) {
    case "generationChanged":
      if (event.generation === record.generation)
        return ignore(record, event, "notApplicable")
      return move(record, "unknown", event.at)

    case "tick": {
      const limit = timeoutFor(record.status)
      if (limit === undefined || event.at - record.statusAt < limit)
        return record
      return move(record, "timedOut", event.at)
    }

    case "rejected":
      if (record.status !== "sent")
        return ignore(record, event, "notApplicable")
      return move(record, "failed", event.at, { reason: event.reason })

    case "accepted":
      if (event.generation !== record.generation)
        return ignore(record, event, "generation")
      if (record.status !== "sent") return ignore(record, event, "duplicate")
      return move(record, "accepted", event.at, { seq: event.seq })

    case "response": {
      if (event.generation !== record.generation)
        return ignore(record, event, "generation")
      if (record.seq !== undefined && event.seq !== record.seq)
        return ignore(record, event, "seq")
      const seq = event.seq
      if (!event.ok)
        return move(record, "failed", event.at, {
          seq,
          reason: event.reason ?? "device",
        })
      if (record.status === "responded")
        return ignore(record, event, "duplicate")
      return move(record, "responded", event.at, { seq })
    }

    case "report":
      if (event.generation !== record.generation)
        return ignore(record, event, "generation")
      if (!isAppliedBy(record, event)) return record
      return move(record, "applied", event.at, {
        confirmedSeq: event.appliedSeq,
      })
  }
}

/**
 * 여러 명령에 사건을 나눠 준다 — 명령 ID로 짝을 짓는다.
 * 접수 결과 · 응답은 그 명령 ID의 기록에만 간다. 같은 기기의 앞 명령 응답이 뒤 명령의 상태를 바꾸지 못한다.
 * 기기 보고는 그 기기의 끝나지 않은 명령 모두에 간다(반영 확인 판정)
 */
export type CommandBook = ReadonlyMap<string, CommandRecord>

export function routeToCommand(
  book: CommandBook,
  commandId: string,
  event: CommandEvent
): CommandBook {
  const record = book.get(commandId)
  if (record === undefined) return book
  const next = new Map(book)
  next.set(commandId, stepCommand(record, event))
  return next
}

export function routeReport(
  book: CommandBook,
  deviceId: string,
  event: Extract<CommandEvent, { type: "report" }>
): CommandBook {
  const next = new Map(book)
  for (const [id, record] of book) {
    if (record.deviceId !== deviceId || isTerminal(record.status)) continue
    next.set(id, stepCommand(record, event))
  }
  return next
}

export function routeAll(
  book: CommandBook,
  event: Extract<CommandEvent, { type: "tick" | "generationChanged" }>
): CommandBook {
  const next = new Map(book)
  for (const [id, record] of book) {
    if (isTerminal(record.status)) continue
    next.set(id, stepCommand(record, event))
  }
  return next
}
