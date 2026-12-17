// 명령 접수 — 플랜 3장 3번 「명령 접수 규칙」 · 설계 초안 5-5
// 다섯 단계(본 적 있는지 · 같은 내용인지 · 순번 붙임 · 접수 기록 · 명령 줄)를 기다림 없는 동기 함수 하나로 한다.
// 바꿀 것을 지역 값에 모두 만든 뒤 마지막에 한꺼번에 넣는다 — 넣는 단계에는 던질 수 있는 일이 없다.
// 도중에 실패하면 순번 · 접수 기록 · 명령 줄 어디에도 아무것도 남지 않는다
import { sameTarget, targetFits, type Device, type Target } from "../domain.ts"
import {
  canControlDevice,
  type PermissionContext,
  type Principal,
} from "../permission.ts"
import { DEDUP_TTL_MS } from "../values.ts"

export type CommandRequest = {
  readonly commandId: string
  readonly deviceId: string
  readonly target: unknown
  /** 화면이 알고 있는 서버 세대 */
  readonly generation: string
}

export type Acceptance = {
  readonly commandId: string
  readonly deviceId: string
  readonly target: Target
  readonly seq: number
  readonly generation: string
  readonly acceptedAt: number
}

export type IntakeResult =
  | {
      readonly ok: true
      readonly acceptance: Acceptance
      readonly duplicate: boolean
    }
  | { readonly ok: false; readonly reason: IntakeRejectReason }

export type IntakeRejectReason =
  "generation" | "unknownDevice" | "malformed" | "forbidden" | "conflict"

export type IntakeStore = {
  readonly generation: string
  /** 기기마다 마지막으로 붙인 명령 순번 */
  readonly seqByDevice: Map<string, number>
  /** 접수 기록(지금 세대 안 · 중복 기록) */
  readonly records: Map<string, Acceptance>
  /** 기기마다 명령 줄 — 명령 ID를 순번대로 */
  readonly queues: Map<string, string[]>
}

export function createIntake(generation: string): IntakeStore {
  return {
    generation,
    seqByDevice: new Map(),
    records: new Map(),
    queues: new Map(),
  }
}

/** 시험용 — 이 단계를 마친 직후에 던진다(1-5). 실제 실행에서는 넘기지 않는다 */
export type IntakeFault = 1 | 2 | 3 | 4 | 5

export type IntakeInput = {
  readonly principal: Principal
  readonly permission: PermissionContext
  readonly device: (id: string) => Device | undefined
  readonly now: number
  readonly faultAfterStep?: IntakeFault
}

function fault(at: IntakeFault, input: IntakeInput): void {
  if (input.faultAfterStep === at)
    throw new Error(`접수 ${at}단계 뒤 실패 주입`)
}

export function intakeCommand(
  store: IntakeStore,
  req: CommandRequest,
  input: IntakeInput
): IntakeResult {
  // 세대 · 기기 · 꼴 · 권한(서버가 다시 확인한다 — 화면에서 단추를 감추는 것은 권한이 아니다)
  if (req.generation !== store.generation)
    return { ok: false, reason: "generation" }
  const device = input.device(req.deviceId)
  if (device === undefined) return { ok: false, reason: "unknownDevice" }
  if (typeof req.commandId !== "string" || req.commandId.length === 0)
    return { ok: false, reason: "malformed" }
  if (!targetFits(device.kind, req.target))
    return { ok: false, reason: "malformed" }
  const target = req.target
  if (!canControlDevice(input.principal, device, input.permission))
    return { ok: false, reason: "forbidden" }

  // 1. 이 명령 ID를 본 적이 있는지
  const seen = store.records.get(req.commandId)
  fault(1, input)

  // 2. 본 적이 있으면 내용(기기 · 목표 값)이 같은지 — 같으면 처음 접수 결과를 그대로, 다르면 거절
  if (seen !== undefined) {
    const same =
      seen.deviceId === req.deviceId && sameTarget(seen.target, target)
    fault(2, input)
    return same
      ? { ok: true, acceptance: seen, duplicate: true }
      : { ok: false, reason: "conflict" }
  }
  fault(2, input)

  // 3. 그 기기의 명령 순번을 하나 올려 붙임(지역 값)
  const seq = (store.seqByDevice.get(req.deviceId) ?? 0) + 1
  fault(3, input)

  // 4. 접수 기록(지역 값)
  const acceptance: Acceptance = {
    commandId: req.commandId,
    deviceId: req.deviceId,
    target,
    seq,
    generation: store.generation,
    acceptedAt: input.now,
  }
  fault(4, input)

  // 5. 명령 줄(지역 값)
  const queue = [...(store.queues.get(req.deviceId) ?? []), req.commandId]
  fault(5, input)

  // 한꺼번에 넣는다 — Map.set만, 던질 일이 없다
  store.seqByDevice.set(req.deviceId, seq)
  store.records.set(req.commandId, acceptance)
  store.queues.set(req.deviceId, queue)
  return { ok: true, acceptance, duplicate: false }
}

/** 기기로 넘길 다음 명령 — 줄의 맨 앞(순번이 가장 작은 것)을 꺼낸다 */
export function takeNext(
  store: IntakeStore,
  deviceId: string
): Acceptance | undefined {
  const queue = store.queues.get(deviceId)
  if (queue === undefined || queue.length === 0) return undefined
  const [head, ...rest] = queue
  const acceptance = head === undefined ? undefined : store.records.get(head)
  store.queues.set(deviceId, rest)
  return acceptance
}

/** 중복 기록을 지운다 — 접수한 지 DEDUP_TTL_MS가 지난 것(명령 줄에 남은 것은 두지 않는다) */
export function pruneIntake(store: IntakeStore, now: number): number {
  let removed = 0
  for (const [id, a] of store.records) {
    const queued = store.queues.get(a.deviceId)?.includes(id) ?? false
    if (!queued && now - a.acceptedAt >= DEDUP_TTL_MS) {
      store.records.delete(id)
      removed += 1
    }
  }
  return removed
}
