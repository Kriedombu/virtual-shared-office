// 진입점 ./sim — 브라우저 안 시뮬레이터(로컬 시뮬레이션 모드). 플랜 3장 4번 「로컬 시뮬레이션」 · 설계 초안 5-11
// 계산은 core ./sim(명령 접수 · 기기 쪽 처리 · 주기 보고의 값 변화 · 고정 시드 난수)과 core 앞뒤 가리기(acceptReport)를 그대로 쓴다.
// 따로 짠 계산이 없다 — apps/simulator(서버)와 같은 함수다(설계 선택 5-1). 그 브라우저 안에서만 계산하고 서버로 보내지 않는다
import {
  acceptReport,
  NO_ROOMS,
  toSeoulIso,
  type CommandEvent,
  type DeviceReport,
  type DeviceState,
  type Principal,
} from "@vso/core"
import {
  createIntake,
  createRng,
  createSimDevice,
  deliverCommand,
  evolveValues,
  intakeCommand,
  REPORT_INTERVAL_MS,
  reportValues,
  takeNext,
  type IntakeStore,
  type SimDevice,
} from "@vso/core/sim"
import type { LocalEngine, OfficeData } from "./client.ts"
import type { DeviceEntry } from "./protocol.ts"

export type { LocalEngine, OfficeData } from "./client.ts"

/** 로컬 세대 이름 — 서버 세대(무작위 값)와 겹치지 않게 앞머리를 둔다 */
export const LOCAL_GENERATION = "local"

/** 고정 시드 — 같은 시드 · 같은 처음 데이터면 같은 결과 */
export const LOCAL_SEED = 20261217

/** 로컬에서 명령을 내는 주체 — 그 브라우저 안의 계산이라 권한 경계가 없다(서버 권한과 무관) */
const LOCAL_PRINCIPAL: Principal = { role: "admin", userId: "local" }

export type LocalSimulatorOptions = {
  readonly seed?: number
  /** 서버에서 한 번도 받지 못했을 때 쓸 처음 데이터(앱이 넘김). 없으면 그때는 로컬로 넘어가지 않는다 */
  readonly fallback?: OfficeData
}

type Book = {
  generation: string
  rng: () => number
  intake: IntakeStore
  sims: Map<string, SimDevice>
  states: Map<string, DeviceState>
  data: OfficeData
}

function withState(entry: DeviceEntry, s: DeviceState): DeviceEntry {
  return {
    ...entry,
    state: {
      values: s.values,
      stateVersion: s.stateVersion,
      reportSeq: s.reportSeq,
      appliedSeq: s.appliedSeq,
      lastReportAt: toSeoulIso(s.lastReportAt),
    },
  }
}

/** 보고 하나를 받아들인다(core acceptReport — 서버 저장소와 같은 규칙) */
function accept(
  book: Book,
  report: DeviceReport,
  now: number
): DeviceState | undefined {
  const verdict = acceptReport(
    book.states.get(report.deviceId),
    report,
    book.generation,
    now
  )
  if (!verdict.accepted) return undefined
  book.states.set(report.deviceId, verdict.state)
  const entry = book.data.devices.get(report.deviceId)
  if (entry !== undefined) {
    const devices = new Map(book.data.devices)
    devices.set(report.deviceId, withState(entry, verdict.state))
    book.data = { ...book.data, devices }
  }
  return verdict.state
}

export function createLocalSimulator(
  options: LocalSimulatorOptions = {}
): LocalEngine {
  let book: Book | undefined

  return {
    generation: LOCAL_GENERATION,
    intervalMs: REPORT_INTERVAL_MS,

    start(base, now) {
      const src = base ?? options.fallback
      if (src === undefined) return undefined
      const generation = LOCAL_GENERATION
      const next: Book = {
        generation,
        rng: createRng(options.seed ?? LOCAL_SEED),
        intake: createIntake(generation),
        sims: new Map(),
        states: new Map(),
        data: { ...src, generation },
      }
      // 처음 보고 — 받은 마지막 값에서 시작한다(보고 순번 · 상태 버전은 로컬 세대에서 1부터)
      for (const entry of src.devices.values()) {
        if (entry.state === null) continue
        const sim = createSimDevice(entry.id, generation, entry.state.values)
        const r = reportValues(sim, entry.state.values, now)
        next.sims.set(entry.id, r.device)
        accept(next, r.report, now)
      }
      book = next
      return next.data
    },

    command({ commandId, deviceId, target, now }) {
      const b = book
      if (b === undefined) return undefined
      const sim = b.sims.get(deviceId)
      if (sim === undefined || !b.data.devices.has(deviceId)) return undefined
      const events: CommandEvent[] = []
      const result = intakeCommand(
        b.intake,
        { commandId, deviceId, target, generation: b.generation },
        {
          principal: LOCAL_PRINCIPAL,
          permission: NO_ROOMS,
          device: (id) => b.data.devices.get(id),
          now,
        }
      )
      if (!result.ok) {
        events.push({ type: "rejected", at: now, reason: result.reason })
        return { data: b.data, events }
      }
      events.push({
        type: "accepted",
        at: now,
        generation: b.generation,
        seq: result.acceptance.seq,
      })
      // 명령 줄에서 순번대로 꺼내 기기로 — 서버의 접수기와 같은 차례
      for (;;) {
        const a = takeNext(b.intake, deviceId)
        if (a === undefined) break
        const delivery = deliverCommand(
          b.sims.get(deviceId) ?? sim,
          {
            commandId: a.commandId,
            deviceId,
            seq: a.seq,
            generation: b.generation,
            target: a.target,
          },
          now
        )
        b.sims.set(deviceId, delivery.device)
        if (delivery.response !== undefined && a.commandId === commandId)
          events.push({
            type: "response",
            at: now,
            generation: b.generation,
            seq: delivery.response.seq,
            ok: delivery.response.ok,
            ...(delivery.response.reason === undefined
              ? {}
              : { reason: delivery.response.reason }),
          })
        if (delivery.report !== undefined) {
          const s = accept(b, delivery.report, now)
          if (s !== undefined)
            events.push({
              type: "report",
              at: now,
              generation: b.generation,
              appliedSeq: s.appliedSeq,
            })
        }
      }
      return { data: b.data, events }
    },

    tick(now) {
      const b = book
      if (b === undefined)
        throw new Error("로컬 시뮬레이터를 시작하지 않았습니다")
      // 기기 차례대로 난수를 하나씩 — 서버 기기 시뮬레이터와 같은 계산(core evolveValues)
      for (const [id, sim] of b.sims) {
        const values = evolveValues(sim.values, b.rng, () =>
          sim.values.kind === "occupancySensor" ? sim.values.count : 0
        )
        const r = reportValues(sim, values, now)
        b.sims.set(id, r.device)
        accept(b, r.report, now)
      }
      return b.data
    },
  }
}
