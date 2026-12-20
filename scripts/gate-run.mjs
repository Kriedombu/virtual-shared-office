// 사람이 터미널에서 돌리는 게이트 — `pnpm gate:run`
// `pnpm gate`의 단계를 package.json에서 읽어(gate · gate:checks · gate:fast 사슬을 펼침 — 단계 목록을 따로 베끼지 않음) 차례로 돌린다.
// `pnpm gate`와 달리 한 단계가 실패해도 끝까지 돌아 실패를 한 번에 모은다(빌드가 실패하면 뒤 단계도 실패로 나올 수 있음 — 요약에 앞 실패를 함께 적음).
// 전체 출력은 `.gate-runs/<시각>.log`(git이 무시) · 요약 한 장은 `.gate-runs/<시각>-요약.txt` — 세션은 요약만 읽는다(사용자 2026-12-20 「게이트가 토큰을 너무 많이 잡아먹어서」).
// 끝나면 성공 · 실패 모두 알림 도우미를 부른다(GATE_NOTIFY에 실행 파일 경로 · 없으면 홈의 .claude/hooks/notify-done.sh가 있을 때만 — 없으면 건너뜀).
// 쓰는 법: 레포 루트에서 `pnpm gate:run` · 단계를 좁히려면 `GATE_FROM=pnpm build`(그 단계부터) · `GATE_ONLY=pnpm typecheck,pnpm lint`
import { spawn, spawnSync } from "node:child_process"
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

const ROOT = join(import.meta.dirname, "..")
const scripts = JSON.parse(
  readFileSync(join(ROOT, "package.json"), "utf8")
).scripts

/** `pnpm gate` 사슬을 단계 목록으로 — `pnpm <이름>`이 gate 계열 사슬이면 펼친다 */
export function expandGate(all, name = "gate") {
  return all[name].split(" && ").flatMap((step) => {
    const m = /^pnpm (gate(?::[\w-]+)?)$/.exec(step.trim())
    return m && m[1] in all && all[m[1]].includes(" && ")
      ? expandGate(all, m[1])
      : [step.trim()]
  })
}

/** 출력 끝 n줄(색 부호를 걷음) */
export function tail(text, n) {
  // eslint-disable-next-line no-control-regex -- 색 부호(ESC [ … m)를 걷는다
  const clean = text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "")
  return clean.trimEnd().split("\n").slice(-n).join("\n")
}

const stamp = () => {
  const d = new Date()
  const p = (v) => String(v).padStart(2, "0")
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function run(step, log) {
  return new Promise((done) => {
    const t0 = Date.now()
    let out = ""
    const child = spawn(step, { cwd: ROOT, shell: true, env: process.env })
    const take = (chunk) => {
      const s = chunk.toString()
      out += s
      appendFileSync(log, s)
    }
    child.stdout.on("data", take)
    child.stderr.on("data", take)
    child.on("close", (code, signal) =>
      done({
        step,
        code: code ?? 1,
        signal,
        secs: (Date.now() - t0) / 1000,
        out,
      })
    )
  })
}

async function main() {
  let steps = expandGate(scripts)
  if (process.env.GATE_FROM) {
    const at = steps.indexOf(process.env.GATE_FROM)
    if (at < 0) {
      console.error(
        `GATE_FROM 「${process.env.GATE_FROM}」이 게이트 단계에 없습니다`
      )
      process.exit(2)
    }
    steps = steps.slice(at)
  }
  if (process.env.GATE_ONLY) {
    const only = process.env.GATE_ONLY.split(",").map((s) => s.trim())
    const unknown = only.filter((s) => !steps.includes(s))
    if (unknown.length) {
      console.error(`GATE_ONLY에 게이트에 없는 단계: ${unknown.join(" · ")}`)
      process.exit(2)
    }
    steps = steps.filter((s) => only.includes(s))
  }
  const dir = join(ROOT, ".gate-runs")
  mkdirSync(dir, { recursive: true })
  const id = stamp()
  const log = join(dir, `${id}.log`)
  const summary = join(dir, `${id}-요약.txt`)
  writeFileSync(log, "")
  const head = (() => {
    const rev = spawnSync("git", ["rev-parse", "--short", "HEAD"], {
      cwd: ROOT,
      encoding: "utf8",
    })
    const dirty = spawnSync("git", ["status", "--porcelain"], {
      cwd: ROOT,
      encoding: "utf8",
    })
    return `${rev.stdout.trim()}${dirty.stdout.trim() ? " + 커밋 안 한 변경" : ""}`
  })()
  console.log(
    `게이트 ${steps.length}단계 · 커밋 ${head} · 전체 출력 .gate-runs/${id}.log`
  )
  const t0 = Date.now()
  const results = []
  for (const [i, step] of steps.entries()) {
    appendFileSync(log, `\n===== [${i + 1}/${steps.length}] ${step} =====\n`)
    const r = await run(step, log)
    results.push(r)
    console.log(
      `${r.code === 0 ? "통과" : "실패"} ${r.secs.toFixed(1).padStart(7)}초  [${i + 1}/${steps.length}] ${step}`
    )
  }
  const failed = results.filter((r) => r.code !== 0)
  const mins = ((Date.now() - t0) / 60000).toFixed(1)
  const lines = [
    `게이트 ${failed.length === 0 ? "통과" : `실패 ${failed.length}단계`} · ${steps.length}단계 · ${mins}분 · 커밋 ${head} · ${new Date().toISOString()}`,
    `전체 출력: .gate-runs/${id}.log`,
    "",
    ...results.map(
      (r) =>
        `${r.code === 0 ? "통과" : `실패(${r.signal ?? r.code})`} ${r.secs.toFixed(1)}초  ${r.step}`
    ),
    ...failed.flatMap((r) => [
      "",
      `----- 실패: ${r.step} — 끝 40줄 -----`,
      tail(r.out, 40),
    ]),
  ]
  writeFileSync(summary, `${lines.join("\n")}\n`)
  console.log(`\n${lines[0]}\n요약: .gate-runs/${id}-요약.txt`)
  const notify =
    process.env.GATE_NOTIFY ??
    join(homedir(), ".claude", "hooks", "notify-done.sh")
  if (existsSync(notify))
    spawnSync(notify, ["gate:run", summary], {
      stdio: "ignore",
      timeout: 30_000,
    })
  process.exit(failed.length === 0 ? 0 : 1)
}

if (process.argv[1] === import.meta.filename) await main()
