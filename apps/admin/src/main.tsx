import "pretendard/dist/web/variable/pretendardvariable.css"
import "./css/index.css"
import {
  AriaRouter,
  LeaveGuard,
  ThemeConfigProvider,
  Toaster,
} from "kriedombu-ui"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import { THEME, defaultToLight } from "./config.ts"
import { messages } from "./messages.ts"
import { navigate } from "./router.ts"
import { RouterLink } from "./router-link.tsx"

document.title = messages.appName
defaultToLight(localStorage)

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
        {/* 고친 값이 있는 양식(A-5)을 떠날 때 묻는다 — 앱 뿌리에 하나(판정 표 18 AR-39) */}
        <LeaveGuard
          navigate={(href, mode) =>
            navigate(href, { replace: mode === "replace" })
          }
        />
      </ThemeConfigProvider>
    </AriaRouter>
  </StrictMode>
)
