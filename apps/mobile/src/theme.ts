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

/**
 * 칩 누르는 자리(판정 표 15 MB-17 — 보이는 높이 24 · 누르는 자리 40): 칩은 위아래 `slop`만큼 넓히고(hitSlop),
 * 칩 줄은 안쪽 위아래 여백을 `slop`으로 둔다 — React Native는 누르는 자리가 부모 뷰 경계를 넘으면 받지 않는다
 * (실기기에서 줄 안쪽 여백 4 = 누르는 자리 32였음 · 검증기록 15 §7). 바깥 여백 `pull`(음수)로 화면 배치는 예전(줄 안쪽 여백 space-1)과 같게
 */
export const CHIP_TOUCH = {
  slop: gap["space-2"],
  rowPad: gap["space-2"],
  pull: gap["space-1"] - gap["space-2"],
} as const
