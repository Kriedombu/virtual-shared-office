// 장애 주입의 계산 — 설계 초안 5-13. 자동 시험은 ① 이름 붙인 시나리오 ② 시드를 고정한 무작위만 쓴다
// 시드 없는 무작위는 데모 화면 스위치에서만 켠다(부르는 쪽이 시드를 정하지 않고 Math.random으로 시드를 만든다)
// 장애 주입은 「시연용」 기기에만 건다(D-010 9번)
import type { Device } from "../domain.ts"

/** mulberry32 — 32비트 시드를 받는 작은 난수 함수. 같은 시드면 같은 수열 */
export function createRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type FaultStep =
  | { readonly kind: "delayResponse"; readonly ms: number }
  | { readonly kind: "duplicateResponse" }
  | { readonly kind: "reorder" }
  | { readonly kind: "disconnect"; readonly ms: number }
  | { readonly kind: "lateOldReport"; readonly ms: number }
  | { readonly kind: "sensorSilence"; readonly ms: number }

export type FaultKind = FaultStep["kind"]

export const FAULT_KINDS: readonly FaultKind[] = [
  "delayResponse",
  "duplicateResponse",
  "reorder",
  "disconnect",
  "lateOldReport",
  "sensorSilence",
]

/** 이름 붙인 시나리오 — 「이 기기의 다음 응답을 얼마 늦춘다」처럼 정해진 것 */
export type FaultScenario = {
  readonly name: string
  readonly deviceId: string
  readonly steps: readonly FaultStep[]
}

export function canInjectFault(device: Device): boolean {
  return device.demo
}

export type FaultPlanEntry = {
  readonly deviceId: string
  readonly step: FaultStep
}

/** 시드를 고정한 무작위 장애 계획 — 같은 시드 · 같은 입력이면 같은 계획 */
export function randomFaultPlan(input: {
  readonly seed: number
  readonly devices: readonly Device[]
  readonly count: number
  readonly kinds?: readonly FaultKind[]
  /** 늦춤 · 끊김 · 침묵의 길이 범위(ms) */
  readonly msRange?: readonly [number, number]
}): FaultPlanEntry[] {
  const rng = createRng(input.seed)
  const targets = input.devices.filter(canInjectFault)
  const kinds = input.kinds ?? FAULT_KINDS
  if (targets.length === 0 || kinds.length === 0) return []
  const [lo, hi] = input.msRange ?? [500, 8000]
  const pick = <T>(xs: readonly T[]): T =>
    xs[Math.floor(rng() * xs.length)] as T
  const ms = () => lo + Math.floor(rng() * (hi - lo + 1))
  const plan: FaultPlanEntry[] = []
  for (let i = 0; i < input.count; i += 1) {
    const device = pick(targets)
    const kind = pick(kinds)
    const step: FaultStep =
      kind === "duplicateResponse" || kind === "reorder"
        ? { kind }
        : { kind, ms: ms() }
    plan.push({ deviceId: device.id, step })
  }
  return plan
}
