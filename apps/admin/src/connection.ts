// 연결 모드 표시 — 화면 셋이 함께 쓴다(같은 상태면 같은 글 · 화면 정리 2-0-1 · web `connection-view.ts` · `dashboard/connection.ts` 꼴)
import type { ConnectionView } from "@vso/ui"
import { useEffect, useState } from "react"
import { messages } from "./messages.ts"
import type { RealtimeSnapshot } from "./types.ts"

const c = messages.connection

/**
 * 연결 끊김 — 서버 모드에서 기다림 · (받은 데이터가 있는) 다시 붙어 보는 중. 「다시 맞추는 중」은 이어진 뒤부터.
 * 처음 붙을 때(받은 데이터 없음)는 로딩 화면이 맡는다(web 검증기록 9 — 다시 붙어 보는 짧은 동안 「서버 연결」로 깜박이지 않게)
 */
export function isDisconnected(
  snap: Pick<RealtimeSnapshot, "mode" | "phase" | "data">
): boolean {
  if (snap.mode.kind !== "server") return false
  if (snap.phase === "waiting") return true
  return snap.phase === "connecting" && snap.data !== undefined
}

/** 서버 값을 믿고 바꾸는 단추를 열어도 되는가 — 서버 모드 · 맞춤 끝 · 끊김 아님(AD-26 · AD-27 · AD-28 · AD-39 · AD-50) */
export function serverSettled(snap: RealtimeSnapshot): boolean {
  return (
    snap.mode.kind === "server" &&
    snap.phase === "live" &&
    !snap.syncing &&
    !isDisconnected(snap)
  )
}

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
