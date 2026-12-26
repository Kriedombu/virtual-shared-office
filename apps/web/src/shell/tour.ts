// 데모 안내 둘러보기(스포트라이트 투어 — 사용자 2026-12-23 「오버레이가 뜨고 봐야하는 곳은 오버레이가 비어있고 옆에 설명이 뜨면」 · D-077) — 화면 없는 계산
// - 단계 = 첫 안내 하나 + 그 역할 시나리오의 줄(guide.ts scenariosFor 차례 그대로 — D-092)
// - 닫으면 「데모 안내」 단추 자리를 짚는 한 장(pointer — 사용자 2026-12-25 「닫을때는 데모 안내 버튼의 위치를 안내」)
// - 짚을 곳은 화면 요소의 `data-tour` 표지(공백으로 여럿 — 한 요소가 여러 단계에 쓰임). 웹 밖(관리자 웹 · 키오스크) 단계는 짚을 곳 없이 가운데 카드
// - 설명 카드 자리: 짚은 곳 오른쪽 → 왼쪽 → 아래 → 위(Atlassian Spotlight · Shepherd 「옆에 붙는 설명」) · 좁은 화면(640 미만)은 아래에 붙임
import {
  scenariosFor,
  type GuideStep,
  type Role,
  type ScenarioId,
} from "./guide.ts"

export type TourStep =
  | { readonly kind: "intro" }
  /** 닫은 뒤 「데모 안내」 단추 자리 안내 */
  | { readonly kind: "pointer" }
  | {
      readonly kind: "step"
      readonly scenario: ScenarioId
      readonly step: GuideStep
      /** 시나리오 줄 가운데 몇째(1부터) · 모두 몇 줄 */
      readonly n: number
      readonly total: number
    }

/** 다시 여는 단추(페이지 머리 보조 단추 — DemoPage.tsx) */
export const OPEN_SELECTOR = '[data-part="demo-guide-open"]'

/** 첫 안내 + 줄 열(그 역할 시나리오 차례) */
export function tourSteps(role: Role): readonly TourStep[] {
  const rows = scenariosFor(role).flatMap((sc) =>
    sc.steps.map((step) => ({ scenario: sc.id, step }))
  )
  return [
    { kind: "intro" },
    ...rows.map((r, i) => ({
      kind: "step" as const,
      scenario: r.scenario,
      step: r.step,
      n: i + 1,
      total: rows.length,
    })),
  ]
}

/** 주소 `?tour=` — 다른 앱의 「이어 보기」 · 시나리오 줄 링크가 둘러보기를 그 자리에서 연다(D-095) */
export const TOUR_PARAM = "tour"

/** `?tour=` 값의 단계 — 「1」이면 첫 단계 · 시나리오 ID면 그 시나리오 첫 단계 · 그 밖은 없음(평소처럼 첫 안내) */
export function askedIndex(
  steps: readonly TourStep[],
  value: string
): number | undefined {
  if (value === "1") return steps.length > 1 ? 1 : undefined
  const i = steps.findIndex((st) => st.kind === "step" && st.scenario === value)
  return i < 0 ? undefined : i
}

/** 짚을 곳을 찾는 선택자 — 웹 밖 단계는 없음 */
export function tourSelector(step: TourStep): string | undefined {
  if (step.kind === "pointer") return OPEN_SELECTOR
  if (step.kind === "intro" || step.step.target.kind !== "web") return undefined
  return `[data-tour~="${step.step.id}"]`
}

export type Box = {
  readonly top: number
  readonly left: number
  readonly width: number
  readonly height: number
}

export type Placement = {
  readonly top: number
  readonly left: number
  /** 짚은 곳 기준 어느 쪽에 놓았나 — center(짚을 곳 없음) · dock(좁은 화면 아래 · 들어갈 자리가 없을 때 오른쪽 아래) */
  readonly side: "right" | "left" | "bottom" | "top" | "center" | "dock"
}

/** 좁은 화면 — 이보다 좁으면 카드를 아래에 붙인다(옆에 둘 자리가 없음) */
export const TOUR_NARROW_PX = 640

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(v, Math.max(lo, hi)))

/**
 * 설명 카드 자리. hole = 짚은 곳(밝힌 칸 — 여백 포함) · card = 카드 크기 · view = 화면 크기 ·
 * gap = 짚은 곳과 카드 사이 · margin = 화면 가장자리 여백. 카드는 짚은 곳을 가리지 않는다(가릴 수밖에 없으면 dock)
 */
export function placeCard({
  hole,
  card,
  view,
  gap,
  margin,
}: {
  readonly hole: Box | undefined
  readonly card: { readonly width: number; readonly height: number }
  readonly view: { readonly width: number; readonly height: number }
  readonly gap: number
  readonly margin: number
}): Placement {
  const maxTop = view.height - card.height - margin
  const maxLeft = view.width - card.width - margin
  if (hole === undefined)
    return {
      top: clamp((view.height - card.height) / 2, margin, maxTop),
      left: clamp((view.width - card.width) / 2, margin, maxLeft),
      side: "center",
    }
  const narrow = view.width < TOUR_NARROW_PX
  // 붙일 자리 — 볼 곳이 화면 아래쪽에서 시작하면 위에, 아니면 아래에(좁은 화면 · 들어갈 자리가 없을 때). 가운데로 재던 앞 판은 화면을 채우는
  // 긴 표에서 카드를 위에 붙여 머리줄 · 최근 줄을 가렸다(D-094 시험 A1 — 머리는 위에 있으므로 시작 자리로 잰다)
  const low = hole.top > view.height / 2
  const dock: Placement = {
    top: low ? margin : clamp(maxTop, margin, maxTop),
    left: narrow ? margin : clamp(maxLeft, margin, maxLeft),
    side: "dock",
  }
  if (narrow) return dock
  const right = hole.left + hole.width
  const bottom = hole.top + hole.height
  const sideTop = clamp(hole.top, margin, maxTop)
  const alongLeft = clamp(hole.left, margin, maxLeft)
  if (right + gap + card.width <= view.width - margin)
    return { top: sideTop, left: right + gap, side: "right" }
  if (hole.left - gap - card.width >= margin)
    return { top: sideTop, left: hole.left - gap - card.width, side: "left" }
  if (bottom + gap + card.height <= view.height - margin)
    return { top: bottom + gap, left: alongLeft, side: "bottom" }
  if (hole.top - gap - card.height >= margin)
    return { top: hole.top - gap - card.height, left: alongLeft, side: "top" }
  return dock
}

/** 밝힐 칸 — 짚은 요소 둘레에 여백(pad)을 두고 화면 안으로 자름. 화면 밖이면 없음 */
export function holeOf(
  rect: Box,
  pad: number,
  view: { readonly width: number; readonly height: number }
): Box | undefined {
  const top = Math.max(0, rect.top - pad)
  const left = Math.max(0, rect.left - pad)
  const bottom = Math.min(view.height, rect.top + rect.height + pad)
  const right = Math.min(view.width, rect.left + rect.width + pad)
  if (bottom <= top || right <= left) return undefined
  return { top, left, width: right - left, height: bottom - top }
}

/**
 * 멈춤 판정 — 짚은 곳이 화면에 보이고(밝힌 칸이 있음) 그 상자가 `stillMs` 그대로일 때, 또는 찾은 뒤 `giveMs`가 지났을 때(계속 움직이는 화면).
 * 화면 밖(스크롤로 데려오는 중 — 밝힌 칸 없음)은 「그대로」로 세지 않는다: 단계를 연 지 `stillMs` 뒤에 찾으면 스크롤이 막 시작한 순간 멈춤이 나
 * 밝힌 칸 · 카드가 움직이는 줄을 쫓아갔다(D-108 · 웹 52 firefox 부하 8번 중 3번)
 */
export function isSettled(
  s: {
    readonly found: boolean
    readonly visible: boolean
    readonly now: number
    readonly rawSince: number
    readonly foundAt: number | undefined
  },
  stillMs: number,
  giveMs: number
): boolean {
  if (!s.found || s.foundAt === undefined) return false
  if (s.now - s.foundAt >= giveMs) return true
  return s.visible && s.now - Math.max(s.rawSince, s.foundAt) >= stillMs
}
