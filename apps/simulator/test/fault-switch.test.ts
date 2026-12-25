// 판정 표 08 W2-10의 서버 쪽 — 장애 주입 스위치가 켜져 보이는 근거(GET /api/faults active)를 시나리오 12개 모두로 단언한다(D-096 ② · D-098)
// 앞 판은 시간으로 도는 장애(끊김 · 보고 멈춤 · 늦은 0명 · 옛 보고)를 거는 순간 다 쓴 것으로 지워 「걸린 장애 없음」을 냈고, 시험은 명령 단계(3초 늦춤) 하나만 스위치로 봐 놓쳤다
import { describe, expect, test } from "vitest"
import {
  api,
  command,
  connect,
  generationOf,
  login,
  responses,
  start,
  waitFor,
} from "./helpers.ts"
import { SCENARIOS, type ScenarioName } from "../src/faults.ts"

const LIGHT = "room-a-light-1"
const OCC = "room-a-occ"

/** 시간 단계는 끝나는 시각(ms) · 명령 단계는 다음 명령까지(command) */
const CASES: ReadonlyArray<{
  readonly name: ScenarioName
  readonly device: string
  readonly ends: number | "command"
}> = [
  { name: "slow-response", device: LIGHT, ends: "command" },
  { name: "very-slow-response", device: LIGHT, ends: "command" },
  { name: "double-response", device: LIGHT, ends: "command" },
  { name: "reorder", device: LIGHT, ends: "command" },
  { name: "drop-and-return", device: LIGHT, ends: 10_000 },
  { name: "late-old-report", device: OCC, ends: 5_000 },
  { name: "sensor-silence", device: OCC, ends: 60_000 },
  { name: "long-sensor-silence", device: OCC, ends: 15 * 60_000 },
  { name: "double-delivery", device: LIGHT, ends: "command" },
  { name: "ack-no-apply", device: LIGHT, ends: "command" },
  { name: "fail-response", device: LIGHT, ends: "command" },
  { name: "late-zero", device: OCC, ends: 35_000 },
]

async function setup() {
  const { server, clock } = await start()
  const token = await login(server, "demo-admin")
  const active = async (device: string) => {
    // 토큰 수명이 15분(TOKEN_TTL_MS)이라 15분 보고 멈춤을 넘기면 만료 — 볼 때마다 새로 받음
    const r = await api(server, "/api/faults", {
      token: await login(server, "demo-admin"),
    })
    expect(r.status).toBe(200)
    const list = r.body.active as Array<{
      deviceId: string
      fault: { source: { kind: string; name?: string } } | null
    }>
    return list.find((a) => a.deviceId === device)?.fault ?? null
  }
  const inject = async (device: string, scenario: string) => {
    const r = await api(server, "/api/faults", {
      token,
      body: { deviceId: device, scenario },
    })
    expect(r.status).toBe(200)
    await server.idle()
  }
  const clear = async (device: string) => {
    const r = await api(server, `/api/faults?deviceId=${device}`, {
      token,
      method: "DELETE",
    })
    expect(r.status).toBe(200)
    await server.idle()
  }
  return { server, clock, active, inject, clear }
}

describe("장애 주입 스위치 — 시나리오 12개(W2-10 · D-096 ②)", () => {
  test("표가 시나리오 목록 전부를 덮음", () => {
    expect(CASES.map((c) => c.name).sort()).toEqual(
      Object.keys(SCENARIOS).sort()
    )
  })

  test.each(CASES)(
    "$name — 걸자마자 「걸려 있음」 · 끝날 때까지 그대로",
    async ({ name, device, ends }) => {
      const { clock, server, active, inject } = await setup()
      await inject(device, name)
      expect(await active(device)).toMatchObject({
        source: { kind: "scenario", name },
      })
      if (ends === "command") {
        // 명령 단계는 다음 명령이 올 때까지 남는다
        await clock.advance(60_000)
        await server.idle()
        expect(await active(device)).not.toBeNull()
        return
      }
      await clock.advance(ends - 1)
      await server.idle()
      expect(await active(device), `${ends - 1}ms에 꺼짐`).not.toBeNull()
      await clock.advance(1)
      await server.idle()
      expect(await active(device), `${ends}ms 뒤에도 켜짐`).toBeNull()
    }
  )

  test.each(CASES)(
    "$name — 도는 도중에 끄면 그 자리에서 끝나고 다시 켜지지 않음",
    async ({ name, device, ends }) => {
      const { clock, server, active, inject, clear } = await setup()
      await inject(device, name)
      const half = ends === "command" ? 1_000 : Math.floor(ends / 2)
      await clock.advance(half)
      await server.idle()
      expect(await active(device)).not.toBeNull()
      await clear(device)
      expect(await active(device)).toBeNull()
      await clock.advance(ends === "command" ? 60_000 : ends)
      await server.idle()
      expect(await active(device)).toBeNull()
    }
  )

  test("drop-and-return — 도중에 끄면 기기가 곧바로 다시 붙어 명령에 답함", async () => {
    const { clock, server, inject, clear } = await setup()
    const conn = await connect(server, await login(server, "demo-admin"))
    const gen = generationOf(server)
    await inject(LIGHT, "drop-and-return")
    await clock.advance(2_000)
    await server.idle()
    // 끊긴 동안 낸 명령은 답이 없다
    await command(conn, LIGHT, {
      commandId: "drop-1",
      target: { power: "on" },
      generation: gen,
    })
    await server.idle()
    expect(responses(conn, "drop-1").some((m) => m.type === "response")).toBe(
      false
    )
    await clear(LIGHT)
    await waitFor(
      () => responses(conn, "drop-1").some((m) => m.type === "response"),
      "끈 뒤 답"
    )
  })

  // 독립 평가(D-098) 빈틈 5 — 장애를 다 쓴 뒤에도 「켜짐」이 남는 결함
  test.each(CASES.filter((c) => c.ends === "command"))(
    "$name — 다음 명령(둘)에 다 쓰면 꺼짐",
    async ({ name, device }) => {
      const { clock, server, active, inject } = await setup()
      const conn = await connect(server, await login(server, "demo-admin"))
      const gen = generationOf(server)
      await inject(device, name)
      for (const [i, power] of (["on", "off"] as const).entries()) {
        await command(conn, device, {
          commandId: `${name}-${i}`,
          target: { power },
          generation: gen,
        })
        await server.idle()
        // 늦춤(8초) · 적용 미룸(8초)보다 길게
        await clock.advance(10_000)
        await server.idle()
      }
      expect(await active(device)).toBeNull()
    }
  )

  // 독립 평가(D-098) 빈틈 4 — 시간 장애가 다른 기기까지 끊는 결함
  test.each(CASES.filter((c) => c.ends !== "command"))(
    "$name — 도는 동안 다른 기기(시연용 아님)는 명령에 그대로 답함",
    async ({ name, device }) => {
      const { clock, server, inject } = await setup()
      const conn = await connect(server, await login(server, "demo-admin"))
      const gen = generationOf(server)
      await inject(device, name)
      await clock.advance(1_000)
      await server.idle()
      await command(conn, "room-a-light-2", {
        commandId: `${name}-other`,
        target: { power: "on" },
        generation: gen,
      })
      await server.idle()
      await clock.advance(1_000)
      await server.idle()
      expect(
        responses(conn, `${name}-other`).find((m) => m.type === "response")
      ).toMatchObject({ ok: true })
    }
  )

  test("같은 기기에 시간 장애가 도는 동안 다시 걸어도 앞 단계를 두 번 돌리지 않음", async () => {
    const { clock, server, active, inject } = await setup()
    await inject(OCC, "sensor-silence")
    await clock.advance(10_000)
    await server.idle()
    await inject(OCC, "late-old-report")
    // 앞 60초 멈춤이 끝난 뒤 뒤 단계(5초)가 돌고 끝난다
    await clock.advance(50_000)
    await server.idle()
    expect(await active(OCC)).toMatchObject({
      source: { name: "late-old-report" },
    })
    await clock.advance(5_000)
    await server.idle()
    expect(await active(OCC)).toBeNull()
  })
})
