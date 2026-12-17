// 명령 접수 — 플랜 3장 3번 「명령 접수 규칙」 · 설계 초안 5-5 · 같은 요청 기록은 backend `src/idempotency.ts` 꼴(판정 표 B-8-B-11)
// 다섯 단계(본 적 있는지 · 같은 내용인지 · 순번 붙임 · 접수 기록 · 명령 줄)를 기다림 없는 동기 함수 하나로 한다.
// 바꿀 것을 지역 값에 모두 만든 뒤 마지막에 한꺼번에 넣는다 — 넣는 단계에는 던질 수 있는 일이 없다.
// 도중에 실패하면 순번 · 접수 기록 · 명령 줄 어디에도 아무것도 남지 않는다 — 같은 열쇠로 다시 보내면 새로 처리한다(B-11)
// 기록 열쇠는 (주체 범위, 명령 ID) — 다른 주체가 같은 명령 ID를 써도 남의 처음 결과를 받지 않는다(B-8)
// 지문은 받은 기기 ID와 목표 값을 JSON.stringify한 글 — 키 순서까지 같은 내용만 「같은 내용」(backend `src/idempotency.ts:7`)
// 처음 결과가 거절이어도 기록한다(B-10). 세대가 다른 요청 · 명령 ID가 없는 요청 · 도중 실패(서버 오류)는 기록하지 않는다(`Unremembered` 꼴)
// 거절 코드는 계약 `components/schemas/CommandRejectionCode`(순서가 우선순위 — 걸린 사유가 여럿이면 그 순서의 첫째 하나 · 판정 표 05 A-14).
// 아래 판정 차례가 그 순서다: 명령 ID 꼴 → 세대 → 같은 키 다른 내용 → 기기 → 목표 값 꼴 → 권한
import { targetFits, type Device, type Target } from "../domain.ts"
import {
  canControlDevice,
  principalScope,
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
  /** 기록 열쇠(주체 범위 + 명령 ID) — 서버 안(명령 줄 · 기기로 넘기는 명령)은 이 이름으로 가린다 */
  readonly key: string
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

/**
 * 거절 코드 — 계약 `CommandRejectionCode`와 같은 이름 · 같은 순서(순서가 우선순위). 이름은 원문 관례(대문자 밑줄 — backend `src/contract-types.ts`)
 * - MALFORMED: 명령 ID가 없거나 꼴이 틀림(기록하지 않음)
 * - GENERATION_MISMATCH: 화면이 아는 세대가 지금 세대와 다름(기록하지 않음)
 * - IDEMPOTENCY_KEY_REUSED: 같은 명령 ID를 다른 내용에 씀(backend 계약 `IdempotencyKeyReused` · `src/idempotency.ts:38`)
 * - UNKNOWN_DEVICE: 없는 기기 · INVALID_TARGET: 그 기기 종류가 받을 수 없는 목표 값 · FORBIDDEN: 그 기기를 조작할 권한 없음
 */
export type IntakeRejectReason =
  | "MALFORMED"
  | "GENERATION_MISMATCH"
  | "IDEMPOTENCY_KEY_REUSED"
  | "UNKNOWN_DEVICE"
  | "INVALID_TARGET"
  | "FORBIDDEN"

/** 접수 기록 하나 — 처음 결과(접수 또는 거절)와 지문 */
export type IntakeRecord = {
  readonly key: string
  readonly commandId: string
  readonly fingerprint: string
  /** 기록한 때 — 지금 세대 안에서 DEDUP_TTL_MS가 지나면 지운다 */
  readonly at: number
  readonly result:
    | { readonly ok: true; readonly acceptance: Acceptance }
    | {
        readonly ok: false
        readonly reason: Exclude<
          IntakeRejectReason,
          "MALFORMED" | "GENERATION_MISMATCH" | "IDEMPOTENCY_KEY_REUSED"
        >
      }
}

export type IntakeStore = {
  readonly generation: string
  /** 기기마다 마지막으로 붙인 명령 순번 */
  readonly seqByDevice: Map<string, number>
  /** 접수 기록(지금 세대 안 · 중복 기록) — 기록 열쇠 → 처음 결과 */
  readonly records: Map<string, IntakeRecord>
  /** 기기마다 명령 줄 — 기록 열쇠를 순번대로 */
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

/** 기록 열쇠 — 주체 범위 + 명령 ID(명령 ID 꼴에는 `/`가 없다) */
export function recordKey(principal: Principal, commandId: string): string {
  return `${principalScope(principal)}/${commandId}`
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
  // 기록하지 않는 거절 — 열쇠가 없는 요청 · 세대가 다른 요청(앞 세대의 기록과 섞지 않는다)
  // 차례는 계약 순서(명령 ID 꼴 먼저 — simulator 접수기가 꼴이 틀린 명령 ID를 세대보다 먼저 거절하는 것과 같게)
  if (typeof req.commandId !== "string" || req.commandId.length === 0)
    return { ok: false, reason: "MALFORMED" }
  if (req.generation !== store.generation)
    return { ok: false, reason: "GENERATION_MISMATCH" }
  const key = recordKey(input.principal, req.commandId)
  const fingerprint = JSON.stringify([req.deviceId, req.target ?? null])

  // 1. 이 주체가 이 명령 ID를 보낸 적이 있는지
  const seen = store.records.get(key)
  fault(1, input)

  // 2. 보낸 적이 있으면 내용(기기 · 목표 값)이 같은지 — 같으면 처음 결과(접수 · 거절)를 그대로, 다르면 거절
  if (seen !== undefined) {
    const same = seen.fingerprint === fingerprint
    fault(2, input)
    if (!same) return { ok: false, reason: "IDEMPOTENCY_KEY_REUSED" }
    return seen.result.ok
      ? { ok: true, acceptance: seen.result.acceptance, duplicate: true }
      : seen.result
  }
  fault(2, input)

  // 접수 앞의 검사 — 기기 · 꼴 · 권한(서버가 다시 확인한다 — 화면에서 단추를 감추는 것은 권한이 아니다). 거절도 기록한다
  const device = input.device(req.deviceId)
  const rejected =
    device === undefined
      ? "UNKNOWN_DEVICE"
      : !targetFits(device.kind, req.target)
        ? "INVALID_TARGET"
        : !canControlDevice(input.principal, device, input.permission)
          ? "FORBIDDEN"
          : undefined
  if (rejected !== undefined) {
    store.records.set(key, {
      key,
      commandId: req.commandId,
      fingerprint,
      at: input.now,
      result: { ok: false, reason: rejected },
    })
    return { ok: false, reason: rejected }
  }
  const target = req.target as Target

  // 3. 그 기기의 명령 순번을 하나 올려 붙임(지역 값)
  const seq = (store.seqByDevice.get(req.deviceId) ?? 0) + 1
  fault(3, input)

  // 4. 접수 기록(지역 값)
  const acceptance: Acceptance = {
    key,
    commandId: req.commandId,
    deviceId: req.deviceId,
    target,
    seq,
    generation: store.generation,
    acceptedAt: input.now,
  }
  fault(4, input)

  // 5. 명령 줄(지역 값)
  const queue = [...(store.queues.get(req.deviceId) ?? []), key]
  fault(5, input)

  // 한꺼번에 넣는다 — Map.set만, 던질 일이 없다
  store.seqByDevice.set(req.deviceId, seq)
  store.records.set(key, {
    key,
    commandId: req.commandId,
    fingerprint,
    at: input.now,
    result: { ok: true, acceptance },
  })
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
  const record = head === undefined ? undefined : store.records.get(head)
  store.queues.set(deviceId, rest)
  return record?.result.ok === true ? record.result.acceptance : undefined
}

/** 중복 기록을 지운다 — 기록한 지 DEDUP_TTL_MS가 지난 것(명령 줄에 남은 것은 두기) */
export function pruneIntake(store: IntakeStore, now: number): number {
  let removed = 0
  for (const [key, r] of store.records) {
    const queued =
      r.result.ok &&
      (store.queues.get(r.result.acceptance.deviceId)?.includes(key) ?? false)
    if (!queued && now - r.at >= DEDUP_TTL_MS) {
      store.records.delete(key)
      removed += 1
    }
  }
  return removed
}
