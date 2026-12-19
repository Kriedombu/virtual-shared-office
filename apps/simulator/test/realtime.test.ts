// 판정 표 04 — realtime × simulator 통합(R-1 · R-2 · R-13 · R-15 · R-16 · R-17 · R-19 · R-22 · R-23)
// 실제 서버(포트 0 · aedes · REST)에 packages/realtime 브라우저 어댑터(Node 26 전역 WebSocket · fetch)로 붙는다(D-018)
import { describe, expect, test } from "vitest"
import type { AedesPublishPacket, Client } from "aedes"
import { createLocalSimulator } from "@vso/realtime/sim"
import {
  api,
  command,
  connect,
  generationOf,
  login,
  responses,
  start,
  sub,
  waitFor,
  hasRecord,
} from "./helpers.ts"
import { isLive, Proxy, pump, realtime, type Rt } from "./realtime-helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

const DEMO_LIGHT = "room-a-light-1"
const LOUNGE_LIGHT = "lounge-light-1"

/** 서버가 받은 화면 명령 발행 — 명령 ID별 */
function watchCommands(server: SimulatorServer) {
  const seen: { commandId: string; generation: string; client: string }[] = []
  server.broker.on(
    "publish",
    (packet: AedesPublishPacket, client: Client | null) => {
      if (client === null || !packet.topic.startsWith("vso/cmd/")) return
      const body = JSON.parse(packet.payload.toString()) as {
        commandId: string
        generation: string
      }
      seen.push({
        commandId: body.commandId,
        generation: body.generation,
        client: client.id,
      })
    }
  )
  return (id: string) => seen.filter((s) => s.commandId === id)
}

function powerOf(rt: Rt, id: string): string | undefined {
  const v = rt.snap().data?.devices.get(id)?.state?.values
  return v !== undefined && "power" in v ? v.power : undefined
}

async function goLive(rt: Rt): Promise<void> {
  rt.client.start()
  await pump(rt, isLive(rt), "맞춤 끝")
}

/** 시연용 조명의 다음 응답을 늦춘다 — 서버 시계를 감지 않는 동안 명령이 「접수됨」에 머문다 */
async function slowDemoLight(server: SimulatorServer): Promise<void> {
  const token = await login(server, "demo-admin")
  const r = await api(server, "/api/faults", {
    token,
    body: { deviceId: DEMO_LIGHT, scenario: "slow-response" },
  })
  expect(r.status).toBe(200)
}

/** 화면 연결 하나의 소켓만 닫는다(DISCONNECT 없이 — 연결만 끊김) */
function dropConnection(server: SimulatorServer, connectionId: string): void {
  const c = server.connections.client(connectionId)
  if (c === undefined) throw new Error("연결 없음")
  c.close()
}

describe("realtime × simulator — 다시 맞추기 두 경우", () => {
  test("R-1 연결만 끊겼다 이어짐(세대 같음) → 1부터 다시 · 끊긴 동안 바뀐 상태를 따라잡음 · 내 명령은 닫히지 않음", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    await slowDemoLight(server)
    const rt = realtime(server)
    await goLive(rt)
    const r = rt.client.sendCommand(DEMO_LIGHT, { power: "on" })
    expect(r.ok).toBe(true)
    const id = r.ok ? r.commandId : ""
    await pump(
      rt,
      () => rt.snap().commands.get(id)?.status === "accepted",
      "접수됨"
    )
    const subscribesBefore = rt.snaps.filter(
      (s) => s.phase === "subscribing"
    ).length

    dropConnection(server, rt.snap().connection.connectionId ?? "")
    await pump(rt, () => rt.snap().phase === "waiting", "끊김 판정")
    // 끊긴 동안 다른 화면이 라운지 조명(처음 켜짐)을 끔
    const other = await connect(server, await login(server, "demo-admin"))
    await command(other, LOUNGE_LIGHT, {
      commandId: "other-1",
      target: { power: "off" },
      generation: gen,
    })
    await waitFor(
      () => responses(other, "other-1").some((m) => m.type === "accepted"),
      "다른 화면 접수"
    )
    await server.idle()
    expect(powerOf(rt, LOUNGE_LIGHT)).toBe("on")

    await pump(rt, isLive(rt), "다시 맞춤", { maxAdvanceMs: 1000 })
    expect(rt.snap().generation).toBe(gen)
    expect(
      rt.snaps.filter((s) => s.phase === "subscribing").length
    ).toBeGreaterThan(subscribesBefore)
    expect(powerOf(rt, LOUNGE_LIGHT)).toBe("off")
    expect(rt.snap().commands.get(id)?.status).toBe("accepted")
  })

  test("R-2 서버가 다시 뜸(세대 바뀜) → 처음 상태로 갈아 끼움 · 끝나지 않은 내 명령이 「알 수 없음」 · 다시 보내지 않음", async () => {
    const { server } = await start()
    const oldGen = generationOf(server)
    const published = watchCommands(server)
    await slowDemoLight(server)
    const rt = realtime(server)
    await goLive(rt)
    // 라운지 조명을 꺼 두고(처음 상태 켜짐과 다르게) 시연용 조명에는 끝나지 않을 명령
    const on = rt.client.sendCommand(LOUNGE_LIGHT, { power: "off" })
    await pump(rt, () => powerOf(rt, LOUNGE_LIGHT) === "off", "라운지 꺼짐")
    const r = rt.client.sendCommand(DEMO_LIGHT, { power: "on" })
    const id = r.ok ? r.commandId : ""
    await pump(
      rt,
      () => rt.snap().commands.get(id)?.status === "accepted",
      "접수됨"
    )

    await server.reset()
    const newGen = generationOf(server)
    expect(newGen).not.toBe(oldGen)
    await pump(
      rt,
      () => isLive(rt)() && rt.snap().generation === newGen,
      "새 세대 맞춤",
      { maxAdvanceMs: 2000 }
    )
    expect(rt.snap().data?.generation).toBe(newGen)
    expect(powerOf(rt, LOUNGE_LIGHT)).toBe("on")
    expect(rt.snap().commands.get(id)?.status).toBe("unknown")
    expect(on.ok && rt.snap().commands.get(on.commandId)?.status).toBe(
      "applied"
    )
    expect(published(id)).toHaveLength(1)
    expect(hasRecord(server, id)).toBe(false)
  })
})

describe("realtime × simulator — 재전송 · 세대", () => {
  test("R-13 같은 세대에서 끝나지 않은 명령이 다시 붙은 뒤 다시 보내짐 → 같은 명령 ID · 서버 접수 한 번 · 30초 창 · 1번만", async () => {
    const { server } = await start()
    const published = watchCommands(server)
    await slowDemoLight(server)
    const rt = realtime(server)
    await goLive(rt)
    const r = rt.client.sendCommand(DEMO_LIGHT, { power: "on" })
    const id = r.ok ? r.commandId : ""
    await pump(
      rt,
      () => rt.snap().commands.get(id)?.status === "accepted",
      "접수됨"
    )
    const firstConn = rt.snap().connection.connectionId
    dropConnection(server, firstConn ?? "")
    await pump(
      rt,
      () => isLive(rt)() && rt.snap().connection.connectionId !== firstConn,
      "다시 맞춤",
      { maxAdvanceMs: 1000 }
    )
    await waitFor(() => published(id).length === 2, "다시 보냄")
    await server.idle()
    const [a, b] = published(id)
    expect(a?.client).not.toBe(b?.client)
    expect(a?.generation).toBe(b?.generation)
    // 서버 접수는 한 번 — 순번 1 · 다시 보낸 것은 중복으로 처음 결과
    expect(server.world().store.intake.seqByDevice.get(DEMO_LIGHT)).toBe(1)
    expect(
      rt.clock.now() - (rt.snap().commands.get(id)?.sentAt ?? 0)
    ).toBeLessThan(30_000)
    expect(rt.snap().log.filter((l) => l.kind === "resent")).toHaveLength(1)
    // 한 번 더 끊겼다 이어져도 1번만
    const secondConn = rt.snap().connection.connectionId
    dropConnection(server, secondConn ?? "")
    await pump(
      rt,
      () => isLive(rt)() && rt.snap().connection.connectionId !== secondConn,
      "또 맞춤",
      { maxAdvanceMs: 1000 }
    )
    await server.idle()
    expect(published(id)).toHaveLength(2)
    expect(rt.snap().commands.get(id)?.status).toBe("accepted")
  })

  test("R-15 앞 세대에 낸 명령이 다시 전달됨 → 서버가 거절 · 화면은 다시 보내지 않음", async () => {
    const { server } = await start()
    const oldGen = generationOf(server)
    const published = watchCommands(server)
    await slowDemoLight(server)
    const rt = realtime(server)
    await goLive(rt)
    const r = rt.client.sendCommand(DEMO_LIGHT, { power: "on" })
    const id = r.ok ? r.commandId : ""
    await pump(
      rt,
      () => rt.snap().commands.get(id)?.status === "accepted",
      "접수됨"
    )
    await server.reset()
    await pump(
      rt,
      () => isLive(rt)() && rt.snap().generation !== oldGen,
      "새 세대",
      { maxAdvanceMs: 2000 }
    )
    // 그 명령이 앞 세대 그대로 다시 전달됨(QoS 1 사본처럼 — 다른 연결로)
    const replay = await connect(server, await login(server, "demo-admin"))
    await command(replay, DEMO_LIGHT, {
      commandId: id,
      target: { power: "on" },
      generation: oldGen,
    })
    await waitFor(() => responses(replay, id).length > 0, "거절 응답")
    expect(responses(replay, id)[0]).toMatchObject({
      type: "rejected",
      reason: "GENERATION_MISMATCH",
    })
    await server.idle()
    expect(hasRecord(server, id)).toBe(false)
    // 화면은 다시 보내지 않았다 — 처음 발행 하나 + 위에서 일부러 넣은 하나
    expect(published(id).filter((p) => p.client !== replay.id)).toHaveLength(1)
    expect(rt.snap().commands.get(id)?.status).toBe("unknown")
  })

  test("R-16 서버가 다시 뜨는 사이에 명령을 냄 → 잠김이거나 세대 다름으로 거절 · 다시 보내지 않음", async () => {
    const { server } = await start()
    const oldGen = generationOf(server)
    const published = watchCommands(server)
    const rt = realtime(server)
    await goLive(rt)
    // ① 다시 뜨기 시작한 바로 그때(세대 알림이 화면에 닿기 전) — 앞 세대로 발행됨 → 서버가 거절
    const resetting = server.reset()
    const early = rt.client.sendCommand(DEMO_LIGHT, { power: "on" })
    expect(early.ok).toBe(true)
    const earlyId = early.ok ? early.commandId : ""
    await resetting
    await pump(rt, () => rt.snap().phase !== "live", "맞춤 시작")
    // ② 세대 알림을 받은 뒤 — 잠김(발행하지 않음)
    const late = rt.client.sendCommand(DEMO_LIGHT, { power: "on" })
    expect(late).toEqual({ ok: false, reason: "syncing" })
    await pump(
      rt,
      () => isLive(rt)() && rt.snap().generation !== oldGen,
      "새 세대",
      { maxAdvanceMs: 2000 }
    )
    await server.idle()
    expect(["failed", "unknown"]).toContain(
      rt.snap().commands.get(earlyId)?.status
    )
    expect(published(earlyId)).toHaveLength(1)
    expect(published(earlyId)[0]?.generation).toBe(oldGen)
    expect(hasRecord(server, earlyId)).toBe(false)
    expect(rt.snap().commands.size).toBe(1)
  })
})

describe("realtime × simulator — 끊김 감지", () => {
  test("R-17 화면이 청한 Keep Alive 10초와 브로커가 실제로 건 값 · 끊김 판정까지 걸린 시간", async () => {
    const { server } = await start()
    const proxy = await Proxy.start(server.port)
    const pings: number[] = []
    const rt = realtime(server, {
      wsUrl: proxy.wsUrl,
      onPing: (at) => pings.push(at),
    })
    await goLive(rt)
    // 실제로 걸린 값 — 화면: CONNACK에 Server Keep Alive가 없어 청한 10초 · 브로커: aedes가 건 판정 타이머
    expect(rt.snap().connection.keepalive).toEqual({
      requestedS: 10,
      appliedS: 10,
    })
    const connId = rt.snap().connection.connectionId ?? ""
    const serverSide = server.connections.client(connId) as unknown as {
      _keepaliveInterval: number
    }
    expect(serverSide._keepaliveInterval).toBe(15_001)
    const brokerTimerMs = serverSide._keepaliveInterval
    const appliedS = rt.snap().connection.keepalive?.appliedS

    // ① 화면: 소켓이 열린 채 PINGRESP가 없음 → PINGREQ 뒤 Keep Alive 한 번(10초)
    const brokerTimeout = new Promise<number>((resolve) =>
      server.broker.once("keepaliveTimeout", () => resolve(performance.now()))
    )
    proxy.frozen = true
    await rt.clock.advance(10_000)
    expect(pings).toHaveLength(1)
    expect(rt.snap().phase).toBe("live")
    await rt.clock.advance(9_999)
    expect(rt.snap().phase).toBe("live")
    await rt.clock.advance(1)
    expect(rt.snap().connection.lastClose).toEqual({ kind: "pingTimeout" })
    const clientJudgeMs = rt.clock.now() - (pings[0] ?? 0)
    expect(clientJudgeMs).toBe(10_000)

    // ② 브로커: 마지막으로 받은 때부터 Keep Alive × 1.5(실제 시간으로 잼)
    const brokerJudgeMs = (await brokerTimeout) - proxy.lastUp
    expect(brokerJudgeMs).toBeGreaterThanOrEqual(15_000)
    expect(brokerJudgeMs).toBeLessThan(16_000)

    // ③ 화면: 소켓이 닫히면 곧바로(실제 시간 · 화면 시계는 움직이지 않음)
    proxy.frozen = false
    await pump(rt, isLive(rt), "다시 맞춤", { maxAdvanceMs: 1000 })
    const before = rt.clock.now()
    const closedAt = performance.now()
    dropConnection(server, rt.snap().connection.connectionId ?? "")
    await waitFor(() => rt.snap().phase === "waiting", "소켓 닫힘 판정")
    const socketJudgeMs = performance.now() - closedAt
    expect(rt.clock.now()).toBe(before)
    expect(rt.snap().connection.lastClose).toEqual({
      kind: "socket",
      opened: true,
    })
    console.log(
      `R-17 잰 값 ${JSON.stringify({
        화면이청한KeepAliveS: 10,
        실제로걸린KeepAliveS: appliedS,
        브로커판정타이머Ms: brokerTimerMs,
        브로커판정까지Ms: Math.round(brokerJudgeMs),
        화면PINGRESP없음판정Ms: clientJudgeMs,
        화면소켓닫힘판정Ms: Math.round(socketJudgeMs * 10) / 10,
      })}`
    )
  }, 40_000)

  test("R-19 서버가 보낸 DISCONNECT(이유 코드)를 받음 → 곧바로 스스로 닫고 다시 붙기로", async () => {
    const { server } = await start()
    const rt = realtime(server)
    await goLive(rt)
    const connId = rt.snap().connection.connectionId ?? ""
    const at = rt.clock.now()
    const t0 = performance.now()
    expect(
      server.connections.disconnectWhere((s) => s.connectionId === connId, 0x98)
    ).toBe(1)
    await waitFor(() => rt.snap().phase === "waiting", "DISCONNECT 받음", 2000)
    const ms = performance.now() - t0
    expect(rt.snap().connection.lastClose).toEqual({
      kind: "serverDisconnect",
      reasonCode: 0x98,
    })
    expect(rt.clock.now()).toBe(at) // Keep Alive를 기다리지 않았다
    expect(ms).toBeLessThan(1000)
    expect(rt.snap().connection.nextRetryAt).toBe(at + 1000)
    await pump(rt, isLive(rt), "다시 붙음", { maxAdvanceMs: 1000 })
    expect(rt.snap().connection.connectionId).not.toBe(connId)
  })
})

describe("realtime × simulator — 인증 실패 · 로컬 시뮬레이션", () => {
  test("R-22 인증 실패(틀린 · 만료 · 앞 세대 토큰 · CONNACK 거절 · 401) → 로컬로 넘어가지 않음 · 오류 상태", async () => {
    const { server, clock } = await start()
    const oldGenToken = await login(server, "demo-admin")
    await server.reset()
    const expired = await login(server, "demo-admin")
    await clock.advance(15 * 60_000 + 1)
    const cases: [string, () => Promise<{ token: string }>, unknown?][] = [
      ["틀린 토큰", async () => ({ token: "not-a-token" })],
      ["만료 토큰", async () => ({ token: expired })],
      ["앞 세대 토큰", async () => ({ token: oldGenToken })],
    ]
    for (const [what, credentials] of cases) {
      const rt = realtime(server, {
        credentials,
        local: createLocalSimulator(),
      })
      rt.client.start()
      await pump(rt, () => rt.snap().phase === "error", what)
      expect(rt.snap().error, what).toEqual({ code: "auth", reasonCode: 0x86 })
      await rt.clock.advance(5 * 60_000)
      expect(rt.snap().mode, what).toEqual({ kind: "server" })
      expect(rt.snap().phase, what).toBe("error")
      expect(rt.sockets(), what).toBe(1)
    }
    // REST 401 — MQTT는 붙고 전체 상태가 401(Authorization이 맞지 않음)
    const rt = realtime(server, {
      local: createLocalSimulator(),
      fetch: (url, init) =>
        fetch(url, { ...init, headers: { authorization: "Bearer wrong" } }),
    })
    rt.client.start()
    await pump(rt, () => rt.snap().phase === "error", "401")
    expect(rt.snap().error).toEqual({ code: "auth", status: 401 })
    await rt.clock.advance(5 * 60_000)
    expect(rt.snap().mode).toEqual({ kind: "server" })
    expect(rt.snap().controlsLocked).toBe(true)
    expect(rt.client.sendCommand(DEMO_LIGHT, { power: "on" })).toEqual({
      ok: false,
      reason: "error",
    })
  })

  test("R-23 연결 장애로 로컬이 된 뒤 서버에 다시 붙음 → 로컬 상태를 모두 버리고 1단계부터 · 로컬 상태가 서버 상태를 덮지 않음", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const proxy = await Proxy.start(server.port)
    const rt = realtime(server, {
      wsUrl: proxy.wsUrl,
      local: createLocalSimulator(),
    })
    await goLive(rt)
    // 네트워크 장애 — 지금 연결을 끊고 새 연결을 받지 않음
    proxy.refuse = true
    proxy.cut()
    await pump(rt, () => rt.snap().mode.kind === "local", "로컬로", {
      maxAdvanceMs: 20_000,
    })
    expect(rt.snap().mode).toEqual({ kind: "local", reason: "network" })
    // 로컬에서 시연용 조명을 켬
    const local = rt.client.sendCommand(DEMO_LIGHT, { power: "on" })
    expect(local).toMatchObject({ ok: true, local: true })
    expect(powerOf(rt, DEMO_LIGHT)).toBe("on")
    // 그 사이 서버에서는 다른 화면이 라운지 조명을 끔 · 시연용 조명은 꺼진 그대로
    const other = await connect(server, await login(server, "demo-admin"))
    await command(other, LOUNGE_LIGHT, {
      commandId: "other-2",
      target: { power: "off" },
      generation: gen,
    })
    await waitFor(
      () => responses(other, "other-2").some((m) => m.type === "accepted"),
      "다른 화면 접수"
    )
    await server.idle()
    // 서버로 돌아옴
    proxy.refuse = false
    await pump(
      rt,
      () => isLive(rt)() && rt.snap().mode.kind === "server",
      "서버로 돌아옴",
      { maxAdvanceMs: 60_000 }
    )
    expect(rt.snap().generation).toBe(gen)
    expect(rt.snap().localCommands.size).toBe(0)
    expect(powerOf(rt, DEMO_LIGHT)).toBe("off")
    expect(powerOf(rt, LOUNGE_LIGHT)).toBe("off")
    // 로컬 명령은 서버에 가지 않았다
    expect(hasRecord(server, local.ok ? local.commandId : "")).toBe(false)
    // 돌아올 때 1단계부터 — 서버 모드 첫 스냅숏은 데이터가 비어 있고(로컬 상태 버림) 맞추는 중
    const back = rt.snaps.findIndex(
      (s, i) =>
        i > 0 &&
        s.mode.kind === "server" &&
        rt.snaps[i - 1]?.mode.kind === "local"
    )
    expect(rt.snaps[back]?.data).toBeUndefined()
    expect(rt.snaps[back]?.syncing).toBe(true)
  })
})

describe("실시간 예약 이벤트(계약 1.5.0)", () => {
  test("S-60 체크인 · 풀림 · 지금 끝내기마다 그 방 토픽에 예약 이벤트 — 체크인은 revision 그대로", async () => {
    const { server, clock } = await start()
    const at = (t: string) => Date.parse(`2026-12-17T${t}:00+09:00`)
    await clock.advance(at("09:21") - clock.now())
    // 토큰은 15분 — 연결은 시계를 감은 뒤에
    const conn = await connect(server, await login(server, "demo-admin"))
    expect(await sub(conn, "vso/reservation/room-a")).toBe(1)
    const events = (roomId: string, c = conn) =>
      c.messages
        .filter((m) => m.topic === `vso/reservation/${roomId}`)
        .map((m) => m.payload.reservation as Record<string, unknown>)
    // 체크인(회의실 A) — 같은 revision의 이벤트
    await api(server, "/api/reservations/rsv-seed-1/check-in", {
      token: await login(server, "demo-admin"),
      body: {},
    })
    await waitFor(() => events("room-a").length === 1, "체크인 이벤트")
    expect(events("room-a")[0]).toMatchObject({
      id: "rsv-seed-1",
      revision: 1,
    })
    // 지금 끝내기(회의실 A)
    await api(server, "/api/reservations/rsv-seed-1/finish", {
      token: await login(server, "demo-admin"),
      body: {},
    })
    await waitFor(() => events("room-a").length === 2, "지금 끝내기 이벤트")
    expect(events("room-a")[1]).toMatchObject({
      id: "rsv-seed-1",
      revision: 2,
    })
    // 풀림(회의실 C 11:10) — 토큰이 15분이라 그 전에 다시 붙는다
    await clock.advance(at("11:09") - clock.now())
    const conn2 = await connect(server, await login(server, "demo-admin"))
    expect(await sub(conn2, "vso/reservation/room-c")).toBe(1)
    await clock.advance(at("11:10") - clock.now())
    await waitFor(() => events("room-c", conn2).length === 1, "풀림 이벤트")
    expect(events("room-c", conn2)[0]).toMatchObject({
      id: "rsv-seed-3",
      revision: 2,
    })
  })
})
