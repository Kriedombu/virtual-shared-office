// 앱 하나를 Vercel에 올린다 — 로컬에서 공개 꼴로 빌드한 정적 폴더를 그대로 올림(판정 표 13 DR-1 - DR-4 · DR-9 · DR-10 · 사람이 정할 것 2번 — D-029)
// 실행: `pnpm deploy:web` · `pnpm deploy:admin` · `pnpm deploy:kiosk` · `pnpm deploy:mobile`(모바일 웹 내보내기 — `expo export -p web` · 판정 표 16 MS-9 + 같은 폴더 `/go`에 누구나 Expo Go로 여는 자체 호스팅 업데이트 — D-074)(첫 배포 — 프로젝트가 없을 때만 끝에 ` --create`)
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
// 🔴 Vercel CLI는 기본 무시 목록(node_modules · .pnp* 등)에 걸린 파일을 올리지 않는다 → 모바일 웹 내보내기의 `assets/__node_modules/.pnpm/…`
//   (Pretendard 글꼴 · 내비게이션 그림)은 올라가지 않고 SPA 되돌림 HTML이 왔다(D-068). 내보낸 뒤 그 자산을 무시되지 않는 이름으로 옮기고
//   번들의 주소를 같이 바꾼다(moveIgnoredAssets) · checkBuild가 「올리지 않을 파일 0」 · 「번들이 부르는 /assets/ 파일이 모두 있음」을 본다
// 배포 뒤 검사: `pnpm public:headers` · `pnpm smoke:public`(사람이 부르는 명령 — 게이트 · CI에 넣지 않음 · 사람이 정할 것 8번)
import { spawnSync } from "node:child_process"
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { dirname, join, relative, sep } from "node:path"
import { isDeepStrictEqual } from "node:util"

import { EXPO_GO_LINK, writeExpoGo } from "./expo-go.mjs"
import { DEPLOY, SERVER_URL, VERCEL_ACCOUNT, crossLinks } from "./targets.mjs"
import { ROOT, expectedConfig, readConfig } from "./vercel-config.mjs"

const INLINE_SCRIPT = /<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi
const LOCAL_ADDRESS = /127\.0\.0\.1|localhost:8787/

// Vercel CLI 기본 무시 목록(공식 문서 https://vercel.com/docs/deployments/build-features#ignored-files-and-folders ·
// CLI getVercelIgnore의 ignores 배열과 같음 — 판이 바뀌면 이 목록도 견준다). 슬래시 없는 꼴은 어느 마디에도 걸린다(gitignore 규칙)
const VERCEL_IGNORED = [
  ".hg",
  ".git",
  ".gitmodules",
  ".svn",
  ".cache",
  ".next",
  ".now",
  ".vercel",
  ".npmignore",
  ".dockerignore",
  ".gitignore",
  ".*.swp",
  ".DS_Store",
  ".wafpicke-*",
  ".lock-wscript",
  ".env.local",
  ".env.*.local",
  ".venv",
  ".pnp*",
  "npm-debug.log",
  "config.gypi",
  "node_modules",
  "__pycache__",
  "venv",
  "CVS",
]
const IGNORED_SEGMENT = new RegExp(
  `^(?:${VERCEL_IGNORED.map((g) =>
    g.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")
  ).join("|")})$`
)

/** 올리는 폴더 기준 상대 경로(`/` 구분)가 Vercel 기본 무시 목록에 걸리는지 */
export function vercelIgnored(rel) {
  const parts = rel.split("/")
  return (
    parts.some((p) => IGNORED_SEGMENT.test(p)) ||
    parts.some((p, i) => p === ".yarn" && parts[i + 1] === "cache")
  )
}

/** 무시되는 마디를 무시되지 않는 이름으로(node_modules → nm · 앞 점 → dot-) */
function unignoredSegment(p) {
  if (!IGNORED_SEGMENT.test(p) && p !== ".yarn") return p
  if (p === "node_modules") return "nm"
  if (p.startsWith(".")) return `dot-${p.slice(1)}`
  return `${p}-`
}

/**
 * Vercel이 올리지 않을 자산을 옮기고 글 파일(.js · .html · .css · .json)의 주소를 바꾼다 — 돌려주는 값: 옮긴 수.
 * 번들에 옛 주소가 남으면 멈춘다(바꾸기가 덜 됨)
 */
export function moveIgnoredAssets(dir) {
  const rels = files(dir).map((f) => relative(dir, f).split(sep).join("/"))
  const moves = rels
    .filter(vercelIgnored)
    .map((from) => [from, from.split("/").map(unignoredSegment).join("/")])
  for (const [from, to] of moves) {
    mkdirSync(dirname(join(dir, to)), { recursive: true })
    renameSync(join(dir, from), join(dir, to))
  }
  // 비운 폴더를 치운다(빈 폴더만 지움 — rmdir는 내용이 있으면 실패)
  const dirs = new Set(
    moves.flatMap(([from]) =>
      from
        .split("/")
        .slice(0, -1)
        .map((_, i, a) => a.slice(0, i + 1).join("/"))
    )
  )
  for (const d of [...dirs].sort((a, b) => b.length - a.length))
    try {
      rmdirSync(join(dir, d))
    } catch {
      // 다른 파일이 남은 폴더 — 그대로 둔다
    }
  const texts = files(dir).filter((f) => /\.(?:js|html|css|json)$/.test(f))
  for (const f of texts) {
    const before = readFileSync(f, "utf8")
    let after = before
    for (const [from, to] of moves)
      after = after.replaceAll(`/${from}`, `/${to}`)
    if (after !== before) writeFileSync(f, after)
  }
  const left = texts.filter((f) =>
    moves.some(([from]) => readFileSync(f, "utf8").includes(`/${from}`))
  )
  if (left.length > 0)
    stop(`옮긴 자산의 옛 주소가 남았습니다: ${left.join(", ")}`)
  return moves.length
}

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
  // Vercel이 올리지 않을 파일(D-068 — 공개 모바일 웹에서 글꼴 대신 HTML이 옴)
  const rels = files(dir).map((f) => relative(dir, f).split(sep).join("/"))
  const dropped = rels.filter(vercelIgnored)
  if (dropped.length > 0)
    problems.push(
      `Vercel이 올리지 않을 파일 ${dropped.length}개(기본 무시 목록 — node_modules · .pnp* 등): ${dropped[0]}`
    )
  // 웹 번들이 부르는 /assets/ 파일이 올릴 목록에 있는지 — `go/` 아래 네이티브 번들(Expo Go 길 2 · D-074)은 뺌:
  // 그 안의 "/assets/…"는 개발 서버용 httpServerLocation이고 Expo Go는 매니페스트의 자산 주소(해시 이름)로 받는다
  const have = new Set(rels.filter((r) => !vercelIgnored(r)))
  const webBodies = bodies.filter(
    (_, i) => !relative(dir, js[i]).split(sep).join("/").startsWith("go/")
  )
  const missing = [
    ...new Set(
      webBodies.flatMap((b) =>
        [...b.matchAll(/["'`]\/(assets\/[^"'`?#\s]+)["'`]/g)].map((m) => m[1])
      )
    ),
  ].filter((r) => !have.has(r))
  if (missing.length > 0)
    problems.push(
      `번들이 부르는 자산 ${missing.length}개가 올릴 목록에 없습니다: ${missing[0]}`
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
    const dir = join(ROOT, a.dir, outDir)
    console.log(
      `Vercel 기본 무시 목록에 걸린 자산 ${moveIgnoredAssets(dir)}개를 옮김(D-068)`
    )
    // 길 2 — 누구나 Expo Go로 여는 자체 호스팅 업데이트를 같은 결과의 /go 아래에(D-074 · expo-go.mjs)
    // Hermes 바이트코드는 EAS에서 온 것만 Expo Go가 받는다 → --no-bytecode(일반 JS 번들)
    const nativeDir = `dist-deploy/${a.project}-native`
    const n = run(
      "pnpm",
      [
        "--filter",
        a.pkg,
        "exec",
        "expo",
        "export",
        "--platform",
        "ios",
        "--platform",
        "android",
        "--no-bytecode",
        "--output-dir",
        nativeDir,
        "--clear",
      ],
      {
        stdio: "inherit",
        env: { ...process.env, EXPO_PUBLIC_SERVER_URL: SERVER_URL },
      }
    )
    if (n.status !== 0) stop(`expo export ios · android 실패(종료 ${n.status})`)
    const cfg = run(
      "pnpm",
      [
        "--filter",
        a.pkg,
        "exec",
        "expo",
        "config",
        "--type",
        "public",
        "--json",
      ],
      { env: { ...process.env, EXPO_PUBLIC_SERVER_URL: SERVER_URL } }
    )
    if (cfg.status !== 0) stop(`expo config 실패(종료 ${cfg.status})`)
    const counts = writeExpoGo(
      join(ROOT, a.dir, nativeDir),
      dir,
      JSON.parse(cfg.stdout),
      new Date().toISOString()
    )
    console.log(
      `Expo Go 길 2: ${EXPO_GO_LINK} — 자산 ios ${counts.ios} · android ${counts.android}`
    )
    return dir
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
