import { describe, expect, test } from "vitest"
import { devices, lookup } from "../__fixtures__/office.ts"
import {
  routeReport,
  routeToCommand,
  sendCommand,
  type CommandBook,
} from "../command.ts"
import type { DeviceState, Target } from "../domain.ts"
import { acceptReport } from "../ordering.ts"
import { NO_ROOMS } from "../permission.ts"
import {
  createSimDevice,
  deliverCommand,
  type DeviceCommand,
  type SimDevice,
} from "./device.ts"
import { canInjectFault, createRng, randomFaultPlan } from "./faults.ts"
import { createIntake, intakeCommand, takeNext } from "./intake.ts"

const G = "gen-a"

/**
 * 고정 시드 한 바퀴 — 화면 명령 → 접수 → 기기 전달(시드로 고른 중복 · 순서 뒤바뀜) → 응답 · 보고 → 저장소 · 명령 상태.
 * 무엇이 언제 일어났는지 기록을 돌려준다
 */
function run(seed: number): string[] {
  const rng = createRng(seed)
  const log: string[] = []
  const intake = createIntake(G)
  let dev: SimDevice = createSimDevice("r1-light", G, {
    kind: "light",
    power: "off",
  })
  let state: DeviceState | undefined
  let book: CommandBook = new Map()

  for (let i = 0; i < 12; i += 1) {
    const commandId = `c${i}`
    const target: Target = { power: rng() < 0.5 ? "on" : "off" }
    book = new Map(book).set(
      commandId,
      sendCommand({
        commandId,
        deviceId: "r1-light",
        target,
        generation: G,
        at: i * 100,
      })
    )
    const r = intakeCommand(
      intake,
      { commandId, deviceId: "r1-light", target, generation: G },
      {
        principal: { role: "admin", userId: "a" },
        permission: NO_ROOMS,
        device: lookup.device,
        now: i * 100 + 1,
      }
    )
    if (!r.ok) throw new Error("접수 실패")
    book = routeToCommand(book, commandId, {
      type: "accepted",
      at: i * 100 + 1,
      generation: G,
      seq: r.acceptance.seq,
    })
  }

  // 줄에서 꺼낸 명령을 시드대로 섞고(순서 뒤바뀜) 일부는 두 번 전달(QoS 1 중복)
  const queued: DeviceCommand[] = []
  for (
    let a = takeNext(intake, "r1-light");
    a !== undefined;
    a = takeNext(intake, "r1-light")
  ) {
    queued.push({
      commandId: a.commandId,
      deviceId: a.deviceId,
      seq: a.seq,
      generation: a.generation,
      target: a.target,
    })
    if (rng() < 0.3) queued.push(queued[queued.length - 1]!)
  }
  for (let i = queued.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1))
    ;[queued[i], queued[j]] = [queued[j]!, queued[i]!]
  }

  queued.forEach((cmd, k) => {
    const now = 2000 + k * 10
    const d = deliverCommand(dev, cmd, now)
    dev = d.device
    log.push(
      `${cmd.commandId}#${cmd.seq} dup=${d.duplicate} sup=${d.response?.superseded === true}`
    )
    if (d.response !== undefined) {
      book = routeToCommand(book, cmd.commandId, {
        type: "response",
        at: now,
        generation: G,
        seq: d.response.seq,
        ok: d.response.ok,
      })
    }
    if (d.report !== undefined) {
      const v = acceptReport(state, d.report, G, now)
      if (v.accepted) state = v.state
      book = routeReport(book, "r1-light", {
        type: "report",
        at: now,
        generation: G,
        appliedSeq: d.report.appliedSeq,
      })
    }
  })

  log.push(`state=${JSON.stringify(state)}`)
  log.push(
    `commands=${[...book.values()].map((c) => `${c.commandId}:${c.status}`).join(",")}`
  )
  return log
}

describe("C-11 같은 시드로 두 번", () => {
  test("한 바퀴 기록이 같음(재현성) · 시드가 다르면 다름", () => {
    expect(run(42)).toEqual(run(42))
    expect(run(42)).not.toEqual(run(7))
  })

  test("장애 계획: 같은 시드 → 같은 계획 · 「시연용」 기기에만", () => {
    const a = randomFaultPlan({ seed: 2026, devices, count: 20 })
    expect(randomFaultPlan({ seed: 2026, devices, count: 20 })).toEqual(a)
    expect(randomFaultPlan({ seed: 2027, devices, count: 20 })).not.toEqual(a)
    const demo = new Set(devices.filter(canInjectFault).map((d) => d.id))
    expect(a.every((e) => demo.has(e.deviceId))).toBe(true)
  })

  test("섞이고 겹쳐 와도 끝 상태는 마지막 순번(12)의 적용 · 모든 명령이 반영 확인", () => {
    for (const seed of [1, 42, 2026]) {
      const log = run(seed)
      expect(log.at(-2)).toContain('"appliedSeq":12')
      expect(
        (log.at(-1) ?? "").split(",").every((s) => s.endsWith(":applied"))
      ).toBe(true)
    }
  })
})
