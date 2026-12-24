// desktop 시험 실행기 — 층 a 개발 실행 `pnpm check:desktop`(= node apps/desktop/test/run.mjs) ·
// 층 b 묶은 앱 `pnpm check:desktop:packed`(= … run.mjs --packed) — 판정 표 12 · 정할 것 9번(둘 다 pnpm gate에만 · gate:fast에는 넣지 않음 · b는 gate 끝)
// 실제 simulator(검토 모드 · 빈 포트)와 kiosk 빌드의 미리 보기(CSP 머리글 — a는 http · b는 https)를 이 스크립트 안에서 띄우고 끝에 닫는다
// (레포 도우미 scripts/lib/flow-env.mjs · 층 객체 layers.mjs — 백그라운드 없음). 사례(cases-*.mjs)는 두 층이 함께 쓰고 ID만 층을 단다
// b는 먼저 묶는다(pack.mjs — 배포판 release · 시험 갈래 test, 허용 출처 layers.mjs PACKED_ORIGIN) → Fuses 검사(fuses.mjs) → 사례.
//   SKIP_PACK=1이면 묶지 않고 dist-pack의 것을 쓴다(같은 소스로 되풀이할 때만)
// 사례마다 앞에서 시험 약속 리셋(같은 입력 같은 결과 — DT-29) · 실패는 모아 끝에 한 번 · 시험 기록(ctx.note)을 끝에 찍는다
// 사용: pnpm --filter @vso/kiosk build 뒤 · ONLY=<ID 조각>,… · REPEAT=n(새 시험 · 고친 시험 10번 — 부하)
// 창은 한 번에 하나(키오스크 창이 화면을 차지한다 — 동시 실행은 하지 않고 REPEAT로 되풀이 · 같은 포트를 쓰는 검사와 함께 돌리지 않음)
// 운영체제: 개발 실행은 어디서나 · 묶은 앱은 platform.mjs에 그 운영체제 칸이 있을 때. 시험이 도는 동안 키오스크 창이 화면 전체를 덮는다
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { join } from "node:path"
import { KIOSK, startSimulator } from "../../../scripts/lib/flow-env.mjs"
import { simApi } from "../../../scripts/lib/flow-helpers.mjs"
import { checkFuses } from "./fuses.mjs"
import { platformSpec } from "../platform.mjs"
import { cleanTemps, closeAll, DESKTOP } from "./harness.mjs"
import { kioskCases } from "./cases-kiosk.mjs"
import { lifeCases } from "./cases-life.mjs"
import { devLayer, packedLayer, PACKED_ORIGIN } from "./layers.mjs"
import { shellCases } from "./cases-shell.mjs"

const packed = process.argv.includes("--packed")
const L = packed ? "b" : "a"
const what = packed ? "desktop 묶은 앱" : "desktop 개발 실행"

// 개발 실행(a)은 어느 운영체제에서나 돈다 · 묶은 앱(b)은 그 운영체제 칸(platform.mjs)이 있어야 한다
if (packed)
  try {
    platformSpec()
  } catch (e) {
    console.error(`${what} — ${/** @type {Error} */ (e).message}`)
    process.exit(2)
  }
if (!existsSync(join(KIOSK, "dist/index.html"))) {
  console.error(
    "apps/kiosk/dist가 없습니다 — pnpm --filter @vso/kiosk build 뒤에 돕니다"
  )
  process.exit(2)
}

const REPEAT = Number(process.env.REPEAT ?? 1)
const CASE_TIMEOUT_MS = Number(process.env.CASE_TIMEOUT_MS ?? 240_000)
const only = process.env.ONLY?.split(",")
  .map((s) => s.trim())
  .filter(Boolean)
const all = [...shellCases(L), ...lifeCases(L), ...kioskCases(L)].filter(
  (c) => !c.layers || c.layers.includes(L)
)
const cases = only ? all.filter((c) => only.some((o) => c.id.includes(o))) : all
if (!cases.length) {
  console.error(`ONLY에 맞는 사례가 없음: ${only?.join(" · ")}`)
  process.exit(2)
}

const failures = []
const skipped = []
const lines = []
const notes = []
const started = Date.now()

if (packed) {
  // 묶기 — 배포판 · 시험 갈래(같은 허용 출처 · 다른 것은 Fuse 하나 — forge.config.js TEST_ONLY_FUSES)
  if (process.env.SKIP_PACK !== "1")
    for (const pack of ["release", "test"]) {
      const t0 = Date.now()
      const r = spawnSync(process.execPath, ["pack.mjs", "package"], {
        cwd: DESKTOP,
        env: {
          ...process.env,
          VSO_DESKTOP_PACK: pack,
          VSO_DESKTOP_KIOSK_URL: PACKED_ORIGIN,
        },
        encoding: "utf8",
      })
      if (r.status !== 0) {
        console.error(
          `${what} — 묶기(${pack}) 실패 종료 ${r.status}\n${(r.stdout + r.stderr).slice(-2000)}`
        )
        process.exit(1)
      }
      lines.push(
        `  묶음 ${pack} ${((Date.now() - t0) / 1000).toFixed(1)}초 — ${PACKED_ORIGIN}`
      )
    }
  // Fuses(DT-24) — 사례보다 먼저 · 실패도 모아 끝에
  const t0 = Date.now()
  const fuseFailures = await checkFuses({ note: (t) => notes.push(t) })
  failures.push(...fuseFailures.map((f) => `DT-24 Fuses: ${f}`))
  lines.push(
    `  ${fuseFailures.length ? "실패" : "통과"} ${((Date.now() - t0) / 1000).toFixed(1)}초 DT-24 Fuses — 읽은 값 · 서명 · 실행 확인`
  )
}

const sim = await startSimulator()
const layer = packed ? await packedLayer(sim.url) : await devLayer(sim.url)
const api = simApi(sim.url)
try {
  for (let round = 1; round <= REPEAT; round++) {
    for (const c of cases) {
      const where = `${c.id} ${c.name}${REPEAT > 1 ? ` #${round}` : ""}`
      const t0 = Date.now()
      let timer
      try {
        await api.reset()
        const ctx = {
          ...layer,
          simUrl: sim.url,
          api,
          // scripts/lib/flow-kiosk.mjs 도우미가 받는 꼴(ctx.api · ctx.sim.simUrl)
          flow: { api, sim: { simUrl: sim.url } },
          note: (t) =>
            notes.push(`${c.id}${REPEAT > 1 ? ` #${round}` : ""} — ${t}`),
        }
        await Promise.race([
          c.run(ctx),
          new Promise((_, fail) => {
            timer = setTimeout(
              () => fail(new Error(`시간 초과 ${CASE_TIMEOUT_MS}ms`)),
              CASE_TIMEOUT_MS
            )
          }),
        ])
        lines.push(`  통과 ${((Date.now() - t0) / 1000).toFixed(1)}초 ${where}`)
      } catch (e) {
        const msg = e instanceof Error ? e.message.split("\n")[0] : String(e)
        // 이 환경에서 잴 수 없는 사례(skip — 까닭과 대신 잰 것을 글로) — 실패도 통과도 아님
        if (/** @type {{ skip?: boolean }} */ (e)?.skip) {
          skipped.push(`${where}: ${msg}`)
          lines.push(
            `  건넘 ${((Date.now() - t0) / 1000).toFixed(1)}초 ${where}`
          )
          continue
        }
        failures.push(`${where}: ${msg}`)
        lines.push(`  실패 ${((Date.now() - t0) / 1000).toFixed(1)}초 ${where}`)
      } finally {
        clearTimeout(timer)
        await closeAll()
      }
    }
  }
} finally {
  await closeAll()
  await layer.stop()
  await sim.stop()
  cleanTemps()
}

const head = `${what} — 사례 ${cases.length}개 · 반복 ${REPEAT} · ${Math.round((Date.now() - started) / 1000)}초${skipped.length ? ` · 건넘 ${skipped.length}` : ""}`
if (notes.length) console.log(`시험 기록\n- ${notes.join("\n- ")}`)
if (skipped.length)
  console.log(`건넘(이 환경에서 잴 수 없음)\n- ${skipped.join("\n- ")}`)
if (failures.length) {
  console.error(
    `${head} 실패 ${failures.length}건\n${lines.join("\n")}\n- ${failures.join("\n- ")}`
  )
  process.exitCode = 1
} else console.log(`${head} 통과\n${lines.join("\n")}`)
