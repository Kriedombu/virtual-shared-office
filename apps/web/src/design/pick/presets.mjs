// 시안 고르기 쪽(S5 · 개발 전용)의 테마 프리셋 — 축 「바탕 · 면 나누기」 × 「색 쓰는 양」을 테마 역할 바꾸기로 만든다
// 실행: 레포 루트에서 `node apps/web/src/design/pick/presets.mjs` → 같은 폴더 presets.css(만든 파일 — 손으로 고치지 않는다)
// 색 값을 새로 짓지 않는다: 시드(packages/config/theme.json)에서 만든 테마의 역할 값을 다른 역할에 옮겨 놓을 뿐이다(kriedombu-ui theming.md
// 「Apps that pick a preset per page」 · createTheme overrides — 바꾼 값도 대비 검사를 거친다)
// 칠하는 자리(kriedombu-ui styles): 사이드 내비 · 상단 바 = --background · 본문 = --page · 패널 = --surface + 선 --separator · 크롬 선 = --chrome-line
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"

const root = new URL("../../../../../", import.meta.url)
const require = createRequire(new URL("apps/web/package.json", root))
const { createTheme, themeToCss } = await import(
  pathToFileURL(require.resolve("kriedombu-ui/theme")).href
)
const { seed } = JSON.parse(
  readFileSync(new URL("packages/config/theme.json", root), "utf8")
)
const base = createTheme({ seed })
/** 시드 테마의 역할 값(두 모드) */
const role = (name) => ({ light: base.light[name], dark: base.dark[name] })
/** 라이트만 — 바탕 축의 ④ 어두움이 다크 모드 자체라, 바탕 축은 다크 값을 건드리지 않는다(다크는 늘 시드 테마 그대로) */
const light = (name) => ({ light: base.light[name] })

// 바탕 · 면 나누기(대장 2절 — ① 회색 위 흰 카드 ② 흰 + 선 ③ 회색 면 + 선 · ④ 어두움은 다크 모드라 프리셋이 아니다)
// 회색 바탕에서는 표 머리 · 선택 칸 · 누르는 카드(surface-secondary · sel · press)가 바탕과 같아져 면 검사에 걸린다 → 한 단계 옅은 역할로 옮긴다
const BG = {
  card: {
    background: light("surface"),
    "band-bg": light("surface"),
    page: light("surface-secondary"),
    "surface-secondary": light("row-hover"),
    sel: light("row-hover"),
    press: light("row-hover"),
  },
  line: {
    background: light("surface"),
    "band-bg": light("surface"),
    page: light("surface"),
    separator: light("border"),
  },
  grayline: {
    background: light("surface-secondary"),
    "band-bg": light("surface-secondary"),
    page: light("surface-secondary"),
    surface: light("surface-secondary"),
    separator: light("border"),
    "chrome-line": light("border"),
    "surface-secondary": light("surface"),
    sel: light("surface"),
    press: light("surface"),
    "row-hover": light("surface"),
    "field-border": light("muted"),
  },
}
// 색 쓰는 양(대장 2절 — ① 강조에만 ② 상태 색에만 · 무채 ③ 색면)
const COLOR = {
  accent: {},
  status: {
    action: role("foreground"),
    "action-hover": role("muted"),
    "action-foreground": role("surface"),
    accent: role("foreground"),
    "accent-hover": role("muted"),
    "accent-foreground": role("surface"),
    "accent-soft": role("sel"),
    "accent-soft-foreground": role("foreground"),
    "accent-soft-hover": role("hover"),
    "nav-active": role("sel"),
    link: role("foreground"),
    focus: role("foreground"),
  },
  fill: {
    background: role("accent-soft"),
    "band-bg": role("accent-soft"),
    "chrome-line": role("accent-soft-hover"),
    "nav-active": role("accent-soft-hover"),
  },
}
// 면 구분 검사(패널과 본문의 색 거리)는 「회색 면 + 선」이 일부러 같은 면을 쓰므로 그 칸만 이유를 붙여 넘긴다
const ALLOW = {
  surface: "시안 ③ 회색 면 + 선 — 패널과 본문이 같은 면이고 선으로 나눈다",
  page: "시안 ③ 회색 면 + 선 — 패널과 본문이 같은 면이고 선으로 나눈다",
}

let css = `/* 만든 파일 — 손으로 고치지 않는다. 다시 만들기: node apps/web/src/design/pick/presets.mjs(시드 ${seed}) */\n`
const notes = []
for (const [bg, bgRoles] of Object.entries(BG))
  for (const [color, colorRoles] of Object.entries(COLOR)) {
    const theme = createTheme({
      seed,
      overrides: { ...bgRoles, ...colorRoles },
      allow: ALLOW,
    })
    for (const mode of ["light", "dark"])
      for (const [r, why] of theme.problems[mode])
        notes.push(`${bg}-${color} ${mode} ${r}: ${why}`)
    css += themeToCss(theme, {
      root: `:root[data-preset="${bg}-${color}"]`,
    })
  }
writeFileSync(new URL("./presets.css", import.meta.url), css)
console.log(
  `프리셋 ${Object.keys(BG).length * Object.keys(COLOR).length}개를 만들었습니다`
)
for (const n of notes) console.log(`검사 걸림 — ${n}`)
