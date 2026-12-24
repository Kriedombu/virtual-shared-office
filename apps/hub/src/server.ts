// 서버 상태 줄(H-1.3) — 허브를 열 때 로그인 없는 GET /api/demo-accounts를 한 번 보낸다(헬스체크 둘과 같은 경로 · 주기 요청 아님)
// 무료 서버는 15분 넘게 요청이 없으면 잠들고, 깨우는 데 약 50초 걸린다(README 「무료 서버가 잠들면」)
import { useCallback, useEffect, useState } from "react"

export type ServerPhase = "checking" | "waking" | "ready" | "unreachable"
export type Outcome = "pending" | "ok" | "failed"

/** 이만큼 지나도 답이 없으면 「깨우는 중」으로 보인다 */
export const WAKING_AFTER_MS = 3_000
/** 이만큼 지나면 「닿지 않음」 — 깨우는 데 걸리는 시간(약 50초)에 넉넉히 */
export const GIVE_UP_MS = 90_000

export function phaseOf(outcome: Outcome, elapsedMs: number): ServerPhase {
  if (outcome === "ok") return "ready"
  if (outcome === "failed" || elapsedMs >= GIVE_UP_MS) return "unreachable"
  return elapsedMs >= WAKING_AFTER_MS ? "waking" : "checking"
}

export type ServerStatus = {
  readonly phase: ServerPhase
  /** 지난 초(깨우는 중에 보임) */
  readonly seconds: number
  readonly retry: () => void
}

export function useServerStatus(serverUrl: string): ServerStatus {
  const [round, setRound] = useState(0)
  const [outcome, setOutcome] = useState<Outcome>("pending")
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    const started = Date.now()
    const ctrl = new AbortController()
    setOutcome("pending")
    setElapsed(0)
    // 화면 초 세기만 — 요청은 한 번이다
    const tick = setInterval(() => setElapsed(Date.now() - started), 1_000)
    const stop = setTimeout(() => ctrl.abort(), GIVE_UP_MS)
    // 걷힌 요청(다시 시도 · StrictMode)의 결과는 버린다 — 새 요청의 상태를 덮지 않게. 한도로 끊은 것은 「닿지 않음」
    let gone = false
    fetch(`${serverUrl}/api/demo-accounts`, { signal: ctrl.signal })
      .then((r) => !gone && setOutcome(r.ok ? "ok" : "failed"))
      .catch(() => !gone && setOutcome("failed"))
      .finally(() => {
        clearInterval(tick)
        clearTimeout(stop)
        if (!gone) setElapsed(Date.now() - started)
      })
    return () => {
      gone = true
      ctrl.abort()
      clearInterval(tick)
      clearTimeout(stop)
    }
  }, [serverUrl, round])

  const retry = useCallback(() => setRound((n) => n + 1), [])
  return {
    phase: phaseOf(outcome, elapsed),
    seconds: Math.floor(elapsed / 1_000),
    retry,
  }
}
