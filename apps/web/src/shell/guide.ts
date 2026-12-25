// 데모 시나리오 안내(판정 표 07 W1-52 · 화면 정리 G-1 · 업계 대조 D2 · D5 · D8) — 화면 없는 표
// 시나리오 셋마다 해 볼 것 3-5줄 · 줄마다 설명 한 줄(글은 messages.ts shell.guide.steps) · 가는 곳
// - 가는 곳: 웹 안 화면은 앱 안 이동(페이지를 새로 부르지 않음) · 관리자 웹 · 키오스크는 새 탭(주소 밑은 config.ts)
// - 역할마다 시나리오가 다르다(사용자 2026-12-25 「일반 사용자, 운영자, 관리자의 데모안내가 달라야하지 않을까?」 · D-092):
//   관리자 · 운영자 = 줄 열(운영자는 맡은 구역 글만 다름) · 일반 사용자 = 예약부터(예약한 방의 기기만 보이고 예약 시간에만 제어 — D-014)
// - 마지막 줄은 다음 앱으로 이어 보기(사용자 2026-12-25 「입주자웹-관리자 웹에서 시나리오가 끊겨」 · D-095): 관리자 · 운영자 → 관리자 웹(같은 역할) →
//   키오스크 → 모바일 앱 · 일반 사용자(관리자 웹에 못 들어감) → 키오스크. 받는 앱은 주소 `?demo=<역할>&tour=1`로 바로 들어가 둘러보기 첫 단계를 연다
//   할 수 없는 줄을 보이고 「관리자로 들어가면」이라 적던 꼴은 그 역할 화면과 맞지 않아 뺐다(그 역할 둘러보기에 아예 넣지 않음)
// - 판정 표 링크 · 「다 봄」 체크 상자는 두지 않는다(D-065 — 데모 화면에 개발 기록을 싣지 않음)
// - 예시 GIF가 있는 줄은 그 줄에 「예시 보기」 → 대화상자(EXAMPLES · ExampleDialog.tsx — D-071)
import type { SessionAccount } from "../session.ts"
import { controlHref, paths } from "../router.ts"

export type StepId =
  | "live-refresh"
  | "live-anomaly"
  | "live-ack"
  | "live-drop"
  | "live-drop-see"
  | "command-on"
  | "command-timeout"
  | "command-retry"
  | "flow-book"
  | "flow-admin"
  | "flow-kiosk"
  | "user-control"

export type ScenarioId = "live" | "command" | "flow" | "book"

export type Role = SessionAccount["role"]

export type Target =
  /** 웹 안 화면 — 앱 안 이동 */
  | { readonly kind: "web"; readonly href: string }
  /** 다른 앱 — 새 탭(주소는 config.ts) */
  | { readonly kind: "admin" | "kiosk" }

export type GuideStep = {
  readonly id: StepId
  readonly target: Target
}

export type Scenario = {
  readonly id: ScenarioId
  readonly steps: readonly GuideStep[]
}

/** 시연용 조명(장애 주입이 걸리는 기기 — D-010 9번) · 단계 준비(prep.ts)도 이 기기를 맞춘다 */
export const DEMO_LIGHT = "room-a-light-1"

/** 관리자 — 줄 열 */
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
      // 끊김은 도면 제어에서 걸고 곧바로 대시보드에서 봄 — 10초 뒤 돌아오므로 걸기 다음 단계가 대시보드를 밝힘(D-092 · 사용자 「권고대로」)
      {
        id: "live-drop",
        target: { kind: "web", href: controlHref(DEMO_LIGHT) },
      },
      {
        id: "live-drop-see",
        target: { kind: "web", href: paths.dashboard },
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
      // 다음 앱 — 관리자 웹이 키오스크로 · 키오스크가 모바일로 잇는다(D-095)
      {
        id: "flow-admin",
        target: { kind: "admin" },
      },
    ],
  },
]

/** 운영자 — 관리자와 같은 줄(관리자 웹에도 운영자로 들어감 — 그 둘러보기는 관리자만 하는 줄을 뺌) */
const OPERATOR_SCENARIOS: readonly Scenario[] = SCENARIOS

/** 일반 사용자 — 예약부터: 예약해야 그 방의 기기가 보이고(보기) 예약 시간이 시작돼야 제어한다(D-014) */
const USER_SCENARIOS: readonly Scenario[] = [
  {
    id: "book",
    steps: [{ id: "flow-book", target: { kind: "web", href: paths.rooms } }],
  },
  {
    id: "live",
    steps: [
      { id: "live-refresh", target: { kind: "web", href: paths.dashboard } },
      { id: "live-anomaly", target: { kind: "web", href: paths.dashboard } },
    ],
  },
  {
    id: "command",
    steps: [
      { id: "user-control", target: { kind: "web", href: paths.control } },
    ],
  },
  {
    id: "flow",
    steps: [{ id: "flow-kiosk", target: { kind: "kiosk" } }],
  },
]

/** 그 역할의 시나리오 */
export function scenariosFor(role: Role): readonly Scenario[] {
  return role === "admin"
    ? SCENARIOS
    : role === "operator"
      ? OPERATOR_SCENARIOS
      : USER_SCENARIOS
}

/** 줄 아래 「예시 보기」의 짧은 GIF와 멈춘 그림(마지막 장면) — 웹 public/guide/ · 찍는 법은 D-071 */
export type Example = { readonly gif: string; readonly poster: string }

const guideAsset = (name: string) => `${import.meta.env.BASE_URL}guide/${name}`

export const EXAMPLES: Partial<Record<StepId, Example>> = {
  "flow-book": {
    gif: guideAsset("flow-book.gif"),
    poster: guideAsset("flow-book.png"),
  },
}
