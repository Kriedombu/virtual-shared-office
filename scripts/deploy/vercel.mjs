// 앱 하나를 Vercel에 올린다 — 로컬에서 공개 꼴로 빌드한 정적 폴더를 그대로 올림(판정 표 13 DR-1 - DR-4 · DR-9 · DR-10 · 사람이 정할 것 2번 — D-029)
// 실행: `pnpm deploy:web` · `pnpm deploy:admin` · `pnpm deploy:kiosk` · `pnpm deploy:mobile`(모바일 웹 내보내기 — `expo export -p web` · 판정 표 16 MS-9)(첫 배포 — 프로젝트가 없을 때만 끝에 ` --create`)
//       `pnpm deploy:<앱> --dry`는 계정 · 올리기 없이 빌드와 견줌만(로컬 확인 — 게이트에는 넣지 않음)
// 🔴 첫 배포(새 프로젝트 · 새 주소)는 대화에서 따로 승인받은 뒤에만 부른다(DR-2). 같은 프로젝트에 다시 올리는 것은 묻지 않는다
// 차례 — 하나라도 어긋나면 올리지 않고 0이 아닌 값으로 끝난다
//   1. `vercel whoami` = targets VERCEL_ACCOUNT(다르면 멈춤 · --scope로 돌려 배포하지 않음 — DR-1)
//   2. 레포의 `apps/<앱>/vercel.json` = vercel-config expectedConfig(CSP 서버 출처 = 공개 서버 · 보안 머리글 · SPA 되돌림)
//   3. 공개 꼴 빌드 → `apps/<앱>/dist-deploy/<프로젝트>/`(git이 무시) — VITE_SERVER_URL = Render 주소 · 다른 앱 주소 · admin은 `--mode demo`
//   4. 빌드 결과에 인라인 스크립트 0(vercel.json의 CSP에 해시가 없음) · 번들에 서버 주소가 들어 있음 · 이 기계 주소(127.0.0.1 · localhost:8787)가 없음
//   5. vercel.json을 그 폴더에 복사(Vercel은 올리는 폴더 뿌리의 vercel.json을 읽는다 — 공식 문서 vercel.json)
//   6. 프로젝트가 있는지(`vercel project inspect`) — 없으면 `--create`일 때만 `vercel project create`
//   7. `vercel deploy <폴더> --prod --yes --project <프로젝트>`(공식 문서 https://vercel.com/docs/cli/deploy — stdout이 배포 주소)
// 배포 뒤 검사: `pnpm public:headers` · `pnpm smoke:public`(사람이 부르는 명령 — 게이트 · CI에 넣지 않음 · 사람이 정할 것 8번)
import { spawnSync } from "node:child_process"
import { copyFileSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { isDeepStrictEqual } from "node:util"

import { DEPLOY, SERVER_URL, VERCEL_ACCOUNT, crossLinks } from "./targets.mjs"
import { ROOT, expectedConfig, readConfig } from "./vercel-config.mjs"

const INLINE_SCRIPT = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi
const LOCAL_ADDRESS = /127\.0\.0\.1|localhost:8787/

/** 빌드 결과 폴더의 파일(하위 폴더까지) */
function files(dir) {
  return readdirSync(dir, { recursive: true })
    .map((f) => join(dir, String(f)))
    .filter((f) => statSync(f).isFile())
}

/** 빌드 결과 검사 — 어긋난 것 목록(빈 배열이면 통과) */
export function checkBuild(dir) {
  const problems = []
  const html = readFileSync(join(dir, "index.html"), "utf8")
  const inline = [...html.matchAll(INLINE_SCRIPT)].filter(
    (m) => (m[1] ?? "").trim() !== ""
  )
  if (inline.length > 0)
    problems.push(
      `인라인 스크립트 ${inline.length}개 — vercel.json CSP에 해시가 없어 막힙니다`
    )
  const js = files(dir).filter((f) => f.endsWith(".js"))
  const bodies = js.map((f) => readFileSync(f, "utf8"))
  if (!bodies.some((b) => b.includes(SERVER_URL)))
    problems.push(`번들에 서버 주소 ${SERVER_URL}가 없습니다`)
  const local = js.filter((_, i) => LOCAL_ADDRESS.test(bodies[i] ?? ""))
  if (local.length > 0)
    problems.push(
      `번들에 이 기계 주소가 있습니다: ${local.map((f) => f.slice(dir.length + 1)).join(", ")}`
    )
  return problems
}

const run = (cmd, args, opts = {}) =>
  spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8", ...opts })

function stop(message) {
  console.error(`멈춤: ${message}`)
  process.exit(1)
}

/** 공개 꼴 빌드 — 돌려주는 값: 결과 폴더 */
export function buildForDeploy(app) {
  const a = DEPLOY[app]
  const outDir = `dist-deploy/${a.project}`
  // 모바일: 같은 앱 코드를 웹으로 내보냄(MS-8) — 서버 주소는 EXPO_PUBLIC_SERVER_URL(apps/mobile config.ts)
  if (app === "mobile") {
    const r = run(
      "pnpm",
      [
        "--filter",
        a.pkg,
        "exec",
        "expo",
        "export",
        "--platform",
        "web",
        "--output-dir",
        outDir,
        "--clear",
      ],
      {
        stdio: "inherit",
        env: { ...process.env, EXPO_PUBLIC_SERVER_URL: SERVER_URL },
      }
    )
    if (r.status !== 0) stop(`expo export web 실패(종료 ${r.status})`)
    return join(ROOT, a.dir, outDir)
  }
  const args = [
    "--filter",
    a.pkg,
    "exec",
    "vite",
    "build",
    "--outDir",
    outDir,
    "--emptyOutDir",
    ...(a.mode ? ["--mode", a.mode] : []),
  ]
  const r = run("pnpm", args, {
    stdio: "inherit",
    env: { ...process.env, VITE_SERVER_URL: SERVER_URL, ...crossLinks() },
  })
  if (r.status !== 0) stop(`빌드 실패(종료 ${r.status})`)
  return join(ROOT, a.dir, outDir)
}

async function main() {
  const [app, ...flags] = process.argv.slice(2)
  if (!app || !(app in DEPLOY))
    stop(`앱 이름이 필요합니다(${Object.keys(DEPLOY).join(" · ")})`)
  const dry = flags.includes("--dry")
  const create = flags.includes("--create")
  const a = DEPLOY[app]

  // 1. 계정
  if (!dry) {
    const who = run("vercel", ["whoami"])
    const account = (who.stdout ?? "").trim()
    if (who.status !== 0 || account !== VERCEL_ACCOUNT)
      stop(
        `vercel whoami가 ${VERCEL_ACCOUNT}가 아닙니다(받은 값: ${account || "없음"} · 종료 ${who.status}). 사람이 \`vercel login\`으로 ${VERCEL_ACCOUNT} 계정에 들어간 뒤 다시 부릅니다`
      )
    console.log(`계정 ${account} 확인`)
  }

  // 2. 레포 설정
  if (!isDeepStrictEqual(readConfig(app), await expectedConfig(app)))
    stop(
      `${a.dir}/vercel.json이 scripts/deploy/vercel-config.mjs expectedConfig와 다릅니다(node --test scripts/deploy/vercel-config.test.mjs)`
    )

  // 3 · 4. 빌드 · 검사
  const dir = buildForDeploy(app)
  const problems = checkBuild(dir)
  if (problems.length > 0) stop(problems.join("\n"))

  // 5. 설정 복사
  copyFileSync(join(ROOT, a.dir, "vercel.json"), join(dir, "vercel.json"))
  console.log(`빌드 · 검사 통과: ${dir.slice(ROOT.length + 1)}`)
  if (dry) {
    console.log("--dry: 올리지 않고 끝냅니다")
    return
  }

  // 6. 프로젝트
  const inspect = run("vercel", ["project", "inspect", a.project])
  if (inspect.status !== 0) {
    if (!create)
      stop(
        `Vercel 프로젝트 ${a.project}가 없습니다. 첫 배포(새 프로젝트 · 새 주소)는 승인 뒤 끝에 --create를 붙여 부릅니다`
      )
    const made = run("vercel", ["project", "create", a.project], {
      stdio: "inherit",
    })
    if (made.status !== 0) stop(`프로젝트 만들기 실패(종료 ${made.status})`)
  }

  // 7. 올리기
  const deployed = run(
    "vercel",
    ["deploy", dir, "--prod", "--yes", "--project", a.project],
    { stdio: ["ignore", "pipe", "inherit"] }
  )
  if (deployed.status !== 0) stop(`vercel deploy 실패(종료 ${deployed.status})`)
  // stdout의 마지막 줄이 주소가 아닐 때가 있다(2026-12-21 첫 mobile 배포 — CLI가 JSON 꼴을 함께 내 「}」가 찍힘) → 주소 꼴 중 마지막
  const url =
    (deployed.stdout ?? "").match(/https:\/\/[^\s"']+\.vercel\.app/g)?.at(-1) ??
    "(stdout에 주소 없음)"
  console.log(`배포 주소 ${url}`)
  console.log(
    `공개 주소 ${a.url} — 다음: pnpm public:headers · pnpm smoke:public`
  )
}

if (import.meta.main) await main()
