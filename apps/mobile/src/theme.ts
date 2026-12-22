// 화면 값 — 모두 @vso/tokens에서(5-2 4번 · 판정 표 15 MB-12). 밀도 compact · 모서리 base(D-031) · 색은 라이트 고정(정할 것 9)
// 글꼴: kriedombu-ui가 쓰는 Pretendard 1.3.9 — 굵기 400 · 500(컨트롤) · 600(강조) · 700(제목)을 각각의 이름으로 넣는다(정할 것 8 · App.tsx useFonts)
import { color, density, fixed, motion, radius, space } from "@vso/tokens"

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
 * 시트 닫기 · 손잡이 — kriedombu-ui v0.13.0 토큰(장부 K-20 · D-072): 닫기는 밀도를 따르는 `--kui-c-h-sm`(compact 28) ·
 * 손잡이는 밀도와 상관없는 `--kui-sheet-handle-w` · `--kui-sheet-handle-h`(@vso/tokens `fixed`). 짝 쪽(`pnpm capture:mobile-pairs`)으로 견줌
 */
export const SHEET_FIXED = {
  close: size["c-h-sm"],
  handleW: fixed["sheet-handle-w"],
  handleH: fixed["sheet-handle-h"],
} as const
