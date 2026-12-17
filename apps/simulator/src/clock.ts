// 시계와 타이머 — 주입할 수 있게 둔다(시험은 가짜 시계). 시간은 epoch ms만 쓰고 `TZ`에 기대지 않는다
export type TimerId = number

export type Clock = {
  readonly now: () => number
  readonly setTimeout: (fn: () => void, ms: number) => TimerId
  readonly clearTimeout: (id: TimerId) => void
}

/** 실제 시계 — 프로세스의 Date.now와 setTimeout */
export function realClock(): Clock {
  const handles = new Map<TimerId, ReturnType<typeof setTimeout>>()
  let next = 1
  return {
    now: () => Date.now(),
    setTimeout: (fn, ms) => {
      const id = next++
      const h = setTimeout(() => {
        handles.delete(id)
        fn()
      }, ms)
      handles.set(id, h)
      return id
    },
    clearTimeout: (id) => {
      const h = handles.get(id)
      if (h !== undefined) clearTimeout(h)
      handles.delete(id)
    },
  }
}

/**
 * 타이머 묶음 — 한 세대가 건 타이머를 모아 두고, 세대가 바뀌면(다시 뜸 · 처음 상태로) 한꺼번에 지운다.
 * 앞 세대의 대기 중인 작업이 새 세대에서 돌지 않게 한다(플랜 3장 3번 표 「예약 자동화의 대기 중인 작업 — 사라짐」)
 */
export class TimerGroup {
  private readonly ids = new Set<TimerId>()
  private closed = false
  private readonly clock: Clock

  constructor(clock: Clock) {
    this.clock = clock
  }

  after(ms: number, fn: () => void): TimerId {
    if (this.closed) return -1
    const id = this.clock.setTimeout(
      () => {
        this.ids.delete(id)
        if (!this.closed) fn()
      },
      Math.max(0, ms)
    )
    this.ids.add(id)
    return id
  }

  /** 정한 간격마다 — 앞 번이 끝난 뒤 다음을 건다 */
  every(ms: number, fn: () => void): void {
    const tick = () => {
      fn()
      this.after(ms, tick)
    }
    this.after(ms, tick)
  }

  cancel(id: TimerId): void {
    this.clock.clearTimeout(id)
    this.ids.delete(id)
  }

  clearAll(): void {
    this.closed = true
    for (const id of this.ids) this.clock.clearTimeout(id)
    this.ids.clear()
  }
}

/** 검토 모드 시계의 지금 설정 — 고정(그 시각에 멈춤) 또는 실제 시각에서 옮긴 ms(backend `src/clock.ts:16-22` 표 review_clock) */
export type ReviewClockSetting =
  { readonly fixed: number } | { readonly shiftMs: number }

/**
 * 검토 모드의 시험 시계(판정 표 B-6) — 주입한 시계(실제 · 가짜) 위에 얹는다.
 * 지금 = 고정 시각 또는 바탕 시계 + 옮긴 ms. 타이머는 이 시계의 시각으로 줄을 세우고, 시계를 옮기면 때가 된 타이머(예약 시작 · 종료 자동화 등)를
 * 시각 차례대로 돌린 뒤 다음 타이머를 다시 건다. 고정이면 시간이 흐르지 않아 그 뒤의 타이머는 시계를 다시 옮길 때까지 돌지 않는다
 */
export class ReviewClock {
  readonly clock: Clock
  private readonly base: Clock
  private fixed: number | null = null
  private shift = 0
  private next = 1
  private readonly timers = new Map<
    TimerId,
    { readonly due: number; readonly fn: () => void }
  >()
  private armed: TimerId | undefined

  constructor(base: Clock) {
    this.base = base
    this.clock = {
      now: () => this.now(),
      setTimeout: (fn, ms) => {
        const id = this.next++
        this.timers.set(id, { due: this.now() + Math.max(0, ms), fn })
        this.arm()
        return id
      },
      clearTimeout: (id) => {
        this.timers.delete(id)
      },
    }
  }

  now(): number {
    return this.fixed ?? this.base.now() + this.shift
  }

  /** 지금 설정 — 실제 시각이면 옮긴 ms 0 */
  setting(): ReviewClockSetting {
    return this.fixed === null ? { shiftMs: this.shift } : { fixed: this.fixed }
  }

  /** 실제 시각에서 옮긴 ms — 고정이면 (고정 시각 − 실제 시각) */
  shiftMs(): number {
    return this.now() - this.base.now()
  }

  /** 시계를 고정하거나 옮긴다(undefined면 실제 시각) — 지난 타이머를 시각 차례대로 돌린다 */
  set(setting: ReviewClockSetting | undefined): void {
    if (setting === undefined) {
      this.fixed = null
      this.shift = 0
    } else if ("fixed" in setting) {
      this.fixed = setting.fixed
      this.shift = 0
    } else {
      this.fixed = null
      this.shift = setting.shiftMs
    }
    this.fire()
  }

  /** 서버를 닫을 때 — 걸어 둔 바탕 타이머와 줄을 비운다 */
  stop(): void {
    if (this.armed !== undefined) this.base.clearTimeout(this.armed)
    this.armed = undefined
    this.timers.clear()
  }

  /** 때가 된 타이머를 시각 · 건 차례대로 — 도는 동안 새로 걸린 것은 다음 바탕 타이머로 넘긴다(한 번에 끝없이 돌지 않게) */
  private fire(): void {
    if (this.armed !== undefined) this.base.clearTimeout(this.armed)
    this.armed = undefined
    const now = this.now()
    const due = [...this.timers]
      .filter(([, t]) => t.due <= now)
      .sort(([a, x], [b, y]) => x.due - y.due || a - b)
    for (const [id] of due) {
      const t = this.timers.get(id)
      if (t === undefined) continue
      this.timers.delete(id)
      t.fn()
    }
    this.arm()
  }

  /** 가장 이른 타이머 하나만 바탕 시계에 건다 — 고정이면 걸지 않는다(시간이 흐르지 않음) */
  private arm(): void {
    if (this.armed !== undefined) this.base.clearTimeout(this.armed)
    this.armed = undefined
    let first: number | undefined
    for (const t of this.timers.values())
      if (first === undefined || t.due < first) first = t.due
    if (first === undefined) return
    const now = this.now()
    if (this.fixed !== null && first > now) return
    this.armed = this.base.setTimeout(() => {
      this.armed = undefined
      this.fire()
    }, first - now)
  }
}
