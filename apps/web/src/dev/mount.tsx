// 개발 전용 쪽의 입구 — main.tsx가 개발 서버에서만 동적으로 불러온다. 프로덕션 번들에는 이 폴더가 들어가지 않는다
import "./dev.css"
import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { KioskPage } from "./KioskPage.tsx"
import { devMessages } from "./messages.ts"
import { KIOSK_PATH } from "./options.ts"
import { ThemePickerPage } from "./ThemePickerPage.tsx"

export function mount(root: HTMLElement) {
  document.title = devMessages.pageTitle
  const isKiosk = window.location.pathname.startsWith(KIOSK_PATH)
  createRoot(root).render(
    <StrictMode>{isKiosk ? <KioskPage /> : <ThemePickerPage />}</StrictMode>
  )
}
