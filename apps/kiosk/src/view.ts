// K-2 · K-4가 함께 쓰는 실시간 상태 읽기 — 연결 모드 · 잠금 까닭 · 맞추는 동안 앞 값(반쯤 바뀐 값을 보이지 않음 — KI-42 · ui U-6)
import { useHeldWhileSyncing, type ConnectionView } from "@vso/ui"
import { useSyncExternalStore } from "react"
import {
  connectionView,
  isDisconnected,
  isSyncing,
  lockOf,
  type Lock,
} from "./connection.ts"
import type { Live, LiveState } from "./live.ts"
import type { OfficeData } from "./types.ts"

export type LiveView = {
  readonly state: LiveState
  readonly data: OfficeData | undefined
  /** 서버 시각 어림(그리는 때) */
  readonly now: number
  readonly lock: Lock
  readonly syncing: boolean
  readonly offline: boolean
  readonly local: boolean
  readonly connection: ConnectionView
}

export function useLiveView(live: Live): LiveView {
  const state = useSyncExternalStore(live.subscribe, live.getState)
  const syncing = isSyncing(state)
  const offline = isDisconnected(state.snap, state.renewing)
  const data = useHeldWhileSyncing(
    state.snap.data,
    syncing,
    state.snap.mode.kind
  )
  const wall = Date.now()
  return {
    state,
    data,
    now: live.serverNow(),
    lock: lockOf(state),
    syncing,
    offline,
    local: state.snap.mode.kind === "local",
    connection: connectionView(state, wall),
  }
}
