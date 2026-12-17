// 자동화 시계 — 예약 시작 · 종료 작업과 재실 0명 끄기(플랜 3장 3번 · 9번 · D-010 4번)
// - 작업에는 예약 ID · 그때의 수정 순번 · 서버 세대를 넣고, 실행 직전에 저장소에서 다시 읽는다(core isJobCurrent)
//   → 취소됐거나 바뀐 예약의 옛 작업은 아무것도 하지 않는다. 옛 작업을 지우지 않고 두어도 그렇다
// - 시작: 이미 켜진 기기는 그대로(명령 안 냄) · 같은 방의 앞 손 조작을 푼다
// - 종료: 다음 예약이 15분 안에 이어지면 둠 · 아니면 끔 · 이 예약의 손 조작을 푼다
// - 재실 0명 10분이면 끔(core shouldTurnOffForEmpty — 「알 수 없음」이면 안 끔) · 손 조작이 앞서는 동안은 안 끔
// - 서버가 깨어 있을 때만 돈다. 다시 뜬 뒤에는 뜬 뒤에 오는 시각부터(지난 것은 돌지 않음 — 안 나)
// - 실제로 돈 것만 기록한다
import {
  NEXT_RESERVATION_KEEP_MS,
  isJobCurrent,
  shouldTurnOffForEmpty,
  type AutomationJob,
  type Power,
} from "@vso/core"
import type { Clock, TimerGroup } from "./clock.ts"
import { AUTOMATION, type Intake } from "./intake.ts"
import type { AutomationEntry, Store, StoredReservation } from "./store.ts"

export type AutomationDeps = {
  readonly store: Store
  readonly intake: Intake
  readonly clock: Clock
  readonly timers: TimerGroup
}

/** 자동화가 켜고 끄는 기기 — 조명 · 냉난방(플랜 3장 9번) */
const AUTOMATED_KINDS = new Set(["light", "hvac"])

export class Automation {
  /** 실행 직전에 다시 읽어 아무것도 하지 않은 옛 작업 수(시험의 증거) */
  staleJobs = 0
  /** 방마다 마지막으로 끈 「0명」 구간(같은 구간에 두 번 끄지 않음) */
  private readonly emptyOffDone = new Map<string, number>()

  private readonly deps: AutomationDeps

  constructor(deps: AutomationDeps) {
    this.deps = deps
  }

  start(): void {
    for (const r of this.deps.store.reservations.values()) this.schedule(r)
    this.deps.timers.every(1000, () => this.checkEmpty())
  }

  /** 예약을 만들거나 바꿀 때마다 그때의 수정 순번으로 작업을 건다. 앞 작업은 지우지 않는다(실행 직전에 걸러짐) */
  schedule(r: StoredReservation): void {
    if (r.cancelled) return
    const now = this.deps.clock.now()
    const gen = this.deps.store.generation
    const job = (kind: AutomationJob["kind"]): AutomationJob => ({
      reservationId: r.id,
      revision: r.revision,
      generation: gen,
      kind,
    })
    if (r.startAt > now)
      this.deps.timers.after(r.startAt - now, () => this.run(job("start")))
    if (r.endAt > now)
      this.deps.timers.after(r.endAt - now, () => this.run(job("end")))
  }

  /** 작업 실행 — 실행 직전에 다시 읽는다 */
  run(job: AutomationJob): boolean {
    const store = this.deps.store
    const r = store.reservations.get(job.reservationId)
    if (r === undefined || !isJobCurrent(job, r, store.generation)) {
      this.staleJobs += 1
      return false
    }
    if (job.kind === "start") this.onStart(r)
    else this.onEnd(r)
    return true
  }

  private roomDevices(roomId: string) {
    return [...this.deps.store.devices.values()].filter(
      (d) => d.roomId === roomId && AUTOMATED_KINDS.has(d.kind)
    )
  }

  private powerOf(deviceId: string): Power | undefined {
    const v = this.deps.store.deviceStates.get(deviceId)?.values
    return v !== undefined && "power" in v ? v.power : undefined
  }

  private command(
    deviceId: string,
    power: Power,
    commandId: string
  ): AutomationEntry["commands"][number] | undefined {
    const result = this.deps.intake.submit(AUTOMATION, {
      commandId,
      deviceId,
      target: { power },
      generation: this.deps.store.generation,
    })
    return result.ok ? { deviceId, commandId, power } : undefined
  }

  private onStart(r: StoredReservation): void {
    const store = this.deps.store
    // 같은 방 다음 예약 시작 — 앞 예약의 손 조작이 풀린다
    if (store.manualOverride.get(r.roomId) !== r.id)
      store.manualOverride.delete(r.roomId)
    const commands: AutomationEntry["commands"][number][] = []
    for (const d of this.roomDevices(r.roomId)) {
      if (this.powerOf(d.id) === "on") continue // 이미 켜진 방은 그대로(명령 안 냄)
      const c = this.command(
        d.id,
        "on",
        `auto-start-${r.id}-r${r.revision}-${d.id}`
      )
      if (c) commands.push(c)
    }
    store.logAutomation({
      at: this.deps.clock.now(),
      generation: store.generation,
      kind: "start",
      roomId: r.roomId,
      reservationId: r.id,
      revision: r.revision,
      commands,
      note: commands.length === 0 ? "이미 켜져 있어 그대로 둠" : "켬",
    })
  }

  private onEnd(r: StoredReservation): void {
    const store = this.deps.store
    if (store.manualOverride.get(r.roomId) === r.id)
      store.manualOverride.delete(r.roomId)
    const next = store.nextReservation(r.roomId, r.endAt, r.id)
    const keep =
      next !== undefined && next.startAt - r.endAt <= NEXT_RESERVATION_KEEP_MS
    const commands: AutomationEntry["commands"][number][] = []
    if (!keep) {
      for (const d of this.roomDevices(r.roomId)) {
        if (this.powerOf(d.id) === "off") continue
        const c = this.command(
          d.id,
          "off",
          `auto-end-${r.id}-r${r.revision}-${d.id}`
        )
        if (c) commands.push(c)
      }
    }
    store.logAutomation({
      at: this.deps.clock.now(),
      generation: store.generation,
      kind: "end",
      roomId: r.roomId,
      reservationId: r.id,
      revision: r.revision,
      commands,
      note: keep ? "다음 예약이 15분 안에 이어져 둠" : "끔",
    })
  }

  /** 재실 0명이 10분 이어진 방을 끈다 — 「알 수 없음」이면 안 끔 · 손 조작이 앞서면 안 끔 */
  checkEmpty(): void {
    const store = this.deps.store
    const now = this.deps.clock.now()
    for (const room of store.rooms.values()) {
      const occ = store.occupancy.get(room.id)
      if (!shouldTurnOffForEmpty(occ, now) || occ?.emptySince === undefined)
        continue
      if (store.manualOverride.has(room.id)) continue
      if (this.emptyOffDone.get(room.id) === occ.emptySince) continue
      this.emptyOffDone.set(room.id, occ.emptySince)
      const commands: AutomationEntry["commands"][number][] = []
      for (const d of this.roomDevices(room.id)) {
        if (this.powerOf(d.id) !== "on") continue
        const c = this.command(
          d.id,
          "off",
          `auto-empty-${room.id}-${occ.emptySince}-${d.id}`
        )
        if (c) commands.push(c)
      }
      if (commands.length > 0)
        store.logAutomation({
          at: now,
          generation: store.generation,
          kind: "emptyOff",
          roomId: room.id,
          commands,
          note: "재실 0명 10분 — 끔",
        })
    }
  }
}
