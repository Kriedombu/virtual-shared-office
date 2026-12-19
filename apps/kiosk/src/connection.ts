// 연결 모드 표시 — K-2 · K-4가 함께 쓴다(같은 상태면 같은 글 · 화면 정리 2-0-1 · admin `connection.ts` 꼴)
// 키오스크만의 것: 새 토큰으로 곧바로 다시 붙는 동안(renewing)은 끊김이 아니라 「다시 맞추는 중」(사람이 정할 것 5번 권고)
import type { ConnectionView } from "@vso/ui"
import type { LiveState } from "./live.ts"
import { messages } from "./messages.ts"
import { hms } from "./model.ts"
import type { RealtimeSnapshot } from "./types.ts"

const c = messages.connection

/**
 * 연결 끊김 — 서버 모드에서 기다림 · (받은 데이터가 있는) 다시 붙어 보는 중. 처음 붙을 때(받은 데이터 없음)는 로딩 화면이 맡는다.
 * 갱신으로 곧바로 다시 붙는 중은 끊김이 아니다
 */
export function isDisconnected(
  snap: Pick<RealtimeSnapshot, "mode" | "phase" | "data">,
  renewing = false
): boolean {
  if (snap.mode.kind !== "server") return false
  if (snap.phase === "waiting") return true
  return snap.phase === "connecting" && snap.data !== undefined && !renewing
}

/** 다시 맞추는 중 — 맞춤 단계 · 갱신으로 다시 붙는 중 */
export function isSyncing(
  state: Pick<LiveState, "snap" | "renewing">
): boolean {
  const { snap } = state
  if (snap.mode.kind !== "server") return false
  return (
    (snap.syncing && !isDisconnected(snap, state.renewing)) ||
    (state.renewing && snap.phase === "connecting")
  )
}

export type Lock = "offline" | "syncing" | "local" | undefined

/** 예약 단추를 잠그는 까닭 — 끊김 · 다시 맞추는 중 · 로컬 시뮬레이션(KI-41 · KI-42 · KI-43 · 사람이 정할 것 7번) */
export function lockOf(state: Pick<LiveState, "snap" | "renewing">): Lock {
  const { snap } = state
  if (snap.mode.kind === "local") return "local"
  if (isDisconnected(snap, state.renewing)) return "offline"
  if (isSyncing(state) || snap.phase !== "live") return "syncing"
  return undefined
}

/**
 * 연결 모드 표시 — 끊김이면 까닭 자리에 마지막 수신 시각(KI-41 「값은 마지막 받은 그대로 + 마지막 수신 시각」 —
 * 따로 줄을 두면 1280×800 한 장을 넘어 모드 표시 얼럿 안에 둠)
 */
export function connectionView(
  state: Pick<LiveState, "snap" | "renewing" | "receivedAt">,
  now: number
): ConnectionView {
  const { snap } = state
  if (snap.mode.kind === "local")
    return {
      kind: "local",
      title: c.localTitle,
      reason: c.localReason[snap.mode.reason],
      note: c.localNote,
    }
  if (isDisconnected(snap, state.renewing))
    return {
      kind: "offline",
      title: c.offlineTitle,
      reason:
        state.receivedAt === undefined
          ? c.offlineReason
          : c.lastReceived(hms(state.receivedAt)),
      retryInMs: (snap.connection.nextRetryAt ?? now) - now,
      retryText: c.retryIn,
    }
  return { kind: "server", title: c.server }
}
