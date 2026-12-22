// 실기기 점검(판정 표 15 MB-60-MB-62 · 협업 요청 C-43) — 공개 서버(Render)에 붙는 모바일 앱을 Expo 개발 서버로 띄운다
// 휴대폰과 이 기계가 같은 와이파이에 있을 때 휴대폰 Expo Go(SDK 58)로 터미널의 QR을 찍는다. 점검표는 docs/judgement/15-mobile-실기기-점검표.md
// 서버 주소는 scripts/deploy/targets.mjs의 SERVER_URL 한 곳 · Render가 잠들어 있으면 처음 붙을 때 깨어나는 시간이 걸린다(판정 표 13 DR-7)
// 개발 서버는 사람이 Ctrl+C로 닫는다 — 닫히면 성공 · 실패 모두 알림 도우미(GATE_NOTIFY · 없으면 홈의 .claude/hooks/notify-done.sh가 있을 때만)
import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, writeFileSync } from "node:fs"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"

import { MOBILE, SERVER_URL } from "./deploy/targets.mjs"

console.log(
  `모바일 앱 — 서버 ${SERVER_URL} · 휴대폰 Expo Go로 아래 QR을 찍습니다`
)
// 터미널의 w(localhost 웹)는 서버가 허용한 출처가 아니라 받지 못한다(D-068)
console.log(
  `웹으로 볼 때는 터미널의 w(localhost)가 아니라 공개 주소 ${MOBILE.url} — 서버가 허용한 출처만 받음`
)
const run = spawnSync(
  "pnpm",
  ["--filter", "@vso/mobile", "exec", "expo", "start"],
  {
    stdio: "inherit",
    env: { ...process.env, EXPO_PUBLIC_SERVER_URL: SERVER_URL },
  }
)
const code = run.status ?? 1
const summary = join(mkdtempSync(join(tmpdir(), "vso-phone-")), "요약.txt")
writeFileSync(
  summary,
  `mobile:phone 끝 — 종료 코드 ${code} · 서버 ${SERVER_URL}\n점검표: docs/judgement/15-mobile-실기기-점검표.md\n`
)
const notify =
  process.env.GATE_NOTIFY ??
  join(homedir(), ".claude", "hooks", "notify-done.sh")
if (existsSync(notify))
  spawnSync(notify, ["mobile:phone", summary], {
    stdio: "ignore",
    timeout: 30_000,
  })
process.exit(code)
