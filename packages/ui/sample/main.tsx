// 견본 쪽 시작 — 주소의 theme=dark면 다크(U-16 다크에서도 axe 0)
import "pretendard/dist/web/variable/pretendardvariable.css"
// 웹 앱과 같은 순서: 공통 앞부분(레이어 → HeroUI → 패키지) → 테마(D-005 · D-024)
import "@vso/config/web.css"
import "@vso/config/theme.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { Sample } from "./Sample.tsx"
import { messages } from "./messages.ts"

const mode =
  new URLSearchParams(location.search).get("theme") === "dark"
    ? "dark"
    : "light"
document.documentElement.dataset.theme = mode
document.documentElement.className = mode
document.title = messages.title

const root = document.getElementById("root")
if (!root) throw new Error("#root")

createRoot(root).render(
  <StrictMode>
    <Sample />
  </StrictMode>
)
