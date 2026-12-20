// 공개 배포 꼴을 이 기계에서 — 연기 시험 로컬(`pnpm smoke:local`) · 대표 화면(`pnpm capture:screens`)이 함께 쓴다(판정 표 13 DR-25 · DR-30)
// - 앱 셋: 공개 배포와 같은 빌드(admin `--mode demo` — scripts/deploy/targets.mjs)를 `apps/<앱>/<outDir>`(git이 무시하는 dist-*)에 · VITE_SERVER_URL = 로컬 서버 · 다른 앱 주소 = 로컬 정적 서버
// - 정적 서버 셋: 앱마다 레포의 vercel.json대로(scripts/lib/static-vercel.mjs) — CSP의 서버 출처만 로컬 서버로 바꿈(vercel-config withServer)
// - simulator: 공개 배포의 환경 변수(render.yaml)와 같은 꼴 — DEMO_MODE=1 · REVIEW_MODE=0 · ALLOWED_ORIGINS = 정적 서버 셋
// 정적 서버를 먼저 띄워(주소가 정해져야 빌드에 넣음) 빌드가 끝날 때까지 설정을 늦게 정한다. 끝나면 stop()이 모두 닫는다
import { spawn } from "node:child_process"
import { join } from "node:path"

import { APPS, crossLinks } from "../deploy/targets.mjs"
import { ROOT, readConfig, withServer } from "../deploy/vercel-config.mjs"
import { startSimulator } from "./flow-env.mjs"
import { startStatic } from "./static-vercel.mjs"

/** @returns {Promise<{ urls: { web: string, admin: string, kiosk: string, server: string }, stop: () => Promise<void> }>} */
export async function startLocalPublic({ outDir, log = () => {} }) {
  const statics = {}
  const configs = {}
  let sim
  const stop = async () => {
    for (const s of Object.values(statics)) await s.stop()
    if (sim) await sim.stop()
  }
  try {
    for (const app of Object.keys(APPS))
      statics[app] = await startStatic(
        join(ROOT, APPS[app].dir, outDir),
        () => configs[app] ?? readConfig(app)
      )
    sim = await startSimulator(0, {
      REVIEW_MODE: "0",
      DEMO_MODE: "1",
      ALLOWED_ORIGINS: Object.values(statics)
        .map((s) => s.url)
        .join(","),
    })
    for (const [app, a] of Object.entries(APPS)) {
      const started = Date.now()
      const code = await new Promise((done) => {
        const args = ["--filter", a.pkg, "exec", "vite", "build"]
        args.push("--outDir", outDir, "--emptyOutDir")
        if (a.mode !== undefined) args.push("--mode", a.mode)
        const child = spawn("pnpm", args, {
          cwd: ROOT,
          stdio: ["ignore", "ignore", "inherit"],
          env: {
            ...process.env,
            VITE_SERVER_URL: sim.url,
            ...crossLinks({
              web: statics.web.url,
              admin: statics.admin.url,
              kiosk: statics.kiosk.url,
            }),
          },
        })
        child.on("exit", (c) => done(c))
      })
      if (code !== 0) throw new Error(`${app} 빌드 실패(${code})`)
      configs[app] = await withServer(app, readConfig(app), sim.url)
      log("build", { app, ms: Date.now() - started })
    }
  } catch (e) {
    await stop()
    throw e
  }
  return {
    urls: {
      web: statics.web.url,
      admin: statics.admin.url,
      kiosk: statics.kiosk.url,
      server: sim.url,
    },
    stop,
  }
}
