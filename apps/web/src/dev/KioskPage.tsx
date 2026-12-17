// 문 앞 현황판 견본 쪽(/_dev/theme/kiosk) — 1280×800 창 하나가 틀이다. 테마 · 밀도는 주소(ktheme · kdensity), 모드는 라이트 고정
import { useTheme } from "kriedombu-ui"
import { useLayoutEffect, useState } from "react"
import { KioskSample } from "./KioskSample.tsx"
import { applyHtml, readPicked } from "./options.ts"

export function KioskPage() {
  const [picked] = useState(() => readPicked(window.location.search))
  const { setMode } = useTheme()

  useLayoutEffect(() => {
    applyHtml(picked.kioskTheme, picked.kioskDensity)
    setMode("light")
  }, [picked.kioskTheme, picked.kioskDensity, setMode])

  return <KioskSample />
}
