// 도메인 타입 — 층 · 구역 · 방 · 기기 · 목표 상태 · 기기 보고

export type Power = "on" | "off"

/** 조명 · 냉난방 · 전원(콘센트) · 환경 센서(온습도 · 미세먼지) · 재실 센서 */
export type DeviceKind =
  "light" | "hvac" | "outlet" | "envSensor" | "occupancySensor"

export type Device = {
  readonly id: string
  readonly kind: DeviceKind
  readonly floorId: string
  /** 운영자가 맡는 구역 */
  readonly zoneId: string
  /** 방 안의 기기면 방 ID — 복도 · 라운지 같은 공용 자리는 없음 */
  readonly roomId?: string
  /** 공용 기기(일반 사용자가 볼 수 있음) */
  readonly shared: boolean
  /** 장애 주입을 걸 수 있는 「시연용」 기기(D-010 9번) */
  readonly demo: boolean
}

export type Room = {
  readonly id: string
  readonly floorId: string
  readonly zoneId: string
  readonly name: string
}

/** 기기 종류마다 보고하는 값 */
export type DeviceValues =
  | { readonly kind: "light"; readonly power: Power }
  | {
      readonly kind: "hvac"
      readonly power: Power
      readonly setpoint: number
      readonly temperature: number
    }
  | { readonly kind: "outlet"; readonly power: Power; readonly watts: number }
  | {
      readonly kind: "envSensor"
      readonly temperature: number
      readonly humidity: number
      readonly pm25: number
    }
  | { readonly kind: "occupancySensor"; readonly count: number }

/**
 * 제어 명령의 목표 상태 — 모든 명령은 「무엇으로 둔다」를 말한다. 지금 상태를 뒤집는 명령(toggle)은 없다
 * 같은 명령이 두 번 전달되거나 다시 보내져도 끝의 상태가 같다
 */
export type Target = { readonly power: Power } | { readonly setpoint: number }

/** 냉난방 설정 온도의 범위 [추가 — D-013] */
export const SETPOINT_MIN = 16
export const SETPOINT_MAX = 30

/** 이 기기 종류가 이 목표를 받을 수 있는지(꼴 검사) */
export function targetFits(
  kind: DeviceKind,
  target: unknown
): target is Target {
  if (typeof target !== "object" || target === null) return false
  const keys = Object.keys(target)
  if (keys.length !== 1) return false
  if ("power" in target) {
    const p = (target as { power: unknown }).power
    return (
      (p === "on" || p === "off") &&
      (kind === "light" || kind === "hvac" || kind === "outlet")
    )
  }
  if ("setpoint" in target) {
    const s = (target as { setpoint: unknown }).setpoint
    return (
      kind === "hvac" &&
      typeof s === "number" &&
      Number.isInteger(s) &&
      s >= SETPOINT_MIN &&
      s <= SETPOINT_MAX
    )
  }
  return false
}

export function sameTarget(a: Target, b: Target): boolean {
  if ("power" in a && "power" in b) return a.power === b.power
  if ("setpoint" in a && "setpoint" in b) return a.setpoint === b.setpoint
  return false
}

/** 목표를 기기 값에 적용한 결과(기기 상태 계산). 받을 수 없는 목표면 undefined */
export function applyTarget(
  values: DeviceValues,
  target: Target
): DeviceValues | undefined {
  if (!targetFits(values.kind, target)) return undefined
  if ("power" in target) {
    if (values.kind === "light") return { ...values, power: target.power }
    if (values.kind === "hvac") return { ...values, power: target.power }
    if (values.kind === "outlet")
      return {
        ...values,
        power: target.power,
        watts: target.power === "off" ? 0 : values.watts,
      }
    return undefined
  }
  if (values.kind === "hvac") return { ...values, setpoint: target.setpoint }
  return undefined
}

/**
 * 기기 → 서버 보고
 * - generation: 기기가 알고 있는 서버 세대
 * - reportSeq: 기기 보고 순번(기기가 냄)
 * - appliedSeq: 마지막으로 적용한 명령 순번(반영 확인 안 2-b — D-010 1번). 명령을 한 번도 적용하지 않았으면 0
 */
export type DeviceReport = {
  readonly deviceId: string
  readonly generation: string
  readonly reportSeq: number
  readonly appliedSeq: number
  readonly values: DeviceValues
  /** 기기가 보고를 만든 때(ms) */
  readonly createdAt: number
}

/** 서버가 받아들인 기기별 현재 상태 */
export type DeviceState = {
  readonly deviceId: string
  readonly values: DeviceValues
  readonly reportSeq: number
  readonly appliedSeq: number
  /** 마지막으로 정상 보고를 받은 때(ms · 서버 시계) */
  readonly lastReportAt: number
  /** 상태 버전 — 받아들일 만한 보고를 반영할 때만 오른다 */
  readonly stateVersion: number
  /** 그 보고를 받은 서버 세대 */
  readonly generation: string
}
