// 고를 수 있는 값 · 권고 · 주소에 남기는 법(개발 전용)
// 테마 목록: kriedombu-ui docs/api.md 프리셋 darren-web · darren-admin + docs/theming.md 시드 예 #2d76c5
// 밀도 목록: docs/getting-started.md 「<html> attributes」 compact · regular · roomy
import type { Density, Radius } from "kriedombu-ui"
import { darrenAdmin, darrenWeb } from "kriedombu-ui/theme"

export const THEMES = ["darren-admin", "darren-web", "seed-blue"] as const
export type ThemeId = (typeof THEMES)[number]

export const DENSITIES = [
  "compact",
  "regular",
  "roomy",
] as const satisfies readonly Density[]

export type Mode = "light" | "dark"

/** 프리셋이 정한 radius — 시드 테마는 radius를 갖지 않으므로 앱 셋의 지금 값(up)을 둔다 */
export const RADIUS: Record<ThemeId, Radius> = {
  "darren-admin": darrenAdmin.radius,
  "darren-web": darrenWeb.radius,
  "seed-blue": "up",
}

/** 화면 정리 초안 5절 권고 */
export const RECOMMENDED = {
  web: { theme: "darren-admin", density: "compact", mode: "light" },
  kiosk: { theme: "darren-web", density: "roomy" },
} as const satisfies {
  web: { theme: ThemeId; density: Density; mode: Mode }
  kiosk: { theme: ThemeId; density: Density }
}

export type Picked = {
  theme: ThemeId
  density: Density
  mode: Mode
  kioskTheme: ThemeId
  kioskDensity: Density
}

const pick = <T extends string>(
  list: readonly T[],
  value: string | null,
  fallback: T
): T => list.find((x) => x === value) ?? fallback

/** 주소 → 고른 값(없거나 틀린 값은 권고) */
export function readPicked(search: string): Picked {
  const q = new URLSearchParams(search)
  return {
    theme: pick(THEMES, q.get("theme"), RECOMMENDED.web.theme),
    density: pick(DENSITIES, q.get("density"), RECOMMENDED.web.density),
    mode: pick(["light", "dark"], q.get("mode"), RECOMMENDED.web.mode),
    kioskTheme: pick(THEMES, q.get("ktheme"), RECOMMENDED.kiosk.theme),
    kioskDensity: pick(DENSITIES, q.get("kdensity"), RECOMMENDED.kiosk.density),
  }
}

/** 고른 값 → 주소 쿼리 */
export function writePicked(p: Picked): string {
  const q = new URLSearchParams({
    theme: p.theme,
    density: p.density,
    mode: p.mode,
    ktheme: p.kioskTheme,
    kdensity: p.kioskDensity,
  })
  return `?${q.toString()}`
}

/** 키오스크 견본 주소 — 라이트 고정이라 mode는 넘기지 않는다 */
export function kioskHref(p: Picked): string {
  const q = new URLSearchParams({
    ktheme: p.kioskTheme,
    kdensity: p.kioskDensity,
  })
  return `${KIOSK_PATH}?${q.toString()}`
}

export const PAGE_PATH = "/_dev/theme"
export const KIOSK_PATH = "/_dev/theme/kiosk"

/** <html>에 테마 · 밀도 · radius를 적는다(모드는 kriedombu-ui useTheme이 적는다) */
export function applyHtml(theme: ThemeId, density: Density) {
  const html = document.documentElement
  html.dataset.preset = theme
  html.dataset.density = density
  html.dataset.radius = RADIUS[theme]
}
