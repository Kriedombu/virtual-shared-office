// 화면 흐름 E2E(판정 표 07 「E2E 공통 꼴」) — apps/web/e2e/*.mjs 흐름 모듈을 chromium · firefox · webkit으로 그대로 돌린다
// 꼴의 출처: B2B web `scripts/check-flow-engines.mjs`(모듈 모양 run(ctx) · 모듈마다 앞에서 시험 약속 리셋 · ENGINES · ONLY · PART · 실패를 모아 끝에 한 번)
// - 실제 simulator(REVIEW_MODE=1 · 빈 포트)와 web 빌드 결과(vite preview — /api · /mqtt 프록시) 한 쌍을 이 스크립트 안에서 띄우고 끝에 닫는다(백그라운드 없음)
// - 엔진과 무관한 서버 판정이 중심인 모듈은 `export const only = "chromium"`(B2B 머리 「크롬만」) — 다른 엔진에서는 건너뛰고 끝 줄에 적는다
// - 시험 기록: 모듈이 ctx.note()로 시드 · 시나리오 · 걸린 조건(늦춤 · 끊은 때 · 잰 값)을 남긴다(플랜 182행 · W1-49) — 끝에 모아 찍는다
// - 부하(새 시험 10번): REPEAT=n(모듈마다 n번) · WORKERS=n(한 쌍씩 n개를 함께 — 쌍마다 simulator 포트가 달라 서로 겹치지 않음 · 사람이 정할 것 11번)
// 사용: pnpm build 뒤 `node scripts/check-flow-engines.mjs` · ENGINES=chromium · ONLY=01-login.mjs,… · PART=1/3
//   브라우저가 없으면 `pnpm --filter @vso/web exec playwright install chromium firefox webkit`
import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

import * as helpers from "./lib/flow-helpers.mjs"
import { load, startPair, WEB } from "./lib/flow-env.mjs"

const MODULES = join(WEB, "e2e")
const ENGINES = (process.env.ENGINES ?? "chromium,firefox,webkit")
  .split(",")
  .map((e) => e.trim())
  .filter(Boolean)
const REPEAT = Number(process.env.REPEAT ?? 1)
const WORKERS = Number(process.env.WORKERS ?? 1)
const MODULE_TIMEOUT_MS = Number(process.env.MODULE_TIMEOUT_MS ?? 240_000)

const unknown = ENGINES.filter(
  (e) => !["chromium", "firefox", "webkit"].includes(e)
)
if (!ENGINES.length || unknown.length) {
  console.error(
    `ENGINES는 chromium · firefox · webkit 중에서 — 받은 값 ${process.env.ENGINES}`
  )
  process.exit(2)
}
if (!existsSync(join(WEB, "dist/index.html"))) {
  console.error(
    "apps/web/dist가 없습니다 — pnpm --filter @vso/web build 뒤에 돕니다"
  )
  process.exit(2)
}

const only = process.env.ONLY?.split(",").map((f) => f.trim())
const allFiles = readdirSync(MODULES)
  .filter((f) => /^\d.*\.mjs$/.test(f) && (!only || only.includes(f)))
  .sort()
// PART=k/n — 이름 차례로 n 토막 가운데 k번째(한 명령이 10분을 넘지 않게)
const part = process.env.PART?.match(/^(\d+)\/(\d+)$/)
if (process.env.PART && (!part || +part[1] < 1 || +part[1] > +part[2])) {
  console.error(`PART는 k/n 꼴(1 ≤ k ≤ n) — 받은 값 ${process.env.PART}`)
  process.exit(2)
}
const files = part
  ? allFiles.filter(
      (_, i) => Math.floor((i * +part[2]) / allFiles.length) === +part[1] - 1
    )
  : allFiles

const playwright = {
  chromium: await load("playwright", "chromium"),
  firefox: await load("playwright", "firefox"),
  webkit: await load("playwright", "webkit"),
}
const AxeBuilder = await load("@axe-core/playwright", "AxeBuilder")
const checkRender = await load("kriedombu-ui/testing", "checkRender")

const mods = []
for (const file of files) {
  const mod = await import(pathToFileURL(join(MODULES, file)).href)
  if (typeof mod.run !== "function") {
    console.error(`${file}: export async function run(ctx)이 없다`)
    process.exit(2)
  }
  mods.push({ file, mod })
}

/** 실패 글 한 줄 — 첫 줄 + Playwright 시간 초과면 기다린 대상(「waiting for …」 줄)을 덧붙여 어느 단언이 멈췄는지 보이게 */
function brief(e) {
  if (!(e instanceof Error)) return String(e)
  const [first, ...rest] = e.message.split("\n")
  const waiting = rest
    .map((l) => l.trim())
    .find((l) => /^- waiting for /.test(l))
  return waiting ? `${first} ${waiting.slice(2)}` : first
}

const failures = []
// 흐름 모듈이 기다리지 않은 약속(route 손잡이 등)의 실패는 실행기를 멈추지 않고 실패로 모은다
process.on("unhandledRejection", (e) =>
  failures.push(`기다리지 않은 실패: ${brief(e)}`)
)
const lines = []
const notes = []
const started = Date.now()

/** 한 모듈 한 번 — 쌍 하나 · 브라우저 하나 */
async function runOne(pair, browser, engine, { file, mod }, round) {
  const where = `[${engine}${REPEAT > 1 ? ` #${round}` : ""}] ${mod.name ?? file}(${file})`
  if (!pair.running) await pair.startSim()
  const api = helpers.simApi(pair.simUrl)
  const r0 = await api.reset()
  if (r0.movedPastDailyReset)
    notes.push(
      `${where} — 실제 시각이 04:00 되돌림 한 시간 앞이라 시험 시계를 04:00:30으로 옮기고 시작`
    )
  const contexts = []
  const errors = []
  const ctx = {
    ...helpers,
    engine,
    browser,
    base: pair.base,
    sim: pair,
    api,
    AxeBuilder,
    checkRender,
    note: (text) => notes.push(`${where} — ${text}`),
    /** 새 문맥 · 페이지(모듈 끝에서 닫힘) — 콘솔 오류 · 페이지 오류를 모은다 */
    async open(options = {}) {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        locale: "ko-KR",
        ...options,
      })
      contexts.push(context)
      const page = await context.newPage()
      page.on("pageerror", (e) =>
        errors.push(`페이지 오류 ${String(e).slice(0, 200)}`)
      )
      return { context, page }
    },
  }
  const t0 = Date.now()
  let timer
  try {
    await Promise.race([
      mod.run(ctx),
      new Promise((_, fail) => {
        timer = setTimeout(
          () => fail(new Error(`시간 초과 ${MODULE_TIMEOUT_MS}ms`)),
          MODULE_TIMEOUT_MS
        )
      }),
    ])
    if (errors.length) throw new Error(errors.join(" · "))
    return { ok: true, secs: (Date.now() - t0) / 1000 }
  } catch (e) {
    failures.push(`${where}: ${brief(e)}`)
    return { ok: false, secs: (Date.now() - t0) / 1000 }
  } finally {
    clearTimeout(timer)
    for (const c of contexts) await c.close().catch(() => {})
  }
}

const pairs = []
try {
  for (let i = 0; i < WORKERS; i++) pairs.push(await startPair())
  for (const engine of ENGINES) {
    const start = Date.now()
    // 쌍(워커)마다 브라우저 하나 — Playwright Test의 워커 꼴(워커 프로세스마다 자기 브라우저). 한 브라우저를 함께 쓰면
    // 무거운 페이지(1,000대 axe)가 브라우저 프로세스를 붙잡아 다른 쌍의 시간 창 시험까지 늦췄다(검증기록 7)
    const browsers = await Promise.all(
      pairs.map(() => playwright[engine].launch())
    )
    const version = browsers[0].version()
    const skipped = []
    let passed = 0
    let total = 0
    const jobs = []
    for (const m of mods) {
      if (m.mod.only && m.mod.only !== engine) {
        skipped.push(m.file)
        continue
      }
      for (let round = 1; round <= REPEAT; round++) jobs.push([m, round])
    }
    let next = 0
    try {
      await Promise.all(
        pairs.map(async (pair, i) => {
          while (next < jobs.length) {
            const [m, round] = jobs[next++]
            total++
            const r = await runOne(pair, browsers[i], engine, m, round)
            if (r.ok) passed++
            lines.push(
              `  ${engine} ${m.file}${REPEAT > 1 ? ` #${round}` : ""} ${r.ok ? "통과" : "실패"} ${r.secs.toFixed(1)}초`
            )
          }
        })
      )
    } finally {
      for (const b of browsers) await b.close().catch(() => {})
    }
    lines.push(
      `${engine} ${version} — ${passed}/${total} · ${Math.round((Date.now() - start) / 1000)}초${skipped.length ? `(크롬만 — 건너뜀 ${skipped.join(" · ")})` : ""}`
    )
  }
} catch (e) {
  failures.push(`실행 오류: ${brief(e)}`)
} finally {
  for (const p of pairs) await p.close().catch(() => {})
}

const secs = Math.round((Date.now() - started) / 1000)
const head = `흐름 엔진 셋 — apps/web/e2e ${files.length}개 · 반복 ${REPEAT} · 동시 쌍 ${WORKERS} · ${secs}초`
if (notes.length) console.log(`시험 기록\n- ${notes.join("\n- ")}`)
// 끝 코드는 exitCode로 — process.exit()는 파이프로 넘기는 중인 출력을 버린다(Node 문서 process.exit · 부하 10번 기록 끝이 잘린 적 있음)
if (failures.length) {
  console.error(
    `${head} 실패 ${failures.length}건\n${lines.join("\n")}\n- ${failures.join("\n- ")}`
  )
  process.exitCode = 1
} else console.log(`${head} 통과\n${lines.join("\n")}`)
