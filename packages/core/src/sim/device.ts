// 기기 쪽 — 플랜 3장 3번 「기기 시뮬레이터」 · 설계 초안 5-5
// - 같은 명령 ID를 두 번 실행하지 않는다(지금 세대 안의 처리 기록)
// - 같은 기기의 명령은 순번대로 하나씩. 실행 직전에 세대와 「이 순번이 마지막 실행 순번보다 큰지」를 다시 본다
//   → 앞 명령이 늦게 와도 뒤 명령의 결과를 덮지 못한다
// - 보고를 만들 때마다 기기 보고 순번을 올린다. 보고에는 마지막으로 적용한 명령 순번을 싣는다(반영 확인 안 2-b)
// 시계와 타이머는 갖지 않는다 — 부르는 쪽(apps/simulator · realtime ./sim)이 때를 넘긴다
import {
  applyTarget,
  type DeviceReport,
  type DeviceValues,
  type Target,
} from "../domain.ts"
import { exceedOf, type Metric } from "../thresholds.ts"
import { DEDUP_TTL_MS } from "../values.ts"

/** 기기의 주기 보고 간격 — 대시보드 1초마다 갱신(플랜 3장 7번) */
export const REPORT_INTERVAL_MS = 1000

export type DeviceCommand = {
  readonly commandId: string
  readonly deviceId: string
  readonly seq: number
  readonly generation: string
  readonly target: Target
}

/** 명령 응답 — 서버 세대 · 기기 ID · 명령 ID · 명령 순번을 싣는다 */
export type DeviceResponse = {
  readonly commandId: string
  readonly deviceId: string
  readonly seq: number
  readonly generation: string
  readonly ok: boolean
  /** 뒤 명령이 이미 적용돼 이 명령은 상태를 바꾸지 않았음 */
  readonly superseded?: boolean
  /** unsupported: 받을 수 없는 목표 · fault: 장애 주입 「실패로 답함」(판정 표 08 W2-30) */
  readonly reason?: "unsupported" | "fault"
}

export type SimDevice = {
  readonly deviceId: string
  readonly generation: string
  readonly values: DeviceValues
  readonly reportSeq: number
  /** 마지막으로 적용한 명령 순번 */
  readonly appliedSeq: number
  /** 처리 기록 — 명령 ID → 그때의 응답과 처리한 때 */
  readonly processed: ReadonlyMap<
    string,
    { readonly response: DeviceResponse; readonly at: number }
  >
}

export function createSimDevice(
  deviceId: string,
  generation: string,
  values: DeviceValues
): SimDevice {
  return {
    deviceId,
    generation,
    values,
    reportSeq: 0,
    appliedSeq: 0,
    processed: new Map(),
  }
}

export type Delivery = {
  readonly device: SimDevice
  /** 세대가 다른 명령에는 응답하지 않는다 */
  readonly response?: DeviceResponse
  /** 상태가 바뀌었을 때만 */
  readonly report?: DeviceReport
  readonly duplicate: boolean
}

function makeReport(device: SimDevice, now: number): DeviceReport {
  return {
    deviceId: device.deviceId,
    generation: device.generation,
    reportSeq: device.reportSeq,
    appliedSeq: device.appliedSeq,
    values: device.values,
    createdAt: now,
  }
}

/** 명령 하나를 받는다 */
export function deliverCommand(
  device: SimDevice,
  cmd: DeviceCommand,
  now: number
): Delivery {
  if (
    cmd.deviceId !== device.deviceId ||
    cmd.generation !== device.generation
  ) {
    return { device, duplicate: false }
  }
  const prior = device.processed.get(cmd.commandId)
  if (prior !== undefined)
    return { device, response: prior.response, duplicate: true }

  const base = {
    commandId: cmd.commandId,
    deviceId: cmd.deviceId,
    seq: cmd.seq,
    generation: cmd.generation,
  }
  const remember = (
    d: SimDevice,
    response: DeviceResponse
  ): ReadonlyMap<string, { response: DeviceResponse; at: number }> => {
    const next = new Map(d.processed)
    next.set(cmd.commandId, { response, at: now })
    return next
  }

  if (cmd.seq <= device.appliedSeq) {
    const response: DeviceResponse = { ...base, ok: true, superseded: true }
    return {
      device: { ...device, processed: remember(device, response) },
      response,
      duplicate: false,
    }
  }

  const values = applyTarget(device.values, cmd.target)
  if (values === undefined) {
    const response: DeviceResponse = {
      ...base,
      ok: false,
      reason: "unsupported",
    }
    return {
      device: { ...device, processed: remember(device, response) },
      response,
      duplicate: false,
    }
  }

  const response: DeviceResponse = { ...base, ok: true }
  const next: SimDevice = {
    ...device,
    values,
    appliedSeq: cmd.seq,
    reportSeq: device.reportSeq + 1,
    processed: remember(device, response),
  }
  return {
    device: next,
    response,
    report: makeReport(next, now),
    duplicate: false,
  }
}

/** 명령과 상관없는 보고(센서 값 · 전력 변화) — 보고 순번만 올린다 */
export function reportValues(
  device: SimDevice,
  values: DeviceValues,
  now: number
): { device: SimDevice; report: DeviceReport } {
  const next: SimDevice = { ...device, values, reportSeq: device.reportSeq + 1 }
  return { device: next, report: makeReport(next, now) }
}

/** 처리 기록을 지운다 — 처리한 지 DEDUP_TTL_MS가 지난 것 */
export function pruneProcessed(device: SimDevice, now: number): SimDevice {
  const next = new Map(
    [...device.processed].filter(([, v]) => now - v.at < DEDUP_TTL_MS)
  )
  return next.size === device.processed.size
    ? device
    : { ...device, processed: next }
}

const round1 = (n: number) => Math.round(n * 10) / 10

/**
 * 주기 보고 값이 돌아가는 가운데 — 관제 임계값(thresholds.ts) 안쪽 한가운데쯤(D-027)
 * 무작위 걸음만 두면 시드와 상관없이 시간이 지나며 임계값 밖으로 흘러 「기본」 화면에 경고가 늘 떠 있었다(습도 1초 ±0.25 → 한 시간 표준편차 약 15%p)
 */
const CALM = {
  temperature: 22.5,
  humidity: 47,
  pm25: 12,
  outletWatts: 60,
} as const
/** 가운데로 돌아오는 세기(1초마다 차이의 5%) — 평균 회귀 걸음(Ornstein-Uhlenbeck 이산형). 정상 상태 흔들림은 걸음 폭의 약 0.93배 */
const PULL = 0.05
/**
 * 임계값 안쪽 값은 가운데로 돌아오며 흔들리고, 밖의 값(시험 약속 · 장애로 일부러 넣은 경고 값)은 그대로 둔다 —
 * 넣은 경고가 저절로 풀리지 않게(되돌리기는 처음 상태로 · 다른 값 넣기)
 */
const drift = (metric: Metric, value: number, step: number) =>
  exceedOf(metric, value) ? value : value + (CALM[metric] - value) * PULL + step

/**
 * 주기 보고의 값 변화 — 센서 값 · 전력 · 실내 온도를 조금씩 움직인다.
 * 난수는 기기마다 한 번만, 언제나 처음에 뽑는다(같은 시드 · 같은 차례면 같은 결과). 재실 센서는 부르는 쪽이 정한 사람 수
 * apps/simulator(서버)와 realtime ./sim(브라우저 안)이 함께 쓴다
 */
export function evolveValues(
  v: DeviceValues,
  rng: () => number,
  people: () => number
): DeviceValues {
  const noise = rng() - 0.5
  switch (v.kind) {
    case "light":
      return v
    case "hvac": {
      const goal = v.power === "on" ? v.setpoint : 26
      const t =
        v.temperature + Math.sign(goal - v.temperature) * 0.1 + noise * 0.02
      return { ...v, temperature: round1(t) }
    }
    case "outlet":
      return v.power === "on"
        ? {
            ...v,
            watts: Math.max(
              5,
              Math.round(drift("outletWatts", v.watts, noise * 6))
            ),
          }
        : v
    case "envSensor":
      return {
        ...v,
        temperature: round1(drift("temperature", v.temperature, noise * 0.2)),
        humidity: round1(drift("humidity", v.humidity, noise * 0.5)),
        pm25: Math.max(1, Math.round(drift("pm25", v.pm25, noise * 2))),
      }
    case "occupancySensor":
      return { kind: "occupancySensor", count: people() }
  }
}
