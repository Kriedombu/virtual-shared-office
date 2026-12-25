// 화면 값 — 모두 @vso/tokens에서(5-2 4번 · 판정 표 15 MB-12). 밀도 compact · 모서리 base(D-031) · 색은 라이트 고정(정할 것 9)
// 글꼴: kriedombu-ui가 쓰는 Pretendard 1.3.9 — 굵기 400 · 500(컨트롤) · 600(강조) · 700(제목)을 각각의 이름으로 넣는다(정할 것 8 · App.tsx useFonts)
import { color, density, fixed, motion, radius, space } from "@vso/tokens"

/**
 * CSS Color 4 꼴 `rgb(R G B / A)`를 쉼표 꼴(같은 이름 + `a` · 쉼표로 나눈 인자 넷)로 옮겨 적는다 — 값 · 이름은 tokens 글에서 그대로
 * 가져오고 새 색을 쓰지 않는다. react-native-web 0.21이 색을 읽는 `@react-native/normalize-colors` 0.74는 앞 꼴을 읽지 못해 그 배경을
 * 버린다 — 막(`backdrop`)이 웹 내보내기에서 사라졌다(D-081). ios · android의 React Native 0.88 읽개는 두 꼴을 다 읽는다. 다른 꼴은 손대지 않는다
 */
export function commaColor(value: string): string {
  const m =
    /^(rgb)\(\s*([^\s/]+)\s+([^\s/]+)\s+([^\s/]+)\s*\/\s*([^\s)]+)\s*\)$/.exec(
      value
    )
  if (m === null) return value
  const [, fn, r, g, b, a] = m
  return `${fn}a(${[r, g, b, a].join(", ")})`
}

type Ink = { readonly [K in keyof typeof color.light]: string }
export const ink: Ink = Object.fromEntries(
  Object.entries(color.light).map(([k, v]) => [k, commaColor(v)])
) as Ink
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
  // 태블릿에서 시트 최대 폭 — `--kui-sheet-wide`(640 · 넓은 드로어 폭)로 가운데. kriedombu-ui 아래 시트는 폭 100%라 앱이 고른 값(D-103 · 협업 요청)
  maxW: fixed["sheet-wide"],
} as const

/** 둘러보기 카드 폭 — 웹 `.vso-tour-card`의 `min(var(--kui-panel-w), …)`와 같은 400 · 태블릿에서 가운데(D-103) */
export const TOUR_CARD_W = fixed["panel-w"]

/**
 * 가운데 한 장(M-0 로그인) — kriedombu-ui FocusPage(center)와 같은 값(D-082): 한 열 최대 폭 `--kui-focus-max`(@vso/tokens `fixed` · 400 —
 * 태블릿에서 패널이 좁게 가운데) · 위아래 여백 `--kui-sec` · 좌우 `--kui-gut` · 위 줄 · 얼럿 · 패널 사이 `--kui-space-4`
 */
export const FOCUS = {
  max: fixed["focus-max"],
  padV: size.sec,
  padH: size.gut,
  gap: space["space-4"],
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
