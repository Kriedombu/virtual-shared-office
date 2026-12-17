// 개발 전용 견본 쪽(판정 표 06 U-13 · U-15 · U-16) — 웹 앱과 같은 플러그인(React · Tailwind — @heroui/styles가 Tailwind를 부른다)
// 어느 앱 번들에도 들어가지 않는다. 띄우기: pnpm --filter @vso/ui sample · 게이트: pnpm check:ui(빌드 결과를 띄워 Playwright로 잰다)
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // 소스 맵 — check:ui가 번들의 React · react-dom · kriedombu-ui 한 벌을 본다(U-12)
  build: { sourcemap: true },
})
