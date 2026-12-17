// 렌더 검사 — 웹 앱의 빌드 결과를 vite preview로 띄우고 kriedombu-ui render를 돌린 뒤 닫는다(D-005)
// 출처: 첫날 확인 scratch/ui-vite/scripts/render-check.mjs
// 사용: node scripts/checks/render.mjs <앱 폴더>... (레포 루트 기준)
import { spawn } from "node:child_process"
import { createRequire } from "node:module"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

const TIMEOUT_MS = 120_000

async function renderApp(appDir) {
  const root = resolve(appDir)
  // vite는 앱의 것을 쓴다(루트에는 vite가 없다)
  const require = createRequire(join(root, "package.json"))
  const { preview } = await import(pathToFileURL(require.resolve("vite")).href)
  const server = await preview({
    root,
    logLevel: "warn",
    preview: { port: 0, host: "127.0.0.1" },
  })
  try {
    const url = server.resolvedUrls.local[0]
    const bin = join(root, "node_modules", ".bin", "kriedombu-ui")
    return await new Promise((done) => {
      const child = spawn(bin, ["render", url], { cwd: root, stdio: "inherit" })
      const timer = setTimeout(() => {
        console.error(`${appDir}: 시간 초과 — 렌더 검사를 끊습니다`)
        child.kill("SIGTERM")
      }, TIMEOUT_MS)
      child.on("exit", (code) => {
        clearTimeout(timer)
        done(code ?? 1)
      })
    })
  } finally {
    await server.close()
  }
}

const apps = process.argv.slice(2)
if (apps.length === 0) {
  console.error("사용: node scripts/checks/render.mjs <앱 폴더>...")
  process.exit(2)
}
let bad = 0
for (const app of apps) {
  const code = await renderApp(app)
  console.log(`${app}: render exit=${code}`)
  if (code !== 0) bad = 1
}
process.exit(bad)
