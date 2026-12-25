// 기기 시뮬레이터 — 플랜 3장 3번 「기기 시뮬레이터」 · 설계 초안 5-4 · 5-5 · 5-13
// 계산은 core ./sim(deliverCommand · reportValues · pruneProcessed · randomFaultPlan)을 그대로 쓴다. 권한은 판단하지 않는다
// - 기기마다 명령 줄 하나 · 순번대로 하나씩. 실행 직전의 세대 · 순번 확인은 core deliverCommand가 한다
// - 같은 명령 ID는 두 번 실행하지 않는다(처리 기록 10분 — core)
// - 보고마다 보고 순번을 올린다. 1초마다 주기 보고(센서 값 변화 — 대시보드 갱신 1초)
// - 장애 주입은 「시연용」 기기에만
import {
  topics,
  type Device,
  type DeviceReport,
  type DeviceValues,
} from "@vso/core"
import {
  canInjectFault,
  createRng,
  createSimDevice,
  deliverCommand,
  evolveValues,
  pruneProcessed,
  randomFaultPlan,
  REPORT_INTERVAL_MS,
  reportValues,
  type DeviceCommand,
  type FaultStep,
  type SimDevice,
} from "@vso/core/sim"
import type { Bus } from "./bus.ts"
import type { Clock, TimerGroup } from "./clock.ts"
import { REORDER_HOLD_MS } from "./faults.ts"
import { initialValues } from "./seed.ts"
import type { FaultLogEntry, FaultSource } from "./store.ts"

/** 기기 → 서버(토픽 `vso/dev/report/{기기}`) */
export type DeviceMessage =
  | { readonly type: "report"; readonly report: DeviceReport }
  | {
      readonly type: "response"
      readonly response: import("@vso/core/sim").DeviceResponse
    }
  | {
      readonly type: "link"
      readonly deviceId: string
      readonly generation: string
      readonly connected: boolean
    }

const PRUNE_INTERVAL_MS = 10_000

type ActiveFault = { source: FaultSource; steps: FaultStep[] }
/** 도는 중인 시간 단계(끊김 · 보고 멈춤 · 늦은 보고) — 끝날 때 finish · 끄면 그 자리에서 cancel */
type RunningStep = {
  readonly source: FaultSource
  readonly finish: () => void
  readonly cancel: () => void
}

export type DeviceSimDeps = {
  readonly bus: Bus
  readonly clock: Clock
  readonly timers: TimerGroup
  readonly generation: string
  readonly devices: readonly Device[]
  readonly rngSeed: number
  /** 그 방의 사람 수(재실 센서 값) */
  readonly peopleIn: (roomId: string, now: number) => number
  readonly logFault: (entry: FaultLogEntry) => void
  /** 1초 주기 보고를 돌릴지(시험에서 끌 수 있음) */
  readonly periodicReports: boolean
  /** 보고를 낼 때마다 — 성능 기록(판정 표 17 PF-9)만 쓴다 */
  readonly onReport?: () => void
}

export class DeviceSim {
  private readonly sims = new Map<string, SimDevice>()
  private readonly meta = new Map<string, Device>()
  private readonly queues = new Map<string, DeviceCommand[]>()
  private readonly busy = new Set<string>()
  private readonly down = new Set<string>()
  private readonly silentUntil = new Map<string, number>()
  /** 순서 바꿈에서 뒤 명령을 기다리는 중 → 기다림 한도 타이머 */
  private readonly holding = new Map<string, number>()
  private readonly faults = new Map<string, ActiveFault>()
  /**
   * 도는 중인 시간 단계 — 끝나기 전까지 「걸려 있음」으로 센다(faultState). 앞 판은 시작하는 순간 다 쓴 것으로 지워
   * 10초 끊김 · 보고 멈춤이 도는 동안에도 화면 스위치가 곧바로 꺼졌고, 끄기를 눌러도 끝까지 돌았다
   * (사용자 2026-12-25 「장애 주입 켜기 스위치가 안켜져」 · D-096). 끄면(clearFaults) 그 자리에서 끝냄
   */
  private readonly running = new Map<string, RunningStep>()
  private readonly lastReport = new Map<string, DeviceReport>()
  private readonly rng: () => number
  /** 처리한 명령 수 — 기기마다(시험의 증거: 같은 명령이 두 번 와도 한 번) */
  readonly executed = new Map<string, number>()

  private readonly deps: DeviceSimDeps

  constructor(deps: DeviceSimDeps) {
    this.deps = deps
    this.rng = createRng(deps.rngSeed)
    deps.devices.forEach((d, i) => {
      this.meta.set(d.id, d)
      this.sims.set(
        d.id,
        createSimDevice(d.id, deps.generation, initialValues(d, i))
      )
    })
  }

  /** 처음 보고(순번 1) · 주기 보고 · 처리 기록 지우기 */
  start(): void {
    for (const d of this.deps.devices)
      this.report(d.id, this.sims.get(d.id)!.values)
    if (this.deps.periodicReports)
      this.deps.timers.every(REPORT_INTERVAL_MS, () => this.tick())
    this.deps.timers.every(PRUNE_INTERVAL_MS, () => {
      const now = this.deps.clock.now()
      for (const [id, s] of this.sims) this.sims.set(id, pruneProcessed(s, now))
    })
  }

  // ── 명령 ──────────────────────────────────────────────────────────

  onCommand(payload: unknown): void {
    const cmd = payload as DeviceCommand
    if (typeof cmd?.deviceId !== "string" || !this.sims.has(cmd.deviceId))
      return
    const q = this.queues.get(cmd.deviceId) ?? []
    q.push(cmd)
    this.queues.set(cmd.deviceId, q)
    this.pump(cmd.deviceId)
  }

  private peek(id: string): FaultStep | undefined {
    return this.faults.get(id)?.steps[0]
  }

  private consume(id: string, condition: string): void {
    const f = this.faults.get(id)
    const step = f?.steps.shift()
    if (f === undefined || step === undefined) return
    this.deps.logFault({
      at: this.deps.clock.now(),
      deviceId: id,
      step,
      source: f.source,
      condition,
    })
    if (f.steps.length === 0) this.faults.delete(id)
  }

  /** 기기의 명령 줄 — 앞 명령이 끝나야 다음이 돈다 */
  private pump(id: string): void {
    for (;;) {
      if (this.busy.has(id) || this.down.has(id)) return
      const q = this.queues.get(id) ?? []
      if (q.length === 0) return
      const hold = this.holding.get(id)
      if (hold !== undefined) {
        if (q.length < 2) return
        // 뒤 명령이 왔다 — 기다림을 풀고 바꾼다
        this.deps.timers.cancel(hold)
        this.holding.delete(id)
      }
      if (this.peek(id)?.kind === "reorder") {
        if (q.length >= 2) {
          const [a, b] = q as [DeviceCommand, DeviceCommand]
          q[0] = b
          q[1] = a
          this.consume(
            id,
            `명령 ${a.commandId}(순번 ${a.seq}) ↔ ${b.commandId}(순번 ${b.seq})`
          )
        } else {
          const timer = this.deps.timers.after(REORDER_HOLD_MS, () => {
            this.holding.delete(id)
            if (
              this.peek(id)?.kind === "reorder" &&
              (this.queues.get(id)?.length ?? 0) < 2
            )
              this.consume(id, "뒤 명령이 오지 않아 바꾸지 않음")
            this.pump(id)
          })
          this.holding.set(id, timer)
          return
        }
      }
      const cmd = q.shift() as DeviceCommand
      const step = this.peek(id)
      if (step?.kind === "ackNoApply") {
        this.consume(
          id,
          `명령 ${cmd.commandId}(순번 ${cmd.seq}) 응답 먼저 · 적용 ${step.ms}ms 미룸`
        )
        // 미루는 동안 뒤 명령이 먼저 돌아 순번이 거꾸로 적용되지 않게 줄을 잡는다
        this.busy.add(id)
        const apply = this.executeLater(cmd)
        this.deps.timers.after(step.ms, () => {
          apply()
          this.busy.delete(id)
          this.runTimeSteps(id)
          this.pump(id)
        })
        return
      }
      if (step?.kind === "delayResponse") {
        this.consume(
          id,
          `명령 ${cmd.commandId}(순번 ${cmd.seq}) ${step.ms}ms 늦춤`
        )
        this.busy.add(id)
        this.deps.timers.after(step.ms, () => {
          this.busy.delete(id)
          this.execute(cmd)
          this.runTimeSteps(id)
          this.pump(id)
        })
        return
      }
      this.execute(cmd)
      this.runTimeSteps(id)
    }
  }

  /**
   * 장애 「응답만 먼저」(ack-no-apply) — 처리 기록 · 응답은 지금, 값 · 적용 순번 · 보고는 돌려준 함수를 부를 때.
   * 미루는 동안의 주기 보고는 앞 값 · 앞 적용 순번 그대로 나간다(반영 확인 대기 5초 안에 내 순번이 담긴 보고가 없음 — W2-16)
   */
  private executeLater(cmd: DeviceCommand): () => void {
    const sim = this.sims.get(cmd.deviceId)
    if (sim === undefined) return () => {}
    const d = deliverCommand(sim, cmd, this.deps.clock.now())
    this.sims.set(cmd.deviceId, { ...sim, processed: d.device.processed })
    if (!d.duplicate && d.response !== undefined)
      this.executed.set(
        cmd.deviceId,
        (this.executed.get(cmd.deviceId) ?? 0) + 1
      )
    if (d.response !== undefined)
      this.send(cmd.deviceId, { type: "response", response: d.response })
    return () => {
      if (d.report === undefined) return
      const cur = this.sims.get(cmd.deviceId)
      if (cur === undefined || cur.generation !== d.device.generation) return
      const next: SimDevice = {
        ...cur,
        values: d.device.values,
        appliedSeq: d.device.appliedSeq,
        reportSeq: cur.reportSeq + 1,
      }
      this.sims.set(cmd.deviceId, next)
      this.sendReport({
        deviceId: next.deviceId,
        generation: next.generation,
        reportSeq: next.reportSeq,
        appliedSeq: next.appliedSeq,
        values: next.values,
        createdAt: this.deps.clock.now(),
      })
    }
  }

  private execute(cmd: DeviceCommand): void {
    const sim = this.sims.get(cmd.deviceId)
    if (sim === undefined) return
    const step = this.peek(cmd.deviceId)
    if (step?.kind === "failResponse" && !sim.processed.has(cmd.commandId)) {
      // 장애 「실패로 답함」 — 적용하지 않고 실패 응답 · 처리 기록에 남겨 같은 명령이 다시 와도 같은 응답(W2-30)
      this.consume(
        cmd.deviceId,
        `명령 ${cmd.commandId}(순번 ${cmd.seq}) 실패로 답함`
      )
      if (cmd.generation !== sim.generation) return
      const response = {
        commandId: cmd.commandId,
        deviceId: cmd.deviceId,
        seq: cmd.seq,
        generation: cmd.generation,
        ok: false,
        reason: "fault",
      } as const
      const processed = new Map(sim.processed)
      processed.set(cmd.commandId, {
        response,
        at: this.deps.clock.now(),
      })
      this.sims.set(cmd.deviceId, { ...sim, processed })
      this.send(cmd.deviceId, { type: "response", response })
      return
    }
    const d = deliverCommand(sim, cmd, this.deps.clock.now())
    this.sims.set(cmd.deviceId, d.device)
    if (!d.duplicate && d.response !== undefined)
      this.executed.set(
        cmd.deviceId,
        (this.executed.get(cmd.deviceId) ?? 0) + 1
      )
    if (d.response !== undefined) {
      this.send(cmd.deviceId, { type: "response", response: d.response })
      if (this.peek(cmd.deviceId)?.kind === "duplicateResponse") {
        this.consume(
          cmd.deviceId,
          `명령 ${cmd.commandId}(순번 ${cmd.seq}) 응답 두 번`
        )
        this.send(cmd.deviceId, { type: "response", response: d.response })
      }
    }
    if (d.report !== undefined) this.sendReport(d.report)
    if (this.peek(cmd.deviceId)?.kind === "duplicateDelivery") {
      // 장애 「기기에 두 번 넘김」 — 같은 명령을 한 번 더 받는다. 기기는 처리 기록으로 다시 실행하지 않고 처음 응답만 다시 낸다(S-14 · W2-14)
      this.consume(
        cmd.deviceId,
        `명령 ${cmd.commandId}(순번 ${cmd.seq}) 기기에 두 번 넘김`
      )
      this.execute(cmd)
    }
  }

  // ── 보고 ──────────────────────────────────────────────────────────

  private send(deviceId: string, msg: DeviceMessage): void {
    this.deps.bus.publish(topics.deviceReport(deviceId), msg)
  }

  private sendReport(report: DeviceReport): void {
    this.lastReport.set(report.deviceId, report)
    this.deps.onReport?.()
    this.send(report.deviceId, { type: "report", report })
  }

  private report(id: string, values: DeviceValues): void {
    const sim = this.sims.get(id)
    if (sim === undefined) return
    const r = reportValues(sim, values, this.deps.clock.now())
    this.sims.set(id, r.device)
    this.sendReport(r.report)
  }

  /** 1초 주기 — 값을 조금씩 바꿔 보고한다. 끊김 · 침묵 중인 기기는 보고하지 않는다(난수는 같은 차례로 뽑아 재현성을 지킴) */
  private tick(): void {
    const now = this.deps.clock.now()
    for (const d of this.deps.devices) {
      const sim = this.sims.get(d.id)
      if (sim === undefined) continue
      const values = this.evolve(d, sim.values, now)
      const quiet =
        this.down.has(d.id) || (this.silentUntil.get(d.id) ?? 0) > now
      if (!quiet) this.report(d.id, values)
    }
  }

  /** 값 변화 계산은 core ./sim evolveValues — realtime ./sim(브라우저 안 시뮬레이터)과 같은 계산 */
  private evolve(d: Device, v: DeviceValues, now: number): DeviceValues {
    return evolveValues(v, this.rng, () =>
      d.roomId === undefined ? 0 : this.deps.peopleIn(d.roomId, now)
    )
  }

  /** 그 방의 재실 센서가 지금 사람 수를 곧바로 보고한다(사람 수가 바뀌었을 때) */
  reportOccupancyNow(roomId: string): void {
    const d = this.deps.devices.find(
      (x) => x.kind === "occupancySensor" && x.roomId === roomId
    )
    if (d === undefined) return
    const now = this.deps.clock.now()
    if (this.down.has(d.id) || (this.silentUntil.get(d.id) ?? 0) > now) return
    this.report(d.id, {
      kind: "occupancySensor",
      count: this.deps.peopleIn(roomId, now),
    })
  }

  // ── 장애 주입 ────────────────────────────────────────────────────

  /** 시간으로 도는 단계(끊김 · 침묵 · 옛 보고) — 차례가 되면 곧바로 시작하고 끝나면 다음 단계로 */
  private runTimeSteps(id: string): void {
    if (this.running.has(id)) return
    const step = this.peek(id)
    const source = this.faults.get(id)?.source
    if (step === undefined || source === undefined) return
    const now = this.deps.clock.now()
    if (step.kind === "disconnect") {
      this.consume(id, `${step.ms}ms 끊김`)
      this.down.add(id)
      this.send(id, {
        type: "link",
        deviceId: id,
        generation: this.deps.generation,
        connected: false,
      })
      const back = () => {
        this.down.delete(id)
        this.send(id, {
          type: "link",
          deviceId: id,
          generation: this.deps.generation,
          connected: true,
        })
        this.pump(id)
      }
      this.runFor(id, step.ms, { source, finish: back, cancel: back })
    } else if (step.kind === "sensorSilence") {
      this.consume(id, `${step.ms}ms 보고 멈춤`)
      this.silentUntil.set(id, now + step.ms)
      const speak = () => {
        this.silentUntil.delete(id)
      }
      this.runFor(id, step.ms, { source, finish: speak, cancel: speak })
    } else if (step.kind === "lateZero") {
      // 지금 「0명」 보고를 만든다(순번은 다음 것 · 만든 때 = 지금) → ms 동안 다른 보고 없이 붙잡음 → 보냄(받은 때 − 만든 때 = ms).
      // 붙잡는 동안 보고가 없으므로 이 보고의 순번이 받은 쪽에서 가장 크다(옛 보고가 아니라 「늦은 0명」 — D-014)
      const sim = this.sims.get(id)
      const d = this.meta.get(id)
      if (sim === undefined || d?.kind !== "occupancySensor") {
        this.consume(id, "재실 센서가 아니라 건너뜀")
        this.runTimeSteps(id)
        return
      }
      const r = reportValues(sim, { kind: "occupancySensor", count: 0 }, now)
      this.sims.set(id, r.device)
      this.consume(
        id,
        `0명 보고 순번 ${r.report.reportSeq}를 ${step.ms}ms 붙잡았다 보냄`
      )
      this.silentUntil.set(id, now + step.ms)
      this.runFor(id, step.ms, {
        source,
        finish: () => {
          this.silentUntil.delete(id)
          this.sendReport(r.report)
        },
        // 끄면 붙잡은 「0명」은 버린다 — 다음 주기 보고의 순번이 더 크다
        cancel: () => {
          this.silentUntil.delete(id)
        },
      })
    } else if (step.kind === "lateOldReport") {
      const old = this.lastReport.get(id)
      this.consume(
        id,
        `보고 순번 ${old?.reportSeq ?? "없음"}을 ${step.ms}ms 뒤 다시 보냄`
      )
      this.runFor(id, step.ms, {
        source,
        finish: () => {
          if (old !== undefined) this.send(id, { type: "report", report: old })
        },
        cancel: () => {},
      })
    }
  }

  /** 시간 단계를 ms 동안 「도는 중」으로 두고, 끝나면 finish 뒤 다음 단계로(끈 뒤면 아무것도 안 함) */
  private runFor(id: string, ms: number, entry: RunningStep): void {
    this.running.set(id, entry)
    this.deps.timers.after(ms, () => {
      if (this.running.get(id) !== entry) return
      this.running.delete(id)
      entry.finish()
      this.runTimeSteps(id)
    })
  }

  /** 시나리오를 건다 — 「시연용」이 아닌 기기는 거절(false) */
  inject(
    deviceId: string,
    steps: readonly FaultStep[],
    source: FaultSource
  ): boolean {
    const d = this.meta.get(deviceId)
    if (d === undefined || !canInjectFault(d)) return false
    this.faults.set(deviceId, { source, steps: [...steps] })
    this.runTimeSteps(deviceId)
    return true
  }

  /** 시드를 고정한 무작위 — 같은 시드면 같은 계획(core randomFaultPlan) */
  injectRandom(seed: number, seeded: boolean, count: number): void {
    const plan = randomFaultPlan({ seed, devices: this.deps.devices, count })
    const byDevice = new Map<string, FaultStep[]>()
    for (const e of plan) {
      const list = byDevice.get(e.deviceId) ?? []
      list.push(e.step)
      byDevice.set(e.deviceId, list)
    }
    for (const [id, steps] of byDevice)
      this.inject(id, steps, { kind: "random", seed, seeded })
  }

  clearFaults(deviceId?: string): void {
    if (deviceId === undefined) this.faults.clear()
    else this.faults.delete(deviceId)
    const ids =
      deviceId === undefined
        ? [...this.running.keys()]
        : this.running.has(deviceId)
          ? [deviceId]
          : []
    for (const id of ids) {
      const r = this.running.get(id)
      this.running.delete(id)
      r?.cancel()
    }
  }

  faultState(
    deviceId: string
  ): { source: FaultSource; remaining: number } | undefined {
    const f = this.faults.get(deviceId)
    const r = this.running.get(deviceId)
    const source = f?.source ?? r?.source
    if (source === undefined) return undefined
    // 도는 중인 시간 단계도 끝나지 않은 단계로 센다(계약 FaultState.remaining 「남은 장애 단계 수」)
    return {
      source,
      remaining: (f?.steps.length ?? 0) + (r === undefined ? 0 : 1),
    }
  }

  /**
   * 시험 약속 「기기 값 넣기」(검토 모드 · 판정 표 07 W1-23 · D-026) — 지금 값의 숫자 칸을 덮어 곧바로 보고한다.
   * 다음 주기 보고부터는 그 값에서 다시 조금씩 바뀐다(core evolveValues). 끊김 · 침묵 중이면 값만 바꾸고 보고하지 않는다.
   * 그 기기 값에 없는 칸 · 숫자 칸이 아닌 것 · 재실 센서(사람 수는 「방 인원 넣기」)면 undefined
   */
  setValues(
    deviceId: string,
    patch: Readonly<Record<string, number>>
  ): DeviceValues | undefined {
    const sim = this.sims.get(deviceId)
    if (sim === undefined || sim.values.kind === "occupancySensor")
      return undefined
    const keys = Object.keys(patch)
    const current = sim.values as unknown as Record<string, unknown>
    if (
      keys.length === 0 ||
      keys.some(
        (k) =>
          k === "kind" ||
          typeof current[k] !== "number" ||
          !Number.isFinite(patch[k])
      )
    )
      return undefined
    const values = { ...sim.values, ...patch } as DeviceValues
    const now = this.deps.clock.now()
    const quiet =
      this.down.has(deviceId) || (this.silentUntil.get(deviceId) ?? 0) > now
    if (quiet) this.sims.set(deviceId, { ...sim, values })
    else this.report(deviceId, values)
    return values
  }

  // ── 시험 손잡이 ──────────────────────────────────────────────────

  sim(deviceId: string): SimDevice | undefined {
    return this.sims.get(deviceId)
  }
}
