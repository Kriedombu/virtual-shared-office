// 팔레트 판정 쪽(개발 전용 · 납품 전 지움)의 팔레트 — 2차(2026-12-19): 사용자 「파란색이 아니라 약간 회색 느낌」 · 참고 시안(따뜻한 회색 셸 · 금색 강조)
// 실행: 레포 루트에서 `node apps/web/src/design/palette/palettes.mjs` → 같은 폴더 palettes.css · palettes.json(만든 파일 — 손으로 고치지 않는다)
// 바탕은 D-038 셸 배치(라이트 사이드 · 상단 바 = row-hover · 본문 · 밴드 = surface / 다크 사이드 · 상단 바 = surface-secondary)를 팔레트마다 그 팔레트 값으로 건다
// 색을 새로 짓는 곳: 시드(브랜드 시드를 OKLCH에서 옮긴 값 · 이름 붙인 시드) · 셸 기운(row-hover 명도 그대로 채도만) · 중립 빌림(다른 시드가 낸 중립 역할) — 모두 kriedombu-ui 대비 · 면 검사를 거친다
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"

const root = new URL("../../../../../", import.meta.url)
const require = createRequire(new URL("apps/web/package.json", root))
const { createTheme, themeToCss } = await import(
  pathToFileURL(require.resolve("kriedombu-ui/theme")).href
)
const { seed: BRAND } = JSON.parse(
  readFileSync(new URL("packages/config/theme.json", root), "utf8")
)

// ── sRGB ↔ OKLCH(Björn Ottosson 2020 「A perceptual color space for image processing」의 식) ──
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
function toOklch(hex) {
  const [R, G, B] = [1, 3, 5].map((i) =>
    lin(parseInt(hex.slice(i, i + 2), 16) / 255)
  )
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const b = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  return { L, C: Math.hypot(a, b), H: (Math.atan2(b, a) * 180) / Math.PI }
}
function toHex({ L, C, H }) {
  const a = C * Math.cos((H * Math.PI) / 180)
  const b = C * Math.sin((H * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return (
    "#" +
    [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ]
      .map((c) =>
        Math.round(Math.min(1, Math.max(0, gam(c))) * 255)
          .toString(16)
          .padStart(2, "0")
      )
      .join("")
  )
}
const brand = toOklch(BRAND)
/** 브랜드 시드를 OKLCH에서 옮긴다 — dH 도(+는 파랑 쪽) · cK 채도 배수 · dL 명도 */
const shift = ({ dH = 0, cK = 1, dL = 0 }) =>
  toHex({ L: brand.L + dL, C: brand.C * cK, H: brand.H + dH })

// ── 역할 묶음 ──
const NEUTRAL = [
  "background",
  "page",
  "band-bg",
  "surface",
  "overlay",
  "surface-secondary",
  "band",
  "panel",
  "surface-tertiary",
  "default",
  "default-soft",
  "segment",
  "foreground",
  "default-foreground",
  "default-soft-foreground",
  "field-foreground",
  "nav-foreground",
  "th-foreground",
  "border",
  "chrome-line",
  "control-line",
  "separator",
  "field-background",
  "field-border",
  "control-bg",
  "press",
  "sel",
  "hover",
  "row-hover",
  "press-border",
  "sel-border",
  "lite",
  "muted",
  "field-placeholder",
  "nav-icon",
  "empty-border",
]
/**
 * 팔레트 — 글은 palette/messages.ts(id로 찾음). 여기는 만드는 법만
 * seed: 시드 · neutralFrom: 중립 역할을 빌려 올 시드(따뜻한 회색 = 금색 시드가 낸 중립) · shell: 사이드 · 상단 바에 강조 색상 기운(OKLCH 채도)
 */
const GOLD = "#b8892f"
const PALETTES = [
  { id: "p1", seed: BRAND },
  { id: "p2", seed: BRAND, shell: 0.018 },
  { id: "p3", seed: BRAND, neutralFrom: GOLD },
  { id: "p4", seed: shift({ dH: 22 }) },
  { id: "p5", seed: "#1e88e5" },
  { id: "p6", seed: "#2f6fe4" },
  { id: "p7", seed: "#2f6fe4", shell: 0.016 },
  { id: "p8", seed: "#2f6fe4", neutralFrom: GOLD },
  { id: "p9", seed: "#2d76c5" },
  { id: "p10", seed: "#1d4fb8" },
  { id: "p11", seed: GOLD },
  { id: "p12", seed: GOLD, shell: 0.016 },
  { id: "p13", seed: "#1f9d6b" },
  { id: "p14", seed: "#4f5bd5" },
  { id: "p15", seed: "#7c5cd6" },
]

let css = `/* 만든 파일 — 손으로 고치지 않는다. 다시 만들기: node apps/web/src/design/palette/palettes.mjs(브랜드 시드 ${BRAND}) */\n`
const swatches = {}
const problems = []
for (const p of PALETTES) {
  const overrides = {}
  if (p.neutralFrom !== undefined) {
    const from = createTheme({ seed: p.neutralFrom })
    for (const r of NEUTRAL)
      overrides[r] = { light: from.light[r], dark: from.dark[r] }
  }
  const first = createTheme({ seed: p.seed, overrides })
  // D-038 셸 배치 — 사이드 · 상단 바 = row-hover(라이트) · surface-secondary(다크) · 본문 · 밴드 = surface(라이트)
  const tint = (hex, c) => {
    const o = toOklch(hex)
    return toHex({ L: o.L, C: c, H: toOklch(first.light.accent).H })
  }
  overrides.background = {
    light:
      p.shell === undefined
        ? first.light["row-hover"]
        : tint(first.light["row-hover"], p.shell),
    dark:
      p.shell === undefined
        ? first.dark["surface-secondary"]
        : tint(first.dark["surface-secondary"], p.shell),
  }
  overrides.page = { light: first.light.surface, dark: first.dark.page }
  overrides["band-bg"] = {
    light: first.light.surface,
    dark: first.dark["band-bg"],
  }
  let theme
  try {
    theme = createTheme({ seed: p.seed, overrides })
  } catch (e) {
    throw new Error(`${p.id}: ${e.message}`)
  }
  for (const mode of ["light", "dark"])
    for (const [r, why] of theme.problems[mode])
      problems.push(`${p.id} ${mode} ${r}: ${why}`)
  css += themeToCss(theme, { name: p.id })
  swatches[p.id] = {
    seed: p.seed,
    accent: theme.light.accent,
    accentSoft: theme.light["accent-soft"],
    shell: theme.light.background,
    foreground: theme.light.foreground,
    darkAccent: theme.dark.accent,
    darkShell: theme.dark.background,
  }
}
writeFileSync(new URL("./palettes.css", import.meta.url), css)
writeFileSync(
  new URL("./palettes.json", import.meta.url),
  JSON.stringify(swatches, null, 2) + "\n"
)
if (problems.length > 0) console.log(problems.join("\n"))
console.log(`팔레트 ${PALETTES.length}개를 만들었습니다`)
