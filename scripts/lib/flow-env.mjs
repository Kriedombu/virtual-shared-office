// 화면 흐름 E2E의 환경 — 실제 simulator(검토 모드 · 빈 포트)와 web 빌드 결과(vite preview · /api · /mqtt 프록시) 한 쌍을 띄우고 닫는다
// 꼴의 출처: B2B web `scripts/lib/server.mjs`(startServer — 띄우고 주소 · stop) · 레포 scripts/checks/check-review-off.mjs(node src/main.ts를 포트 0에)
// 백그라운드 실행 없음 — 부른 스크립트가 끝에서 stop()으로 닫는다(레포 CLAUDE.md 「금지 사항」)
import { spawn } from "node:child_process"
import { createRequire } from "node:module"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

export const ROOT = resolve(import.meta.dirname, "../..")
export const WEB = join(ROOT, "apps/web")
export const ADMIN = join(ROOT, "apps/admin")
export const KIOSK = join(ROOT, "apps/kiosk")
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
  // 물려받은 DEMO_MODE만 지운다 — 모듈이 실행 설정으로 준 DEMO_MODE(데모 모드 시험 — 판정 표 10 AD-34 · AD-48)는 남긴다
  const inherited = { ...process.env }
  delete inherited.DEMO_MODE
  const env = {
    ...inherited,
    PORT: String(port),
    HOST: "127.0.0.1",
    REVIEW_MODE: "1",
    ...extraEnv,
  }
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

/**
 * 빌드 결과를 미리 보기로 — /api · /mqtt를 target으로 넘긴다.
 * root · outDir를 주지 않으면 web 빌드(apps/web/dist) · admin은 `{ root: ADMIN }`(dist) · `{ root: ADMIN, outDir: "dist-demo" }`(데모 배포 빌드)
 * port를 주면 그 포트에만(비어 있지 않으면 실패) — 처음엔 닿지 않던 주소가 뒤에 살아나는 시험(판정 표 12 DT-11a)
 */
export async function startPreview(target, { root = WEB, outDir, port } = {}) {
  const preview = await load("vite", "preview")
  const proxy = {
    "/api": { target, changeOrigin: true },
    "/mqtt": { target, ws: true, changeOrigin: true },
  }
  const server = await preview({
    root,
    ...(outDir === undefined ? {} : { build: { outDir } }),
    logLevel: "silent",
    preview: {
      port: port ?? 0,
      host: "127.0.0.1",
      strictPort: port !== undefined,
      proxy,
    },
  })
  return {
    url: server.resolvedUrls.local[0].replace(/\/$/, ""),
    stop: () => server.close(),
  }
}

/**
 * 한 쌍(simulator + 미리 보기). sim.stop() · sim.start()(같은 포트로 다시 띄움)는 흐름 모듈이 부른다(W1-37 · W1-41).
 * 실행 설정(`MOCK_SLOW_MS` 등 — 뜰 때만 읽음)이 다른 모듈은 `useEnv(env)`로 같은 포트에 다시 띄운다(판정 표 08 W2-11 · W2-12 · W2-13).
 * 다음 모듈이 설정을 주지 않으면 실행기가 기본 설정({})으로 되돌린다. 끝나면 close()
 */
export async function startPair({ app = "web" } = {}) {
  let env = {}
  let sim = await startSimulator(0, env)
  const port = sim.port
  // admin 흐름은 admin 빌드 둘(검토 빌드 · 데모 배포 빌드)과 다른 문맥으로 쓰는 web 빌드를 같은 simulator에 붙인다(판정 표 10 AD-15 · AD-25 · AD-33 · AD-48)
  // kiosk 흐름은 kiosk 빌드와 앱을 잇는 흐름용 web · admin 빌드를 같은 simulator에 붙인다(판정 표 11 KI-10 · KI-38 · KI-48 · KI-68)
  const previews =
    app === "admin"
      ? {
          admin: await startPreview(sim.url, { root: ADMIN }),
          adminDemo: await startPreview(sim.url, {
            root: ADMIN,
            outDir: "dist-demo",
          }),
          web: await startPreview(sim.url),
        }
      : app === "kiosk"
        ? {
            kiosk: await startPreview(sim.url, { root: KIOSK }),
            web: await startPreview(sim.url),
            admin: await startPreview(sim.url, { root: ADMIN }),
          }
        : { web: await startPreview(sim.url) }
  const preview = previews[app]
  const bases = Object.fromEntries(
    Object.entries(previews).map(([k, v]) => [k, v.url])
  )
  let running = true
  // 멈췄다 다시 띄울 때 넘길 시험 시계 옮김(ms) — 멈추기 전 시계(`/api/review/clock` shiftMs). 옮기지 않았으면 0이라 넘기지 않음(판정 표 09 W3-81 · 사람이 정할 것 11번)
  let carry = 0
  const same = (a, b) =>
    JSON.stringify(Object.entries(a).sort()) ===
    JSON.stringify(Object.entries(b).sort())
  const pair = {
    base: preview.url,
    bases,
    simUrl: sim.url,
    /** 다시 띄운 뒤 부를 것(실행기가 모듈마다 정함 — 새 세대의 시드 영업 시작 규칙 끄기 · D-069) */
    afterStart: undefined,
    get running() {
      return running
    },
    get env() {
      return env
    },
    /** 흐름 모듈이 멈춤 — 옮긴 시험 시계를 적어 두고 다시 띄울 때 넘긴다(시계를 옮긴 모듈이 다시 뜬 서버에서 시각이 뒤로 가지 않게) */
    async stopSim() {
      carry = await fetch(`${sim.url}/api/review/clock`)
        .then((r) => r.json())
        .then((c) => (Number.isSafeInteger(c?.shiftMs) ? c.shiftMs : 0))
        .catch(() => 0)
      await sim.stop()
      running = false
    },
    async startSim() {
      if (running) return
      sim = await startSimulator(
        port,
        carry === 0 ? env : { ...env, REVIEW_CLOCK_OFFSET_MS: String(carry) }
      )
      carry = 0
      running = true
      // 새 세대의 시드 영업 시작 규칙 끄기 — 실행기가 모듈마다 건다(check-flow-engines · D-069). 다시 뜬 세대도 모듈 앞 리셋과 같은 처음 상태로
      await pair.afterStart?.()
    },
    /** 같은 설정으로 같은 포트에 다시 띄운다 — 시험 약속(/api/review/reset)이 없는 데모 모드 모듈 앞에서 처음 상태를 만든다 */
    async restartSim() {
      if (running) {
        await sim.stop()
        running = false
      }
      carry = 0
      await pair.startSim()
    },
    /** 실행 설정이 다르면 같은 포트로 다시 띄운다(같으면 그대로) */
    async useEnv(next) {
      if (same(env, next) && running) return false
      if (running) {
        await sim.stop()
        running = false
      }
      // 모듈 사이 다시 띄움은 시계를 넘기지 않음(모듈 앞 리셋이 실제 시각으로 되돌림)
      carry = 0
      env = { ...next }
      await pair.startSim()
      return true
    },
    async close() {
      await sim.stop().catch(() => {})
      running = false
      for (const p of Object.values(previews)) await p.stop()
    },
  }
  return pair
}
