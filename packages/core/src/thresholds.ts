// 임계값 — 관제 화면의 「기준 넘음」(판정 표 07 W1-23 · D-026). 값은 여기 한 곳 — 화면(apps/web)과 시험(E2E)이 같은 값을 읽는다
// 출처(D-026):
//   - 초미세먼지(PM2.5) 50㎍/㎥ 넘음 — 고용노동부고시 「사무실 공기관리 지침」 제2조 오염물질 관리기준(8시간 시간가중평균 기준).
//     지침은 8시간 평균인데 화면은 지금 값으로 가린다 — 그 차이를 화면 도움말과 README에 적는다
//   - 습도 40-60% 밖 — 정책브리핑 2022-12 「쾌적하고 건강한 습도 40-60%」
//   - 온도 18-28℃ 밖 — 하한 18: 정책뉴스 겨울 권장 18-20℃ · 상한 28은 [추가](공식 출처를 찾지 못함)
//   - 콘센트 한 대 전력 150W 넘음 — [추가](공식 기준 없음 · 시드 최대 100W의 1.5배 · 데모 값)
import type { DeviceValues } from "./domain.ts"

/** 기준을 보는 값 — 환경 센서 셋 · 콘센트 전력 */
export type Metric = "pm25" | "humidity" | "temperature" | "outletWatts"

/** 이 안이면 정상 — 경계 값 자체는 정상(「넘으면」 · 「밖이면」) */
export type Limit = { readonly min?: number; readonly max?: number }

export const THRESHOLDS: Readonly<Record<Metric, Limit>> = Object.freeze({
  pm25: Object.freeze({ max: 50 }),
  humidity: Object.freeze({ min: 40, max: 60 }),
  temperature: Object.freeze({ min: 18, max: 28 }),
  outletWatts: Object.freeze({ max: 150 }),
})

/**
 * 이상 기록의 해소 대기 — 기준 안으로 돌아온 뒤 이만큼 다시 넘지 않아야 해소(판정 표 07 「사람이 정할 것」 12번 · D-035 —
 * 재실 센서 유효 시간과 같은 수). 이상 기록 규칙은 `anomalies.ts`(서버 · 웹 로컬 시뮬레이션이 함께 씀)
 */
export const ANOMALY_RESOLVE_WAIT_MS = 30_000

/** 이상 기록 보관 건수 — 열린 줄 + 해소된 줄(판정 표 07 W1-56 · 판정 표 03 S-64 · D-029와 같은 수) */
export const ANOMALY_KEEP = 200

export type Exceed = {
  readonly metric: Metric
  readonly value: number
  /** 위로 넘음 · 아래로 넘음 */
  readonly side: "high" | "low"
  /** 넘은 경계 값 */
  readonly limit: number
}

/** 값 하나가 기준을 넘었는지 — 넘었으면 그 내용 */
export function exceedOf(metric: Metric, value: number): Exceed | undefined {
  const { min, max } = THRESHOLDS[metric]
  if (max !== undefined && value > max)
    return { metric, value, side: "high", limit: max }
  if (min !== undefined && value < min)
    return { metric, value, side: "low", limit: min }
  return undefined
}

/** 기기 값에서 기준을 넘은 것 — 환경 센서(미세먼지 · 습도 · 온도) · 콘센트(전력). 다른 기기는 없음 */
export function valueExceeds(values: DeviceValues): readonly Exceed[] {
  const out: (Exceed | undefined)[] = []
  if (values.kind === "envSensor")
    out.push(
      exceedOf("pm25", values.pm25),
      exceedOf("humidity", values.humidity),
      exceedOf("temperature", values.temperature)
    )
  else if (values.kind === "outlet")
    out.push(exceedOf("outletWatts", values.watts))
  return out.filter((e): e is Exceed => e !== undefined)
}
