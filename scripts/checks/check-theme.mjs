// 테마 CSS가 시드 값에서 만든 그대로인가 — packages/config/theme.css는 만든 파일이라 손으로 고치지 않는다(D-024)
// 만든 법: kriedombu-ui CLI `theme --seed <색>`(docs/theming.md 「Create your theme」). 시드는 packages/config/theme.json 한 곳
// --write: 다시 만들어 쓴다(pnpm theme:css) · 없으면: 다시 만든 것과 견줘 다르면 1
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"

const root = new URL("../../", import.meta.url)
const target = new URL("packages/config/theme.css", root)
const { seed } = JSON.parse(
  readFileSync(new URL("packages/config/theme.json", root), "utf8")
)
const HEAD = `/* 만든 파일 — 손으로 고치지 않는다. 시드는 packages/config/theme.json · 다시 만들기 pnpm theme:css · 검사 pnpm check:theme(D-024) */\n`

// CLI는 kriedombu-ui를 의존으로 가진 앱 폴더에서 부른다(packages/config는 kriedombu-ui에 기대지 않는다)
const made =
  HEAD +
  execFileSync("pnpm", ["exec", "kriedombu-ui", "theme", "--seed", seed], {
    cwd: new URL("apps/web/", root),
    encoding: "utf8",
  })

if (process.argv.includes("--write")) {
  writeFileSync(target, made)
  console.log(`테마 CSS를 다시 만들었습니다 — 시드 ${seed}`)
} else {
  let now = ""
  try {
    now = readFileSync(target, "utf8")
  } catch {
    now = ""
  }
  if (now !== made) {
    console.error(
      `테마 검사 실패 — packages/config/theme.css가 시드 ${seed}에서 만든 것과 다릅니다. pnpm theme:css로 다시 만드십시오`
    )
    process.exit(1)
  }
  console.log(`테마 검사 통과 — 시드 ${seed}`)
}
