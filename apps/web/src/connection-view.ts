// 연결 모드 표시 — W-1 · W-2가 함께 쓴다(같은 상태면 같은 글 · 판정 표 07 W1-29-W1-47 · 08 W2-33-W2-35)
import type { ConnectionView } from "@vso/ui"
import { useEffect, useState } from "react"
import { isDisconnected } from "./dashboard/connection.ts"
import { messages } from "./messages.ts"
import type { RealtimeSnapshot } from "./types.ts"

const c = messages.connection

/** 끊긴 동안만 1초 안쪽으로 다시 그려 남은 초를 줄인다 — 그리는 때의 시각을 쓴다 */
export function useNow(active: boolean): number {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setTick((n) => n + 1), 250)
    return () => clearInterval(id)
  }, [active])
  return Date.now()
}

export function connectionView(
  snap: RealtimeSnapshot,
  now: number
): ConnectionView {
  if (snap.mode.kind === "local")
    return {
      kind: "local",
      title: c.localTitle,
      reason: c.localReason[snap.mode.reason],
      note: c.localNote,
    }
  if (isDisconnected(snap))
    return {
      kind: "offline",
      title: c.offlineTitle,
      reason: c.offlineReason,
      retryInMs: (snap.connection.nextRetryAt ?? now) - now,
      retryText: c.retryIn,
    }
  return { kind: "server", title: c.server }
}
