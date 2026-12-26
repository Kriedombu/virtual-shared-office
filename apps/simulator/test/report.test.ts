// 판정 표 03 — 보고(S-21부터 S-23까지)
import { describe, expect, test } from "vitest"
import type { DeviceReport } from "@vso/core"
import {
  api,
  command,
  connect,
  generationOf,
  injectInternal,
  keyFor,
  login,
  responses,
  start,
  waitFor,
} from "./helpers.ts"

const DEMO_LIGHT = "room-a-light-1"

describe("보고", () => {
  test("S-21 옛 기기 보고가 늦게 옴 → 거절 · 상태 버전 그대로", async () => {
    const { server, clock } = await start()
    const gen = generationOf(server)
    const token = await login(server, "demo-admin")
    const conn = await connect(server, token)
    // 지정 시나리오 「late-old-report」: 지금 보고를 잡아 두었다가 5초 뒤 다시 보냄
    await api(server, "/api/faults", {
      token,
      body: { deviceId: DEMO_LIGHT, scenario: "late-old-report" },
    })
    const old = server.world().store.deviceStates.get(DEMO_LIGHT)!
    // 그 사이 더 새 보고(명령으로 켬)
    await command(conn, DEMO_LIGHT, {
      commandId: "s21",
      target: { power: "on" },
      generation: gen,
    })
    await waitFor(
      () => responses(conn, "s21").some((m) => m.type === "response"),
      "응답"
    )
    await server.idle()
    const newer = server.world().store.deviceStates.get(DEMO_LIGHT)!
    expect(newer.reportSeq).toBe(old.reportSeq + 1)
    await clock.advance(5000)
    const store = server.world().store
    expect(store.deviceStates.get(DEMO_LIGHT)).toEqual(newer)
    expect(store.rejects.filter((r) => r.where === "report")).toEqual([
      {
        at: clock.now(),
        where: "report",
        reason: "stale",
        deviceId: DEMO_LIGHT,
      },
    ])
    expect(store.faultLog.map((e) => e.condition)).toEqual([
      `보고 순번 ${old.reportSeq}을 5000ms 뒤 다시 보냄`,
    ])
  })

  test("S-22 같은 기기 보고 순번이 두 번 → 두 번째 거절", async () => {
    const { server, clock } = await start()
    const gen = generationOf(server)
    const cur = server.world().store.deviceStates.get("lounge-env-1")!
    const report: DeviceReport = {
      deviceId: "lounge-env-1",
      generation: gen,
      reportSeq: cur.reportSeq + 1,
      appliedSeq: 0,
      values: { kind: "envSensor", temperature: 25, humidity: 50, pm25: 9 },
      createdAt: clock.now(),
    }
    await injectInternal(server, "vso/dev/report/lounge-env-1", {
      type: "report",
      report,
    })
    await injectInternal(server, "vso/dev/report/lounge-env-1", {
      type: "report",
      report: { ...report, values: { ...report.values, temperature: 99 } },
    })
    await server.idle()
    const store = server.world().store
    expect(store.deviceStates.get("lounge-env-1")).toMatchObject({
      reportSeq: cur.reportSeq + 1,
      stateVersion: cur.stateVersion + 1,
      values: { temperature: 25 },
    })
    expect(store.rejects.map((r) => [r.where, r.reason])).toEqual([
      ["report", "stale"],
    ])
  })

  test("S-23 세대가 다른 보고 → 거절", async () => {
    const { server, clock } = await start()
    const cur = server.world().store.deviceStates.get("lounge-env-1")!
    await injectInternal(server, "vso/dev/report/lounge-env-1", {
      type: "report",
      report: {
        deviceId: "lounge-env-1",
        generation: "앞-세대",
        reportSeq: cur.reportSeq + 5,
        appliedSeq: 0,
        values: { kind: "envSensor", temperature: 25, humidity: 50, pm25: 9 },
        createdAt: clock.now(),
      },
    })
    await server.idle()
    const store = server.world().store
    expect(store.deviceStates.get("lounge-env-1")).toEqual(cur)
    expect(store.rejects.map((r) => [r.where, r.reason])).toEqual([
      ["report", "generation"],
    ])
  })

  test("D-110 끝난 명령은 뒤 보고를 거치지 않음 — 무시한 사건이 쌓이지 않음(공개 주소 반영 시간이 명령 수에 따라 늘던 원인)", async () => {
    const { server, clock } = await start({ periodicReports: true })
    const gen = generationOf(server)
    const token = await login(server, "demo-admin")
    const conn = await connect(server, token)
    const ids = ["d110-a", "d110-b", "d110-c"]
    for (const [i, id] of ids.entries()) {
      await command(conn, DEMO_LIGHT, {
        commandId: id,
        target: { power: i % 2 === 0 ? "on" : "off" },
        generation: gen,
      })
      await waitFor(
        () => responses(conn, id).some((m) => m.type === "response"),
        `응답 ${id}`
      )
      await server.idle()
    }
    await clock.advance(2000)
    await server.idle()
    const store = server.world().store
    const before = ids.map((id) => store.commands.get(keyFor("demo-admin", id)))
    expect(before.map((r) => r?.status)).toEqual([
      "applied",
      "applied",
      "applied",
    ])
    const seq = store.deviceStates.get(DEMO_LIGHT)!.reportSeq
    // 30초 — 같은 기기 보고 30번 이상
    await clock.advance(30_000)
    await server.idle()
    expect(
      store.deviceStates.get(DEMO_LIGHT)!.reportSeq
    ).toBeGreaterThanOrEqual(seq + 30)
    const after = ids.map((id) => store.commands.get(keyFor("demo-admin", id)))
    // 같은 기록 그대로(복사해 고친 사본이 아님) · 무시한 사건 0
    for (const [i, r] of after.entries()) expect(r).toBe(before[i])
    expect(after.map((r) => r?.ignored.length)).toEqual([0, 0, 0])
  })
})
