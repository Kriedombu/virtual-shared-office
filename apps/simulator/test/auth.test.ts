// 판정 표 03 — 토큰과 권한(S-1부터 S-10까지)
import { describe, expect, test } from "vitest"
import WebSocket from "ws"
import mqttPacket from "mqtt-packet"
import {
  ALL_ABILITIES,
  api,
  command,
  connect,
  generationOf,
  login,
  pub,
  responses,
  start,
  sub,
  trialToken,
  tryConnect,
  waitFor,
  type Conn,
  hasRecord,
  keyFor,
  tamperSignature,
} from "./helpers.ts"
import { LIMITS } from "../src/connections.ts"
import { TokenSigner, type TokenClaims } from "../src/tokens.ts"

const ALLOW = 1 // 구독 허용 — 받은 QoS
const DENY = 135 // SUBACK · PUBACK 거절(Not authorized)

describe("토큰과 권한", () => {
  test("S-1 틀린 서명 시험 꼴 — 서명 끝 글자는 낮은 2비트가 쓰이지 않아 바꿔도 같은 바이트로 풀릴 수 있으니 가운데 글자를 바꾼다(tamperSignature)", () => {
    // 합성 값: 무작위 열쇠 서명기로 서명이 「…BA」로 끝나는 토큰을 찾는다(약 1/1,024 — 2만 번 안에 못 찾을 확률은 e^-19쯤)
    const signer = new TokenSigner()
    const claims = (n: number): TokenClaims => ({
      typ: "user",
      sub: "demo-admin",
      role: "admin",
      scope: {},
      gen: "g-synthetic",
      rev: 0,
      iat: n,
      exp: n + 1,
    })
    let token: string | undefined
    for (let n = 0; n < 20_000 && token === undefined; n++) {
      const t = signer.sign(claims(n))
      if (t.endsWith("BA")) token = t
    }
    expect(token).toBeDefined()
    const t = token!
    // 옛 꼴(끝 두 글자를 「BB」로) — 「B」는 그대로 · 끝 「A」→「B」는 쓰지 않는 2비트만 바뀜 → 같은 서명으로 받아들여짐
    const oldTamper = t.slice(0, -2) + (t.endsWith("A") ? "BB" : "AA")
    expect(oldTamper).not.toBe(t)
    expect(signer.verify(oldTamper)).toBeDefined()
    // 지금 꼴 — 가운데 글자를 바꿔 서명 바이트가 늘 달라짐 → 받지 않음
    const tampered = tamperSignature(t)
    expect(tampered).not.toBe(t)
    expect(signer.verify(t)).toBeDefined()
    expect(signer.verify(tampered)).toBeUndefined()
  })

  test("S-1 틀린 토큰 · 만료된 토큰 · 앞 세대의 토큰 · 토큰 없음 → CONNACK 134 · 연결 안 됨", async () => {
    const { server, clock } = await start()
    const good = await login(server, "demo-admin")
    expect((await tryConnect(server, good)).connected).toBe(true)

    // 틀린 토큰: 서명 한 글자 바꿈(가운데 — tamperSignature) · 꾸민 본문
    const tampered = tamperSignature(good)
    const forged =
      Buffer.from(JSON.stringify({ typ: "user", sub: "demo-admin" })).toString(
        "base64url"
      ) + ".AAAA"
    // 만료된 토큰: 15분이 지남 — 같은 세대 안에서 본다(서명 열쇠가 그대로여서 만료 확인만이 막음)
    const expiring = await login(server, "demo-user")
    await clock.advance(15 * 60 * 1000 + 1)
    const check = async (what: string, token: string | undefined) => {
      const r = await tryConnect(server, token)
      expect({ what, ...r }).toEqual({ what, connected: false, code: 134 })
    }
    await check("틀린 서명", tampered)
    await check("꾸민 본문", forged)
    await check("만료", expiring)
    await check("토큰 없음", undefined)
    // 앞 세대의 토큰: 처음 상태로 되돌린 뒤
    const beforeReset = await login(server, "demo-operator")
    await server.reset()
    await check("앞 세대", beforeReset)
    // 같은 세대의 새 토큰은 붙는다(대조)
    expect(
      (await tryConnect(server, await login(server, "demo-operator"))).connected
    ).toBe(true)
  })

  test("S-2 토픽 권한 표의 칸마다(역할 넷 × 토픽 × 발행/구독) — 표대로 허용/거절", async () => {
    const { server, clock } = await start()
    const gen = generationOf(server)
    const roles = ["admin", "operator", "user", "kiosk"] as const
    const tokens = {
      admin: await login(server, "demo-admin"),
      operator: await login(server, "demo-operator"), // 맡은 구역 z-east
      user: await login(server, "demo-user"), // 예약한 방 room-a(09:20-) · room-c — 지금 예약 중인 방 없음
      kiosk: await trialToken(server), // 체험 단말 — 맡은 방 room-b
    }
    const conns = {} as Record<(typeof roles)[number], Conn>
    for (const r of roles) conns[r] = await connect(server, tokens[r])

    // [토픽, 관리자, 운영자, 일반 사용자, 키오스크]
    const subTable: [string, boolean, boolean, boolean, boolean][] = [
      ["vso/gen", true, true, true, true],
      ["vso/state/f3/+", true, true, false, false],
      ["vso/state/f3/lounge-light-1", true, true, true, false], // 공용 기기
      ["vso/state/f3/room-a-light-1", true, true, true, false], // 일반 사용자가 예약한 방
      ["vso/state/f3/room-b-light-1", true, true, false, false],
      // 키오스크(문 앞)는 맡은 방 환경 센서 한 대만 봄(계약 1.8.0 · 판정 표 11 「사람이 정할 것」 1번 · D-045)
      ["vso/state/f3/room-b-env", true, true, false, true],
      ["vso/state/f3/room-a-env", true, true, true, false],
      ["vso/occupancy/room-a", true, true, true, false],
      ["vso/occupancy/room-b", true, true, true, true], // 키오스크가 맡은 방
      ["vso/reservation/room-a", true, true, true, false],
      ["vso/reservation/room-b", true, true, true, true],
      ["vso/cmd/lounge-light-1", false, false, false, false], // 명령 토픽 구독은 서버만
      ["vso/dev/report/lounge-light-1", false, false, false, false], // 기기 내부 토픽
      ["vso/dev/cmd/lounge-light-1", false, false, false, false],
    ]
    const gotSub: string[] = []
    const wantSub: string[] = []
    for (const [topic, ...expected] of subTable)
      for (const [i, r] of roles.entries()) {
        gotSub.push(`${r} ${topic} ${await sub(conns[r], topic)}`)
        wantSub.push(`${r} ${topic} ${expected[i] ? ALLOW : DENY}`)
      }
    for (const r of roles) {
      gotSub.push(
        `${r} own-resp ${await sub(conns[r], `vso/resp/${conns[r].id}/#`)}`
      )
      wantSub.push(`${r} own-resp ${ALLOW}`)
    }
    expect(gotSub).toEqual(wantSub)

    const pubTable: [string, boolean, boolean, boolean, boolean][] = [
      ["vso/cmd/lounge-light-1", true, true, false, false], // z-east
      ["vso/cmd/lounge-light-12", true, false, false, false], // z-west — 운영자 범위 밖
      ["vso/cmd/room-a-light-1", true, true, false, false], // 일반 사용자: 예약은 했지만 아직 예약 중이 아님
      ["vso/cmd/room-a-env", false, false, false, false], // 센서는 제어 대상이 아님
      ["vso/state/f3/lounge-light-1", false, false, false, false], // 상태 토픽 발행은 서버만
      ["vso/gen", false, false, false, false],
      ["vso/occupancy/room-b", false, false, false, false],
      ["vso/reservation/room-b", false, false, false, false],
      ["vso/dev/cmd/lounge-light-1", false, false, false, false],
    ]
    const gotPub: string[] = []
    const wantPub: string[] = []
    let n = 0
    for (const [topic, ...expected] of pubTable)
      for (const [i, r] of roles.entries()) {
        n += 1
        const code = await pub(conns[r], topic, {
          commandId: `m${n}`,
          target: { power: "on" },
          generation: gen,
        })
        gotPub.push(`${r} ${topic} ${code}`)
        wantPub.push(`${r} ${topic} ${expected[i] ? 0 : DENY}`)
      }
    for (const r of roles) {
      gotPub.push(
        `${r} own-resp ${await pub(conns[r], `vso/resp/${conns[r].id}/x`, {})}`
      )
      wantPub.push(`${r} own-resp ${DENY}`)
    }
    expect(gotPub).toEqual(wantPub)

    // 일반 사용자: 예약이 시작되면(09:20) 그 방의 기기를 제어할 수 있다
    await clock.advance(20 * 60 * 1000)
    const userNow = await connect(server, await login(server, "demo-user"))
    expect(
      await pub(userNow, "vso/cmd/room-a-light-1", {
        commandId: "late-user",
        target: { power: "on" },
        generation: gen,
      })
    ).toBe(0)
    expect(
      await pub(userNow, "vso/cmd/room-b-light-1", {
        commandId: "late-user-b",
        target: { power: "on" },
        generation: gen,
      })
    ).toBe(DENY)
  })

  test("S-3 범위 밖 기기의 상태 토픽 구독 → 거절 · 연결은 유지", async () => {
    const { server } = await start()
    const c = await connect(server, await login(server, "demo-user"))
    expect(await sub(c, "vso/state/f3/room-b-light-1")).toBe(DENY)
    expect(c.client.connected).toBe(true)
    expect(c.closed()).toBe(false)
    // 같은 연결로 범위 안의 구독은 그대로 된다
    expect(await sub(c, "vso/state/f3/lounge-light-1")).toBe(ALLOW)
  })

  test("S-4 범위를 넘는 와일드카드(# · vso/# · +/… · 남의 응답 토픽을 잡는 꼴) → 거절", async () => {
    const { server } = await start()
    const admin = await connect(server, await login(server, "demo-admin"))
    const user = await connect(server, await login(server, "demo-user"))
    const filters = (c: Conn, other: Conn) => [
      "#",
      "vso/#",
      "+/state/f3/lounge-light-1",
      "+/#",
      "vso/+/f3/lounge-light-1",
      "vso/state/+/lounge-light-1",
      "vso/state/#",
      "vso/occupancy/+",
      "vso/reservation/#",
      "vso/resp/+/#",
      "vso/resp/#",
      `vso/resp/${other.id}/#`,
      `vso/resp/${other.id}/+`,
      `vso/resp/${c.id}/+/#`.replace("/+/#", "/+"), // 자기 응답 토픽의 + 한 마디는 꼴 밖
      "vso/cmd/+",
      "vso/dev/#",
    ]
    for (const [c, other] of [
      [admin, user],
      [user, admin],
    ] as const) {
      const got = []
      for (const f of filters(c, other)) got.push(`${f} ${await sub(c, f)}`)
      expect(got).toEqual(filters(c, other).map((f) => `${f} ${DENY}`))
      expect(c.client.connected).toBe(true)
    }
    // 일반 사용자는 와일드카드가 없다 — 관리자에게 허용된 꼴도 거절
    expect(await sub(user, "vso/state/f3/+")).toBe(DENY)
    expect(await sub(admin, "vso/state/f3/+")).toBe(ALLOW)
  })

  test("S-5 같은 사용자의 다른 연결은 응답을 받지 못함(응답은 낸 연결에만 직접 전달)", async () => {
    const { server } = await start()
    const token = await login(server, "demo-admin")
    const a = await connect(server, token)
    const b = await connect(server, token)
    const gen = generationOf(server)
    expect(await sub(b, `vso/resp/${a.id}/#`)).toBe(DENY)
    expect(await sub(b, "vso/resp/+/#")).toBe(DENY)
    expect(
      await command(a, "lounge-light-1", {
        commandId: "s5",
        target: { power: "off" },
        generation: gen,
      })
    ).toBe(0)
    await waitFor(
      () => responses(a, "s5").some((m) => m.type === "response"),
      "A가 기기 응답을 받음"
    )
    // 전달 단계에서 한 번 더 막음: 서버가 B 연결에 A의 응답 토픽을 넣으려 해도 걸러진다(authorizeForward)
    const bClient = server.connections.client(b.id)!
    bClient.publish(
      {
        cmd: "publish",
        topic: `vso/resp/${a.id}/s5`,
        payload: Buffer.from("{}"),
        qos: 1,
        retain: false,
        dup: false,
      },
      () => {}
    )
    bClient.publish(
      {
        cmd: "publish",
        topic: `vso/resp/${b.id}/marker`,
        payload: Buffer.from("{}"),
        qos: 1,
        retain: false,
        dup: false,
      },
      () => {}
    )
    await waitFor(
      () => b.messages.some((m) => m.topic.endsWith("/marker")),
      "B가 표지 메시지를 받음"
    )
    expect(b.messages.map((m) => m.topic)).toEqual([`vso/resp/${b.id}/marker`])
    expect(responses(a, "s5").map((m) => m.type)).toEqual([
      "accepted",
      "response",
    ])
  })

  test("S-6 화면이 Client ID · 사용자 ID · 연결 ID를 꾸며 보냄 → 권한 판단에 안 쓰임 · 서버가 매긴 ID로만", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const admin = await connect(server, await login(server, "demo-admin"))
    // 일반 사용자가 관리자 연결의 ID를 Client ID로 보냄 → 서버가 비우고 새로 매김. 관리자 연결은 밀려나지 않음
    const user = await connect(server, await login(server, "demo-user"), {
      clientId: admin.id,
      properties: {
        userProperties: { userId: "demo-admin", connectionId: admin.id },
      },
    })
    expect(user.id).toMatch(/^aedes_/)
    expect(user.id).not.toBe(admin.id)
    expect(admin.client.connected).toBe(true)
    // 본문 · 사용자 속성에 관리자 ID를 실어도 일반 사용자 권한으로 판단된다
    expect(
      await pub(
        user,
        "vso/cmd/lounge-light-1",
        {
          commandId: "s6",
          target: { power: "off" },
          generation: gen,
          userId: "demo-admin",
          connectionId: admin.id,
        },
        {
          properties: {
            userProperties: { userId: "demo-admin", origin: admin.id },
          },
        }
      )
    ).toBe(DENY)
    // 꾸민 ID의 응답 토픽은 구독할 수 없다 · 서버가 매긴 자기 ID만
    expect(await sub(user, `vso/resp/${admin.id}/#`)).toBe(DENY)
    expect(await sub(user, `vso/resp/${user.id}/#`)).toBe(ALLOW)
    // 관리자가 꾸민 사용자 속성을 실어도 응답은 서버가 매긴 그 연결로만
    expect(
      await pub(
        admin,
        "vso/cmd/lounge-light-1",
        {
          commandId: "s6b",
          target: { power: "off" },
          generation: gen,
          connectionId: user.id,
        },
        {
          properties: { userProperties: { origin: user.id } },
        }
      )
    ).toBe(0)
    await waitFor(
      () => responses(admin, "s6b").length >= 2,
      "관리자가 응답을 받음"
    )
    expect(user.messages.filter((m) => m.topic.includes("s6b"))).toEqual([])
    expect(
      server.world().store.commandOrigin.get(keyFor("demo-admin", "s6b"))
    ).toBe(admin.id)
  })

  test("S-7 권한이 바뀐 직후 옛 연결의 발행 · 구독 → 그 연결이 곧바로 끊김 · 다시 붙으면 새 권한", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const adminToken = await login(server, "demo-admin")
    const opToken = await login(server, "demo-operator")
    const op = await connect(server, opToken)
    const bystander = await connect(server, await login(server, "demo-user"))
    expect(await sub(op, "vso/state/f3/+")).toBe(ALLOW)
    // 관리자가 운영자를 일반 사용자로 바꿈
    const changed = await api(server, "/api/admin/accounts/demo-operator", {
      method: "PATCH",
      token: adminToken,
      body: { role: "user" },
    })
    expect(changed.status).toBe(200)
    expect(changed.body.disconnected).toBe(1)
    await waitFor(() => op.closed(), "옛 연결이 끊김")
    expect(op.disconnectReason()).toBe(0x98)
    expect(server.connections.client(op.id)).toBeUndefined()
    // 옛 연결로는 발행 · 구독이 나가지 않는다
    await waitFor(() => !op.client.connected, "옛 연결이 닫힘")
    // 다른 사람의 연결은 그대로
    expect(bystander.client.connected).toBe(true)
    // 옛 토큰으로 다시 붙기 → 거절(권한 판이 바뀜)
    expect(await tryConnect(server, opToken)).toEqual({
      connected: false,
      code: 134,
    })
    // 다시 로그인해 새 토큰 → 새 권한(일반 사용자)
    const again = await connect(server, await login(server, "demo-operator"))
    expect(await sub(again, "vso/state/f3/+")).toBe(DENY)
    expect(
      await pub(again, "vso/cmd/lounge-light-1", {
        commandId: "s7",
        target: { power: "on" },
        generation: gen,
      })
    ).toBe(DENY)
    expect(await sub(again, "vso/state/f3/lounge-light-1")).toBe(ALLOW)
  })

  test("S-8 명령 토픽에 보관 표시를 붙여 발행 → 거절(PUBACK 135) · 저장 0건", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const admin = await connect(server, await login(server, "demo-admin"))
    expect(
      await pub(
        admin,
        "vso/cmd/lounge-light-1",
        { commandId: "s8", target: { power: "on" }, generation: gen },
        { retain: true }
      )
    ).toBe(DENY)
    const persistence = (
      server.broker as unknown as {
        persistence: {
          createRetainedStream: (p: string) => AsyncIterable<{ topic: string }>
        }
      }
    ).persistence
    const retained: string[] = []
    for await (const p of persistence.createRetainedStream("#"))
      retained.push(p.topic)
    // 보관은 세대 알림 토픽 하나뿐
    expect(retained).toEqual(["vso/gen"])
    expect(hasRecord(server, "s8")).toBe(false)
  })

  test("S-9 [추가] 토큰을 주소 쿼리에 실어 업그레이드 → 400", async () => {
    const { server } = await start()
    const token = await login(server, "demo-admin")
    const status = (path: string) =>
      new Promise<number>((resolve) => {
        const ws = new WebSocket(
          `${server.wsUrl.replace("/mqtt", "")}${path}`,
          "mqtt"
        )
        ws.on("open", () => {
          ws.terminate()
          resolve(101)
        })
        ws.on("unexpected-response", (_req, res) => {
          ws.terminate()
          resolve(res.statusCode ?? 0)
        })
        ws.on("error", () => resolve(-1))
      })
    expect(await status(`/mqtt?token=${token}`)).toBe(400)
    expect(await status("/mqtt?x=1")).toBe(400)
    expect(await status("/mqtt")).toBe(101)
  })

  describe("S-10 [추가] 한도(D-015)", () => {
    test("S-10 패킷 크기 16KB를 넘으면 DISCONNECT 149 · CONNACK에 한도를 알림", async () => {
      const { server } = await start()
      const token = await login(server, "demo-admin")
      const run = (payloadBytes: number) =>
        new Promise<{
          maximumPacketSize?: number
          disconnect?: number
          closed: boolean
        }>((resolve) => {
          const ws = new WebSocket(server.wsUrl, "mqtt")
          const parser = mqttPacket.parser({ protocolVersion: 5 })
          const out: {
            maximumPacketSize?: number
            disconnect?: number
            closed: boolean
          } = { closed: false }
          parser.on("packet", (p) => {
            if (p.cmd === "connack") {
              out.maximumPacketSize = p.properties?.maximumPacketSize
              ws.send(
                mqttPacket.generate(
                  {
                    cmd: "publish",
                    topic: "vso/cmd/lounge-light-1",
                    payload: Buffer.alloc(payloadBytes),
                    qos: 0,
                    retain: false,
                    dup: false,
                  },
                  { protocolVersion: 5 }
                )
              )
              if (payloadBytes < LIMITS.packetBytes) {
                ws.close()
              }
            }
            if (p.cmd === "disconnect") out.disconnect = p.reasonCode
          })
          ws.on("message", (d: Buffer) => parser.parse(d))
          ws.on("open", () =>
            ws.send(
              mqttPacket.generate(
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
            )
          )
          ws.on("close", () => {
            out.closed = true
            resolve(out)
          })
          ws.on("error", () => {})
        })
      const big = await run(LIMITS.packetBytes + 100)
      expect(big).toEqual({
        maximumPacketSize: 16 * 1024,
        disconnect: 149,
        closed: true,
      })
      const small = await run(1000)
      expect(small.disconnect).toBeUndefined()
    })

    test("S-10 연결마다 초당 발행 20을 넘으면 DISCONNECT 150", async () => {
      // 빈도 한도의 시계를 손으로 움직인다 — 기계가 느려도 1초 창의 경계가 흔들리지 않게
      let rate = 0
      const { server } = await start({ rateNow: () => rate })
      const gen = generationOf(server)
      const token = await login(server, "demo-admin")
      const send = (c: Conn, id: string) =>
        pub(c, "vso/cmd/lounge-light-1", {
          commandId: id,
          target: { power: "off" },
          generation: gen,
        })
      // ① 같은 창(0-999ms)에서 20건은 받고 21번째에 끊음
      const a = await connect(server, token)
      for (let i = 0; i < LIMITS.publishPerSecond; i += 1)
        expect(await send(a, `a${i}`)).toBe(0)
      rate = 999
      void send(a, "a-over")
      await waitFor(() => a.closed(), "빈도 한도로 끊김")
      expect(a.disconnectReason()).toBe(150)
      await waitFor(
        () => server.connections.client(a.id) === undefined,
        "서버 쪽 연결도 닫힘"
      )
      // ② 창이 1000ms에서 새로 열림 — 다음 창의 20건도 받고 그 창의 21번째에 끊음
      const b = await connect(server, token)
      for (let i = 0; i < LIMITS.publishPerSecond; i += 1)
        expect(await send(b, `b${i}`)).toBe(0)
      rate += 1000
      for (let i = 0; i < LIMITS.publishPerSecond; i += 1)
        expect(await send(b, `c${i}`)).toBe(0)
      expect(b.closed()).toBe(false)
      void send(b, "b-over")
      await waitFor(() => b.closed(), "다음 창에서도 빈도 한도로 끊김")
      expect(b.disconnectReason()).toBe(150)
      const records = server.world().store.intake.records
      expect([
        hasRecord(server, "a-over"),
        hasRecord(server, "b-over"),
      ]).toEqual([false, false])
      expect(records.size).toBe(LIMITS.publishPerSecond * 3)
    })

    test("S-10 한 사용자 연결 5 · 한 주소 연결 20을 넘으면 CONNACK 136", async () => {
      const { server } = await start()
      const adminToken = await login(server, "demo-admin")
      const admins: Conn[] = []
      for (let i = 0; i < LIMITS.perUser; i += 1)
        admins.push(await connect(server, adminToken))
      expect(await tryConnect(server, adminToken)).toEqual({
        connected: false,
        code: 136,
      })
      // 주소 하나에서 20개: 관리자 5 · 운영자 5 · 일반 사용자 5 · 체험 단말 5
      for (const t of [
        await login(server, "demo-operator"),
        await login(server, "demo-user"),
        await trialToken(server),
      ])
        for (let i = 0; i < LIMITS.perUser; i += 1) await connect(server, t)
      expect(server.connections.sessions.size).toBe(LIMITS.perAddress)
      // 21번째 — 사용자 한도에 걸리지 않는 새 단말로도 주소 한도에 걸림
      const created = await api(server, "/api/admin/terminals", {
        token: adminToken,
        body: { name: "시험 단말", roomId: "room-c", abilities: ALL_ABILITIES },
      })
      const reg = await api(server, "/api/terminal/register", {
        body: { code: created.body.registrationCode },
      })
      const termToken = reg.body.token as string
      expect(await tryConnect(server, termToken)).toEqual({
        connected: false,
        code: 136,
      })
      // 하나가 나가면 다시 붙는다(한도는 지금 연결 수로 셈)
      admins[0]!.client.end(true)
      await waitFor(
        () => server.connections.sessions.size === LIMITS.perAddress - 1,
        "연결 하나가 풀림"
      )
      expect((await tryConnect(server, termToken)).connected).toBe(true)
    })
  })
})
