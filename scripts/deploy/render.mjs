// 모의 기기 서버(simulator)를 Render에 다시 배포한다 — push 자동 배포는 꺼 두고(render.yaml autoDeployTrigger "off" · 판정 표 13 DR-6)
// simulator · core가 바뀐 커밋만 이 명령으로 올린다(다시 배포 = 서버가 다시 뜸 · 공개 데모가 초기 데이터로 · 빌드 시간을 씀)
// 실행: `pnpm deploy:server` · 로그인은 사람이 한 번 `pnpm render:login`(브라우저로 Render 대시보드 승인)
// 🔴 같은 서비스에 다시 올리는 것만 한다 — 새 서비스(첫 배포)는 Blueprint로 사람이 만든다(검증기록 13 §1)
// 차례 — 하나라도 어긋나면 올리지 않고 0이 아닌 값으로 끝난다
//   1. `render whoami`가 됨(안 되면 `pnpm render:login`을 먼저)
//   2. 올릴 커밋 = 지금 HEAD · 그 커밋이 원격 main에 있음(Render는 GitHub에서 받는다 — 올리지 않은 커밋은 배포할 수 없음)
//   3. `render services`에서 이름 = targets RENDER_SERVICE인 서비스 하나
//   4. `render deploys create <ID> --commit <HEAD> --wait --confirm`(공식 문서 https://render.com/docs/cli)
//   5. 배포 뒤 공개 주소: 인증이 필요한 경로(`/api/rules` · `/api/suggestions`)가 401 = 경로가 있음(404면 옛 판이 떠 있음)
// 끝나면 성공 · 실패 모두 알림 도우미(GATE_NOTIFY · 없으면 홈의 .claude/hooks/notify-done.sh가 있을 때만)
import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"

import { RENDER_SERVICE, SERVER_URL } from "./targets.mjs"

/** 배포 뒤 401이어야 하는 경로(규칙 API — D-059 · 승인형 제안 API — D-060) */
export const PROBES = ["/api/rules", "/api/suggestions"]

const lines = []
const say = (line) => {
  lines.push(line)
  console.log(line)
}

function finish(code) {
  const summary = join(mkdtempSync(join(tmpdir(), "vso-render-")), "요약.txt")
  writeFileSync(
    summary,
    `${code === 0 ? "판정: 통과" : "판정: 실패"}\n${lines.join("\n")}\n`
  )
  const notify =
    process.env.GATE_NOTIFY ??
    join(homedir(), ".claude", "hooks", "notify-done.sh")
  if (existsSync(notify))
    spawnSync(notify, ["deploy:server", summary], {
      stdio: "ignore",
      timeout: 30_000,
    })
  process.exit(code)
}

function stop(message) {
  say(`멈춤: ${message}`)
  finish(1)
}

const run = (cmd, args, opts = {}) =>
  spawnSync(cmd, args, { encoding: "utf8", ...opts })

/** `render services -o json`의 한 줄에서 이름 · ID(판마다 { service: {...} } 꼴과 평평한 꼴이 있다) */
export function serviceOf(entry) {
  const s = entry?.service ?? entry
  return { id: s?.id, name: s?.name }
}

/** 이름이 맞는 서비스 하나의 ID — 없거나 둘 이상이면 null */
export function pickService(entries, name) {
  const hits = entries.map(serviceOf).filter((s) => s.name === name && s.id)
  return hits.length === 1 ? hits[0].id : null
}

async function main() {
  // 1. 로그인
  const who = run("render", ["whoami", "-o", "text"])
  if (who.error) stop("render CLI가 없습니다 — brew install render")
  if (who.status !== 0)
    stop(
      "Render에 로그인되어 있지 않습니다 — 사람이 `pnpm render:login`을 먼저"
    )

  // 2. 올릴 커밋이 원격 main에 있는지
  const head = run("git", ["rev-parse", "HEAD"]).stdout.trim()
  const fetched = run("git", ["fetch", "-q", "origin", "main"])
  if (fetched.status !== 0) stop("원격 main을 받지 못했습니다")
  const onMain = run("git", [
    "merge-base",
    "--is-ancestor",
    head,
    "origin/main",
  ])
  if (onMain.status !== 0)
    stop(`커밋 ${head.slice(0, 7)}이 원격 main에 없습니다 — push 먼저`)
  say(`커밋 ${head.slice(0, 7)} (원격 main에 있음)`)

  // 3. 서비스 ID
  const listed = run("render", ["services", "-o", "json", "--confirm"])
  if (listed.status !== 0)
    stop(`서비스 목록을 받지 못했습니다: ${listed.stderr.trim()}`)
  let entries
  try {
    entries = JSON.parse(listed.stdout)
  } catch {
    stop("서비스 목록이 JSON이 아닙니다")
  }
  const id = pickService(Array.isArray(entries) ? entries : [], RENDER_SERVICE)
  if (!id)
    stop(
      `이름이 ${RENDER_SERVICE}인 서비스가 하나가 아닙니다(작업 공간 확인 — render workspace set)`
    )
  say(`서비스 ${RENDER_SERVICE} (${id})`)

  // 4. 배포 — 끝날 때까지 기다림
  const started = Date.now()
  const deployed = run(
    "render",
    [
      "deploys",
      "create",
      id,
      "--commit",
      head,
      "--wait",
      "--confirm",
      "-o",
      "text",
    ],
    { stdio: ["ignore", "inherit", "inherit"] }
  )
  const secs = Math.round((Date.now() - started) / 1000)
  if (deployed.status !== 0)
    stop(`배포 실패(종료 ${deployed.status} · ${secs}초)`)
  say(`배포 끝 ${secs}초`)

  // 5. 공개 주소에서 새 경로가 있는지
  let bad = 0
  for (const path of PROBES) {
    let status = 0
    try {
      status = (await fetch(`${SERVER_URL}${path}`)).status
    } catch (e) {
      status = `오류 ${e.message}`
    }
    const ok = status === 401
    if (!ok) bad += 1
    say(`${ok ? "맞음" : "어긋남"} ${path} → ${status}(기대 401)`)
  }
  if (bad) stop("배포는 끝났으나 새 경로가 보이지 않습니다")
  finish(0)
}

// 직접 부를 때만 — import.meta.url은 한글 경로를 퍼센트 인코딩해 argv 경로와 견주면 늘 거짓(2026-12-22 본문이 돌지 않고 0으로 끝난 사고)
if (import.meta.main) await main()
