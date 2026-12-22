// 데모 시나리오 안내(판정 표 07 W1-52 · 화면 정리 G-1 · 업계 대조 D2 · D5 · D8) — 화면 없는 표
// 시나리오 셋마다 해 볼 것 3-5줄 · 줄마다 설명 한 줄(글은 messages.ts shell.guide.steps) · 가는 곳
// - 가는 곳: 웹 안 화면은 앱 안 이동(페이지를 새로 부르지 않음) · 관리자 웹 · 키오스크는 새 탭(주소 밑은 config.ts)
// - 역할이 할 수 없는 줄은 roles — 그 밖의 역할에는 「관리자로 들어가면 해 볼 수 있습니다」
// - 판정 표 링크 · 「다 봄」 체크 상자는 두지 않는다(D-065 — 데모 화면에 개발 기록을 싣지 않음)
// - 예시 GIF가 있는 줄은 그 줄에 「예시 보기」 → 대화상자(EXAMPLES · ExampleDialog.tsx — D-071)
import type { SessionAccount } from "../session.ts"
import { controlHref, paths } from "../router.ts"

export type StepId =
  | "live-refresh"
  | "live-anomaly"
  | "live-ack"
  | "live-drop"
  | "command-on"
  | "command-timeout"
  | "command-retry"
  | "flow-book"
  | "flow-admin"
  | "flow-kiosk"

export type ScenarioId = "live" | "command" | "flow"

export type Target =
  /** 웹 안 화면 — 앱 안 이동 */
  | { readonly kind: "web"; readonly href: string }
  /** 다른 앱 — 새 탭(주소는 config.ts) */
  | { readonly kind: "admin" | "kiosk" }

export type GuideStep = {
  readonly id: StepId
  readonly target: Target
  /** 해 볼 수 있는 역할 — 없으면 모두 */
  readonly roles?: readonly SessionAccount["role"][]
}

export type Scenario = {
  readonly id: ScenarioId
  readonly steps: readonly GuideStep[]
}

/** 시연용 조명(장애 주입이 걸리는 기기 — D-010 9번) */
const DEMO_LIGHT = "room-a-light-1"

export const SCENARIOS: readonly Scenario[] = [
  {
    id: "live",
    steps: [
      {
        id: "live-refresh",
        target: { kind: "web", href: paths.dashboard },
      },
      {
        id: "live-anomaly",
        target: { kind: "web", href: paths.dashboard },
      },
      {
        id: "live-ack",
        target: { kind: "web", href: paths.dashboard },
        roles: ["admin", "operator"],
      },
      {
        id: "live-drop",
        target: { kind: "web", href: controlHref(DEMO_LIGHT) },
      },
    ],
  },
  {
    id: "command",
    steps: [
      {
        id: "command-on",
        target: { kind: "web", href: controlHref(DEMO_LIGHT) },
      },
      {
        id: "command-timeout",
        target: { kind: "web", href: controlHref(DEMO_LIGHT) },
      },
      {
        id: "command-retry",
        target: { kind: "web", href: controlHref(DEMO_LIGHT) },
      },
    ],
  },
  {
    id: "flow",
    steps: [
      {
        id: "flow-book",
        target: { kind: "web", href: paths.rooms },
      },
      {
        id: "flow-admin",
        target: { kind: "admin" },
        roles: ["admin"],
      },
      {
        id: "flow-kiosk",
        target: { kind: "kiosk" },
      },
    ],
  },
]

/** 줄 아래 「예시 보기」의 짧은 GIF와 멈춘 그림(마지막 장면) — 웹 public/guide/ · 찍는 법은 D-071 */
export type Example = { readonly gif: string; readonly poster: string }

const guideAsset = (name: string) => `${import.meta.env.BASE_URL}guide/${name}`

export const EXAMPLES: Partial<Record<StepId, Example>> = {
  "flow-book": {
    gif: guideAsset("flow-book.gif"),
    poster: guideAsset("flow-book.png"),
  },
}

/** 그 역할이 해 볼 수 있는 줄인지 */
export const canTry = (
  step: GuideStep,
  role: SessionAccount["role"]
): boolean => step.roles === undefined || step.roles.includes(role)
