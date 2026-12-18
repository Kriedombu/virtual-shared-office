// 시안 고르기 — 축 일곱의 선택지 id · 권고 · 주소 쿼리(고르기 쪽과 화면 쪽이 같은 꼴을 읽는다)
import { axes, screens } from "./messages.ts"

export type AxisId = keyof typeof axes
export type ScreenId = keyof typeof screens

/** 권고 — 축마다 미리 고른 값(까닭은 messages.ts axes.*.why) */
export const RECOMMENDED = {
  bg: "card",
  density: "regular",
  color: "accent",
  side: "full",
  plan: "fill",
  kiosk: "same",
  radius: "base",
} as const satisfies { [A in AxisId]: keyof (typeof axes)[A]["options"] }

export type Choice = { [A in AxisId]: string }

/** 시안 판정(D-031 · 2026-12-18 「시안 판정: 1① 2① 3① 4① 5① 6① 7①」) — 팔레트 판정 쪽이 이 값으로 그린다 */
export const JUDGED: Choice = { ...RECOMMENDED, density: "compact" }

export const AXIS_IDS = Object.keys(RECOMMENDED) as AxisId[]
export const SCREEN_IDS = Object.keys(screens) as ScreenId[]

/** 지난 판정과 어긋나는 선택지(대장 1절 꼬리표) */
export const OFF_PAST: ReadonlySet<string> = new Set([
  "bg.dark",
  "color.fill",
  "kiosk.dark",
  "radius.up",
])

/** 폭 — 키오스크는 가로 단말 하나 · 모바일은 360 하나 */
export const WIDTHS: Readonly<
  Record<ScreenId, readonly ("wide" | "narrow")[]>
> = {
  w1: ["wide", "narrow"],
  w2: ["wide", "narrow"],
  w3: ["wide", "narrow"],
  a1: ["wide", "narrow"],
  k2: ["wide"],
  k4: ["wide"],
  m1: ["narrow"],
  m3: ["narrow"],
}

const isOption = (a: AxisId, v: string | null): v is string =>
  v !== null && Object.hasOwn(axes[a].options, v)

export function readChoice(params: URLSearchParams): Choice {
  const out = { ...RECOMMENDED } as Choice
  for (const a of AXIS_IDS) {
    const v = params.get(a)
    if (isOption(a, v)) out[a] = v
  }
  return out
}

export function readScreen(params: URLSearchParams): ScreenId {
  const s = params.get("s")
  return s !== null && Object.hasOwn(screens, s) ? (s as ScreenId) : "w1"
}

export function choiceQuery(choice: Choice, screen: ScreenId): string {
  const p = new URLSearchParams({ s: screen })
  for (const a of AXIS_IDS) p.set(a, choice[a])
  return p.toString()
}

/** 보낼 줄 — 「1① 2② …」 */
export function answerLine(choice: Choice): string {
  return AXIS_IDS.map((a, i) => {
    const keys = Object.keys(axes[a].options)
    return `${i + 1}${"①②③④"[keys.indexOf(choice[a])] ?? "?"}`
  }).join(" ")
}
