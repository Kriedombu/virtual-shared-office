// 연결 줄 — 화면 정리 2-0-1 공통 줄을 세 화면이 같게(판정 표 15 MB-27 · MB-36 · MB-42 · MB-49 · MB-50 · MB-53)
// 라이브 영역이 아니다 — 남은 초가 바뀔 때마다 낭독이 쏟아지지 않게(MB-29 · 웹 ConnectionNotice와 같음)
import type { RealtimeSnapshot } from "@vso/realtime"
import { messages } from "../messages.ts"
import { msClock } from "./format.ts"

const t = messages.connection

export type ConnectionLine = {
  readonly kind: "server" | "local" | "lost" | "syncing" | "released"
  readonly tone: "neutral" | "info" | "warning"
  readonly text: string
  /** 로컬 시뮬레이션의 덧줄(「다른 화면과 맞춰지지 않음」) */
  readonly note: string | null
  /** 제어 · 예약 단추를 잠그는가 — 끊김 · 다시 맞추는 중 · 놓음 */
  readonly locks: boolean
  /** 끊김이면 마지막 수신 시각 */
  readonly lastSeen: string | null
}

/**
 * 스냅숏 → 연결 줄. now는 앱 시계(다음 시도까지 남은 초 · 올림), receivedAt은 마지막 스냅숏을 받은 때(앱 시계)
 * 차례: 로컬 시뮬레이션 → 놓음(뒤에 있음) → 다시 맞추는 중 → 끊김(기다림) → 서버 연결
 */
export function connectionLine(
  snap: Pick<
    RealtimeSnapshot,
    "mode" | "phase" | "syncing" | "controlsLocked" | "connection"
  >,
  now: number,
  receivedAt: number
): ConnectionLine {
  if (snap.mode.kind === "local")
    return {
      kind: "local",
      tone: "info",
      text: t.local(snap.mode.reason),
      note: t.localNote,
      locks: false,
      lastSeen: null,
    }
  if (snap.phase === "released")
    return {
      kind: "released",
      tone: "neutral",
      text: t.released,
      note: null,
      locks: true,
      lastSeen: null,
    }
  if (snap.phase === "waiting") {
    const next = snap.connection.nextRetryAt
    const seconds =
      next === undefined ? null : Math.max(0, Math.ceil((next - now) / 1000))
    return {
      kind: "lost",
      tone: "warning",
      text: t.lost(seconds),
      note: null,
      locks: true,
      lastSeen: msClock(receivedAt),
    }
  }
  if (snap.syncing || snap.controlsLocked)
    return {
      kind: "syncing",
      tone: "info",
      text: t.syncing,
      note: null,
      locks: true,
      lastSeen: null,
    }
  return {
    kind: "server",
    tone: "neutral",
    text: t.server,
    note: null,
    locks: false,
    lastSeen: null,
  }
}
