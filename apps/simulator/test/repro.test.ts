// 판정 표 03 — 재현성(S-44)
import { describe, expect, test } from "vitest"
import { command, connect, login, start, waitFor } from "./helpers.ts"
import { api } from "./helpers.ts"

const FAULT_SEED = 4242
const SCENARIO = "reorder"

/** 같은 시드 · 같은 시나리오 · 같은 명령 차례로 한 번 돌리고 결과를 모은다(세대 값은 실행마다 달라 뺀다) */
async function runOnce() {
  const { server, clock } = await start({ periodicReports: true })
  const gen = server.world().store.generation
  const token = await login(server, "demo-admin")
  const conn = await connect(server, token)
  // ① 시드를 고정한 무작위 장애(시연용 기기에만) ② 이름 붙인 시나리오
  await api(server, "/api/faults", {
    token,
    body: { random: { seed: FAULT_SEED, count: 10 } },
  })
  await api(server, "/api/faults", {
    token,
    body: { deviceId: "room-a-outlet-1", scenario: SCENARIO },
  })
  const plan: [string, "on" | "off"][] = [
    ["room-a-light-1", "on"],
    ["room-a-hvac", "on"],
    ["room-a-outlet-1", "on"],
    ["room-a-outlet-1", "off"],
    ["room-a-light-1", "off"],
    ["lounge-light-3", "off"],
  ]
  for (const [i, [deviceId, power]] of plan.entries()) {
    await command(conn, deviceId, {
      commandId: `r${i}`,
      target: { power },
      generation: gen,
    })
    await waitFor(
      () =>
        conn.messages.some(
          (m) =>
            m.payload.commandId === `r${i}` && m.payload.type === "accepted"
        ),
      `r${i} 접수`
    )
    await clock.advance(1500)
  }
  await clock.advance(60_000)
  const store = server.world().store
  return {
    faultLog: store.faultLog.map((e) => ({ ...e, at: e.at - store.startedAt })),
    commands: [...store.commands.values()].map((c) => ({
      ...c,
      generation: "-",
    })),
    states: [...store.deviceStates.values()].map((s) => ({
      ...s,
      generation: "-",
      lastReportAt: s.lastReportAt - store.startedAt,
    })),
    rejects: store.rejects.map((r) => ({
      ...r,
      at: r.at - store.startedAt,
      connectionId: "-",
    })),
  }
}

describe("재현성", () => {
  test("S-44 같은 시드 · 같은 시나리오로 두 번 → 같은 결과 · 시험 기록에 시드 · 시나리오 · 걸린 조건이 남음", async ({
    annotate,
  }) => {
    const first = await runOnce()
    const second = await runOnce()
    expect(second).toEqual(first)
    expect(first.faultLog.length).toBeGreaterThan(0)
    await annotate(
      `장애 시드 ${FAULT_SEED} · 시나리오 ${SCENARIO} · 걸린 조건 ${first.faultLog.length}건: ` +
        first.faultLog
          .map(
            (e) =>
              `${e.deviceId} ${e.step.kind}(${e.source.kind === "random" ? `seed ${e.source.seed}` : e.source.name}) — ${e.condition}`
          )
          .join(" / ")
    )
  })
})
