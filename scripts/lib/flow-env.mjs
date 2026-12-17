// 화면 흐름 E2E의 환경 — 실제 simulator(검토 모드 · 빈 포트)와 web 빌드 결과(vite preview · /api · /mqtt 프록시) 한 쌍을 띄우고 닫는다
// 꼴의 출처: B2B web `scripts/lib/server.mjs`(startServer — 띄우고 주소 · stop) · 레포 scripts/checks/check-review-off.mjs(node src/main.ts를 포트 0에)
// 백그라운드 실행 없음 — 부른 스크립트가 끝에서 stop()으로 닫는다(레포 CLAUDE.md 「금지 사항」)
import { spawn } from "node:child_process"
import { createRequire } from "node:module"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

export const ROOT = resolve(import.meta.dirname, "../..")
export const WEB = join(ROOT, "apps/web")
const SIM = join(ROOT, "apps/simulator")

// 도구는 apps/web의 것을 쓴다(루트에는 vite · playwright가 없다)
const req = createRequire(join(WEB, "package.json"))
const pick = (mod, name) => mod[name] ?? mod.default?.[name] ?? mod.default
export const load = async (name, as) =>
  pick(await import(pathToFileURL(req.resolve(name)).href), as)

// 띄운 자식 프로세스 — 실행기가 시간 초과 · 신호로 끝나도 남지 않게 끝에서 모두 닫는다(부모가 죽으면 자식은 init 밑으로 남는다)
const children = new Set()
process.on("exit", () => {
  for (const c of children) if (c.exitCode === null) c.kill("SIGTERM")
})
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"])
  process.once(sig, () => {
    for (const c of children) if (c.exitCode === null) c.kill("SIGTERM")
    process.exit(130)
  })

/**
 * simulator 하나 — REVIEW_MODE=1(시험 약속 · 시험 시계 — B-6) · 포트 0(처음) 또는 정한 포트(다시 띄움 — W1-37 · W1-41)
 * stop()은 SIGTERM 뒤 끝날 때까지 기다린다
 */
export async function startSimulator(port = 0, extraEnv = {}) {
  const env = {
    ...process.env,
    PORT: String(port),
    HOST: "127.0.0.1",
    REVIEW_MODE: "1",
    ...extraEnv,
  }
  delete env.DEMO_MODE
  const child = spawn(process.execPath, ["src/main.ts"], { cwd: SIM, env })
  children.add(child)
  let out = ""
  child.stderr.on("data", (b) => (out += b.toString()))
  const exited = new Promise((done) =>
    child.on("exit", (code) => {
      children.delete(child)
      done(code)
    })
  )
  const actual = await new Promise((done, fail) => {
    child.stdout.on("data", (b) => {
      out += b.toString()
      const m = /"event":"listening","port":(\d+)/.exec(out)
      if (m) done(Number(m[1]))
    })
    void exited.then((code) =>
      fail(
        new Error(
          `simulator가 listening 전에 끝남(${code}): ${out.slice(0, 300)}`
        )
      )
    )
  })
  // 로그는 버린다(관 막힘 방지)
  child.stdout.resume()
  return {
    port: actual,
    url: `http://127.0.0.1:${actual}`,
    async stop() {
      if (child.exitCode === null) child.kill("SIGTERM")
      await exited
    },
  }
}

/** web 빌드 결과를 미리 보기로 — /api · /mqtt를 target으로 넘긴다 */
export async function startPreview(target) {
  const preview = await load("vite", "preview")
  const proxy = {
    "/api": { target, changeOrigin: true },
    "/mqtt": { target, ws: true, changeOrigin: true },
  }
  const server = await preview({
    root: WEB,
    logLevel: "silent",
    preview: { port: 0, host: "127.0.0.1", strictPort: false, proxy },
  })
  return {
    url: server.resolvedUrls.local[0].replace(/\/$/, ""),
    stop: () => server.close(),
  }
}

/**
 * 한 쌍(simulator + 미리 보기). sim.stop() · sim.start()(같은 포트로 다시 띄움)는 흐름 모듈이 부른다(W1-37 · W1-41).
 * 끝나면 close()
 */
export async function startPair() {
  let sim = await startSimulator()
  const port = sim.port
  const preview = await startPreview(sim.url)
  let running = true
  const pair = {
    base: preview.url,
    simUrl: sim.url,
    get running() {
      return running
    },
    async stopSim() {
      await sim.stop()
      running = false
    },
    async startSim() {
      if (running) return
      sim = await startSimulator(port)
      running = true
    },
    async close() {
      await sim.stop().catch(() => {})
      running = false
      await preview.stop()
    },
  }
  return pair
}
