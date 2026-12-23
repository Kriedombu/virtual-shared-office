// 데스크톱 사람 확인(판정 표 12 DT-7b · DT-12 · DT-13 · DT-36 · 협업 요청 C-31) — 공개 키오스크 주소로 묶은 앱을 만들고 연다
// 묶기는 apps/desktop `make`(zip · 서명 · 공증 없음)에 공개 kiosk 주소(scripts/deploy/targets.mjs 한 곳)를 넣어 부른다
// 끝에 zip · 앱 경로를 찍고 앱을 연다. 앱은 키오스크 모드라 사람이 운영체제 강제 종료(Option+Cmd+Esc)로 닫는다
// 성공 · 실패 모두 알림 도우미(GATE_NOTIFY · 없으면 홈의 .claude/hooks/notify-done.sh가 있을 때만 — gate-run과 같은 꼴)
import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"

import { APPS } from "./deploy/targets.mjs"

const url = APPS.kiosk.url
console.log(`데스크톱 키오스크 — 공개 주소 ${url}로 묶습니다(1-2분)`)
const made = spawnSync("pnpm", ["--filter", "@vso/desktop", "make"], {
  encoding: "utf8",
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, VSO_DESKTOP_KIOSK_URL: url },
})
process.stdout.write(made.stdout ?? "")
const line = (made.stdout ?? "")
  .split("\n")
  .find((l) => l.startsWith('{"made"'))
const zip = line
  ? JSON.parse(line).made.find((p) => p.endsWith(".zip"))
  : undefined
let code = made.status ?? 1
let app
if (code === 0 && zip) {
  // make는 zip만 남기므로 같은 갈래의 앱 폴더(package 결과)를 찾는다
  const root = zip.slice(0, zip.lastIndexOf("/make/"))
  const out = join(root, `VsoKiosk-darwin-${process.arch}`, "VsoKiosk.app")
  app = existsSync(out) ? out : undefined
  console.log(`zip: ${zip}`)
  console.log(
    app ? `앱: ${app}` : "앱 폴더를 찾지 못했습니다 — zip을 풀어 여세요"
  )
  // VSO_DESKTOP_NO_OPEN=1이면 열지 않음(세션이 묶기만 확인할 때 — 키오스크 창이 화면을 덮지 않게)
  if (app && process.env.VSO_DESKTOP_NO_OPEN !== "1")
    code = spawnSync("open", ["-n", app], { stdio: "inherit" }).status ?? 1
} else {
  console.error("묶기 실패 — 위 출력을 보세요")
  code = code || 1
}
const summary = join(mkdtempSync(join(tmpdir(), "vso-desktop-")), "요약.txt")
writeFileSync(
  summary,
  `desktop:kiosk 끝 — 종료 코드 ${code} · 주소 ${url}\nzip: ${zip ?? "없음"}\n앱: ${app ?? "없음"}\n확인할 것: 협업 요청 C-31 · 판정 표 12\n`
)
const notify =
  process.env.GATE_NOTIFY ??
  join(homedir(), ".claude", "hooks", "notify-done.sh")
if (existsSync(notify))
  spawnSync(notify, ["desktop:kiosk", summary], {
    stdio: "ignore",
    timeout: 30_000,
  })
process.exit(code)
