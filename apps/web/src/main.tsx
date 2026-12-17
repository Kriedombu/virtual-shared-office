import "pretendard/dist/web/variable/pretendardvariable.css"
import "./css/index.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import { messages } from "./messages.ts"

document.title = messages.appName

const root = document.getElementById("root")
if (!root) throw new Error("#root")

// 테마 고르기 쪽(/_dev/theme)은 개발 서버에서만 — import.meta.env.DEV가 거짓인 빌드에서는 이 갈래와 src/dev/가 번들에서 빠진다(납품 전 src/dev/ 삭제)
if (import.meta.env.DEV && window.location.pathname.startsWith("/_dev/")) {
  void import("./dev/mount.tsx").then((dev) => dev.mount(root))
} else {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  )
}
