// 팔레트 판정 — 화면 쪽(고르기 쪽의 틀 안에 뜬다). 판정된 시안 축(D-031)에 고른 팔레트(이름 테마 data-kui-theme)를 건다
import "pretendard/dist/web/variable/pretendardvariable.css"
import "../../css/index.css"
import "./palettes.css"
import { AriaRouter } from "kriedombu-ui"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { JUDGED, readScreen, type ScreenId } from "../pick/axes.ts"
import { screens } from "../pick/messages.ts"
import { Screen } from "../pick/screens/Screen.tsx"
import { readPalette } from "./choice.ts"

const params = new URLSearchParams(location.search)
const screen = readScreen(params)
const palette = readPalette(params)
const dark = params.get("mode") === "dark"
const kiosk = screen === "k2" || screen === "k4"

const html = document.documentElement
html.dataset.kuiTheme = palette
html.dataset.theme = dark ? "dark" : "light"
html.className = dark ? "dark" : "light"
html.dataset.density = kiosk ? "roomy" : JUDGED.density
html.dataset.radius = JUDGED.radius
document.title = screens[screen]

const hrefOf = (s: ScreenId) => {
  const p = new URLSearchParams(params)
  p.set("s", s)
  return `?${p.toString()}`
}

const root = document.getElementById("root")
if (!root) throw new Error("#root")
createRoot(root).render(
  <StrictMode>
    <AriaRouter
      navigate={(href) => location.assign(href)}
      locale="ko-KR"
      timeZone="Asia/Seoul"
    >
      <Screen screen={screen} choice={JUDGED} hrefOf={hrefOf} />
    </AriaRouter>
  </StrictMode>
)
