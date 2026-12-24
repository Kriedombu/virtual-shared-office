import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, loadEnv, type Plugin } from "vite"
import { contentSecurityPolicy } from "./src/csp.ts"

// 데모 허브(H-1) — 앱 다섯을 여는 입구 한 쪽. 서버에는 상태 확인 요청 하나만 보낸다(업계 대조 H4)
// 개발 · 미리 보기는 /api를 simulator로 넘긴다(같은 출처). 배포는 VITE_SERVER_URL로 simulator를 직접 부른다(src/config.ts)
const env =
  (globalThis as { process?: { env: Record<string, string | undefined> } })
    .process?.env ?? {}
const target = env.VSO_SIMULATOR_URL ?? "http://127.0.0.1:8787"
const proxy = { "/api": { target, changeOrigin: true } }

/** vite preview 응답 머리글에 CSP — 정책 글은 src/csp.ts 한 함수(키오스크와 같은 꼴). 빌드 결과에 인라인 스크립트가 없다 */
function cspHeader(mode: string): Plugin {
  let root = "."
  return {
    name: "vso-hub-csp",
    configResolved(c) {
      root = c.root
    },
    configurePreviewServer(server) {
      const policy = contentSecurityPolicy({
        serverUrl: loadEnv(mode, root, "VITE_").VITE_SERVER_URL,
      })
      server.middlewares.use((_req, res, next) => {
        res.setHeader("Content-Security-Policy", policy)
        next()
      })
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), cspHeader(mode)],
  server: { proxy },
  preview: { proxy },
  build: { sourcemap: true },
}))
