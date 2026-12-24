// 제어 기록(계약 1.11.0 CR-12 · 업계 대조 I7 · 판정 표 03 S-67 - S-70) — 서버가 받은 기기 명령 최근 100건 · 한 세대의 메모리
// - 줄은 새로 접수한 명령마다 하나(사람 · 자동화 — 같은 접수 길) · 권한으로 거절한 명령(FORBIDDEN)도 한 줄. 같은 기록 열쇠는 한 줄(다시 보낸 것은 더하지 않음)
// - 결과는 서버 쪽 명령 기록(core 제어 상태 모델)이 바뀔 때마다 그 줄의 사본을 고친다(Store.recordCommand) — 중복 기록(10분)이 지워져도 줄은 남음
// - 시간 초과는 읽을 때 core controlResultOf로(서버는 명령 기록에 시간 사건을 주지 않음)
// 하지 않는 일: 세대를 넘어 기억하기(다시 뜨면 Store와 함께 새로)
import {
  CONTROL_LOG_LIMIT,
  controlResultOf,
  isTerminal,
  stepCommand,
  type CommandRecord,
  type Target,
} from "@vso/core"

export type ControlActor = {
  readonly kind: "person" | "automation" | "terminal"
  readonly id: string
  readonly name: string | null
  readonly role: "admin" | "operator" | "user" | null
}

/** 자동화가 낸 명령의 까닭(계약 `ControlCause`) */
export type ControlCause = {
  readonly kind: "start" | "end" | "release" | "emptyOff" | "openingTime"
  readonly reservationId?: string
  readonly ruleId?: string
}

export type ControlLine = {
  readonly id: string
  readonly at: number
  readonly actor: ControlActor
  readonly cause: ControlCause | null
  readonly deviceId: string
  readonly target: Target
  readonly commandId: string
  /** 접수한 명령의 서버 쪽 기록 사본 — 거절이면 없음 */
  record?: CommandRecord
  /** 거절 코드 — 접수한 명령이면 없음 */
  readonly rejected?: string
}

export class ControlLog {
  private readonly lines: ControlLine[] = []
  private readonly byKey = new Map<string, ControlLine>()
  private counter = 0
  readonly limit: number

  constructor(limit = CONTROL_LOG_LIMIT) {
    this.limit = limit
  }

  /** 새 줄 — 같은 기록 열쇠가 이미 있으면 그대로(false) */
  add(key: string, line: Omit<ControlLine, "id">): boolean {
    if (this.byKey.has(key)) return false
    this.counter += 1
    const full: ControlLine = { ...line, id: `ctl-${this.counter}` }
    this.lines.push(full)
    this.byKey.set(key, full)
    while (this.lines.length > this.limit) {
      const old = this.lines.shift()!
      for (const [k, v] of this.byKey)
        if (v === old) {
          this.byKey.delete(k)
          break
        }
    }
    return true
  }

  /**
   * 서버 쪽 명령 기록이 바뀜 — 그 열쇠의 줄이 남아 있으면 사본을 고침.
   * 사본이 그 사건 때(record.statusAt)에 이미 기다리는 시간을 넘겼으면 시간 초과로 굳힌다 — 늦게 온 응답 · 보고는 결과를 되살리지 않음(core C-2 · 화면의 명령 진행과 같음 · S-68)
   */
  update(key: string, record: CommandRecord): void {
    const line = this.byKey.get(key)
    if (line === undefined || line.rejected !== undefined) return
    const prev = line.record
    if (prev !== undefined) {
      const due = stepCommand(prev, { type: "tick", at: record.statusAt })
      if (isTerminal(due.status)) {
        line.record = due
        return
      }
    }
    line.record = record
  }

  /** 새것 먼저 — 결과는 지금(now) 기준(시간 초과 포함) */
  view(now: number) {
    return [...this.lines].reverse().map((l) => {
      const r =
        l.record === undefined
          ? {
              result: "rejected" as const,
              at: l.at,
              reason: l.rejected ?? null,
            }
          : controlResultOf(l.record, now)
      return { line: l, seq: l.record?.seq ?? null, ...r }
    })
  }

  get size(): number {
    return this.lines.length
  }
}
