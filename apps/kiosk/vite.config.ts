import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type ProxyOptions } from "vite"

// simulator 주소 — 개발(vite)과 미리 보기(vite preview)가 /api · /mqtt를 넘긴다(같은 출처 — CORS 없이 · admin vite.config.ts와 같은 꼴).
// 배포는 VITE_SERVER_URL로 simulator 주소를 직접 쓴다(src/config.ts). @types/node를 더하지 않으려고 process는 globalThis로 읽는다
const env =
  (globalThis as { process?: { env: Record<string, string | undefined> } })
    .process?.env ?? {}
const target = env.VSO_SIMULATOR_URL ?? "http://127.0.0.1:8787"
const proxy: Record<string, ProxyOptions> = {
  "/api": { target, changeOrigin: true },
  "/mqtt": { target, ws: true, changeOrigin: true },
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy },
  preview: { proxy },
  // 소스 맵 — 번들 검사(React · TanStack Query · kriedombu-ui 한 벌 · 진입점 경계)가 읽는다
  build: { sourcemap: true },
})
