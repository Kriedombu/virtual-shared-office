// 팔레트 판정 쪽(개발 전용 · 납품 전 지움)의 팔레트 — 모두 브랜드 청록(packages/config/theme.json 시드) 기반(D-027 「브랜드 컬러를 기반으로」)
// 실행: 레포 루트에서 `node apps/web/src/design/palette/palettes.mjs` → 같은 폴더 palettes.css · palettes.json(만든 파일 — 손으로 고치지 않는다)
// 시안 판정(D-031)의 바탕 ① 회색 위 흰 카드를 팔레트마다 그 팔레트 값으로 다시 건다(본문 = surface-secondary · 사이드 · 상단 바 · 패널 = surface)
// 색을 새로 짓는 곳은 브랜드 시드를 OKLCH에서 옮긴 값뿐(색상 · 채도 · 명도) — 나머지는 생성기가 낸 역할 값을 옮긴다 · 모두 kriedombu-ui 대비 · 면 검사를 거친다
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"

const root = new URL("../../../../../", import.meta.url)
const require = createRequire(new URL("apps/web/package.json", root))
const { createTheme, themeToCss } = await import(
  require.resolve("kriedombu-ui/theme")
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
const gray = createTheme({ seed: toHex({ L: brand.L, C: 0, H: 0 }) })
const pureGray = Object.fromEntries(
  NEUTRAL.map((r) => [r, { light: gray.light[r], dark: gray.dark[r] }])
)

/**
 * 팔레트 — 글은 palette/messages.ts(id로 찾음). 여기는 만드는 법만
 * seed: 시드 · neutral: "brand"(청록 기운 회색 — 생성기 기본) | "gray"(순회색) · ink: 주 단추를 글자색으로 · info: 진행 · 안내 글 색
 */
const PALETTES = [
  { id: "p1", seed: BRAND },
  { id: "p2", seed: BRAND, neutral: "gray" },
  { id: "p3", seed: BRAND, ink: true },
  { id: "p4", seed: BRAND, ink: true, neutral: "gray" },
  { id: "p5", seed: shift({ dH: -18 }) },
  { id: "p6", seed: shift({ dH: 14 }) },
  { id: "p7", seed: shift({ dH: 30 }) },
  { id: "p8", seed: shift({ cK: 0.6 }) },
  { id: "p9", seed: BRAND, info: "accent" },
  { id: "p10", seed: BRAND, info: shift({ dH: 50, dL: -0.25, cK: 1.1 }) },
  { id: "p11", seed: shift({ dH: 14 }), neutral: "gray" },
  { id: "p12", seed: shift({ cK: 0.6 }), neutral: "gray" },
  { id: "p13", seed: BRAND, deep: true },
]

const both = (t, r) => ({ light: t.light[r], dark: t.dark[r] })

let css = `/* 만든 파일 — 손으로 고치지 않는다. 다시 만들기: node apps/web/src/design/palette/palettes.mjs(브랜드 시드 ${BRAND}) */\n`
const swatches = {}
const problems = []
const adjusted = []
for (const p of PALETTES) {
  const overrides = {}
  if (p.neutral === "gray") Object.assign(overrides, pureGray)
  const first = createTheme({ seed: p.seed, overrides })
  if (p.ink)
    Object.assign(overrides, {
      action: both(first, "foreground"),
      "action-hover": both(first, "muted"),
      "action-foreground": both(first, "surface"),
    })
  if (p.deep) {
    const deeper = (hex, d) => {
      const o = toOklch(hex)
      return toHex({ ...o, L: o.L + d })
    }
    for (const r of ["accent", "action", "link", "focus"])
      overrides[r] = {
        light: deeper(first.light[r], -0.08),
        dark: first.dark[r],
      }
    for (const r of ["accent-hover", "action-hover"])
      overrides[r] = {
        light: deeper(first.light[r], -0.08),
        dark: first.dark[r],
      }
  }
  // 시안 판정 바탕 ① — 라이트만(다크는 생성기 그대로)
  Object.assign(overrides, {
    background: { ...(overrides.background ?? {}), light: first.light.surface },
    "band-bg": { light: first.light.surface, dark: first.dark["band-bg"] },
    page: { light: first.light["surface-secondary"], dark: first.dark.page },
    "surface-secondary": {
      light: first.light["row-hover"],
      dark: first.dark["surface-secondary"],
    },
    sel: { light: first.light["row-hover"], dark: first.dark.sel },
    press: { light: first.light["row-hover"], dark: first.dark.press },
  })
  overrides.background = {
    light: first.light.surface,
    dark: first.dark.background,
  }
  // 안내(진행) 색 — 생성기의 info 옵션은 두 모드에 한 글 색이라 다크에서 대비가 무너진다 → 역할을 모드마다 옮긴다
  if (p.info === "accent")
    Object.assign(overrides, {
      "info-foreground": both(first, "accent-soft-foreground"),
      "info-soft": both(first, "accent-soft"),
    })
  else if (p.info !== undefined)
    overrides["info-foreground"] = {
      light: p.info,
      dark: first.dark["info-foreground"],
    }
  // 회색 본문에서 주의 글 대비가 4.5에 못 미치면(순회색 · 잉크 팔레트) 그 글 색만 명도를 0.03씩 낮춰 다시 검사한다(검사를 끄지 않는다)
  let theme
  for (let step = 0; ; step++) {
    try {
      theme = createTheme({ seed: p.seed, overrides })
      if (step > 0)
        adjusted.push(
          `${p.id} warning-soft-foreground 명도 −${(0.03 * step).toFixed(2)}`
        )
      break
    } catch (e) {
      if (step >= 3 || !String(e.message).includes("주의 글(페이지 바탕)"))
        throw new Error(`${p.id}: ${e.message}`)
      const o = toOklch(first.light["warning-soft-foreground"])
      overrides["warning-soft-foreground"] = {
        light: toHex({ ...o, L: o.L - 0.03 * (step + 1) }),
        dark: first.dark["warning-soft-foreground"],
      }
    }
  }
  for (const mode of ["light", "dark"])
    for (const [r, why] of theme.problems[mode])
      problems.push(`${p.id} ${mode} ${r}: ${why}`)
  css += themeToCss(theme, { name: p.id })
  swatches[p.id] = {
    seed: p.seed,
    accent: theme.light.accent,
    action: theme.light.action,
    info: theme.light["info-foreground"],
    page: theme.light.page,
    foreground: theme.light.foreground,
    darkAccent: theme.dark.accent,
  }
}
writeFileSync(new URL("./palettes.css", import.meta.url), css)
writeFileSync(
  new URL("./palettes.json", import.meta.url),
  JSON.stringify(swatches, null, 2) + "\n"
)
console.log(`팔레트 ${PALETTES.length}개를 만들었습니다`)
for (const x of adjusted) console.log(`고침 — ${x}`)
for (const x of problems) console.log(`검사 걸림 — ${x}`)
if (problems.length > 0) process.exitCode = 1
