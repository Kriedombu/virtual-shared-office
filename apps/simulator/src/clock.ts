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
