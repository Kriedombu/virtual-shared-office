// 테마 CSS가 theme.json에서 만든 그대로인가 — packages/config/theme.css는 만든 파일이라 손으로 고치지 않는다(D-024)
// 만든 법: kriedombu-ui CLI `theme --seed <색> [--override 역할.모드=색]`(docs/theming.md 「Create your theme」). 값은 packages/config/theme.json 한 곳
//   seed — 시드 색 하나
//   roles — 역할 옮기기(D-033): { 모드: { 역할: 생성기의 다른 역할 } }. 시드만으로 생성기가 낸 값을 읽어 그 역할에 옮긴다(옮긴 뒤에도 생성기의 대비 · 면 검사를 거친다)
//     기운 주기(D-040): { 모드: { 역할: { from: 다른 역할, chroma: 수 } } } — 그 역할 값의 OKLCH 명도는 그대로 두고 채도만 chroma로 · 색상은 그 모드의 강조(accent) 색상(팔레트 판정 p2 — 셸 · 본문 바탕의 옅은 브랜드 기운)
// --write: 다시 만들어 쓴다(pnpm theme:css) · 없으면: 다시 만든 것과 견줘 다르면 1
import { execFileSync } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"

const root = new URL("../../", import.meta.url)
const target = new URL("packages/config/theme.css", root)
const { seed, roles = {} } = JSON.parse(
  readFileSync(new URL("packages/config/theme.json", root), "utf8")
)
const HEAD = `/* 만든 파일 — 손으로 고치지 않는다. 값은 packages/config/theme.json · 다시 만들기 pnpm theme:css · 검사 pnpm check:theme(D-024 · D-033) */\n`

// 옮길 값은 시드만으로 만든 테마에서 읽는다 — 패키지 함수는 kriedombu-ui를 의존으로 가진 앱 폴더에서 찾는다
const app = new URL("apps/web/", root)
const { createTheme } = await import(
  createRequire(new URL("package.json", app)).resolve("kriedombu-ui/theme")
)
const base = createTheme({ seed })

// sRGB ↔ OKLCH(Björn Ottosson 2020 「A perceptual color space for image processing」의 식)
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
  return { L, H: (Math.atan2(b, a) * 180) / Math.PI }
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
const overrides = []
for (const mode of ["light", "dark"])
  for (const [role, rule] of Object.entries(roles[mode] ?? {})) {
    const from = typeof rule === "string" ? rule : rule.from
    const found = base[mode][from]
    if (typeof found !== "string")
      throw new Error(
        `theme.json roles.${mode}.${role}: 생성기에 「${from}」 역할이 없습니다`
      )
    if (typeof rule !== "string" && !(rule.chroma >= 0 && rule.chroma <= 0.05))
      throw new Error(
        `theme.json roles.${mode}.${role}: chroma는 0-0.05 사이 수여야 합니다`
      )
    const value =
      typeof rule === "string"
        ? found
        : toHex({
            L: toOklch(found).L,
            C: rule.chroma,
            H: toOklch(base[mode].accent).H,
          })
    overrides.push("--override", `${role}.${mode}=${value}`)
  }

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
