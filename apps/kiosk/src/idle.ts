// 손대지 않음 — 일정 시간 누름 · 키 · 입력이 없으면 처음 화면으로(판정 표 11 KI-46 · D-010 5번 60초 · 플랜 472행)
// 문서 전체의 사건을 붙잡는 쪽(capture)에서 센다 — 대화상자(포털) 안의 입력도 손댐이다. 손댄 때부터 다시 센다
import { useEffect, useRef } from "react"

const EVENTS = ["pointerdown", "keydown", "input", "wheel"] as const

/** 켜져 있는 동안 ms만큼 손대지 않으면 onIdle 한 번 — 다시 손대면 다시 셈 */
export function useIdle(active: boolean, ms: number, onIdle: () => void): void {
  const handler = useRef(onIdle)
  useEffect(() => {
    handler.current = onIdle
  }, [onIdle])
  useEffect(() => {
    if (!active) return
    let id: ReturnType<typeof setTimeout> | undefined
    const arm = () => {
      if (id !== undefined) clearTimeout(id)
      id = setTimeout(() => {
        id = undefined
        handler.current()
      }, ms)
    }
    arm()
    for (const e of EVENTS) document.addEventListener(e, arm, true)
    return () => {
      if (id !== undefined) clearTimeout(id)
      for (const e of EVENTS) document.removeEventListener(e, arm, true)
    }
  }, [active, ms])
}
