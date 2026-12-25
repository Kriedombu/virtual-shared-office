// 모바일 데모 안내 둘러보기(D-081 · 사용자 「다 만들어」 2026-12-23 — 웹 둘러보기 D-077의 모바일 판) — 화면 없는 계산
// - 단계 = 첫 안내 하나 + 탭 셋을 도는 줄 여덟(기기 넷 · 알림 둘 · 예약 둘). 줄마다 그 탭으로 옮기고 짚을 곳(TourTarget id)만 비운다
// - 역할마다 차례가 다르다(사용자 2026-12-25 「일반 사용자, 운영자, 관리자의 데모안내가 달라야하지 않을까?」 · D-092): 일반 사용자는 예약부터
//   (예약해야 그 방의 기기가 보이고 예약 시간에만 제어 — D-014) · 글은 역할마다 다른 줄만 덮음(messages.ts tour.roleSteps)
// - 닫으면 위 줄 「데모 안내」 단추 자리를 짚는 한 장(pointer — 사용자 「닫을때는 데모 안내 버튼의 위치를 안내」)
// - 레퍼런스: NN/g 「Mobile Instructional Overlay」(짧게 · 적게) · Apple HIG Offering help(팝오버 팁은 가리키는 곳 옆 · 내용 흐름을 지킴) ·
//   eBay Tourtip 접근성(단계마다 카드로 초점 · 건너뛰기 · 닫기) · 웹 D-077(볼 곳만 밝히고 그대로 눌러 볼 수 있음)
// - 카드 자리: 폭이 좁아 옆에 둘 자리가 없으므로 짚은 곳 아래 → 위(들어가는 쪽) · 둘 다 안 들어가면 넓은 쪽에 붙임 · 짚을 곳이 없으면 가운데
import type { TabParams } from "../nav.ts"
import type { Account } from "../session.ts"

export type TourRole = Account["role"]

export type TourTab = keyof TabParams

export type TourStepId =
  | "connection"
  | "room-chips"
  | "power"
  | "tile-open"
  | "alert-filters"
  | "notify"
  | "book-open"
  | "mine"

export type TourStep =
  | { readonly kind: "intro" }
  /** 닫은 뒤 「데모 안내」 단추 자리 안내 */
  | { readonly kind: "pointer" }
  | {
      readonly kind: "step"
      readonly id: TourStepId
      readonly tab: TourTab
      /** 몇째 줄(1부터) · 모두 몇 줄 */
      readonly n: number
      readonly total: number
    }

/** 줄 차례(관리자 · 운영자) — 탭 차례(기기 → 알림 → 예약)대로 */
export const TOUR_ROWS: readonly {
  readonly id: TourStepId
  readonly tab: TourTab
}[] = [
  { id: "connection", tab: "control" },
  { id: "room-chips", tab: "control" },
  { id: "power", tab: "control" },
  { id: "tile-open", tab: "control" },
  { id: "alert-filters", tab: "alerts" },
  { id: "notify", tab: "alerts" },
  { id: "book-open", tab: "rooms" },
  { id: "mine", tab: "rooms" },
]

/** 일반 사용자 — 예약부터(예약 → 기기 → 알림) */
export const USER_TOUR_ROWS: readonly {
  readonly id: TourStepId
  readonly tab: TourTab
}[] = [
  ...TOUR_ROWS.filter((r) => r.tab === "rooms"),
  ...TOUR_ROWS.filter((r) => r.tab !== "rooms"),
]

export function tourSteps(role: TourRole): readonly TourStep[] {
  const rows = role === "user" ? USER_TOUR_ROWS : TOUR_ROWS
  return [
    { kind: "intro" },
    ...rows.map((r, i) => ({
      kind: "step" as const,
      id: r.id,
      tab: r.tab,
      n: i + 1,
      total: rows.length,
    })),
  ]
}

/** 「오늘 하루 보지 않기」 저장 값 — 그 한국 날짜면 그날은 저절로 열지 않음 */
export const hideValue = (seoulDay: string): string => `hide:${seoulDay}`

export type Box = {
  readonly top: number
  readonly left: number
  readonly width: number
  readonly height: number
}

export type View_ = { readonly width: number; readonly height: number }

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(v, Math.max(lo, hi)))

/** 내용 영역(위 안전 영역 아래 · 아래 탭 막대 위) — 밝힌 칸이 이 밖(상태 줄 · 탭 막대 · 시스템 내비게이션)으로 나가지 않음(D-099) */
export type Area = { readonly top: number; readonly bottom: number }

/** 밝힐 칸 — 짚은 곳 둘레에 pad만큼 넓히고 내용 영역(없으면 화면) 안으로 자른다(그 밖이면 undefined) */
export function holeOf(
  target: Box,
  pad: number,
  view: View_,
  area: Area = { top: 0, bottom: view.height }
): Box | undefined {
  const top = Math.max(area.top, 0, target.top - pad)
  const left = Math.max(0, target.left - pad)
  const bottom = Math.min(
    area.bottom,
    view.height,
    target.top + target.height + pad
  )
  const right = Math.min(view.width, target.left + target.width + pad)
  if (bottom <= top || right <= left) return undefined
  return { top, left, width: right - left, height: bottom - top }
}

/** 짚은 곳 여럿(칩 줄 + 목록 첫 줄들처럼 한 칸으로 감쌀 수 없는 것)을 덮는 칸 */
export function unionBox(boxes: readonly Box[]): Box | undefined {
  if (boxes.length === 0) return undefined
  const top = Math.min(...boxes.map((b) => b.top))
  const left = Math.min(...boxes.map((b) => b.left))
  const bottom = Math.max(...boxes.map((b) => b.top + b.height))
  const right = Math.max(...boxes.map((b) => b.left + b.width))
  return { top, left, width: right - left, height: bottom - top }
}

/**
 * 카드와 겹친 칸을 잘라 낸다 — 카드 위 몫과 아래 몫 가운데 큰 쪽(gap만큼 띄움). 카드가 칸을 다 덮으면 undefined.
 * 화면보다 큰 칸(내 예약 목록)은 placeCard가 카드를 칸 위에 올리는데, 카드가 밝힌 자리 안에 떠 보이던 것(D-099)
 */
export function clipHole(
  hole: Box | undefined,
  card: { readonly top: number; readonly height: number },
  gap: number
): Box | undefined {
  if (hole === undefined) return undefined
  const holeBottom = hole.top + hole.height
  const cardBottom = card.top + card.height
  if (cardBottom <= hole.top || card.top >= holeBottom) return hole
  const above = card.top - gap - hole.top
  const below = holeBottom - (cardBottom + gap)
  if (above <= 0 && below <= 0) return undefined
  return above >= below
    ? { ...hole, height: above }
    : { ...hole, top: cardBottom + gap, height: below }
}

export type Placement = {
  readonly top: number
  readonly side: "below" | "above" | "center"
}

/**
 * 카드 세로 자리(가로는 화면 폭 − 여백 둘로 고정). hole = 밝힌 칸 · cardHeight = 카드 높이 · view = 화면 크기 ·
 * gap = 칸과 카드 사이 · safeTop · safeBottom = 위 안전 영역 · 아래(탭 막대 포함)를 피할 높이
 */
export function placeCard({
  hole,
  cardHeight,
  view,
  gap,
  safeTop,
  safeBottom,
}: {
  readonly hole: Box | undefined
  readonly cardHeight: number
  readonly view: View_
  readonly gap: number
  readonly safeTop: number
  readonly safeBottom: number
}): Placement {
  const minTop = safeTop + gap
  const maxTop = view.height - safeBottom - gap - cardHeight
  if (hole === undefined)
    return {
      top: clamp((view.height - cardHeight) / 2, minTop, maxTop),
      side: "center",
    }
  const below = hole.top + hole.height + gap
  if (below <= maxTop) return { top: below, side: "below" }
  const above = hole.top - gap - cardHeight
  if (above >= minTop) return { top: above, side: "above" }
  // 둘 다 안 들어감 — 짚은 칸이 화면 아래쪽에서 시작하면 위 끝에, 아니면 아래 끝에 붙임(칸을 조금 가릴 수 있음 → scrollDelta가 먼저 칸을 옮김).
  // 넓은 쪽으로 고르던 앞 판은 화면을 채우는 긴 칸(내 예약 목록)에서 카드를 위에 붙여 머리를 가렸다(D-094 시험 M2 — 머리는 위에 있음)
  return hole.top <= view.height / 2
    ? { top: maxTop, side: "below" }
    : { top: minTop, side: "above" }
}

/**
 * 짚은 곳을 카드와 함께 보이게 하려면 스크롤을 얼마나 옮길지(양수 = 아래로). 이미 보이면 0.
 * 목표: 짚은 곳 위가 화면 높이의 SCROLL_AT 자리 — 기기 · 예약 탭은 위 줄이 화면 위에 붙어 있어(sticky) 맨 위로 올리면 그 밑에 가려진다
 */
export function scrollDelta({
  target,
  cardHeight,
  view,
  gap,
  safeTop,
  safeBottom,
}: {
  readonly target: Box
  readonly cardHeight: number
  readonly view: View_
  readonly gap: number
  readonly safeTop: number
  readonly safeBottom: number
}): number {
  const fitsBelow =
    target.top >= safeTop &&
    target.top + target.height + gap + cardHeight + gap <=
      view.height - safeBottom
  const fitsAbove =
    target.top - gap - cardHeight - gap >= safeTop &&
    target.top + target.height <= view.height - safeBottom
  if (fitsBelow || fitsAbove) return 0
  const want = Math.max(safeTop + gap, view.height * SCROLL_AT)
  return Math.round(target.top - want)
}

/** 스크롤로 옮길 때 짚은 곳 위를 둘 자리(화면 높이에 대한 비) */
export const SCROLL_AT = 0.4

/** 같은 칸인지(1px 안 — 다시 그리지 않음) */
export const sameBox = (a: Box | undefined, b: Box | undefined): boolean =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    Math.abs(a.top - b.top) < 1 &&
    Math.abs(a.left - b.left) < 1 &&
    Math.abs(a.width - b.width) < 1 &&
    Math.abs(a.height - b.height) < 1)
