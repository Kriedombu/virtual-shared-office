// 판정 표 03 — S-45 · S-46 · S-47 [추가] 이름 붙인 장애 시나리오 셋(D-026 · 판정 표 08 사람이 정할 것 1번)
// 화면 줄 W2-14(기기에 두 번 전달) · W2-16(응답 성공인데 안 바뀜) · W2-30(기기가 실패로 답함)을 내는 서버 쪽 동작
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

const DEMO_LIGHT = "room-a-light-1" // 시연용 기기

async function setup(scenario: string) {
  const { server, clock } = await start()
  const gen = generationOf(server)
  const token = await login(server, "demo-admin")
  const conn = await connect(server, token)
  const r = await api(server, "/api/faults", {
    token,
    body: { deviceId: DEMO_LIGHT, scenario },
  })
  expect(r.status).toBe(200)
  return { server, clock, gen, conn }
}

describe("장애 시나리오 셋(D-026)", () => {
  test("S-45 double-delivery → 기기에 같은 명령이 두 번 닿아도 실행 한 번 · 상태 한 번 · 응답은 처음 것 그대로 두 번", async () => {
    const { server, gen, conn } = await setup("double-delivery")
    const before = server.world().store.deviceStates.get(DEMO_LIGHT)!
    await command(conn, DEMO_LIGHT, {
      commandId: "s45",
      target: { power: "on" },
      generation: gen,
    })
    await waitFor(
      () =>
        responses(conn, "s45").filter((m) => m.type === "response").length ===
        2,
      "응답 둘(두 번째는 처리 기록의 것)"
    )
    await server.idle()
    const resp = responses(conn, "s45").filter((m) => m.type === "response")
    expect(resp[0]).toEqual(resp[1])
    expect(server.world().sim.executed.get(DEMO_LIGHT)).toBe(1)
    const after = server.world().store.deviceStates.get(DEMO_LIGHT)!
    expect(after).toMatchObject({ values: { power: "on" }, appliedSeq: 1 })
    expect(after.stateVersion).toBe(before.stateVersion + 1)
    expect(server.world().store.faultLog.map((e) => e.step.kind)).toEqual([
      "duplicateDelivery",
    ])
  })

  test("S-46 ack-no-apply → 응답 성공은 곧바로 · 8초 동안 상태 · 적용 순번 그대로 · 8초 뒤 적용과 보고", async () => {
    const { server, clock, gen, conn } = await setup("ack-no-apply")
    await command(conn, DEMO_LIGHT, {
      commandId: "s46",
      target: { power: "on" },
      generation: gen,
    })
    await waitFor(
      () => responses(conn, "s46").some((m) => m.type === "response"),
      "응답"
    )
    await server.idle()
    expect(
      responses(conn, "s46").find((m) => m.type === "response")
    ).toMatchObject({ ok: true, seq: 1 })
    expect(server.world().store.deviceStates.get(DEMO_LIGHT)).toMatchObject({
      values: { power: "off" },
      appliedSeq: 0,
    })
    // 미루는 동안 뒤 명령은 줄에서 기다린다(순번이 거꾸로 적용되지 않음)
    await command(conn, DEMO_LIGHT, {
      commandId: "s46-2",
      target: { power: "off" },
      generation: gen,
    })
    await waitFor(
      () => responses(conn, "s46-2").some((m) => m.type === "accepted"),
      "뒤 명령 접수"
    )
    await server.idle()
    expect(responses(conn, "s46-2").some((m) => m.type === "response")).toBe(
      false
    )
    await clock.advance(7999)
    await server.idle()
    expect(server.world().store.deviceStates.get(DEMO_LIGHT)?.appliedSeq).toBe(
      0
    )
    await clock.advance(1)
    await waitFor(
      () => responses(conn, "s46-2").some((m) => m.type === "response"),
      "뒤 명령 응답"
    )
    await server.idle()
    expect(server.world().store.deviceStates.get(DEMO_LIGHT)).toMatchObject({
      values: { power: "off" },
      appliedSeq: 2,
    })
    expect(server.world().sim.executed.get(DEMO_LIGHT)).toBe(2)
  })

  test("S-47 fail-response → 실패 응답(reason fault) · 상태 그대로 · 다음 명령은 보통대로", async () => {
    const { server, gen, conn } = await setup("fail-response")
    const before = server.world().store.deviceStates.get(DEMO_LIGHT)!
    await command(conn, DEMO_LIGHT, {
      commandId: "s47",
      target: { power: "on" },
      generation: gen,
    })
    await waitFor(
      () => responses(conn, "s47").some((m) => m.type === "response"),
      "응답"
    )
    await server.idle()
    expect(
      responses(conn, "s47").find((m) => m.type === "response")
    ).toMatchObject({ ok: false, reason: "fault", seq: 1 })
    expect(server.world().store.deviceStates.get(DEMO_LIGHT)).toMatchObject({
      values: { power: "off" },
      appliedSeq: 0,
      stateVersion: before.stateVersion,
    })
    await command(conn, DEMO_LIGHT, {
      commandId: "s47-2",
      target: { power: "on" },
      generation: gen,
    })
    await waitFor(
      () => responses(conn, "s47-2").some((m) => m.type === "response"),
      "다음 명령 응답"
    )
    await server.idle()
    expect(
      responses(conn, "s47-2").find((m) => m.type === "response")
    ).toMatchObject({ ok: true, seq: 2 })
    expect(server.world().store.deviceStates.get(DEMO_LIGHT)).toMatchObject({
      values: { power: "on" },
      appliedSeq: 2,
    })
  })
})
