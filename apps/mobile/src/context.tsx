// 로그인 뒤 화면이 함께 쓰는 것 — 세션 · REST 클라이언트 · 실시간 연결(세션 하나에 하나 — live.ts)
import type { ApiClient } from "@vso/api"
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react"
import type { Live, LiveState } from "./live.ts"
import { serverNowOf } from "./model/rooms.ts"
import type { Session, SessionStore } from "./session.ts"

export type AppCtx = {
  readonly sessions: SessionStore
  readonly session: Session
  readonly api: ApiClient
  readonly live: Live
}

export const AppContext = createContext<AppCtx | null>(null)

export function useApp(): AppCtx {
  const ctx = useContext(AppContext)
  if (ctx === null) throw new Error("useApp outside AppContext")
  return ctx
}

export function useLive(): LiveState {
  const { live } = useApp()
  return useSyncExternalStore(live.subscribe, live.getState, live.getState)
}

/** 앞서 본 세대와 다른 세대로 다시 들어왔는가(MB-51) — 세션 저장소를 듣는다(실시간 연결을 새로 만들지 않게 문맥 값에 넣지 않음) */
export function useRestarted(): boolean {
  const { sessions } = useApp()
  return useSyncExternalStore(
    sessions.subscribe,
    () => {
      const s = sessions.get()
      return s.kind === "in" && s.restarted
    },
    () => false
  )
}

/** 화면 시계 한 칸(남은 초 · 「오늘」) — 값 자리라 라이브 영역에 두지 않는다(MB-29) */
const TICK_MS = 1_000

export function useNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), TICK_MS)
    return () => clearInterval(id)
  }, [])
  return now
}

/** 서버 시각(가장 늦은 기기 보고 + 그 뒤 흐른 시간 — 보고가 없으면 휴대폰 시계) — 예약 상태 · 남은 분 · 풀리기 전 알림(MB-73 · MB-77) */
export function useServerNow(): number {
  const now = useNow()
  const state = useLive()
  return serverNowOf(now, state.serverNow, state.receivedAt)
}
