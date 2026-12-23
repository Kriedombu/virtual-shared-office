// 데모 시나리오 안내(관리자 웹 몫 — 업계 대조 D2 · D5 · D8 · 화면 정리 G-1 · D-083) — 화면 없는 표
// 시나리오 셋마다 해 볼 것 · 줄마다 설명 한 줄(글은 messages.ts guide.steps) · 가는 곳(이 앱 안 주소) · 밝힐 곳(그 화면의 `data-part` — 여럿이면 보이는 첫 것)
// - 목록 화면은 표와 빈 상태를 함께 적는다 — 처음 상태(명령 0건 · 규칙 · 제안을 모두 지움)에서는 표 대신 빈 상태가 그려져 짚을 곳을 못 찾았다(D-083)
// - 역할이 할 수 없는 줄은 roles — 그 밖의 역할에는 「관리자로 들어가면 해 볼 수 있습니다」
// - 판정 표 링크 · 「다 봄」 체크 상자는 두지 않는다(D-065 — 데모 화면에 개발 기록을 싣지 않음)
import type { SessionAccount } from "../session.ts"
import { paths } from "../router.ts"

export type StepId =
  | "server-tiles"
  | "server-reset"
  | "control-log"
  | "control-rules"
  | "control-suggestions"
  | "flow-usage"
  | "flow-users"
  | "flow-terminal"

export type ScenarioId = "server" | "control" | "flow"

export type GuideStep = {
  readonly id: StepId
  /** 가는 곳 — 앱 안 이동 */
  readonly href: string
  /** 밝힐 곳 — 그 화면 요소의 data-part(여럿이면 보이는 첫 것 — 표 · 빈 상태) */
  readonly parts: readonly string[]
  /** 해 볼 수 있는 역할 — 없으면 모두 */
  readonly roles?: readonly SessionAccount["role"][]
}

export type Scenario = {
  readonly id: ScenarioId
  readonly steps: readonly GuideStep[]
}

export const SCENARIOS: readonly Scenario[] = [
  {
    id: "server",
    steps: [
      { id: "server-tiles", href: paths.status, parts: ["status-tiles"] },
      {
        id: "server-reset",
        href: paths.status,
        parts: ["reset-open"],
        roles: ["admin"],
      },
    ],
  },
  {
    id: "control",
    steps: [
      {
        id: "control-log",
        href: paths.controlLog,
        parts: ["control-log-table", "control-log-empty"],
        roles: ["admin"],
      },
      {
        id: "control-rules",
        href: paths.rules,
        parts: ["rules-table", "rules-empty"],
      },
      {
        id: "control-suggestions",
        href: paths.suggestions,
        parts: ["suggestions-table", "suggestions-empty"],
      },
    ],
  },
  {
    id: "flow",
    steps: [
      {
        id: "flow-usage",
        href: paths.usage,
        parts: ["usage-table", "usage-empty"],
      },
      {
        id: "flow-users",
        href: paths.users,
        parts: ["users-table"],
        roles: ["admin"],
      },
      {
        id: "flow-terminal",
        href: paths.terminals,
        parts: ["issue-open"],
        roles: ["admin"],
      },
    ],
  },
]

/** 그 역할이 해 볼 수 있는 줄인지 */
export const canTry = (
  step: GuideStep,
  role: SessionAccount["role"]
): boolean => step.roles === undefined || step.roles.includes(role)
