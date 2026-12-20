// 화면 값 — 모두 @vso/tokens에서(5-2 4번 · 판정 표 15 MB-12). 밀도 compact · 모서리 base(D-031) · 색은 라이트 고정(정할 것 9)
// 글꼴: kriedombu-ui가 쓰는 Pretendard 1.3.9 — 굵기 400 · 500(컨트롤) · 600(강조) · 700(제목)을 각각의 이름으로 넣는다(정할 것 8 · App.tsx useFonts)
import { color, density, motion, radius, space } from "@vso/tokens"

export const ink = color.light
export const size = density.compact
export const corner = radius.base.compact
export const gap = space
export const timing = motion

/** 글꼴 이름(useFonts 키) — 못 불러오면 시스템 글꼴로 그린다(fontsReady가 거짓이면 이름을 쓰지 않음) */
export const FONT = {
  regular: "Pretendard-Regular",
  control: "Pretendard-Medium",
  strong: "Pretendard-SemiBold",
  title: "Pretendard-Bold",
} as const
export type FontRole = keyof typeof FONT

/**
 * kriedombu-ui가 토큰 없이 px로 쓰는 시트 값(v0.10.0 `overlay.css` `.kui-dialog-x` 28 · HeroUI 손잡이 36 × 4) — 짝 쪽(`pnpm capture:mobile-pairs`)으로 견줌.
 * 토큰이 생기면 그 값으로 바꾼다(디자인 시스템 요청 — docs/kriedombu-ui-요청.md)
 */
export const SHEET_FIXED = { close: 28, handleW: 36, handleH: 4 } as const
