// 판정 표 03 — 함께 쓰는 상태 · 다시 뜸(S-39부터 S-43까지)
import { describe, expect, test } from "vitest"
import WebSocket from "ws"
import mqttPacket from "mqtt-packet"
import { seoulInstant } from "@vso/core"
import {
  ALL_ABILITIES,
  api,
  command,
  connect,
  generationOf,
  login,
  responses,
  start,
  sub,
  trialToken,
  tryConnect,
  waitFor,
} from "./helpers.ts"
import {
  DEVICES,
  initialValues,
  RESERVATIONS,
  SEED_VERSION,
  TERMINALS,
} from "../src/seed.ts"

const at = (time: string) => seoulInstant("2026-12-17", time)

describe("함께 쓰는 상태 · 다시 뜸", () => {
  test("S-39 한 사람이 장애 주입을 켬 · 다른 사람이 시연용이 아닌 기기에 명령 → 장애가 걸리지 않음", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const visitor = await login(server, "demo-user")
    // 방문자 A: 시연용 기기에 「8초 늦춤」 · 시드 무작위(모든 기기를 넘겨도 시연용에만 걸림)
    expect(
      (
        await api(server, "/api/faults", {
          token: visitor,
          body: { deviceId: "room-a-light-1", scenario: "very-slow-response" },
        })
      ).status
    ).toBe(200)
    expect(
      (
        await api(server, "/api/faults", {
          token: visitor,
          body: { random: { seed: 7, count: 20 } },
        })
      ).body
    ).toEqual({ seed: 7, seeded: true, count: 20 })
    // 시연용이 아닌 기기에는 켤 수 없다
    const refused = await api(server, "/api/faults", {
      token: visitor,
      body: { deviceId: "lounge-light-1", scenario: "very-slow-response" },
    })
    expect(refused).toMatchObject({ status: 409, body: { code: "NOT_DEMO" } })
    const faults = await api(server, "/api/faults", { token: visitor })
    const active = (
      faults.body.active as { deviceId: string; fault: unknown }[]
    )
      .filter((a) => a.fault !== null)
      .map((a) => a.deviceId)
    expect(
      active.every((id) =>
        [
          "room-a-light-1",
          "room-a-hvac",
          "room-a-outlet-1",
          "room-a-occ",
        ].includes(id)
      )
    ).toBe(true)
    // 방문자 B: 시연용이 아닌 기기에 명령 → 시계를 감지 않아도 곧바로 응답(늦춤 없음)
    const b = await connect(server, await login(server, "demo-admin"))
    for (const [i, id] of [
      "lounge-light-1",
      "lounge-hvac-1",
      "lounge-outlet-1",
      "room-b-light-1",
    ].entries())
      await command(b, id, {
        commandId: `s39-${i}`,
        target: { power: "off" },
        generation: gen,
      })
    await waitFor(
      () =>
        b.messages.filter((m) => m.payload.type === "response").length === 4,
      "응답 넷"
    )
    expect(
      b.messages
        .filter((m) => m.payload.type === "response")
        .every((m) => m.payload.ok === true)
    ).toBe(true)
    const store = server.world().store
    expect(
      store.faultLog.filter((e) => !e.deviceId.startsWith("room-a-"))
    ).toEqual([])
    expect(
      store.faultLog.every(
        (e) => DEVICES.find((d) => d.id === e.deviceId)?.demo
      )
    ).toBe(true)
  })

  test("S-40 시드로 되돌림(단추) → 새 세대 · 붙어 있던 연결이 세대 알림을 받음", async () => {
    const { server } = await start()
    const oldGen = generationOf(server)
    const adminToken = await login(server, "demo-admin")
    const watcher = await connect(server, await login(server, "demo-user"))
    expect(await sub(watcher, "vso/gen")).toBe(1)
    await waitFor(
      () => watcher.messages.some((m) => m.topic === "vso/gen"),
      "보관된 세대 알림"
    )
    expect(watcher.messages[0]?.payload).toMatchObject({
      type: "generation",
      generation: oldGen,
      seedVersion: SEED_VERSION,
    })
    const reset = await api(server, "/api/admin/reset", {
      token: adminToken,
      body: {},
    })
    expect(reset.status).toBe(200)
    const newGen = generationOf(server)
    expect(newGen).not.toBe(oldGen)
    expect(reset.body.generation).toBe(newGen)
    await waitFor(() => watcher.closed(), "세대 알림 뒤 끊김")
    expect(watcher.messages.map((m) => m.payload.generation)).toEqual([
      oldGen,
      newGen,
    ])
    expect(watcher.disconnectReason()).toBe(0x8b)
    // 관리자가 아닌 역할은 되돌리지 못한다
    const user = await login(server, "demo-user")
    expect(
      (await api(server, "/api/admin/reset", { token: user, body: {} })).status
    ).toBe(403)
  })

  test("S-40 매일 04:00(Asia/Seoul)에도 같은 길 → 새 세대", async () => {
    const { server, clock } = await start({ at: at("03:59:30") })
    const oldGen = generationOf(server)
    const watcher = await connect(server, await login(server, "demo-user"))
    await sub(watcher, "vso/gen")
    await clock.advance(at("03:59:59") - clock.now())
    expect(generationOf(server)).toBe(oldGen)
    await clock.advance(at("04:00:01") - clock.now())
    const newGen = generationOf(server)
    expect(newGen).not.toBe(oldGen)
    expect(server.world().store.startedAt).toBe(at("04:00"))
    await waitFor(() => watcher.closed(), "끊김")
    expect(watcher.messages.map((m) => m.payload.generation)).toEqual([
      oldGen,
      newGen,
    ])
  })

  test("S-64 매일 04:00(Asia/Seoul) · 다시 뜸에서 이상 기록을 비움(새 세대)", async () => {
    const { server, clock } = await start({ at: at("03:59:00") })
    server.world().sim.setValues("room-a-env", { pm25: 82 })
    await server.idle()
    const token = await login(server, "demo-admin")
    const before = await api(server, "/api/anomalies", { token })
    expect((before.body.anomalies as unknown[]).length).toBe(1)
    await clock.advance(at("04:00:01") - clock.now())
    expect(server.world().store.startedAt).toBe(at("04:00"))
    const after = await api(server, "/api/anomalies", {
      token: await login(server, "demo-admin"),
    })
    expect(after.body).toEqual({
      generation: generationOf(server),
      anomalies: [],
    })
    // 다시 뜸 — 새 서버는 빈 기록(뜬 때 시드 값은 기준 안)
    const { server: again } = await start()
    expect(again.world().anomalies.list()).toEqual([])
  })

  test("S-41 다시 뜬 뒤 저장소 → 플랜 3장 3번 표 + 0-나 5-4의 [추가] 줄 그대로", async () => {
    const { server, clock } = await start()
    const oldGen = generationOf(server)
    const admin = await login(server, "demo-admin")
    const user = await login(server, "demo-user")
    const conn = await connect(server, admin)
    // 앞 세대에서 바꿔 둔다: 명령 · 권한 · 예약 · 단말 · 장애 주입 · 자동화 · 사람 수
    await command(conn, "lounge-light-1", {
      commandId: "old-cmd",
      target: { power: "off" },
      generation: oldGen,
    })
    await waitFor(
      () => responses(conn, "old-cmd").some((m) => m.type === "response"),
      "앞 세대 명령"
    )
    await api(server, "/api/admin/accounts/demo-operator", {
      method: "PATCH",
      token: admin,
      body: { role: "user" },
    })
    await api(server, "/api/reservations", {
      token: user,
      body: {
        roomId: "room-d",
        startAt: "2026-12-17T09:45:00+09:00",
        endAt: "2026-12-17T10:00:00+09:00",
      },
    })
    await api(server, "/api/reservations/rsv-seed-3/cancel", {
      token: admin,
      body: {},
    })
    const created = await api(server, "/api/admin/terminals", {
      token: admin,
      body: { name: "새 단말", roomId: "room-c", abilities: ALL_ABILITIES },
    })
    const reg = await api(server, "/api/terminal/register", {
      body: { code: created.body.registrationCode },
    })
    const oldTerminalToken = reg.body.token as string
    const oldRefresh = reg.body.refreshCredential as string
    await api(server, "/api/faults", {
      token: admin,
      body: { deviceId: "room-a-occ", scenario: "long-sensor-silence" },
    })
    server.setPeople("room-c", 4)
    await clock.advance(at("09:21") - clock.now()) // 회의실 A 시작 자동화가 돎
    expect(server.world().store.automationLog.length).toBeGreaterThan(0)
    await clock.advance(at("09:25") - clock.now())
    const oldUser = await login(server, "demo-user")
    // 되돌리기 바로 앞에 붙은 연결(토큰이 아직 살아 있음 — 만료로 끊긴 것과 가르려고)
    const live = await connect(server, oldUser)

    await server.reset()
    const w = server.world()
    const s = w.store
    // 서버 세대 — 새 값
    expect(s.generation).not.toBe(oldGen)
    expect(s.startedAt).toBe(at("09:25"))
    expect(s.seedVersion).toBe(SEED_VERSION) // [추가] 시드의 판 — 같음
    // 기기 상태 · 보고 순번 · 상태 버전 — 시드 처음 상태 · 처음부터
    DEVICES.forEach((d, i) => {
      expect({ id: d.id, ...s.deviceStates.get(d.id) }).toMatchObject({
        id: d.id,
        values: initialValues(d, i),
        reportSeq: 1,
        appliedSeq: 0,
        stateVersion: 1,
        generation: s.generation,
      })
    })
    // 명령 기록 · 명령 순번 · 서버와 기기 쪽 중복 기록 · 기기별 명령 줄 — 사라짐
    expect([
      s.intake.records.size,
      s.intake.seqByDevice.size,
      [...s.intake.queues.values()].flat().length,
      s.commands.size,
      s.commandOrigin.size,
    ]).toEqual([0, 0, 0, 0, 0])
    expect(DEVICES.every((d) => w.sim.sim(d.id)?.processed.size === 0)).toBe(
      true
    )
    // 데모 계정과 역할 · 관리자 웹에서 바꾼 권한 — 시드로
    expect(s.accounts.get("demo-operator")).toMatchObject({
      role: "operator",
      zoneIds: ["z-east"],
      rev: 1,
    })
    // 예약 — 시드만 · 시각은 뜬 때(올림 없음) 기준으로 다시 계산
    const base = at("09:25")
    expect(
      [...s.reservations.values()].map((r) => [
        r.id,
        r.startAt,
        r.endAt,
        r.revision,
        r.cancelled,
      ])
    ).toEqual(
      RESERVATIONS.map((r) => [
        r.id,
        base + r.startMin * 60_000,
        base + r.endMin * 60_000,
        1,
        false,
      ])
    )
    // 예약 자동화의 대기 중인 작업과 실행 기록 — 사라짐(앞 세대에 건 09:40 작업이 돌지 않음)
    expect(s.automationLog).toEqual([])
    await clock.advance(at("09:45") - clock.now())
    expect(
      server.world().store.automationLog.filter((e) => e.roomId === "room-d")
    ).toEqual([])
    expect(server.world().automation.staleJobs).toBe(0)
    // 단말 등록 · 단말 토큰 — 시드 단말만 · 앞 세대의 단말 토큰과 갱신 자격은 무효
    expect(
      [...s.terminals.values()].map((t) => [t.terminalId, t.revoked, t.rev])
    ).toEqual(TERMINALS.map((t) => [t.terminalId, false, 1]))
    expect([s.codes.size, s.refresh.size]).toEqual([0, 0])
    expect(await tryConnect(server, oldTerminalToken)).toEqual({
      connected: false,
      code: 134,
    })
    expect(
      await api(server, "/api/terminal/refresh", {
        body: { refreshCredential: oldRefresh },
      })
    ).toMatchObject({
      status: 401,
      body: {
        code: "TERMINAL_NOT_REGISTERED",
      },
    })
    expect((await tryConnect(server, await trialToken(server))).connected).toBe(
      true
    )
    // 사용자 토큰 — 앞 세대에 낸 것은 무효
    expect((await api(server, "/api/state", { token: oldUser })).status).toBe(
      401
    )
    expect(await tryConnect(server, oldUser)).toEqual({
      connected: false,
      code: 134,
    })
    // 켜 둔 장애 주입 — 꺼짐 · [추가] 진행 위치와 난수 상태도
    expect(DEVICES.map((d) => w.sim.faultState(d.id)).filter(Boolean)).toEqual(
      []
    )
    expect(s.faultLog).toEqual([])
    // [추가] 사람 수 손잡이도 처음으로
    expect(w.people.size).toBe(0)
    // 세대 알림의 보관 메시지 — 새 세대
    const late = await connect(server, await login(server, "demo-user"))
    await sub(late, "vso/gen")
    await waitFor(() => late.messages.length > 0, "보관 세대 알림")
    expect(late.messages[0]?.payload.generation).toBe(
      server.world().store.generation
    )
    // [추가] 연결 ID 목록 · 연결마다 걸린 권한 — 앞 세대 연결은 모두 끊김 · 빈도 · 연결 수 셈도 처음부터
    expect(live.closed()).toBe(true)
    expect(live.disconnectReason()).toBe(0x8b)
    expect(
      [...server.connections.sessions.values()].map((x) => x.connectionId)
    ).not.toContain(live.id)
  })

  test("S-59 다시 뜬 뒤 — 시드 예약은 체크인 없음 · 뜬 때보다 앞선 풀릴 시각은 돌지 않음 · 앞 세대의 체크인 · 풀림 · 실행 기록을 옮기지 않음", async () => {
    const { server, clock } = await start()
    // 회의실 B 시드(08:30-09:30)는 뜬 때 이미 진행 중 — 풀릴 시각 08:40이 뜬 때보다 앞
    await clock.advance(seoulInstant("2026-12-17", "09:29") - clock.now())
    const store = server.world().store
    const seed2 = store.reservations.get("rsv-seed-2")!
    expect(seed2).toMatchObject({ released: false, checkIn: null, revision: 1 })
    expect(
      store.automationLog.filter((e) => e.reservationId === "rsv-seed-2")
    ).toEqual([])
    const admin = await login(server, "demo-admin")
    const list = await api(server, "/api/reservations", { token: admin })
    expect(
      (list.body.reservations as { id: string; status: string }[]).find(
        (r) => r.id === "rsv-seed-2"
      )
    ).toMatchObject({ status: "inUse", checkIn: null })
    // 이 세대 — 회의실 A 체크인 · 회의실 C는 풀림(11:10)
    await api(server, "/api/reservations/rsv-seed-1/check-in", {
      token: admin,
      body: {},
    })
    await clock.advance(seoulInstant("2026-12-17", "11:11") - clock.now())
    expect(server.world().store.reservations.get("rsv-seed-3")?.released).toBe(
      true
    )
    // 처음 상태로(다시 뜸과 같은 길) — 시드 예약이 새로 · 체크인 · 풀림 · 실행 기록 없음
    await server.reset()
    const fresh = server.world().store
    for (const r of fresh.reservations.values())
      expect(r, r.id).toMatchObject({ released: false, checkIn: null })
    expect(fresh.automationLog.filter((e) => e.kind === "release")).toEqual([])
    expect(fresh.automationLog).toEqual([])
  })

  test("S-42 전체 상태 응답 → Cache-Control: no-store · 세대와 기기별 상태 버전이 함께 옴", async () => {
    const { server } = await start()
    const r = await api(server, "/api/state", {
      token: await login(server, "demo-admin"),
    })
    expect(r.status).toBe(200)
    expect(r.headers.get("cache-control")).toBe("no-store")
    expect(r.body.generation).toBe(generationOf(server))
    const devices = r.body.devices as {
      id: string
      state: { stateVersion: number } | null
    }[]
    expect(devices.length).toBe(DEVICES.length)
    expect(
      devices.every((d) => typeof d.state?.stateVersion === "number")
    ).toBe(true)
    // 같은 권한 규칙 — 일반 사용자는 공용 기기와 예약한 방만 · 키오스크는 기기 없이 맡은 방만
    const u = await api(server, "/api/state", {
      token: await login(server, "demo-user"),
    })
    const userIds = (u.body.devices as { id: string }[]).map((d) => d.id)
    expect(
      userIds.every(
        (id) =>
          id.startsWith("lounge-") ||
          id.startsWith("room-a-") ||
          id.startsWith("room-c-")
      )
    ).toBe(true)
    const k = await api(server, "/api/state", {
      token: await trialToken(server),
    })
    expect(k.headers.get("cache-control")).toBe("no-store")
    // 키오스크(체험 문 앞 — 회의실 B): 맡은 방과 그 방 환경 센서 한 대만(계약 1.8.0 · 판정 표 11 「사람이 정할 것」 1번 · D-045)
    expect([
      (k.body.devices as { id: string }[]).map((x) => x.id),
      (k.body.rooms as { id: string }[]).map((x) => x.id),
    ]).toEqual([["room-b-env"], ["room-b"]])
  })

  describe("S-66 [추가] 패킷 하나 = WebSocket 프레임 하나(검증기록 13 §11-11)", () => {
    /** 원시 WebSocket으로 붙어 상태 토픽을 구독하고, 1초 보고 몇 번 동안 받은 프레임 수와 MQTT 패킷 수 */
    const framesPerPacket = async (writeTogether: boolean) => {
      const { server, clock } = await start({
        periodicReports: true,
        writeTogether,
      })
      const token = await login(server, "demo-admin")
      const ws = new WebSocket(server.wsUrl, "mqtt")
      const parser = mqttPacket.parser({ protocolVersion: 5 })
      const seen = { frames: 0, packets: 0, publishes: 0 }
      let counting = false
      const subscribed = new Promise<void>((resolve, reject) => {
        parser.on("packet", (p) => {
          if (counting) seen.packets += 1
          if (counting && p.cmd === "publish") seen.publishes += 1
          if (p.cmd === "connack") {
            if (p.reasonCode !== 0) reject(new Error(`CONNACK ${p.reasonCode}`))
            else
              ws.send(
                mqttPacket.generate(
                  {
                    cmd: "subscribe",
                    messageId: 1,
                    subscriptions: [{ topic: "vso/state/f3/+", qos: 0 }],
                  },
                  { protocolVersion: 5 }
                )
              )
          }
          if (p.cmd === "suback") resolve()
        })
      })
      ws.on("message", (d: Buffer) => {
        if (counting) seen.frames += 1
        parser.parse(d)
      })
      ws.on("error", () => {})
      ws.on("open", () =>
        ws.send(
          mqttPacket.generate(
            {
              cmd: "connect",
              protocolId: "MQTT",
              protocolVersion: 5,
              clientId: "",
              clean: true,
              keepalive: 60,
              username: "demo",
              password: Buffer.from(token),
            },
            { protocolVersion: 5 }
          )
        )
      )
      await subscribed
      counting = true
      await clock.advance(3_000)
      await waitFor(() => seen.publishes >= 60, "S-66 상태 보고 60개")
      counting = false
      ws.terminate()
      return seen
    }

    test("S-66 상태 보고 — 받은 프레임 수가 MQTT 패킷 수와 같음", async () => {
      const seen = await framesPerPacket(true)
      expect(seen.publishes).toBeGreaterThanOrEqual(60)
      expect(seen.frames).toBe(seen.packets)
    })

    test("S-66 묶기를 빼면(위반 주입) 패킷 하나가 프레임 여럿", async () => {
      const seen = await framesPerPacket(false)
      expect(seen.publishes).toBeGreaterThanOrEqual(60)
      expect(seen.frames).toBeGreaterThan(seen.packets * 2)
    })
  })

  describe("S-43 [추가] Node 26 스트림 감싸기(aedes #1181)", () => {
    /** 브라우저 꼴: CONNECT를 여러 WebSocket 메시지로 쪼개 한 번에 보낸다 — CONNACK이 오는지 */
    const splitConnect = (wsUrl: string, token: string, budgetMs: number) =>
      new Promise<boolean>((resolve) => {
        const ws = new WebSocket(wsUrl, "mqtt")
        const parser = mqttPacket.parser({ protocolVersion: 5 })
        const done = (ok: boolean) => {
          clearTimeout(timer)
          ws.terminate()
          resolve(ok)
        }
        // 실제 시간 한도 — 붙지 않는 쪽을 끝내려고만 둔다(붙음 판정은 CONNACK 사건으로).
        // 붙어야 하는 쪽은 넉넉히(부하에서 늦어도 거짓 빨강이 나지 않게), 붙지 않아야 하는 쪽만 짧게
        const timer = setTimeout(() => done(false), budgetMs)
        parser.on("packet", (p) => {
          if (p.cmd === "connack") done(p.reasonCode === 0)
        })
        ws.on("message", (d: Buffer) => parser.parse(d))
        ws.on("open", () => {
          const buf = mqttPacket.generate(
            {
              cmd: "connect",
              protocolId: "MQTT",
              protocolVersion: 5,
              clientId: "",
              clean: true,
              keepalive: 10,
              username: "demo",
              password: Buffer.from(token),
            },
            { protocolVersion: 5 }
          )
          for (const cut of [
            [0, 2],
            [2, 9],
            [9, 14],
            [14, buf.length],
          ] as const)
            ws.send(buf.subarray(cut[0], cut[1]))
        })
        ws.on("error", () => {})
      })

    test("S-43 감싸기를 빼면(위반 주입) 쪼개진 CONNECT · mqtt.js가 붙지 않음", async () => {
      const { server } = await start({ streamFix: false })
      const token = await login(server, "demo-admin")
      expect(await splitConnect(server.wsUrl, token, 1500)).toBe(false)
      await expect(
        connect(server, token, { connectTimeout: 1500 })
      ).rejects.toThrow()
    })

    test("S-43 감싸기가 있으면 쪼개진 CONNECT · mqtt.js가 붙음", async () => {
      const { server } = await start()
      const token = await login(server, "demo-admin")
      expect(await splitConnect(server.wsUrl, token, 10_000)).toBe(true)
      expect((await connect(server, token)).id).toMatch(/^aedes_/)
    })
  })
})
