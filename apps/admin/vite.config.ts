import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // 소스 맵 — 번들 검사(React · TanStack Query 한 벌 · 진입점 경계)가 읽는다
  build: { sourcemap: true },
})
