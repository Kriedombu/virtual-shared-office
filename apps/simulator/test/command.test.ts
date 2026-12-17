// 판정 표 03 — 명령(S-11부터 S-20까지)
import { describe, expect, test } from "vitest"
import { DEDUP_TTL_MS, RESEND_WINDOW_MS } from "@vso/core"
import type { IntakeFault } from "@vso/core/sim"
import {
  api,
  command,
  connect,
  generationOf,
  injectInternal,
  login,
  pub,
  responses,
  start,
  waitFor,
  acceptances,
  hasRecord,
  keyFor,
} from "./helpers.ts"

const DEMO_LIGHT = "room-a-light-1" // 시연용 기기
const LIGHT = "lounge-light-1"

async function admin(server: Parameters<typeof login>[0]) {
  const token = await login(server, "demo-admin")
  return { token, conn: await connect(server, token) }
}

describe("명령", () => {
  test("S-11 같은 명령 ID · 같은 내용 두 번 → 두 번째는 처음 접수 결과 그대로 · 순번 한 번만 오름", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const { conn } = await admin(server)
    const body = { commandId: "s11", target: { power: "off" }, generation: gen }
    await command(conn, LIGHT, body)
    await command(conn, LIGHT, body)
    await waitFor(
      () =>
        responses(conn, "s11").filter((m) => m.type === "accepted").length ===
        2,
      "접수 결과 둘"
    )
    await server.idle()
    const accepted = responses(conn, "s11").filter((m) => m.type === "accepted")
    expect(accepted[0]).toMatchObject({ seq: 1, duplicate: false })
    expect(accepted[1]).toMatchObject({
      seq: 1,
      duplicate: true,
      generation: gen,
    })
    const store = server.world().store
    expect(store.intake.seqByDevice.get(LIGHT)).toBe(1)
    expect(server.world().sim.executed.get(LIGHT)).toBe(1)
  })

  test("S-12 · B-9 같은 명령 ID · 다른 내용 → 거절(IDEMPOTENCY_KEY_REUSED)", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const { conn } = await admin(server)
    await command(conn, LIGHT, {
      commandId: "s12",
      target: { power: "off" },
      generation: gen,
    })
    await command(conn, LIGHT, {
      commandId: "s12",
      target: { power: "on" },
      generation: gen,
    })
    await waitFor(
      () => responses(conn, "s12").some((m) => m.type === "rejected"),
      "거절"
    )
    expect(
      responses(conn, "s12").find((m) => m.type === "rejected")
    ).toMatchObject({ reason: "IDEMPOTENCY_KEY_REUSED" }) // 판정 표 B-9 — 계약 이름(앞의 conflict)
    await server.idle()
    expect(server.world().store.intake.seqByDevice.get(LIGHT)).toBe(1)
    expect(server.world().store.deviceStates.get(LIGHT)?.values).toMatchObject({
      power: "off",
    })
  })

  test("S-13 접수 다섯 단계 사이마다 실패를 넣음 → 순번 · 접수 기록 · 명령 줄에 아무것도 안 남음", async () => {
    let fault: IntakeFault | undefined
    const { server } = await start({ intakeFault: () => fault })
    const gen = generationOf(server)
    const { conn } = await admin(server)
    const store = server.world().store
    for (const step of [1, 2, 3, 4, 5] as const) {
      fault = step
      const id = `s13-${step}`
      await command(conn, LIGHT, {
        commandId: id,
        target: { power: "off" },
        generation: gen,
      })
      await waitFor(() => responses(conn, id).length > 0, `${step}단계 응답`)
      await server.idle()
      expect({ step, resp: responses(conn, id) }).toEqual({
        step,
        resp: [
          {
            type: "rejected",
            generation: gen,
            commandId: id,
            deviceId: LIGHT,
            reason: "INTERNAL",
          },
        ],
      })
      expect({
        step,
        seq: store.intake.seqByDevice.get(LIGHT),
        record: hasRecord(server, id),
        queue: store.intake.queues.get(LIGHT) ?? [],
      }).toEqual({
        step,
        seq: undefined,
        record: false,
        queue: [],
      })
      expect(store.commands.has(keyFor("demo-admin", id))).toBe(false)
      expect(server.world().sim.executed.get(LIGHT)).toBeUndefined()
    }
    // 실패를 빼면 처음 순번(1)으로 접수된다 — 앞에서 아무것도 남지 않았다는 뜻
    fault = undefined
    await command(conn, LIGHT, {
      commandId: "s13-ok",
      target: { power: "off" },
      generation: gen,
    })
    await waitFor(
      () => responses(conn, "s13-ok").some((m) => m.type === "response"),
      "정상 접수"
    )
    expect(responses(conn, "s13-ok")[0]).toMatchObject({
      type: "accepted",
      seq: 1,
    })
  })

  test("S-14 서버 → 기기 구간에서 같은 명령이 두 번 전달됨 → 기기 실행 한 번 · 상태 한 번만 바뀜", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const { conn } = await admin(server)
    const before = server.world().store.deviceStates.get(LIGHT)!
    await command(conn, LIGHT, {
      commandId: "s14",
      target: { power: "off" },
      generation: gen,
    })
    await waitFor(
      () => responses(conn, "s14").some((m) => m.type === "response"),
      "응답"
    )
    await server.idle()
    const after = server.world().store.deviceStates.get(LIGHT)!
    expect(after.stateVersion).toBe(before.stateVersion + 1)
    // 같은 명령을 기기 토픽에 한 번 더 넘긴다(브로커 QoS 1 재전달과 같은 꼴)
    const acceptance = acceptances(server).find((a) => a.commandId === "s14")!
    await injectInternal(server, `vso/dev/cmd/${LIGHT}`, {
      commandId: acceptance.key,
      deviceId: LIGHT,
      seq: acceptance.seq,
      generation: gen,
      target: acceptance.target,
    })
    await waitFor(
      () =>
        responses(conn, "s14").filter((m) => m.type === "response").length ===
        2,
      "두 번째 응답(처리 기록의 것)"
    )
    await server.idle()
    expect(server.world().sim.executed.get(LIGHT)).toBe(1)
    expect(server.world().sim.sim(LIGHT)?.reportSeq).toBe(after.reportSeq)
    expect(server.world().store.deviceStates.get(LIGHT)?.stateVersion).toBe(
      after.stateVersion
    )
  })

  test("S-15 앞 명령 처리가 늦는 동안 뒤 명령이 옴 → 순번대로 처리", async () => {
    const { server, clock } = await start()
    const gen = generationOf(server)
    const { token, conn } = await admin(server)
    expect(
      (
        await api(server, "/api/faults", {
          token,
          body: { deviceId: DEMO_LIGHT, scenario: "slow-response" },
        })
      ).status
    ).toBe(200)
    await command(conn, DEMO_LIGHT, {
      commandId: "s15-1",
      target: { power: "on" },
      generation: gen,
    })
    // 뒤 명령 둘이 앞 명령을 기다리며 줄에 쌓인다(둘 이상이어야 꺼내는 차례가 드러남)
    await command(conn, DEMO_LIGHT, {
      commandId: "s15-2",
      target: { power: "off" },
      generation: gen,
    })
    await command(conn, DEMO_LIGHT, {
      commandId: "s15-3",
      target: { power: "on" },
      generation: gen,
    })
    await waitFor(
      () => responses(conn, "s15-3").some((m) => m.type === "accepted"),
      "뒤 명령 접수"
    )
    await server.idle()
    // 앞 명령이 3초 늦는 동안 뒤 명령도 처리되지 않는다(기기의 명령 줄)
    expect(conn.messages.filter((m) => m.payload.type === "response")).toEqual(
      []
    )
    await clock.advance(3000)
    await waitFor(
      () =>
        conn.messages.filter((m) => m.payload.type === "response").length === 3,
      "응답 셋"
    )
    const order = conn.messages
      .filter((m) => m.payload.type === "response")
      .map((m) => [
        m.payload.commandId,
        m.payload.seq,
        m.payload.superseded ?? false,
      ])
    expect(order).toEqual([
      ["s15-1", 1, false],
      ["s15-2", 2, false],
      ["s15-3", 3, false],
    ])
    expect(server.world().store.deviceStates.get(DEMO_LIGHT)).toMatchObject({
      values: { power: "on" },
      appliedSeq: 3,
    })
  })

  test("S-16 뒤 명령이 끝난 뒤 앞 명령이 늦게 끝남 → 뒤 명령의 결과가 남음", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const { token, conn } = await admin(server)
    await api(server, "/api/faults", {
      token,
      body: { deviceId: DEMO_LIGHT, scenario: "reorder" },
    })
    await command(conn, DEMO_LIGHT, {
      commandId: "s16-1",
      target: { power: "on" },
      generation: gen,
    })
    await command(conn, DEMO_LIGHT, {
      commandId: "s16-2",
      target: { power: "off" },
      generation: gen,
    })
    await waitFor(
      () =>
        conn.messages.filter((m) => m.payload.type === "response").length === 2,
      "응답 둘"
    )
    await server.idle()
    const resp = conn.messages
      .filter((m) => m.payload.type === "response")
      .map((m) => m.payload)
    // 뒤 명령(순번 2)이 먼저 끝나고, 앞 명령(순번 1)은 늦게 와 상태를 바꾸지 않는다(superseded)
    expect(resp.map((r) => [r.commandId, r.superseded ?? false])).toEqual([
      ["s16-2", false],
      ["s16-1", true],
    ])
    expect(server.world().store.deviceStates.get(DEMO_LIGHT)).toMatchObject({
      values: { power: "off" },
      appliedSeq: 2,
    })
    expect(server.world().store.faultLog.map((e) => e.step.kind)).toEqual([
      "reorder",
    ])
  })

  test("S-17 중복 기록(10분)을 지운 뒤 옛 명령이 다시 옴 → 자동 재전송은 30초 창으로 막혀 있음 · 손으로 넣으면 새 명령", async () => {
    const { server, clock } = await start()
    const gen = generationOf(server)
    const token = await login(server, "demo-admin")
    const conn = await connect(server, token)
    const body = { commandId: "s17", target: { power: "off" }, generation: gen }
    await command(conn, LIGHT, body)
    await waitFor(
      () => responses(conn, "s17").some((m) => m.type === "response"),
      "처음 응답"
    )
    const sentAt = clock.now()
    // 자동 재전송 창(30초)이 중복 기록(10분)보다 짧다 — 기록이 지워질 때는 자동 재전송이 이미 끝난 뒤
    expect(RESEND_WINDOW_MS).toBeLessThan(DEDUP_TTL_MS)
    await clock.advance(DEDUP_TTL_MS + 10_000)
    expect(clock.now() - sentAt).toBeGreaterThan(RESEND_WINDOW_MS)
    expect(hasRecord(server, "s17")).toBe(false)
    expect(
      server.world().sim.sim(LIGHT)?.processed.has(keyFor("demo-admin", "s17"))
    ).toBe(false)
    // 손으로 같은 명령 ID를 다시 넣음(사람 · 시험만 할 수 있는 일) → 새 명령으로 다뤄진다(순번 2)
    const again = await connect(server, await login(server, "demo-admin"))
    await command(again, LIGHT, body)
    await waitFor(
      () => responses(again, "s17").some((m) => m.type === "response"),
      "새 명령의 응답"
    )
    expect(responses(again, "s17")[0]).toMatchObject({
      type: "accepted",
      seq: 2,
      duplicate: false,
    })
    expect(server.world().sim.executed.get(LIGHT)).toBe(2)
  })

  test("S-18 세대가 다른 명령 → 거절 · 기기로 안 넘어감", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const { conn } = await admin(server)
    await command(conn, LIGHT, {
      commandId: "s18",
      target: { power: "off" },
      generation: "앞-세대",
    })
    await waitFor(() => responses(conn, "s18").length > 0, "거절")
    await server.idle()
    expect(responses(conn, "s18")).toEqual([
      {
        type: "rejected",
        generation: gen,
        commandId: "s18",
        deviceId: LIGHT,
        reason: "GENERATION_MISMATCH",
      },
    ])
    expect(hasRecord(server, "s18")).toBe(false)
    expect(server.world().sim.executed.get(LIGHT)).toBeUndefined()
    // 기기 쪽도 한 번 더 확인 — 세대가 다른 명령을 바로 넣어도 실행하지 않는다
    await injectInternal(server, `vso/dev/cmd/${LIGHT}`, {
      commandId: "s18-dev",
      deviceId: LIGHT,
      seq: 1,
      generation: "앞-세대",
      target: { power: "off" },
    })
    await server.idle()
    expect(server.world().sim.executed.get(LIGHT)).toBeUndefined()
    expect(server.world().store.deviceStates.get(LIGHT)?.values).toMatchObject({
      power: "on",
    })
  })

  test("S-19 없는 기기 ID · 꼴이 틀린 명령 → 거절 · 기록", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const { conn } = await admin(server)
    const store = server.world().store
    // 없는 기기 — 브로커 발행 권한에서 거절(PUBACK 135)
    expect(
      await command(conn, "no-such-device", {
        commandId: "s19-a",
        target: { power: "on" },
        generation: gen,
      })
    ).toBe(135)
    // 꼴이 틀림 — 뒤집기(toggle) · 범위 밖 설정 온도 · 명령 ID 없음 · JSON 아님
    await command(conn, LIGHT, {
      commandId: "s19-b",
      target: { power: "toggle" },
      generation: gen,
    })
    await command(conn, "lounge-hvac-1", {
      commandId: "s19-c",
      target: { setpoint: 40 },
      generation: gen,
    })
    await command(conn, LIGHT, {
      target: { power: "on" },
      generation: gen,
    } as never)
    await pub(conn, `vso/cmd/${LIGHT}`, "not json")
    await waitFor(
      () =>
        conn.messages.filter((m) => m.payload.type === "rejected").length === 4,
      "거절 넷"
    )
    await server.idle()
    expect(
      conn.messages.map((m) => [m.payload.commandId, m.payload.reason])
    ).toEqual([
      ["s19-b", "INVALID_TARGET"],
      ["s19-c", "INVALID_TARGET"],
      ["invalid", "MALFORMED"],
      ["invalid", "MALFORMED"],
    ])
    expect(
      store.rejects.map((r) => [r.where, r.reason, r.commandId ?? r.topic])
    ).toEqual([
      ["publish", "unknownDevice", "vso/cmd/no-such-device"],
      ["intake", "INVALID_TARGET", "s19-b"],
      ["intake", "INVALID_TARGET", "s19-c"],
      ["intake", "MALFORMED", undefined],
      ["intake", "MALFORMED", undefined],
    ])
    // 접수된 명령은 없다. 명령 ID가 있는 거절 둘은 처음 결과로 기록된다(판정 표 B-10 — 같은 키로 다시 보내면 같은 거절)
    expect(acceptances(server)).toEqual([])
    expect(
      [...store.intake.records.values()].map((r) => [r.commandId, r.result])
    ).toEqual([
      ["s19-b", { ok: false, reason: "INVALID_TARGET" }],
      ["s19-c", { ok: false, reason: "INVALID_TARGET" }],
    ])
  })

  test("S-20 [추가] QoS 1 재전송 사본이 새 연결 ID로 옴 → 처음 접수 결과를 그 명령 ID의 지금 연결로", async () => {
    const { server, clock } = await start()
    const gen = generationOf(server)
    const token = await login(server, "demo-admin")
    await api(server, "/api/faults", {
      token,
      body: { deviceId: DEMO_LIGHT, scenario: "slow-response" },
    })
    const first = await connect(server, token)
    const body = { commandId: "s20", target: { power: "on" }, generation: gen }
    await command(first, DEMO_LIGHT, body)
    await waitFor(
      () => responses(first, "s20").some((m) => m.type === "accepted"),
      "처음 접수"
    )
    // 끊겼다 다시 붙음 → 새 연결 ID로 같은 명령(원래 ID · 원래 내용)을 다시 보냄
    first.client.end(true)
    const second = await connect(server, token)
    expect(second.id).not.toBe(first.id)
    await command(second, DEMO_LIGHT, body)
    await waitFor(
      () => responses(second, "s20").some((m) => m.type === "accepted"),
      "다시 보낸 것의 접수"
    )
    expect(responses(second, "s20")[0]).toMatchObject({
      seq: responses(first, "s20")[0]!.seq,
      duplicate: true,
    })
    // 늦게 끝난 기기 응답도 지금 연결로 간다
    await clock.advance(3000)
    await waitFor(
      () => responses(second, "s20").some((m) => m.type === "response"),
      "기기 응답이 새 연결로"
    )
    expect(responses(first, "s20").map((m) => m.type)).toEqual(["accepted"])
    expect(server.world().sim.executed.get(DEMO_LIGHT)).toBe(1)
  })
})
