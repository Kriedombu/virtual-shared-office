// 데모 시나리오 안내(판정 표 07 W1-52 · 화면 정리 G-1 · 업계 대조 D2 · D5 · D8) — 화면 없는 표
// 시나리오 셋마다 해 볼 것 3-5줄 · 줄마다 「확인할 것」(글은 messages.ts shell.guide.steps) · 가는 곳 · 그 줄을 재는 판정 표 줄
// - 가는 곳: 웹 안 화면은 앱 안 이동(페이지를 새로 부르지 않음) · 관리자 웹 · 키오스크는 새 탭(주소 밑은 config.ts)
// - 역할이 할 수 없는 줄은 roles — 그 밖의 역할에는 「관리자로 들어가면 해 볼 수 있습니다」
// - 「다 봄」은 이 브라우저에만(localStorage — 서버에 보내지 않음 · 새로고침 · 새 탭에도 남음)
import type { SessionAccount } from "../session.ts"
import { messages } from "../messages.ts"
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

/** 판정 표 파일(docs/judgement)과 그 줄 ID */
export type JudgementRef = { readonly file: string; readonly id: string }

export type Target =
  /** 웹 안 화면 — 앱 안 이동 */
  | { readonly kind: "web"; readonly href: string }
  /** 다른 앱 — 새 탭(주소는 config.ts) */
  | { readonly kind: "admin" | "kiosk" }

export type GuideStep = {
  readonly id: StepId
  readonly target: Target
  readonly refs: readonly JudgementRef[]
  /** 해 볼 수 있는 역할 — 없으면 모두 */
  readonly roles?: readonly SessionAccount["role"][]
}

export type Scenario = {
  readonly id: ScenarioId
  readonly steps: readonly GuideStep[]
}

const files = messages.shell.guide.files
const W1 = files.web1
const W2 = files.web2
const W3 = files.web3
const AD = files.admin
const KI = files.kiosk

/** 시연용 조명(장애 주입이 걸리는 기기 — D-010 9번) */
const DEMO_LIGHT = "room-a-light-1"

export const SCENARIOS: readonly Scenario[] = [
  {
    id: "live",
    steps: [
      {
        id: "live-refresh",
        target: { kind: "web", href: paths.dashboard },
        refs: [
          { file: W1, id: "W1-22" },
          { file: W1, id: "W1-36" },
        ],
      },
      {
        id: "live-anomaly",
        target: { kind: "web", href: paths.dashboard },
        refs: [
          { file: W1, id: "W1-56" },
          { file: W1, id: "W1-57" },
        ],
      },
      {
        id: "live-ack",
        target: { kind: "web", href: paths.dashboard },
        refs: [{ file: W1, id: "W1-58" }],
        roles: ["admin", "operator"],
      },
      {
        id: "live-drop",
        target: { kind: "web", href: controlHref(DEMO_LIGHT) },
        refs: [{ file: W1, id: "W1-24" }],
      },
    ],
  },
  {
    id: "command",
    steps: [
      {
        id: "command-on",
        target: { kind: "web", href: controlHref(DEMO_LIGHT) },
        refs: [
          { file: W2, id: "W2-1" },
          { file: W2, id: "W2-2" },
        ],
      },
      {
        id: "command-timeout",
        target: { kind: "web", href: controlHref(DEMO_LIGHT) },
        refs: [{ file: W2, id: "W2-12" }],
      },
      {
        id: "command-retry",
        target: { kind: "web", href: controlHref(DEMO_LIGHT) },
        refs: [{ file: W2, id: "W2-36" }],
      },
    ],
  },
  {
    id: "flow",
    steps: [
      {
        id: "flow-book",
        target: { kind: "web", href: paths.rooms },
        refs: [{ file: W3, id: "W3-2" }],
      },
      {
        id: "flow-admin",
        target: { kind: "admin" },
        refs: [
          { file: AD, id: "AD-43" },
          { file: AD, id: "AD-44" },
        ],
        roles: ["admin"],
      },
      {
        id: "flow-kiosk",
        target: { kind: "kiosk" },
        refs: [
          { file: KI, id: "KI-68" },
          { file: KI, id: "KI-38" },
        ],
      },
    ],
  },
]

/** 판정 표 파일 → 화면에 적는 표 번호(「07」) */
export const tableNo = (file: string): string => /^(\d+)/.exec(file)?.[1] ?? ""

/** 그 역할이 해 볼 수 있는 줄인지 */
export const canTry = (
  step: GuideStep,
  role: SessionAccount["role"]
): boolean => step.roles === undefined || step.roles.includes(role)

// ── 「다 봄」 — 이 브라우저에만 ─────────────────────────────────────

/** 저장 키 — 값은 다 본 줄 ID의 JSON 배열 */
export const GUIDE_SEEN_KEY = "vso-web-guide-seen"

type Store = Pick<Storage, "getItem" | "setItem">

const STEP_IDS: ReadonlySet<string> = new Set(
  SCENARIOS.flatMap((s) => s.steps.map((x) => x.id))
)

export function readSeen(storage: Store | undefined): ReadonlySet<StepId> {
  try {
    const raw = JSON.parse(storage?.getItem(GUIDE_SEEN_KEY) ?? "[]") as unknown
    return new Set(
      Array.isArray(raw)
        ? raw.filter(
            (x): x is StepId => typeof x === "string" && STEP_IDS.has(x)
          )
        : []
    )
  } catch {
    return new Set()
  }
}

export function writeSeen(
  storage: Store | undefined,
  seen: ReadonlySet<StepId>
): void {
  try {
    storage?.setItem(GUIDE_SEEN_KEY, JSON.stringify([...seen].sort()))
  } catch {
    // 저장이 막힌 브라우저 — 이 화면에 있는 동안만 남는다
  }
}
