// REST 주기 요청(목록 다시 받기) 한 곳 — 화면은 setInterval로 직접 다시 받지 않고 이 훅을 쓴다(린트가 막음 · @vso/config/eslint-web pollSelectors)
// 숨겨 실시간 연결을 놓은 동안(released)은 멈춘다 — 숨긴 탭이 서버를 깨워 두지 않게(realtime mayPoll · 판정 표 13 DR-14 · 검증기록 13 §11-2)
// 주기 안 다시 받기는 진행 중인 조회를 끊지 않는다(cancelRefetch false — W1-58 · 검증기록 07 §13)
import { mayPoll } from "@vso/realtime/browser"
import { useEffect } from "react"
import type { RealtimeSnapshot } from "./types.ts"

type Refetch = (options?: { readonly cancelRefetch?: boolean }) => unknown

/** active(화면마다의 조건)이고 연결을 놓지 않은 동안 ms마다 refetch */
export function useServerPoll(
  snap: Pick<RealtimeSnapshot, "phase">,
  active: boolean,
  ms: number,
  refetch: Refetch
): void {
  const on = active && mayPoll(snap)
  useEffect(() => {
    if (!on) return
    const id = setInterval(() => void refetch({ cancelRefetch: false }), ms)
    return () => clearInterval(id)
  }, [on, ms, refetch])
}
