// theme.json의 역할 옮기기(D-033) · 기운 주기(D-040)를 값으로 — 웹 테마 CSS(check-theme)와 모바일 값 파일(check-tokens)이 같이 쓴다
// (두 곳이 따로 계산하면 웹과 모바일 색이 갈라진다 — 판정 표 14 TK-5)
//   roles — { 모드: { 역할: 생성기의 다른 역할 } } 또는 { 모드: { 역할: { from: 다른 역할, chroma: 수 } } }
//   돌려줌: [{ mode, role, value }] — 시드만으로 만든 테마(base)에서 읽어 옮긴 값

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

export function roleOverrides(base, roles = {}) {
  const out = []
  for (const mode of ["light", "dark"])
    for (const [role, rule] of Object.entries(roles[mode] ?? {})) {
      const from = typeof rule === "string" ? rule : rule.from
      const found = base[mode][from]
      if (typeof found !== "string")
        throw new Error(
          `theme.json roles.${mode}.${role}: 생성기에 「${from}」 역할이 없습니다`
        )
      if (
        typeof rule !== "string" &&
        !(rule.chroma >= 0 && rule.chroma <= 0.05)
      )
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
      out.push({ mode, role, value })
    }
  return out
}
