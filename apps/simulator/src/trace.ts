// 명령 추적(검토 모드에서만) — 화면 사이 반영 시간을 잴 때 서버 쪽 세 때를 명령 ID로 적는다(판정 표 08 W2-41-W2-43)
// 시각은 서버 단조 시계(performance.timeOrigin + performance.now()) — 시험 시계를 옮겨도 바뀌지 않는다.
// 계약 `GET /review/trace`(testGetTrace)가 읽고, 처음 상태로(testReset)가 비운다. 가장 새 LIMIT개만 둔다

export type TraceStage = "accepted" | "applied" | "emitted"

export type TraceEvent = {
  readonly commandId: string
  readonly deviceId: string
  readonly stage: TraceStage
  readonly at: number
}

/** 둘 수 있는 추적 줄 — 반복 명령 200개 × 3회 × 세 때(1,800)를 넉넉히 넘게 */
export const TRACE_LIMIT = 10_000

export class CommandTrace {
  private events: TraceEvent[] = []
  readonly now: () => number

  constructor(
    now: () => number = () => performance.timeOrigin + performance.now()
  ) {
    this.now = now
  }

  mark(commandId: string, deviceId: string, stage: TraceStage): void {
    this.events.push({ commandId, deviceId, stage, at: this.now() })
    if (this.events.length > TRACE_LIMIT)
      this.events.splice(0, this.events.length - TRACE_LIMIT)
  }

  read(): readonly TraceEvent[] {
    return this.events
  }

  clear(): void {
    this.events = []
  }
}
