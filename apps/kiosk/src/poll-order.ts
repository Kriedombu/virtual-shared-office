// 예약 목록 다시 받기의 차례(live.ts) — 명령 뒤 「곧바로 다시 받기」가 받는 도중에 와도 버려지지 않게
// 고치기 전: 받는 중이면 그 요청을 그냥 버려, 명령 앞에 떠난 받기의 목록(새 예약 · 이 단말 표시 mine 없음)이 그려지고
// 다음 받기는 2초 뒤였다 — 즉시 예약 직후 「지금 끝내기」 · 「취소」가 늦게 붙었다(D-087 · 흐름 KI-77 firefox 24번 중 3번)
export type PollOrder = {
  /** 명령 뒤 다시 받기를 낸 횟수 */
  readonly asked: number
  /** 받는 중이면 그 받기가 떠날 때의 asked */
  readonly flying: number | undefined
}

export const POLL_IDLE: PollOrder = { asked: 0, flying: undefined }

/** 명령 뒤 다시 받기 — 받는 중이 아니면 곧바로 떠남(start) · 받는 중이면 끝난 뒤에 다시(finish가 again) */
export function askPoll(o: PollOrder): {
  readonly next: PollOrder
  readonly start: boolean
} {
  return { next: { ...o, asked: o.asked + 1 }, start: o.flying === undefined }
}

/** 받기가 떠남 */
export function beginPoll(o: PollOrder): PollOrder {
  return { ...o, flying: o.asked }
}

/**
 * 받기가 끝남 — 떠난 뒤 명령 뒤 다시 받기가 왔으면 그 목록은 명령 앞 것일 수 있어 쓰지 않고(accept false) 곧바로 다시(again)
 */
export function finishPoll(o: PollOrder): {
  readonly next: PollOrder
  readonly accept: boolean
  readonly again: boolean
} {
  const stale = o.flying !== undefined && o.flying !== o.asked
  return {
    next: { ...o, flying: undefined },
    accept: !stale,
    again: stale,
  }
}
