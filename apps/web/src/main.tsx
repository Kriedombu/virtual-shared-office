import "pretendard/dist/web/variable/pretendardvariable.css"
import "./css/index.css"
import { AriaRouter, ThemeConfigProvider, Toaster } from "kriedombu-ui"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import { THEME, defaultToLight } from "./config.ts"
import { messages } from "./messages.ts"
import { navigate } from "./router.ts"
import { RouterLink } from "./router-link.tsx"
import { installListDismiss } from "./shell/list-dismiss.ts"

document.title = messages.appName
defaultToLight(localStorage)
// 열린 고르기 목록 밖 누름은 그 목록만 닫음 — 안내(Tour)의 window 캡처 듣개보다 먼저 걸려야 해서 첫 그림 전에(K-32 · D-096)
installListDismiss(window)

const root = document.getElementById("root")
if (!root) throw new Error("#root")

createRoot(root).render(
  <StrictMode>
    <AriaRouter
      navigate={(href) => navigate(href)}
      link={RouterLink}
      locale="ko-KR"
      timeZone="Asia/Seoul"
    >
      <ThemeConfigProvider config={THEME}>
        <App />
        <Toaster data-part="toasts" />
      </ThemeConfigProvider>
    </AriaRouter>
  </StrictMode>
)
