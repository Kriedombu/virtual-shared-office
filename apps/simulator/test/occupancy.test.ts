// 판정 표 03 — 재실 센서(S-35부터 S-38까지)
// 1초 주기 보고를 켠 채 돈다(센서가 말을 멈추는 것이 장애 주입의 뜻이 되도록). 회의실 A는 09:20부터 예약 중(자동으로 켜짐)
import { describe, expect, test } from "vitest"
import { occupancyView, seoulInstant } from "@vso/core"
import {
  api,
  connect,
  injectInternal,
  login,
  start,
  sub,
  waitFor,
} from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"
import type { FakeClock } from "./helpers.ts"

const at = (time: string) => seoulInstant("2026-12-17", time)
const ROOM_A = ["room-a-light-1", "room-a-light-2", "room-a-hvac"]
const SENSOR = "room-a-occ" // 시연용 기기

function powers(server: SimulatorServer) {
  const s = server.world().store
  return ROOM_A.map((id) => {
    const v = s.deviceStates.get(id)?.values
    return v && "power" in v ? v.power : undefined
  })
}

const view = (server: SimulatorServer, clock: FakeClock) =>
  occupancyView(server.world().store.occupancy.get("room-a"), clock.now())

const emptyOffs = (server: SimulatorServer) =>
  server
    .world()
    .store.automationLog.filter(
      (e) => e.kind === "emptyOff" && e.roomId === "room-a"
    )

/** 09:21까지 감고(예약 시작 · 켜짐) 사람 수를 정한 뒤 시나리오를 건다 */
async function setup(people: number, scenario?: string) {
  const { server, clock } = await start({ periodicReports: true })
  await clock.advance(at("09:21") - clock.now())
  expect(powers(server)).toEqual(["on", "on", "on"])
  server.setPeople("room-a", people)
  await server.idle()
  const t0 = clock.now()
  const token = await login(server, "demo-admin")
  if (scenario !== undefined)
    expect(
      (
        await api(server, "/api/faults", {
          token,
          body: { deviceId: SENSOR, scenario },
        })
      ).status
    ).toBe(200)
  return { server, clock, t0, token }
}

describe("재실 센서", () => {
  test("S-35 「1명」 보고 뒤 센서 끊김 → 30초 뒤 「알 수 없음」 · 끄지 않음", async () => {
    const { server, clock, t0, token } = await setup(1, "sensor-silence")
    const watcher = await connect(server, token)
    await sub(watcher, "vso/occupancy/room-a")
    await clock.advance(t0 + 30_000 - clock.now())
    expect(view(server, clock)).toBe("present")
    await clock.advance(1000)
    expect(view(server, clock)).toBe("unknown")
    await waitFor(
      () => watcher.messages.some((m) => m.payload.view === "unknown"),
      "「알 수 없음」 알림"
    )
    expect(watcher.messages.at(-1)?.payload).toMatchObject({
      type: "occupancy",
      roomId: "room-a",
      view: "unknown",
      count: null,
    })
    await clock.advance(t0 + 59_000 - clock.now())
    expect(emptyOffs(server)).toEqual([])
    expect(powers(server)).toEqual(["on", "on", "on"])
  })

  test("S-36 「0명」 보고 뒤 센서 끊김 → 30초 뒤 「알 수 없음」 · 10분 끄기 타이머가 「알 수 없음」 동안 돌지 않음", async () => {
    const { server, clock, t0 } = await setup(0, "sensor-silence")
    await clock.advance(31_000)
    expect(view(server, clock)).toBe("unknown")
    // 「0명」이 처음 보고된 때부터 10분이 지나도 끄지 않는다(그 사이 50초 남짓 「알 수 없음」이었다)
    await clock.advance(t0 + 10 * 60_000 + 5000 - clock.now())
    expect(view(server, clock)).toBe("absent")
    expect(emptyOffs(server)).toEqual([])
    expect(powers(server)).toEqual(["on", "on", "on"])
    // 다시 보고가 온 때(60초 뒤)부터 새로 세어 10분 — 그때 끈다
    await clock.advance(t0 + 60_000 + 10 * 60_000 + 3000 - clock.now())
    expect(emptyOffs(server).map((e) => e.commands.length)).toEqual([3])
    const firstAfter = emptyOffs(server)[0]!.at
    expect(firstAfter).toBeGreaterThanOrEqual(t0 + 60_000 + 10 * 60_000)
    expect(powers(server)).toEqual(["off", "off", "off"])
  })

  test("S-37 다시 이어진 뒤 앞 순번의 「0명」 → 거절", async () => {
    const { server, clock } = await setup(0)
    const store = () => server.world().store
    const oldZero = { ...server.world().sim.sim(SENSOR)! }
    const oldReport = {
      deviceId: SENSOR,
      generation: store().generation,
      reportSeq: oldZero.reportSeq,
      appliedSeq: oldZero.appliedSeq,
      values: { kind: "occupancySensor", count: 0 },
      createdAt: clock.now(),
    }
    // 이름 붙인 시나리오: 10초 끊겼다 돌아옴
    const token = await login(server, "demo-admin")
    await api(server, "/api/faults", {
      token,
      body: { deviceId: SENSOR, scenario: "drop-and-return" },
    })
    await server.idle()
    expect(view(server, clock)).toBe("unknown")
    server.setPeople("room-a", 2)
    await clock.advance(12_000)
    expect(view(server, clock)).toBe("present")
    const latest = store().occupancy.get("room-a")!
    expect(latest.reportSeq).toBeGreaterThan(oldReport.reportSeq)
    // 끊기기 전의 「0명」(앞 순번)이 늦게 옴
    await injectInternal(server, `vso/dev/report/${SENSOR}`, {
      type: "report",
      report: oldReport,
    })
    await server.idle()
    expect(
      store()
        .rejects.filter((r) => r.where === "report")
        .map((r) => [r.reason, r.deviceId])
    ).toEqual([["stale", SENSOR]])
    expect(store().occupancy.get("room-a")).toMatchObject({
      count: 2,
      reportSeq: latest.reportSeq,
    })
    expect(view(server, clock)).toBe("present")
  })

  test("S-38 「알 수 없음」 동안 → 자동 끄기 안 돎(승인 방침)", async () => {
    const { server, clock, t0 } = await setup(0, "long-sensor-silence")
    await clock.advance(31_000)
    expect(view(server, clock)).toBe("unknown")
    // 15분 동안 「알 수 없음」 — 10분이 지나도, 14분이 지나도 끄지 않는다
    for (const minutes of [10, 14]) {
      await clock.advance(t0 + minutes * 60_000 + 1000 - clock.now())
      expect({
        minutes,
        view: view(server, clock),
        offs: emptyOffs(server).length,
        powers: powers(server),
      }).toEqual({
        minutes,
        view: "unknown",
        offs: 0,
        powers: ["on", "on", "on"],
      })
    }
  })
})
