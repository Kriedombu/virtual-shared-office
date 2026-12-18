// 시안 고르기 — 화면 쪽(고르기 쪽의 틀 안에 뜬다). 주소 쿼리의 축 값을 <html> 속성으로 걸고 화면 하나를 그린다
// 프리셋(data-preset)은 presets.css(만든 파일) · 밀도 · 모서리는 kriedombu-ui의 <html> 속성 · ④ 어두움은 다크 모드
import "pretendard/dist/web/variable/pretendardvariable.css"
import "../../css/index.css"
import "./presets.css"
import { AriaRouter } from "kriedombu-ui"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { choiceQuery, readChoice, readScreen, type ScreenId } from "./axes.ts"
import { screens } from "./messages.ts"
import { Screen } from "./screens/Screen.tsx"

const params = new URLSearchParams(location.search)
const choice = readChoice(params)
const screen = readScreen(params)
const kiosk = screen === "k2" || screen === "k4"

const html = document.documentElement
const dark = kiosk ? choice.kiosk === "dark" : choice.bg === "dark"
html.dataset.theme = dark ? "dark" : "light"
html.className = dark ? "dark" : "light"
html.dataset.preset = `${choice.bg === "dark" ? "card" : choice.bg}-${choice.color}`
html.dataset.density = kiosk ? "roomy" : choice.density
html.dataset.radius = choice.radius
document.title = screens[screen]

const hrefOf = (s: ScreenId) => `?${choiceQuery(choice, s)}`

const root = document.getElementById("root")
if (!root) throw new Error("#root")
createRoot(root).render(
  <StrictMode>
    <AriaRouter
      navigate={(href) => location.assign(href)}
      locale="ko-KR"
      timeZone="Asia/Seoul"
    >
      <Screen screen={screen} choice={choice} hrefOf={hrefOf} />
    </AriaRouter>
  </StrictMode>
)
