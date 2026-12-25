// 모바일 값 파일이 kriedombu-ui에서 뽑은 그대로인가 — packages/tokens/src/values.ts는 만든 파일이라 손으로 고치지 않는다(판정 표 14 · D-050)
// 읽는 것: kriedombu-ui 공개 진입점 둘(`kriedombu-ui/tokens.json` 크기 · 모션 · `kriedombu-ui/theme` 색 — TK-1) · 시드와 역할 옮기기는 packages/config/theme.json 한 곳(TK-4 · D-024)
// 색은 웹 theme.css와 같은 계산(scripts/lib/theme-roles.mjs — TK-5) · 단위는 px → 숫자 · ms → 숫자 · 그 밖은 실패(TK-8)
// --write: 다시 만들어 쓴다(pnpm tokens:build) · 없으면: 다시 만든 것과 견줘 다르면 1 · 다른 값 이름을 알린다(pnpm check:tokens — TK-12 · TK-13)
// B2B web의 check:tokens(토큰 대비 · 다크 블록 검사)와 이름만 같고 하는 일이 다르다
// React를 막는 훅을 걸고 돈다(package.json의 --import scripts/lib/block-react.mjs — TK-2)
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"

import { roleOverrides } from "../lib/theme-roles.mjs"

const root = new URL("../../", import.meta.url)
const target = new URL("packages/tokens/src/values.ts", root)

// 내는 묶음(D-050): fixed(z 순서 · 웹 최대 폭)는 React Native에서 뜻이 없어 내지 않는다
export const GROUPS = ["density", "radius", "space", "display", "motion"]
// fixed 가운데 낼 것 — bottom sheet 손잡이(v0.13.0 · 장부 K-20 · D-072) · 가운데 한 장 최대 폭(FocusPage `--kui-focus-max` — M-0 로그인이 태블릿에서 쓰는 폭 · D-082) ·
// 둘러보기 카드 폭(`--kui-panel-w` — 웹 `.vso-tour-card`와 같음) · 아래 시트 최대 폭(`--kui-sheet-wide` — 태블릿에서 가운데 · D-103). 그 밖의 fixed는 그대로 내지 않는다
export const FIXED = [
  "sheet-handle-w",
  "sheet-handle-h",
  "focus-max",
  "panel-w",
  "sheet-wide",
]

// DTCG 값 하나를 React Native가 받는 값으로(TK-8)
function convert(token, path) {
  const { $type: type, $value: value } = token
  const where = `tokens.json ${path.join(".")}`
  if (type === "dimension" || type === "duration") {
    const unit = type === "dimension" ? "px" : "ms"
    if (typeof value?.value !== "number" || value.unit !== unit)
      throw new Error(
        `${where}: ${type}는 ${unit} 숫자만 받습니다(받은 값 ${JSON.stringify(value)})`
      )
    return value.value
  }
  if (type === "number" && typeof value === "number") return value
  if (
    type === "cubicBezier" &&
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((n) => typeof n === "number")
  )
    return value
  throw new Error(
    `${where}: 바꾸는 규칙이 없는 값입니다(형 ${type} · 값 ${JSON.stringify(value)})`
  )
}

function walk(group, path) {
  if (group && typeof group === "object" && "$type" in group)
    return convert(group, path)
  return Object.fromEntries(
    Object.entries(group)
      .filter(([key]) => !key.startsWith("$"))
      .map(([key, child]) => [key, walk(child, [...path, key])])
  )
}

// 입력(토큰 · 테마 결과)을 인자로 받는 순수 함수 — 판이 바뀐 입력을 견본으로 넣어 볼 수 있게(TK-15)
export function buildValues({ tokens, theme, version, seed }) {
  const values = {
    source: { kriedombuUi: version, seed },
    ...Object.fromEntries(GROUPS.map((g) => [g, walk(tokens[g], [g])])),
    fixed: Object.fromEntries(
      FIXED.map((k) => {
        if (tokens.fixed?.[k] === undefined)
          throw new Error(`tokens.json에 「fixed.${k}」가 없습니다`)
        return [k, walk(tokens.fixed[k], ["fixed", k])]
      })
    ),
    color: { light: { ...theme.light }, dark: { ...theme.dark } },
  }
  for (const g of GROUPS)
    if (tokens[g] === undefined)
      throw new Error(`tokens.json에 「${g}」 묶음이 없습니다`)
  return values
}

export function renderValues(values) {
  const head = [
    "// 만든 파일 — 손으로 고치지 않는다. 다시 만들기 pnpm tokens:build · 검사 pnpm check:tokens(판정 표 14 · D-050)",
    `// 입력: kriedombu-ui ${values.source.kriedombuUi}의 tokens.json · 테마 모듈 · 시드 ${values.source.seed}(packages/config/theme.json)`,
    "// 단위: 길이는 px 그대로(React Native 밀도 독립 화소) · 시간은 ms · 곡선은 cubic-bezier 네 수",
  ]
  const body = Object.entries(values).map(
    ([name, value]) =>
      `export const ${name} = ${JSON.stringify(value)} as const`
  )
  return [...head, "", ...body, ""].join("\n")
}

// 다른 값의 이름(TK-13) — a · b는 값 묶음
export function diffValues(a, b, path = []) {
  if (typeof a !== "object" || typeof b !== "object" || !a || !b)
    return JSON.stringify(a) === JSON.stringify(b) ? [] : [path.join(".")]
  if (Array.isArray(a) !== Array.isArray(b)) return [path.join(".")]
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])]
  return keys.flatMap((k) => diffValues(a[k], b[k], [...path, k]))
}

// 정적 검사(TK-1 · TK-4): kriedombu-ui는 공개 진입점 둘로만 · 시드 색을 스크립트에 손으로 적지 않음
const PUBLIC = new Set(["kriedombu-ui/tokens.json", "kriedombu-ui/theme"])
export function staticFindings(source) {
  const found = []
  // 경로를 받는 자리(가져오기 · 찾기 · 파일 읽기)만 본다 — 설명 글 · 의존 이름은 경로가 아니다
  const specs = [
    ...source.matchAll(
      /(?:\bfrom\s+|\b(?:import|require|resolve|readFileSync|readFile)\(\s*)["'`]([^"'`]+)["'`]/g
    ),
  ].map((m) => m[1])
  for (const spec of specs)
    if (
      (spec.includes("kriedombu-ui") && !PUBLIC.has(spec)) ||
      spec.includes("node_modules")
    )
      found.push(`공개 진입점 밖 경로 「${spec}」`)
  for (const [hex] of source.matchAll(/#[0-9a-fA-F]{6}\b/g))
    found.push(`색 값을 손으로 적음 「${hex}」`)
  return found
}

async function made() {
  // kriedombu-ui는 의존으로 가진 앱 폴더에서 찾는다(packages/tokens는 가져다 쓰는 것이 없다 — D-050 · TK-18)
  const app = new URL("apps/web/package.json", root)
  const need = createRequire(app)
  const tokens = JSON.parse(
    readFileSync(need.resolve("kriedombu-ui/tokens.json"), "utf8")
  )
  const { createTheme } = await import(
    pathToFileURL(need.resolve("kriedombu-ui/theme")).href
  )
  // 판은 앱이 고정한 태그(잠금 파일의 tarball 해시가 같이 고정한다)
  const spec = JSON.parse(readFileSync(app, "utf8")).dependencies[
    "kriedombu-ui"
  ]
  const version = spec.split("#")[1] ?? spec
  const { seed, roles = {} } = JSON.parse(
    readFileSync(new URL("packages/config/theme.json", root), "utf8")
  )
  const overrides = {}
  for (const { mode, role, value } of roleOverrides(
    createTheme({ seed }),
    roles
  ))
    (overrides[role] ??= {})[mode] = value
  const theme = createTheme({ seed, overrides })
  for (const mode of ["light", "dark"])
    if (theme.problems[mode].length)
      throw new Error(
        `테마 생성기가 문제를 알림(${mode}): ${theme.problems[mode].join(" · ")}`
      )
  return buildValues({ tokens, theme, version, seed })
}

// 서식기 결과 그대로(서식 검사가 다시 쓰지 않게 — TK-9)
export async function formatValues(text) {
  const prettier = await import("prettier")
  const file = fileURLToPath(target)
  const options = (await prettier.resolveConfig(file)) ?? {}
  return prettier.format(text, { ...options, filepath: file })
}

async function main() {
  const own = staticFindings(readFileSync(new URL(import.meta.url), "utf8"))
  if (own.length) {
    console.error(`토큰 검사 실패 — 이 스크립트: ${own.join(" · ")}`)
    return 1
  }
  const values = await made()
  const text = await formatValues(renderValues(values))
  const count = `색 역할 ${Object.keys(values.color.light).length} × 라이트 · 다크`
  if (process.argv.includes("--write")) {
    writeFileSync(target, text)
    console.log(
      `packages/tokens/src/values.ts를 다시 만들었습니다 — ${values.source.kriedombuUi} · 시드 ${values.source.seed} · ${count}`
    )
    return 0
  }
  let committed = ""
  try {
    committed = readFileSync(target, "utf8")
  } catch {
    console.error("토큰 검사 실패 — values.ts가 없습니다. pnpm tokens:build")
    return 1
  }
  if (committed === text) {
    console.log(
      `토큰 검사 통과 — ${values.source.kriedombuUi} · 시드 ${values.source.seed} · ${count}`
    )
    return 0
  }
  let names = "값은 같고 꼴만 다름"
  try {
    const now = await import(`${target.href}?at=${Date.now()}`)
    const diff = diffValues(
      Object.fromEntries(Object.keys(values).map((k) => [k, now[k]])),
      values
    )
    if (diff.length)
      names = `다른 값 ${diff.length}: ${diff.slice(0, 10).join(" · ")}${diff.length > 10 ? " …" : ""}`
  } catch (error) {
    names = `values.ts를 읽지 못함(${error.message})`
  }
  console.error(
    `토큰 검사 실패 — packages/tokens/src/values.ts가 입력에서 만든 것과 다릅니다(${names}). 손으로 고치지 말고 pnpm tokens:build`
  )
  return 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = await main()
