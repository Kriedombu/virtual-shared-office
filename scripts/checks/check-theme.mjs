// 테마 CSS가 theme.json에서 만든 그대로인가 — packages/config/theme.css는 만든 파일이라 손으로 고치지 않는다(D-024)
// 만든 법: kriedombu-ui CLI `theme --seed <색> [--override 역할.모드=색]`(docs/theming.md 「Create your theme」). 값은 packages/config/theme.json 한 곳
//   seed — 시드 색 하나
//   roles — 역할 옮기기(D-033): { 모드: { 역할: 생성기의 다른 역할 } }. 시드만으로 생성기가 낸 값을 읽어 그 역할에 옮긴다(옮긴 뒤에도 생성기의 대비 · 면 검사를 거친다)
//     기운 주기(D-040): { 모드: { 역할: { from: 다른 역할, chroma: 수 } } } — 그 역할 값의 OKLCH 명도는 그대로 두고 채도만 chroma로 · 색상은 그 모드의 강조(accent) 색상(팔레트 판정 p2 — 셸 · 본문 바탕의 옅은 브랜드 기운)
// --write: 다시 만들어 쓴다(pnpm theme:css) · 없으면: 다시 만든 것과 견줘 다르면 1
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"

import { roleOverrides } from "../lib/theme-roles.mjs"

const root = new URL("../../", import.meta.url)
const target = new URL("packages/config/theme.css", root)
const { seed, roles = {} } = JSON.parse(
  readFileSync(new URL("packages/config/theme.json", root), "utf8")
)
const HEAD = `/* 만든 파일 — 손으로 고치지 않는다. 값은 packages/config/theme.json · 다시 만들기 pnpm theme:css · 검사 pnpm check:theme(D-024 · D-033) */\n`

// 옮길 값은 시드만으로 만든 테마에서 읽는다 — 패키지 함수는 kriedombu-ui를 의존으로 가진 앱 폴더에서 찾는다
const app = new URL("apps/web/", root)
const { createTheme } = await import(
  pathToFileURL(
    createRequire(new URL("package.json", app)).resolve("kriedombu-ui/theme")
  ).href
)
const base = createTheme({ seed })

// 역할 옮기기 · 기운 주기 계산은 모바일 값 파일과 함께 쓴다(scripts/lib/theme-roles.mjs — 판정 표 14 TK-5)
const overrides = roleOverrides(base, roles).flatMap(
  ({ mode, role, value }) => ["--override", `${role}.${mode}=${value}`]
)

// CLI는 kriedombu-ui를 의존으로 가진 앱 폴더에서 부른다(packages/config는 kriedombu-ui에 기대지 않는다)
const made =
  HEAD +
  execFileSync(
    "pnpm",
    ["exec", "kriedombu-ui", "theme", "--seed", seed, ...overrides],
    { cwd: app, encoding: "utf8" }
  )

if (process.argv.includes("--write")) {
  writeFileSync(target, made)
  console.log(
    `테마 CSS를 다시 만들었습니다 — 시드 ${seed} · 옮긴 역할 ${overrides.length / 2}`
  )
} else {
  let now = ""
  try {
    now = readFileSync(target, "utf8")
  } catch {
    now = ""
  }
  if (now !== made) {
    console.error(
      `테마 검사 실패 — packages/config/theme.css가 theme.json(시드 ${seed} · 옮긴 역할 ${overrides.length / 2})에서 만든 것과 다릅니다. pnpm theme:css로 다시 만드십시오`
    )
    process.exit(1)
  }
  console.log(
    `테마 검사 통과 — 시드 ${seed} · 옮긴 역할 ${overrides.length / 2}`
  )
}
