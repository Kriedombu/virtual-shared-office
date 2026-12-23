// 주기 요청은 헬스체크 하나만(판정 표 13 DR-7 — D-073으로 바뀜) — 정적 검사
// 무료 서버(Render)는 들어오는 것이 15분 없으면 잠든다. 처음에는 깨워 두지 않기로 했으나(전달문 5-1 · D-010 2번)
// 사용자 지시(2026-12-23 — 콜드 스타트 방지)로 14분마다 헬스체크 하나를 둔다(D-073). 그 하나 말고는 여전히 막는다:
//   1. CI(.github/workflows/*.yml)의 schedule은 `health-check.yml` 하나 · 예약 `*/14 * * * *` 하나 · 부르는 명령 `node scripts/health-check.mjs`만
//   2. vercel.json에 crons 없음
//   3. render.yaml에 cron · worker 서비스와 healthCheckPath(Render가 주기로 부름) 없음
//   4. 레포 글(문서 · 이 검사 · 그 시험 빼고)에 바깥 주기 호출 서비스 · 깨워 두기 낱말 없음(WAKE_WORDS)
//   5. 서버 스스로 헬스체크(D-078 — GitHub 예약이 몇 시간씩 돌지 않아 더함)는 `apps/simulator/src/self-health.ts` 하나 · 주기 14분 그대로.
//      서버 코드(apps/simulator/src)에서 바깥으로 부르는 fetch는 그 파일에만
// 화면의 MQTT Keep Alive 10초는 보이는 동안의 연결 유지이고 숨긴 탭 2분 · 뒤로 간 앱 30초에 놓는다(D-010 2번 — packages/realtime 시험 R-20이 봄)
// 사용: `pnpm check:wake`(루트 `pnpm test`가 같은 함수를 부름 — gate:fast) · 0 = 허용한 꼴뿐 · 1 = 그 밖의 주기 요청
import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { join, relative, resolve } from "node:path"

import yaml from "js-yaml"

/** 허용한 헬스체크 하나(D-073) — 이 파일 · 이 예약 · 이 명령만 */
export const HEALTH = {
  file: ".github/workflows/health-check.yml",
  cron: "*/14 * * * *",
  run: "node scripts/health-check.mjs",
}

/** 워크플로 하나의 schedule이 허용한 헬스체크 꼴인지 — 아니면 까닭 목록 */
function healthProblems(f, doc, on) {
  if (f !== HEALTH.file)
    return ["CI에 schedule(주기 실행) — 헬스체크 파일이 아님"]
  const problems = []
  const crons = (on.schedule ?? []).map((s) => s?.cron)
  if (crons.length !== 1 || crons[0] !== HEALTH.cron)
    problems.push(
      `헬스체크 예약이 ${HEALTH.cron} 하나가 아님(${crons.join(" · ")})`
    )
  const runs = Object.values(doc.jobs ?? {}).flatMap((j) =>
    (j?.steps ?? [])
      .filter((st) => st?.run !== undefined)
      .map((st) => String(st.run).trim())
  )
  if (runs.length !== 1 || runs[0] !== HEALTH.run)
    problems.push(
      `헬스체크가 부르는 명령이 ${HEALTH.run} 하나가 아님(${runs.join(" · ")})`
    )
  return problems
}

/** 서버 스스로 헬스체크 하나(D-078) — 이 파일 · 이 주기만 */
export const SELF = {
  file: "apps/simulator/src/self-health.ts",
  every: "export const SELF_HEALTH_MS = 14 * 60 * 1000",
}

export const WAKE_WORDS =
  /uptimerobot|cron-job\.org|betteruptime|freshping|keep[-_ ]?awake|stay[-_ ]?awake|wake[-_ ]?ping|keep[-_ ]?warm/i

/** 보지 않는 파일 — 문서(이 규칙을 말로 적음) · 이 검사와 그 시험 · 잠금 파일 · 그림 */
const SKIP =
  /^(docs\/|README\.md$|CLAUDE\.md$|.*\/CLAUDE\.md$|scripts\/checks\/check-wake(\.test)?\.mjs$|pnpm-lock\.yaml$|patterns\/)|\.(png|jpe?g|gif|ico|webp|woff2?|ttf|otf|mp4|zip)$/

/** 레포 파일 목록(추적 · 무시되지 않은 새 파일) */
export function repoFiles(root) {
  return execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard"],
    { cwd: root, encoding: "utf8" }
  )
    .split("\n")
    .filter((f) => f !== "")
}

/** root 아래 files(레포 상대 경로)에서 문제 목록 */
export function findWake(root, files) {
  const bad = []
  for (const f of files) {
    const path = join(root, f)
    let text
    try {
      text = readFileSync(path, "utf8")
    } catch {
      continue
    }
    if (/^\.github\/workflows\/.+\.ya?ml$/.test(f)) {
      const doc = yaml.load(text) ?? {}
      const on = doc.on ?? doc[true]
      if (on && typeof on === "object" && "schedule" in on)
        for (const why of healthProblems(f, doc, on)) bad.push(`${f}: ${why}`)
    }
    if (/(^|\/)vercel\.json$/.test(f) && "crons" in JSON.parse(text))
      bad.push(`${f}: vercel.json에 crons`)
    if (/(^|\/)render\.ya?ml$/.test(f)) {
      const doc = yaml.load(text) ?? {}
      for (const s of doc.services ?? []) {
        if (s.type === "cron" || s.type === "worker")
          bad.push(`${f}: ${s.type} 서비스 ${s.name}`)
        if (s.healthCheckPath !== undefined)
          bad.push(`${f}: ${s.name}에 healthCheckPath(Render가 주기로 부름)`)
      }
    }
    if (f === SELF.file && !text.includes(SELF.every))
      bad.push(`${f}: 스스로 헬스체크 주기가 14분이 아님(${SELF.every})`)
    if (
      f !== SELF.file &&
      /^apps\/simulator\/src\/.+\.ts$/.test(f) &&
      /\bfetch\(/.test(text)
    )
      bad.push(
        `${f}: 서버 코드의 바깥 요청 — 스스로 헬스체크 파일(${SELF.file})이 아님`
      )
    if (!SKIP.test(f)) {
      const lines = text.split("\n")
      lines.forEach((line, i) => {
        if (WAKE_WORDS.test(line))
          bad.push(`${f}:${i + 1}: 깨워 두기 낱말 · 주기 호출 서비스`)
      })
    }
  }
  return bad
}

if (import.meta.main) {
  const root = resolve(import.meta.dirname, "../..")
  const bad = findWake(root, repoFiles(root))
  if (bad.length > 0) {
    for (const b of bad) console.error(`✗ ${b}`)
    console.error(
      `check-wake: ${bad.length}건 — 주기 요청은 헬스체크 둘만(DR-7 · D-073 · D-078)`
    )
    process.exit(1)
  }
  console.log(
    `check-wake: 통과 — ${relative(process.cwd(), root) || "."}의 주기 요청은 헬스체크(${HEALTH.file} · ${HEALTH.cron}) · 스스로 헬스체크(${SELF.file} · 14분) 둘 · vercel crons · render cron/worker/healthCheckPath · 깨워 두기 낱말 0`
  )
}
