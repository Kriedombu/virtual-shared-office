// 다시 붙기 간격 — 1 · 2 · 4 · 8 · 16 · 30초, 그 뒤 30초마다 · ±20% 흔들기(D-010 2번 — 값은 core values)
import { RECONNECT_JITTER, RECONNECT_STEPS_MS } from "@vso/core"

/** attempt번째(0부터) 다시 붙기까지 기다릴 시간. random은 [0, 1) */
export function reconnectDelay(attempt: number, random: () => number): number {
  const steps = RECONNECT_STEPS_MS
  const base = steps[Math.min(Math.max(attempt, 0), steps.length - 1)] ?? 0
  const factor = 1 - RECONNECT_JITTER + 2 * RECONNECT_JITTER * random()
  return Math.round(base * factor)
}
