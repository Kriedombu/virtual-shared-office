// 환경 변수를 얹어 명령 하나를 돌린다 — `node scripts/lib/with-env.mjs KEY=값 … -- 명령 인자…`
// package.json 스크립트의 `KEY=값 명령` 꼴은 POSIX 셸 문법이라 Windows(cmd · PowerShell)에서 돌지 않는다(docs/desktop-os/windows.md §4-4).
// 업계의 cross-env와 같은 일을 의존 없이 — 명령은 셸로 찾는다(Windows의 .cmd 실행기 · node_modules/.bin). 인자는 레포가 적은 고정 글뿐이다
// 끝 코드는 명령의 것 그대로 · 신호로 끝나면 1
import { spawnSync } from "node:child_process"

const args = process.argv.slice(2)
const cut = args.indexOf("--")
const pairs = cut < 0 ? [] : args.slice(0, cut)
const command = cut < 0 ? [] : args.slice(cut + 1)
const bad = pairs.filter((p) => !/^[A-Za-z_][A-Za-z0-9_]*=/.test(p))
if (cut < 0 || command.length === 0 || bad.length > 0) {
  console.error(
    `쓰는 법: node scripts/lib/with-env.mjs KEY=값 … -- 명령 인자…${bad.length > 0 ? ` (꼴이 틀림: ${bad.join(" ")})` : ""}`
  )
  process.exit(2)
}
const env = { ...process.env }
for (const p of pairs) {
  const i = p.indexOf("=")
  env[p.slice(0, i)] = p.slice(i + 1)
}
const r = spawnSync(command.join(" "), { stdio: "inherit", env, shell: true })
if (r.error) {
  console.error(`with-env: ${r.error.message}`)
  process.exit(1)
}
process.exit(r.status ?? 1)
