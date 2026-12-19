// desktop 개발 실행 시험 — 루트 `pnpm check:desktop`(판정 표 12 층 「desktop·개발」 · 정할 것 9번 — pnpm gate에만 · gate:fast에는 넣지 않음)
// 소스의 main을 Playwright `_electron`으로 띄우고(harness.mjs), 실제 simulator(검토 모드 · 빈 포트)와 kiosk 빌드의 vite preview(CSP 머리글)를
// 이 스크립트 안에서 띄우고 끝에 닫는다(레포 도우미 scripts/lib/flow-env.mjs startSimulator · startPreview — 백그라운드 없음)
// 사례마다 앞에서 시험 약속 리셋(같은 입력 같은 결과 — DT-29) · 실패는 모아 끝에 한 번 · 시험 기록(ctx.note)을 끝에 찍는다
// 사용: pnpm --filter @vso/kiosk build 뒤 `node apps/desktop/test/run.mjs` · ONLY=<ID 조각>,… · REPEAT=n(새 시험 · 고친 시험 10번 — 부하)
// 창은 한 번에 하나(키오스크 창이 화면을 차지한다 — 동시 실행은 하지 않고 REPEAT로 되풀이 · 같은 포트를 쓰는 검사와 함께 돌리지 않음)
// macOS 전용(우선 지원 운영체제 — 플랜 473행). 시험이 도는 동안 키오스크 창이 화면 전체를 덮는다
import { existsSync } from "node:fs"
import { join } from "node:path"
import {
  KIOSK,
  startPreview,
  startSimulator,
} from "../../../scripts/lib/flow-env.mjs"
import { simApi } from "../../../scripts/lib/flow-helpers.mjs"
import { cleanTemps, closeAll } from "./harness.mjs"
import { kioskCases } from "./cases-kiosk.mjs"
import { lifeCases } from "./cases-life.mjs"
import { shellCases } from "./cases-shell.mjs"

if (process.platform !== "darwin") {
  console.error(
    "desktop 개발 실행 시험은 macOS에서만 돈다(우선 지원 운영체제 — 판정 표 12 DT-3)"
  )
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
const all = [...shellCases, ...lifeCases, ...kioskCases]
const cases = only ? all.filter((c) => only.some((o) => c.id.includes(o))) : all
if (!cases.length) {
  console.error(`ONLY에 맞는 사례가 없음: ${only?.join(" · ")}`)
  process.exit(2)
}

const failures = []
const lines = []
const notes = []
const started = Date.now()
const sim = await startSimulator()
const preview = await startPreview(sim.url, { root: KIOSK })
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
          kioskUrl: preview.url,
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
  await preview.stop()
  await sim.stop()
  cleanTemps()
}

const head = `desktop 개발 실행 — 사례 ${cases.length}개 · 반복 ${REPEAT} · ${Math.round((Date.now() - started) / 1000)}초`
if (notes.length) console.log(`시험 기록\n- ${notes.join("\n- ")}`)
if (failures.length) {
  console.error(
    `${head} 실패 ${failures.length}건\n${lines.join("\n")}\n- ${failures.join("\n- ")}`
  )
  process.exitCode = 1
} else console.log(`${head} 통과\n${lines.join("\n")}`)
