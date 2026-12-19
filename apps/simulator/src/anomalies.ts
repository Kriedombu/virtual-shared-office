// 이상 기록 — 계약 1.6.0(CR-07) · 판정 표 03 S-61-S-65 · 판정 표 07 「사람이 정할 것」 12 · 13 · 18번(D-035)
// 규칙(판정 · 같은 이상 묶기 · 해소 대기 · 보관 · 차례 · 확인)은 core `AnomalyLog` 한 벌 — 웹 W-1 로컬 시뮬레이션도 같은 것을 쓴다.
// 여기는 서버의 것만 넘긴다: 시계 · 세대 타이머(server.ts) · 줄 ID `anm-<UUID>`(node:crypto — core는 Node 내장 모듈에 기대지 않음)
// 서버가 받아들인 기기 보고(server.ts — acceptDeviceReport 뒤)만 넣는다 — 거절된 보고 · 늦은 옛 보고로는 줄을 만들지 않는다(S-61)
// 한 세대에 한 벌(server.ts boot) — 처음 상태로 · 매일 04:00 · 다시 뜸 · 시험 약속 testReset에서 새로(S-64)
import { randomUUID } from "node:crypto"
import {
  ANOMALY_KEEP,
  ANOMALY_RESOLVE_WAIT_MS,
  AnomalyLog as CoreAnomalyLog,
} from "@vso/core"

export type { Anomaly, AnomalyAck } from "@vso/core"
export { ANOMALY_KEEP }

/** 해소 대기(core 상수 — 판정 표 07 「사람이 정할 것」 12번) */
export const RESOLVE_WAIT_MS = ANOMALY_RESOLVE_WAIT_MS

export type AnomalyDeps = {
  readonly now: () => number
  /** 세대의 타이머(server.ts TimerGroup) */
  readonly after: (ms: number, fn: () => void) => void
}

/** 서버의 이상 기록 — core 규칙에 서버 시계 · 타이머 · `anm-<UUID>`를 넘긴다 */
export class AnomalyLog extends CoreAnomalyLog {
  constructor(deps: AnomalyDeps) {
    super({ ...deps, newId: () => `anm-${randomUUID()}` })
  }
}
