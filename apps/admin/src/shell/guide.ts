// 데모 시나리오 안내(관리자 웹 몫 — 업계 대조 D2 · D5 · D8 · 화면 정리 G-1 · D-083) — 화면 없는 표
// 시나리오 셋마다 해 볼 것 · 줄마다 설명 한 줄(글은 messages.ts guide.steps) · 가는 곳(이 앱 안 주소) · 밝힐 곳(그 화면의 `data-part` — 여럿이면 보이는 첫 것)
// - 목록 화면은 표와 빈 상태를 함께 적는다 — 처음 상태(명령 0건 · 규칙 · 제안을 모두 지움)에서는 표 대신 빈 상태가 그려져 짚을 곳을 못 찾았다(D-083)
// - 역할마다 줄이 다르다(사용자 2026-12-25 「일반 사용자, 운영자, 관리자의 데모안내가 달라야하지 않을까?」 · D-092): 관리자 = 여덟 ·
//   운영자 = 관리자만 하는 줄(초기화 · 제어 기록 · 사용자 권한 · 단말 등록 코드)을 뺀 다섯. 할 수 없는 줄을 보이던 꼴은 뺐다
// - 마지막 줄은 키오스크로 이어 보기(D-095 — 사용자 「입주자웹-관리자 웹에서 시나리오가 끊겨」): 짚을 곳 없이 가운데 카드 + 「키오스크에서 이어 보기」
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
  | "flow-kiosk"

export type ScenarioId = "server" | "control" | "flow"

export type GuideStep = {
  readonly id: StepId
  /** 가는 곳 — 앱 안 이동(없으면 지금 화면 그대로) */
  readonly href?: string
  /** 밝힐 곳 — 그 화면 요소의 data-part(여럿이면 보이는 첫 것 — 표 · 빈 상태) */
  readonly parts: readonly string[]
  /** 관리자만 하는 줄 — 운영자 둘러보기에 넣지 않는다 */
  readonly adminOnly?: true
  /** 다음 앱으로 이어 보기(짚을 곳 없음 — parts는 빈 목록) */
  readonly next?: "kiosk"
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
        adminOnly: true,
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
        adminOnly: true,
      },
      {
        id: "control-rules",
        href: paths.rules,
        parts: ["rules-table", "rules-empty"],
      },
      {
        id: "control-suggestions",
        href: paths.suggestions,
        // 탭(새 제안 · 처리한 제안)도 목록의 일부 — 표만 짚으면 카드가 위쪽에 붙어 탭을 덮었다(D-094 후속)
        parts: ["suggestion-tabs", "suggestions-table", "suggestions-empty"],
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
        // 표 + 오른쪽 상세(고르면 「수정」 — 표만 짚으면 그 단추가 막 밑이었다 · D-094 시험 A3)
        parts: ["users-table", "user-detail"],
        adminOnly: true,
      },
      {
        id: "flow-terminal",
        href: paths.terminals,
        parts: ["issue-open"],
        adminOnly: true,
      },
      { id: "flow-kiosk", parts: [], next: "kiosk" },
    ],
  },
]

/** 그 역할의 시나리오 — 운영자(관리자 웹은 관리자 · 운영자만 들어옴)는 관리자만 하는 줄을 뺌 · 빈 시나리오는 뺌 */
export function scenariosFor(
  role: SessionAccount["role"]
): readonly Scenario[] {
  if (role === "admin") return SCENARIOS
  return SCENARIOS.map((sc) => ({
    ...sc,
    steps: sc.steps.filter((st) => st.adminOnly !== true),
  })).filter((sc) => sc.steps.length > 0)
}
