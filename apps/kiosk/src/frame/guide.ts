// 데모 시나리오 안내(업계 대조 D2 · 판정 표 11 KI-1 — web · 관리자와 같은 시나리오 셋) — 화면 없는 표
// 줄마다 가는 곳. 사용자 웹 · 관리자 웹은 새 탭(주소 밑은 config.ts) · 이 화면 줄은 링크 없음
// 판정 표 링크는 두지 않는다(D-065 — 데모 화면에 개발 기록을 싣지 않음)
import { messages } from "../messages.ts"

export type StepId = keyof typeof messages.guide.steps
export type ScenarioId = keyof typeof messages.guide.scenarios

export type Target =
  | { readonly kind: "web"; readonly path: string }
  | { readonly kind: "admin" }
  | { readonly kind: "here" }

export type GuideStep = {
  readonly id: StepId
  readonly target: Target
}

export const SCENARIOS: readonly {
  readonly id: ScenarioId
  readonly steps: readonly GuideStep[]
}[] = [
  {
    id: "live",
    steps: [
      {
        id: "live-dashboard",
        target: { kind: "web", path: "/dashboard" },
      },
      {
        id: "live-occupancy",
        target: { kind: "here" },
      },
    ],
  },
  {
    id: "command",
    steps: [
      {
        id: "command-on",
        target: { kind: "web", path: "/control" },
      },
      {
        id: "command-timeout",
        target: { kind: "web", path: "/control" },
      },
    ],
  },
  {
    id: "flow",
    steps: [
      {
        id: "flow-book",
        target: { kind: "web", path: "/rooms" },
      },
      {
        id: "flow-admin",
        target: { kind: "admin" },
      },
      {
        id: "flow-kiosk",
        target: { kind: "here" },
      },
    ],
  },
]
