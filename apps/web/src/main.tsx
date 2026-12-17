import "pretendard/dist/web/variable/pretendardvariable.css"
import "./css/index.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "./App.tsx"
import { messages } from "./messages.ts"

document.title = messages.appName

const root = document.getElementById("root")
if (!root) throw new Error("#root")

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
)
