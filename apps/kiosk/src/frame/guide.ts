// 데모 시나리오 안내(키오스크 몫 — 업계 대조 D2 · 판정 표 11 KI-1) — 화면 없는 표
// - 단계형 둘러보기(사용자 2026-12-25 「키오스크 데모 안내는 이전처럼 사이드바네. 입주자 웹처럼 팝업형식으로 단계별이 좋지 않을까?」 · D-094):
//   이 단말 화면(문 앞 현황판 · 층 입구 안내)의 볼 곳을 차례로 밝힌다. 줄마다 밝힐 곳은 그 화면 요소의 data-part(여럿이면 보이는 것 모두를 함께)
// - 앞 꼴(Drawer 목록)은 입주자 웹 · 관리자 웹 줄을 옮겨 적었다 — 그 줄은 그 앱의 둘러보기가 맡고, 여기는 이 화면에서 볼 것과 입주자 웹 예약이 이 화면에 나타나는 줄만
// - 판정 표 링크는 두지 않는다(D-065 — 데모 화면에 개발 기록을 싣지 않음)
import type { messages } from "../messages.ts"

type Guide = (typeof messages)["guide"]
export type StepId = keyof Guide["steps"]
export type ScenarioId = keyof Guide["scenarios"]

/** 단말 화면 — 문 앞 현황판 · 층 입구 안내 */
export type Screen = "door" | "floor"

export type GuideStep = {
  readonly id: StepId
  /** 밝힐 곳 — 그 화면 요소의 data-part(보이는 것 모두를 함께 밝힘) */
  readonly parts: readonly string[]
  /** 다른 앱에서 해 볼 것 — 카드에 새 탭 링크(입주자 웹 주소 밑은 config.ts) */
  readonly webPath?: string
}

export type Scenario = {
  readonly id: ScenarioId
  readonly steps: readonly GuideStep[]
}

const DOOR: readonly Scenario[] = [
  {
    id: "door-now",
    steps: [
      { id: "door-band", parts: ["band", "room-head"] },
      { id: "door-facts", parts: ["room-facts"] },
    ],
  },
  {
    id: "door-onsite",
    steps: [{ id: "door-actions", parts: ["door-actions"] }],
  },
  {
    id: "door-flow",
    steps: [{ id: "door-schedule", parts: ["schedule"], webPath: "/rooms" }],
  },
]

const FLOOR: readonly Scenario[] = [
  {
    id: "floor-now",
    steps: [{ id: "floor-plan", parts: ["floor-plan-panel"] }],
  },
  {
    id: "floor-find",
    steps: [{ id: "floor-list", parts: ["floor-list-panel"] }],
  },
  {
    id: "floor-flow",
    steps: [
      { id: "floor-flow", parts: ["floor-list-panel"], webPath: "/rooms" },
    ],
  },
]

/** 그 화면의 시나리오 */
export function scenariosFor(screen: Screen): readonly Scenario[] {
  return screen === "door" ? DOOR : FLOOR
}
