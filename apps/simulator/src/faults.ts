// 장애 주입 시나리오 — 플랜 3장 3번 「장애 주입」 · 설계 초안 5-13
// ① 이름 붙인 시나리오(정해진 것) ② 시드를 고정한 무작위(core randomFaultPlan). 자동 시험은 이 둘만 쓴다.
// 시드 없는 무작위는 데모 화면 스위치(REST)에서만 — 그때 서버가 시드를 뽑아 기록에 남긴다.
// 「시연용」 기기 넷에만 건다(D-010 9번 · core canInjectFault)
import type { FaultStep } from "@vso/core/sim"

export type ScenarioName =
  | "slow-response"
  | "very-slow-response"
  | "double-response"
  | "reorder"
  | "drop-and-return"
  | "late-old-report"
  | "sensor-silence"
  | "long-sensor-silence"
  | "double-delivery"
  | "ack-no-apply"
  | "fail-response"
  | "late-zero"

/** ack-no-apply의 미룸 — 반영 확인을 기다리는 5초(D-010 2번)보다 길게(그 안에 보고가 없어 시간 초과 → 그 뒤 보고가 옴) */
export const ACK_NO_APPLY_MS = 8000

/** late-zero의 늦음 — 늦은 보고 한도 30초(D-010 4번 ⑤ · core LATE_REPORT_LIMIT_MS)를 넘게(판정 표 09 W3-18 · [추가] 값) */
export const LATE_ZERO_MS = 35_000

/** 시나리오 이름 → 단계와 화면에 보일 이름. 늦춤 값은 기기 응답을 기다리는 5초(D-010 2번)의 안 · 밖 둘 다 만든다 */
export const SCENARIOS: Readonly<
  Record<
    ScenarioName,
    { readonly label: string; readonly steps: readonly FaultStep[] }
  >
> = {
  "slow-response": {
    label: "다음 응답 3초 늦춤",
    steps: [{ kind: "delayResponse", ms: 3000 }],
  },
  "very-slow-response": {
    label: "다음 응답 8초 늦춤(시간 초과)",
    steps: [{ kind: "delayResponse", ms: 8000 }],
  },
  "double-response": {
    label: "다음 응답 두 번",
    steps: [{ kind: "duplicateResponse" }],
  },
  reorder: {
    label: "다음 명령 둘의 순서 바꿈",
    steps: [{ kind: "reorder" }],
  },
  "drop-and-return": {
    label: "10초 끊겼다 돌아옴",
    steps: [{ kind: "disconnect", ms: 10_000 }],
  },
  "late-old-report": {
    label: "지금 보고를 5초 뒤 다시 보냄(옛 보고의 늦은 도착)",
    steps: [{ kind: "lateOldReport", ms: 5000 }],
  },
  "sensor-silence": {
    label: "60초 보고 멈춤",
    steps: [{ kind: "sensorSilence", ms: 60_000 }],
  },
  "long-sensor-silence": {
    label: "15분 보고 멈춤(재실 0명 끄기 10분보다 김)",
    steps: [{ kind: "sensorSilence", ms: 15 * 60_000 }],
  },
  // 판정 표 08 사람이 정할 것 1번(D-026) — 화면 줄 W2-14 · W2-16 · W2-30
  "double-delivery": {
    label: "다음 명령을 기기에 두 번 넘김",
    steps: [{ kind: "duplicateDelivery" }],
  },
  "ack-no-apply": {
    label: "다음 명령에 응답만 먼저 하고 적용 · 보고를 8초 미룸",
    steps: [{ kind: "ackNoApply", ms: ACK_NO_APPLY_MS }],
  },
  "fail-response": {
    label: "다음 명령에 실패로 답하고 적용하지 않음",
    steps: [{ kind: "failResponse" }],
  },
  // 판정 표 09 사람이 정할 것 4번(D-026) — 화면 줄 W3-18 · W3-31(재실 센서에만 뜻이 있다)
  "late-zero": {
    label: "0명 보고를 35초 늦춰 보냄(늦은 보고 한도 30초 넘음)",
    steps: [{ kind: "lateZero", ms: LATE_ZERO_MS }],
  },
}

export function isScenarioName(x: unknown): x is ScenarioName {
  return typeof x === "string" && Object.hasOwn(SCENARIOS, x)
}

/** 뒤 명령을 기다리는 한도 — 순서 바꿈에서 뒤 명령이 오지 않으면 앞 명령만 처리한다 */
export const REORDER_HOLD_MS = 2000
