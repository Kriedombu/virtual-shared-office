// 데모 시나리오 안내(업계 대조 D2 · 판정 표 11 KI-1 — web · 관리자와 같은 시나리오 셋) — 화면 없는 표
// 줄마다 가는 곳 · 그 줄을 재는 판정 표 줄. 사용자 웹 · 관리자 웹은 새 탭(주소 밑은 config.ts) · 이 화면 줄은 링크 없음
// 키오스크는 공용 화면이라 「다 봄」을 브라우저에 두지 않는다(KI-23 — localStorage를 쓰지 않음)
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
  readonly refs: readonly { readonly file: string; readonly id: string }[]
}

const f = messages.guide.files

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
        refs: [{ file: f.web1, id: "W1-22" }],
      },
      {
        id: "live-occupancy",
        target: { kind: "here" },
        refs: [{ file: f.kiosk, id: "KI-40" }],
      },
    ],
  },
  {
    id: "command",
    steps: [
      {
        id: "command-on",
        target: { kind: "web", path: "/control" },
        refs: [{ file: f.web2, id: "W2-1" }],
      },
      {
        id: "command-timeout",
        target: { kind: "web", path: "/control" },
        refs: [{ file: f.web2, id: "W2-12" }],
      },
    ],
  },
  {
    id: "flow",
    steps: [
      {
        id: "flow-book",
        target: { kind: "web", path: "/rooms" },
        refs: [
          { file: f.web3, id: "W3-2" },
          { file: f.kiosk, id: "KI-68" },
        ],
      },
      {
        id: "flow-admin",
        target: { kind: "admin" },
        refs: [{ file: f.admin, id: "AD-43" }],
      },
      {
        id: "flow-kiosk",
        target: { kind: "here" },
        refs: [
          { file: f.kiosk, id: "KI-48" },
          { file: f.web3, id: "W3-10" },
        ],
      },
    ],
  },
]

/** 판정 표 파일 → 화면에 적는 표 번호(「07」) */
export const tableNo = (file: string): string => /^(\d+)/.exec(file)?.[1] ?? ""
