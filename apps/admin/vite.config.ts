import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { defineConfig, loadEnv, type Plugin, type ProxyOptions } from "vite"
import { contentSecurityPolicy } from "./src/csp.ts"

// simulator 주소 — 개발(vite)과 미리 보기(vite preview)가 /api · /mqtt를 넘긴다(같은 출처 — CORS 없이).
// 배포는 VITE_SERVER_URL로 simulator 주소를 직접 쓴다(src/config.ts). @types/node를 더하지 않으려고 process는 globalThis로 읽는다
const env =
  (globalThis as { process?: { env: Record<string, string | undefined> } })
    .process?.env ?? {}
const target = env.VSO_SIMULATOR_URL ?? "http://127.0.0.1:8787"
const proxy: Record<string, ProxyOptions> = {
  "/api": { target, changeOrigin: true },
  "/mqtt": { target, ws: true, changeOrigin: true },
}

/** 빌드 결과 HTML의 인라인 스크립트(src 없는 <script>) 해시 — 'sha256-…'(따옴표 없이) · kiosk vite.config.ts와 같은 꼴 */
export function inlineScriptHashes(html: string): string[] {
  return [
    ...html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi),
  ]
    .map((m) => m[1] ?? "")
    .filter((body) => body.trim() !== "")
    .map(
      (body) => `sha256-${createHash("sha256").update(body).digest("base64")}`
    )
}

/**
 * vite preview 응답 머리글에 CSP(판정 표 13 DR-9 · 사람이 정할 것 4번 — kiosk와 같은 꼴) — 정책 글은 src/csp.ts 한 함수.
 * 인라인 스크립트가 빌드 결과에 있으면 해시를 넣는다(그 빌드 폴더의 index.html을 뜰 때 한 번 읽음 — dist · dist-demo).
 * 개발 서버(vite)에는 걸지 않는다(HMR 인라인 스크립트)
 */
function cspHeader(mode: string): Plugin {
  let outDir = "dist"
  let root = "."
  return {
    name: "vso-admin-csp",
    configResolved(c) {
      root = c.root
      outDir = resolve(c.root, c.build.outDir)
    },
    configurePreviewServer(server) {
      const html = readFileSync(join(outDir, "index.html"), "utf8")
      const policy = contentSecurityPolicy({
        serverUrl: loadEnv(mode, root, "VITE_").VITE_SERVER_URL,
        scriptHashes: inlineScriptHashes(html),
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
  // 소스 맵 — 번들 검사(React · TanStack Query · kriedombu-ui 한 벌 · 진입점 경계)가 읽는다
  build: { sourcemap: true },
}))
