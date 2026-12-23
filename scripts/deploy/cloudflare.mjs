// 헬스체크 Worker(D-080)를 Cloudflare에 올린다 — 14분마다 공개 모의 기기 서버를 부르는 예약 실행(scripts/deploy/health-worker/)
// 실행: `pnpm deploy:health` · 로그인은 사람이 한 번 `pnpm cf:login`(브라우저로 Cloudflare 승인)
// 차례 — 하나라도 어긋나면 올리지 않고 0이 아닌 값으로 끝난다
//   1. `wrangler whoami`가 됨(안 되면 `pnpm cf:login`을 먼저)
//   2. 설정의 SERVER_URL = targets SERVER_URL(다르면 엉뚱한 서버를 부름)
//   3. `wrangler deploy --config scripts/deploy/health-worker/wrangler.jsonc`(공식 문서 https://developers.cloudflare.com/workers/wrangler/commands/)
//   4. 올린 뒤 공개 서버 `/api/demo-accounts`가 200인지 한 번 봄(Worker가 부를 주소가 살아 있음)
// wrangler 판은 여기 한 곳(WRANGLER)에 묶는다 — 레포 의존에 넣지 않음(이 명령만 씀)
// 끝나면 성공 · 실패 모두 알림 도우미(GATE_NOTIFY · 없으면 홈의 .claude/hooks/notify-done.sh가 있을 때만)
import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join, resolve } from "node:path"

import { SERVER_URL } from "./targets.mjs"

export const WRANGLER = "wrangler@4.177.0"
export const CONFIG = "scripts/deploy/health-worker/wrangler.jsonc"
const ROOT = resolve(import.meta.dirname, "../..")

/** wrangler.jsonc(주석 · 끝 쉼표가 있는 JSON) 읽기 */
export function readConfig(path = join(ROOT, CONFIG)) {
  const text = readFileSync(path, "utf8")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/,(\s*[}\]])/g, "$1")
  return JSON.parse(text)
}

const lines = []
const say = (line) => {
  lines.push(line)
  console.log(line)
}

function finish(code) {
  const summary = join(mkdtempSync(join(tmpdir(), "vso-cf-")), "요약.txt")
  writeFileSync(
    summary,
    `${code === 0 ? "판정: 통과" : "판정: 실패"}\n${lines.join("\n")}\n`
  )
  const notify =
    process.env.GATE_NOTIFY ??
    join(homedir(), ".claude", "hooks", "notify-done.sh")
  if (existsSync(notify))
    spawnSync(notify, ["deploy:health", summary], {
      stdio: "ignore",
      timeout: 30_000,
    })
  process.exit(code)
}

function stop(message) {
  say(`멈춤: ${message}`)
  finish(1)
}

const wrangler = (args, opts = {}) =>
  spawnSync("npx", ["--yes", WRANGLER, ...args], {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
    ...opts,
  })

async function main() {
  const who = wrangler(["whoami"])
  if (who.status !== 0 || /Not logged in/i.test(who.stdout + who.stderr))
    stop("Cloudflare에 로그인되어 있지 않습니다 — 먼저 pnpm cf:login")
  say("Cloudflare 로그인 확인")

  const config = readConfig()
  if (config.vars?.SERVER_URL !== SERVER_URL)
    stop(
      `설정의 SERVER_URL(${config.vars?.SERVER_URL})이 targets(${SERVER_URL})와 다릅니다`
    )

  const started = Date.now()
  const deploy = wrangler(["deploy", "--config", CONFIG], { stdio: "inherit" })
  if (deploy.status !== 0) stop(`wrangler deploy 실패(${deploy.status})`)
  say(
    `올림 ${config.name} · 예약 ${config.triggers.crons.join(" · ")} · ${Math.round((Date.now() - started) / 1000)}초`
  )

  const res = await fetch(`${SERVER_URL}/api/demo-accounts`, {
    signal: AbortSignal.timeout(90_000),
  }).catch((error) => ({ status: error.name }))
  if (res.status !== 200)
    stop(`공개 서버 /api/demo-accounts → ${res.status}(기대 200)`)
  say("공개 서버 /api/demo-accounts → 200")
  finish(0)
}

if (import.meta.main) await main()
