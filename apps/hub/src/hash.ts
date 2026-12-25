import { useEffect, useLayoutEffect, useRef } from "react"

/**
 * 다른 앱에서 `허브/#mobile`처럼 패널 자리로 들어오면 그린 뒤 그 패널로 옮긴다 — 브라우저의 해시 스크롤은 React가 그리기 전에 끝나
 * 맨 위에 머물렀다(키오스크 「모바일 앱 — QR · 설치 파일」 · 사용자 2026-12-26 「앵커 링크가 안되어있나? 스크롤이 최상단이야.」 · D-104).
 * 서버 알림 높이가 바뀌어도(확인 중 → 깨우는 중 → 준비) `key`가 바뀔 때마다 다시 맞추고, 사람이 스크롤 · 누름 · 키를 쓰면 그만둔다
 */
export function useHashTarget(key: unknown): void {
  const held = useRef(true)
  useEffect(() => {
    const stop = () => {
      held.current = false
    }
    const kinds = ["wheel", "touchstart", "keydown", "pointerdown"] as const
    for (const k of kinds) addEventListener(k, stop, { passive: true })
    return () => {
      for (const k of kinds) removeEventListener(k, stop)
    }
  }, [])
  useLayoutEffect(() => {
    if (!held.current) return
    const id = decodeURIComponent(location.hash.slice(1))
    if (id === "") return
    document.getElementById(id)?.scrollIntoView({ block: "start" })
  }, [key])
}
