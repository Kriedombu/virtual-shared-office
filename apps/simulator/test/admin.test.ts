// 판정 표 10(apps/admin) — 서버 · 통합 몫(층 「통합+」 · 「아래 층」). 화면 줄(E2E)은 apps/admin/e2e에서 한다
// 「사람이 정할 것」(D-029 — 모두 권고대로): 1번 서버 상태 `GET /api/admin/status` · `Terminal.lastRefreshedAt` · 2번 단말의 할 수 있는 일 `abilities` ·
// 3번 폐기 → 끊김(폐기 응답이 나가기 전에 그 단말 연결이 서버 연결 목록에서 사라짐 — 시간 값 없이 차례로) · 10번 REST 권한 행렬(AD-55)의 자리 = 이 파일
// 이미 있는 아래 층: AD-45 test/terminal.test.ts 「[추가] 등록 코드는 한 번만 · 10분 …」 · AD-58 · AD-59 test/auth.test.ts S-1 ·
// AD-60 test/terminal.test.ts 「[추가] 붙어 있는 동안 토큰이 만료되면 서버가 끊음(DISCONNECT 135)」 · AD-61의 한 연결 꼴 S-7
import { ServerResponse } from "node:http"
import { describe, expect, test } from "vitest"
import { toSeoulIso } from "@vso/core"
import type { Session } from "../src/connections.ts"
import type { SimulatorServer } from "../src/server.ts"
import {
  ALL_ABILITIES,
  acceptances,
  api,
  connect,
  generationOf,
  hasRecord,
  login,
  pub,
  start,
  sub,
  T0,
  tamperSignature,
  trialToken,
  tryConnect,
  waitFor,
  type Conn,
} from "./helpers.ts"

const ALLOW = 1 // 구독 허용 — 받은 QoS
const DENY = 135 // SUBACK · PUBACK 거절(Not authorized)
const MIN = 60_000

type Op = {
  readonly name: string
  readonly method: string
  readonly path: string
  readonly body?: unknown
  /** 관리자의 성공 상태 코드 */
  readonly ok: number
}

/** 관리자 연산 일곱 + 서버 상태(계약 1.7.0) — 처음 상태로는 맨 끝(관리자 줄에서 세대가 바뀜) */
const ADMIN_OPS: readonly Op[] = [
  { name: "adminGetStatus", method: "GET", path: "/api/admin/status", ok: 200 },
  {
    name: "adminListAccounts",
    method: "GET",
    path: "/api/admin/accounts",
    ok: 200,
  },
  {
    name: "adminUpdateAccount",
    method: "PATCH",
    path: "/api/admin/accounts/demo-operator",
    body: { zoneIds: ["z-west"] },
    ok: 200,
  },
  {
    name: "adminListTerminals",
    method: "GET",
    path: "/api/admin/terminals",
    ok: 200,
  },
  {
    name: "adminCreateTerminal",
    method: "POST",
    path: "/api/admin/terminals",
    body: { roomId: "room-c", abilities: ALL_ABILITIES },
    ok: 201,
  },
  {
    name: "adminRevokeTerminal",
    method: "POST",
    path: "/api/admin/terminals/kiosk-room-a/revoke",
    body: {},
    ok: 200,
  },
  {
    name: "adminReissueTerminal",
    method: "POST",
    path: "/api/admin/terminals/kiosk-room-a/reissue",
    body: {},
    ok: 200,
  },
  {
    name: "adminReset",
    method: "POST",
    path: "/api/admin/reset",
    body: {},
    ok: 200,
  },
]

const call = (server: SimulatorServer, op: Op, token: string | undefined) =>
  api(server, op.path, {
    method: op.method,
    ...(token === undefined ? {} : { token }),
    ...(op.body === undefined ? {} : { body: op.body }),
  })

/** 서버가 가진 권한 · 단말 · 자격 · 세대 — 거절된 요청 앞뒤로 견준다(「거절해도 상태가 바뀌지 않음」) */
function snapshot(server: SimulatorServer): string {
  const s = server.world().store
  return JSON.stringify({
    generation: s.generation,
    accounts: [...s.accounts.values()].map((a) => [
      a.userId,
      a.role,
      a.zoneIds,
      a.rev,
    ]),
    terminals: [...s.terminals.values()].map((t) => [
      t.terminalId,
      t.revoked,
      t.rev,
      t.abilities,
    ]),
    codes: s.codes.size,
    refresh: s.refresh.size,
    idempotency: s.idempotency.entries.size,
    reservations: [...s.reservations.values()].map((r) => [r.id, r.revision]),
  })
}

const sessionsOf = (server: SimulatorServer, key: string): Session[] =>
  [...server.connections.sessions.values()].filter((s) => s.key === key)

type Status = {
  generation: string
  startedAt: string
  connections: number
  accounts: {
    userId: string
    connections: number
    open: { connectionId: string; connectedAt: string }[]
  }[]
  terminals: {
    terminalId: string
    connections: number
    open: { connectionId: string; connectedAt: string }[]
  }[]
}

async function status(server: SimulatorServer, token: string) {
  const r = await api(server, "/api/admin/status", { token })
  expect(r.status).toBe(200)
  return r.body as unknown as Status
}

describe("권한 시험 셋 — REST(판정 표 10 AD-55 · 사람이 정할 것 10번)", () => {
  test("AD-55 관리자 연산 일곱 + 서버 상태 × 주체 일곱(관리자 · 운영자 · 일반 사용자 · 키오스크 · 토큰 없음 · 틀린 토큰 · 앞 세대 토큰) — 관리자만 2xx · 다른 주체 403 · 토큰 없음 · 틀림 · 앞 세대 401 · 거절해도 상태 그대로", async () => {
    const { server } = await start()
    const previous = await login(server, "demo-admin")
    await server.reset()
    const admin = await login(server, "demo-admin")
    const who: [string, string | undefined, number][] = [
      ["operator", await login(server, "demo-operator"), 403],
      ["user", await login(server, "demo-user"), 403],
      ["kiosk", await trialToken(server), 403],
      ["none", undefined, 401],
      ["wrong", tamperSignature(admin), 401],
      ["previous", previous, 401],
    ]
    const before = snapshot(server)
    const got: string[] = []
    const want: string[] = []
    for (const [name, token, expected] of who)
      for (const op of ADMIN_OPS) {
        const r = await call(server, op, token)
        got.push(`${name} ${op.name} ${r.status} ${r.body.code ?? ""}`)
        want.push(
          `${name} ${op.name} ${expected} ${expected === 401 ? "UNAUTHORIZED" : "FORBIDDEN"}`
        )
      }
    expect(got).toEqual(want)
    expect(snapshot(server), "거절된 요청이 상태를 바꾸지 않음").toBe(before)
    const state = await api(server, "/api/state", { token: admin })
    expect(state.body.generation).toBe(generationOf(server))

    // 관리자 줄 — 차례대로 모두 2xx(처음 상태로는 끝에서 새 세대)
    const adminGot: string[] = []
    for (const op of ADMIN_OPS)
      adminGot.push(
        `admin ${op.name} ${(await call(server, op, admin)).status}`
      )
    expect(adminGot).toEqual(ADMIN_OPS.map((op) => `admin ${op.name} ${op.ok}`))
    expect(generationOf(server)).not.toBe(JSON.parse(before).generation)
  })
})

describe("서버 상태 — 열린 연결 · 마지막 갱신(판정 표 10 AD-21 · AD-32 · AD-42 · 사람이 정할 것 1번)", () => {
  test("AD-21 · AD-32 · AD-42 서버 상태 = 서버 연결 목록 — 계정마다 · 단말마다 수와 목록 · 연결이 끊기면 따라 줄어듦 · 세대 · 뜬 시각은 /api/state와 같음", async () => {
    const { server } = await start()
    const admin = await login(server, "demo-admin")
    const a1 = await connect(server, admin)
    const a2 = await connect(server, admin)
    const u = await connect(server, await login(server, "demo-user"))
    const k = await connect(server, await trialToken(server))
    const s = await status(server, admin)
    const state = await api(server, "/api/state", { token: admin })
    expect([s.generation, s.startedAt]).toEqual([
      state.body.generation,
      state.body.startedAt,
    ])
    expect(s.connections).toBe(server.connections.sessions.size)
    expect(s.connections).toBe(4)
    const at = toSeoulIso(T0)
    expect(s.accounts).toEqual([
      {
        userId: "demo-admin",
        connections: 2,
        open: [
          { connectionId: a1.id, connectedAt: at },
          { connectionId: a2.id, connectedAt: at },
        ],
      },
      { userId: "demo-operator", connections: 0, open: [] },
      {
        userId: "demo-user",
        connections: 1,
        open: [{ connectionId: u.id, connectedAt: at }],
      },
    ])
    expect(s.terminals).toEqual([
      { terminalId: "kiosk-room-a", connections: 0, open: [] },
      {
        terminalId: "kiosk-trial",
        connections: 1,
        open: [{ connectionId: k.id, connectedAt: at }],
      },
      // 시드 단말 셋(계약 1.8.0 — 체험 층 입구 · D-045)
      { terminalId: "kiosk-trial-floor", connections: 0, open: [] },
    ])
    // 화면이 닫으면 서버 연결 목록에서 빠지고 서버 상태가 따라감
    a1.client.end(true)
    await waitFor(
      () => server.connections.sessions.size === 3,
      "닫은 연결이 목록에서 빠짐"
    )
    const after = await status(server, admin)
    expect(after.connections).toBe(3)
    expect(after.accounts[0]).toEqual({
      userId: "demo-admin",
      connections: 1,
      open: [{ connectionId: a2.id, connectedAt: at }],
    })
  })

  test("AD-42 마지막 갱신 — 단말 토큰을 낸 때(등록 · 갱신 · 체험 시작) · 받은 적 없으면 null · 처음 상태로 뒤 null", async () => {
    const { server, clock } = await start()
    const admin = await login(server, "demo-admin")
    const terminals = async () =>
      (await api(server, "/api/admin/terminals", { token: admin })).body
        .terminals as {
        terminalId: string
        lastRefreshedAt: string | null
        abilities: unknown
      }[]
    // 시드 단말 셋(문 앞 · 체험 문 앞 · 체험 층 입구 — 계약 1.8.0)
    expect((await terminals()).map((t) => t.lastRefreshedAt)).toEqual([
      null,
      null,
      null,
    ])
    await trialToken(server)
    expect((await terminals())[1]!.lastRefreshedAt).toBe(toSeoulIso(T0))
    const made = await api(server, "/api/admin/terminals", {
      token: admin,
      body: { roomId: "room-c", abilities: ALL_ABILITIES },
    })
    await clock.advance(5 * MIN)
    const reg = await api(server, "/api/terminal/register", {
      body: { code: made.body.registrationCode },
    })
    expect((await terminals())[3]!.lastRefreshedAt).toBe(
      toSeoulIso(T0 + 5 * MIN)
    )
    await clock.advance(7 * MIN)
    await api(server, "/api/terminal/refresh", {
      body: { refreshCredential: reg.body.refreshCredential },
    })
    await trialToken(server, "floor")
    const list = await terminals()
    expect(list.map((t) => t.lastRefreshedAt)).toEqual([
      null,
      toSeoulIso(T0),
      toSeoulIso(T0 + 12 * MIN),
      toSeoulIso(T0 + 12 * MIN),
    ])
    // 시드 단말의 할 수 있는 일은 시드 값 — 문 앞 둘은 셋 다 · 층 입구는 모두 꺼짐(읽기만 — D-045)
    expect(list.slice(0, 3).map((t) => t.abilities)).toEqual([
      ALL_ABILITIES,
      ALL_ABILITIES,
      { instant: false, extend: false, cancel: false },
    ])
    await server.reset()
    const fresh = await api(server, "/api/admin/terminals", {
      token: await login(server, "demo-admin"),
    })
    expect(
      (fresh.body.terminals as { lastRefreshedAt: unknown }[]).map(
        (t) => t.lastRefreshedAt
      )
    ).toEqual([null, null, null])
  })
})

describe("단말의 할 수 있는 일(판정 표 10 AD-49 · 11 KI-16 · 사람이 정할 것 2번)", () => {
  test("AD-49 REST — 코드를 내줄 때 정한 일만 됨 · 꺼진 일은 403(분 · 겹침보다 먼저) · 다시 내줘도 그대로 · 바꾸는 연산 없음 · 체험 단말은 시드 고정", async () => {
    const { server } = await start()
    const admin = await login(server, "demo-admin")
    const issue = async (abilities: typeof ALL_ABILITIES) => {
      const made = await api(server, "/api/admin/terminals", {
        token: admin,
        body: { roomId: "room-c", abilities },
      })
      expect(made.status).toBe(201)
      expect((made.body.terminal as { abilities: unknown }).abilities).toEqual(
        abilities
      )
      const reg = await api(server, "/api/terminal/register", {
        body: { code: made.body.registrationCode },
      })
      expect(
        (reg.body.terminal as { abilities: unknown }).abilities,
        "단말이 받은 자격에 할 수 있는 일"
      ).toEqual(abilities)
      return {
        id: (made.body.terminal as { terminalId: string }).terminalId,
        token: reg.body.token as string,
      }
    }
    const a = await issue({ instant: true, extend: false, cancel: false })
    const b = await issue({ instant: false, extend: true, cancel: true })
    // A: 즉시 예약만
    const made = await api(server, "/api/kiosk/reservations", {
      token: a.token,
      body: { minutes: 30 },
    })
    expect(made.status).toBe(201)
    const rid = (made.body.reservation as { id: string }).id
    const rev = server.world().store.reservations.get(rid)!.revision
    for (const path of [
      `/api/reservations/${rid}/extend`,
      `/api/reservations/${rid}/cancel`,
    ])
      expect(
        await api(server, path, { token: a.token, body: {} })
      ).toMatchObject({ status: 403, body: { code: "FORBIDDEN" } })
    expect(server.world().store.reservations.get(rid)!.revision).toBe(rev)
    // B: 즉시 예약 꺼짐 — 분이 틀려도(400) · 겹쳐도(409) 403이 먼저
    for (const minutes of [30, 45])
      expect(
        await api(server, "/api/kiosk/reservations", {
          token: b.token,
          body: { minutes },
        })
      ).toMatchObject({ status: 403, body: { code: "FORBIDDEN" } })
    // B: 연장은 됨 · 취소는 켜져 있어도 그 키오스크가 만든 예약만(D-010 5번 그대로)
    expect(
      (
        await api(server, `/api/reservations/${rid}/extend`, {
          token: b.token,
          body: {},
        })
      ).status
    ).toBe(200)
    expect(
      (
        await api(server, `/api/reservations/${rid}/cancel`, {
          token: b.token,
          body: {},
        })
      ).status
    ).toBe(403)
    // 다시 내줘도 할 수 있는 일은 그대로
    const re = await api(server, `/api/admin/terminals/${a.id}/reissue`, {
      token: admin,
      body: {},
    })
    expect((re.body.terminal as { abilities: unknown }).abilities).toEqual({
      instant: true,
      extend: false,
      cancel: false,
    })
    // 만든 뒤 바꾸는 연산은 없다(계약에 없는 주소)
    for (const id of [a.id, "kiosk-trial"])
      expect(
        await api(server, `/api/admin/terminals/${id}`, {
          method: "PATCH",
          token: admin,
          body: { abilities: { instant: false, extend: false, cancel: false } },
        })
      ).toMatchObject({ status: 404, body: { code: "ROUTE_NOT_FOUND" } })
    // 체험 단말은 시드 고정(셋 다) — 즉시 예약은 시드 예약과 겹쳐 409(권한은 지남)
    const trial = await trialToken(server)
    expect(
      await api(server, "/api/kiosk/reservations", {
        token: trial,
        body: { minutes: 30 },
      })
    ).toMatchObject({ status: 409, body: { code: "CONFLICT" } })
    expect(
      server.world().store.terminals.get("kiosk-trial")!.abilities
    ).toEqual(ALL_ABILITIES)
  })

  test("AD-49 MQTT — 그 단말 토큰의 연결 주체도 같은 할 수 있는 일(서버 저장소 값) · 모두 켜도 명령 · 예약 토픽 발행 거절 · 모두 꺼도 맡은 방 구독은 그대로", async () => {
    const { server } = await start()
    const admin = await login(server, "demo-admin")
    const gen = generationOf(server)
    const issue = async (abilities: typeof ALL_ABILITIES) => {
      const made = await api(server, "/api/admin/terminals", {
        token: admin,
        body: { roomId: "room-c", abilities },
      })
      const reg = await api(server, "/api/terminal/register", {
        body: { code: made.body.registrationCode },
      })
      return {
        id: (made.body.terminal as { terminalId: string }).terminalId,
        conn: await connect(server, reg.body.token as string),
      }
    }
    const none = { instant: false, extend: false, cancel: false }
    const on = await issue(ALL_ABILITIES)
    const off = await issue(none)
    const trial = {
      id: "kiosk-trial",
      conn: await connect(server, await trialToken(server)),
    }
    for (const [t, abilities] of [
      [on, ALL_ABILITIES],
      [off, none],
      [trial, ALL_ABILITIES],
    ] as const) {
      const [session] = sessionsOf(server, `terminal:${t.id}`)
      expect(session!.principal).toMatchObject({ role: "kiosk", abilities })
    }
    let n = 0
    for (const t of [on, off, trial]) {
      const room = t === trial ? "room-b" : "room-c"
      for (const topic of [
        `vso/cmd/${room}-light-1`,
        `vso/reservation/${room}`,
        `vso/occupancy/${room}`,
      ]) {
        n += 1
        expect({
          t: t.id,
          topic,
          code: await pub(t.conn, topic, {
            commandId: `ad49-${n}`,
            target: { power: "on" },
            generation: gen,
          }),
        }).toEqual({ t: t.id, topic, code: DENY })
        expect(hasRecord(server, `ad49-${n}`)).toBe(false)
      }
      expect(await sub(t.conn, `vso/reservation/${room}`)).toBe(ALLOW)
      expect(await sub(t.conn, "vso/reservation/room-a")).toBe(DENY)
      expect(t.conn.client.connected).toBe(true)
    }
  })
})

describe("폐기 → 끊김(판정 표 10 AD-46 · AD-62 · 사람이 정할 것 3번)", () => {
  test("AD-46 폐기 응답이 나가기 전에 그 단말의 연결이 서버 연결 목록에서 모두 사라져 있음 · disconnected = 사라진 수 · 서버 DISCONNECT 0x98 · 다른 연결은 그대로", async () => {
    const { server } = await start()
    const admin = await login(server, "demo-admin")
    const made = await api(server, "/api/admin/terminals", {
      token: admin,
      body: { roomId: "room-c", abilities: ALL_ABILITIES },
    })
    const tid = (made.body.terminal as { terminalId: string }).terminalId
    const reg = await api(server, "/api/terminal/register", {
      body: { code: made.body.registrationCode },
    })
    const token = reg.body.token as string
    const k1 = await connect(server, token)
    const k2 = await connect(server, token)
    const other = await connect(server, await trialToken(server))
    const key = `terminal:${tid}`
    expect(sessionsOf(server, key)).toHaveLength(2)
    const total = server.connections.sessions.size
    // 응답 머리를 쓰는 바로 그때(서버 안) 연결 목록을 본다 — 시간 값 없이 차례로
    let atResponse: number | undefined
    const original = ServerResponse.prototype.writeHead
    ServerResponse.prototype.writeHead = function (
      this: ServerResponse,
      ...args: Parameters<ServerResponse["writeHead"]>
    ) {
      if (this.req?.url === `/api/admin/terminals/${tid}/revoke`)
        atResponse = sessionsOf(server, key).length
      return original.apply(this, args)
    } as ServerResponse["writeHead"]
    let revoked
    try {
      revoked = await api(server, `/api/admin/terminals/${tid}/revoke`, {
        token: admin,
        body: {},
      })
    } finally {
      ServerResponse.prototype.writeHead = original
    }
    expect(revoked.status).toBe(200)
    expect(atResponse, "응답을 쓸 때 그 단말의 연결 수").toBe(0)
    expect(revoked.body.disconnected).toBe(2)
    expect(server.connections.sessions.size).toBe(total - 2)
    await waitFor(() => k1.closed() && k2.closed(), "폐기한 단말의 연결이 끊김")
    expect([k1.disconnectReason(), k2.disconnectReason()]).toEqual([0x98, 0x98])
    expect(other.client.connected).toBe(true)
    // 폐기된 단말: 옛 토큰으로 다시 붙지 못함 · 갱신 401 TERMINAL_NOT_REGISTERED
    expect(await tryConnect(server, token)).toEqual({
      connected: false,
      code: 134,
    })
    expect(
      await api(server, "/api/terminal/refresh", {
        body: { refreshCredential: reg.body.refreshCredential },
      })
    ).toMatchObject({ status: 401, body: { code: "TERMINAL_NOT_REGISTERED" } })
    const s = await status(server, admin)
    expect(s.terminals.find((t) => t.terminalId === tid)!.connections).toBe(0)
  })
})

describe("권한이 바뀐 뒤의 MQTT(판정 표 10 AD-56 · AD-61)", () => {
  test("AD-56 운영자 구역을 바꿈 → 새 연결이 옛 구역 기기 명령 토픽에 발행하면 거절(접수 기록 0) · 새 구역 기기는 접수", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const admin = await login(server, "demo-admin")
    const before = await connect(server, await login(server, "demo-operator"))
    expect(
      await pub(before, "vso/cmd/lounge-light-12", {
        commandId: "ad56-before-west",
        target: { power: "on" },
        generation: gen,
      })
    ).toBe(DENY)
    const changed = await api(server, "/api/admin/accounts/demo-operator", {
      method: "PATCH",
      token: admin,
      body: { zoneIds: ["z-west"] },
    })
    expect(changed.status).toBe(200)
    expect(changed.body.disconnected).toBe(1)
    await waitFor(() => before.closed(), "옛 연결이 끊김")
    const after = await connect(server, await login(server, "demo-operator"))
    expect(
      await pub(after, "vso/cmd/lounge-light-1", {
        commandId: "ad56-old-east",
        target: { power: "on" },
        generation: gen,
      })
    ).toBe(DENY)
    expect(hasRecord(server, "ad56-old-east")).toBe(false)
    expect(
      await pub(after, "vso/cmd/lounge-light-12", {
        commandId: "ad56-new-west",
        target: { power: "on" },
        generation: gen,
      })
    ).toBe(0)
    await waitFor(
      () => acceptances(server).some((a) => a.commandId === "ad56-new-west"),
      "새 구역 기기 명령이 접수됨"
    )
  })

  test("AD-61 권한을 바꾸면 그 사용자의 열린 연결 모두 곧바로 끊김 — disconnected = 서버 연결 목록에서 사라진 수 · 다른 사용자 연결은 그대로 · 옛 연결로 발행 · 구독 안 됨", async () => {
    const { server } = await start()
    const admin = await login(server, "demo-admin")
    const opToken = await login(server, "demo-operator")
    const ops: Conn[] = [
      await connect(server, opToken),
      await connect(server, opToken),
    ]
    const bystander = await connect(server, await login(server, "demo-user"))
    const key = "user:demo-operator"
    const total = server.connections.sessions.size
    expect(sessionsOf(server, key)).toHaveLength(2)
    const changed = await api(server, "/api/admin/accounts/demo-operator", {
      method: "PATCH",
      token: admin,
      body: { role: "operator", zoneIds: ["z-west"] },
    })
    expect(changed.body.disconnected).toBe(2)
    expect(sessionsOf(server, key)).toHaveLength(0)
    expect(server.connections.sessions.size).toBe(total - 2)
    await waitFor(() => ops.every((c) => c.closed()), "운영자 연결 모두 끊김")
    expect(ops.map((c) => c.disconnectReason())).toEqual([0x98, 0x98])
    expect(
      ops.every((c) => server.connections.client(c.id) === undefined)
    ).toBe(true)
    expect(bystander.client.connected).toBe(true)
    const s = await status(server, admin)
    expect(
      s.accounts.map((a) => [a.userId, a.connections]),
      "서버 상태도 같은 수"
    ).toEqual([
      ["demo-admin", 0],
      ["demo-operator", 0],
      ["demo-user", 1],
    ])
    expect(await tryConnect(server, opToken)).toEqual({
      connected: false,
      code: 134,
    })
  })
})

describe("세 층이 서로 기대지 않음 — 통합+ 몫(판정 표 10 AD-57)", () => {
  test("AD-57 REST의 관리자 막음을 빼도(REST만 운영자를 관리자로 봄) MQTT 토픽 거절은 그대로", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const opToken = await login(server, "demo-operator")
    const op = await connect(server, opToken)
    const user = await connect(server, await login(server, "demo-user"))
    const kiosk = await connect(server, await trialToken(server))
    // REST 막음을 뺀다: REST가 토큰을 풀 때 운영자를 관리자로 바꿔 넘김(이미 붙은 MQTT 연결의 주체는 서버가 붙을 때 정한 것)
    const resolve = server.connections.resolve.bind(server.connections)
    server.connections.resolve = (token) => {
      const r = resolve(token)
      if (r?.principal.role !== "operator") return r
      return { ...r, principal: { role: "admin", userId: r.principal.userId } }
    }
    expect(
      (await api(server, "/api/admin/accounts", { token: opToken })).status,
      "REST 막음이 빠짐"
    ).toBe(200)
    const cases: [Conn, string, string][] = [
      [op, "pub", "vso/cmd/lounge-light-12"], // 운영자 구역 밖(z-west)
      [op, "pub", "vso/gen"],
      [op, "sub", "#"],
      [user, "pub", "vso/cmd/lounge-light-1"],
      [kiosk, "pub", "vso/cmd/room-b-light-1"],
      [kiosk, "sub", "vso/state/f3/room-b-light-1"],
    ]
    let n = 0
    for (const [c, kind, topic] of cases) {
      n += 1
      const code =
        kind === "sub"
          ? await sub(c, topic)
          : await pub(c, topic, {
              commandId: `ad57-${n}`,
              target: { power: "on" },
              generation: gen,
            })
      expect({ kind, topic, code }).toEqual({ kind, topic, code: DENY })
    }
    expect(
      [...Array(n)].some((_, i) => hasRecord(server, `ad57-${i + 1}`))
    ).toBe(false)
  })

  test("AD-57 MQTT 토픽 권한을 빼도(브로커 발행 · 구독 훅을 모두 허용) REST 거절은 그대로 · 상태 그대로", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const opToken = await login(server, "demo-operator")
    const op = await connect(server, opToken)
    server.broker.authorizePublish = (_client, _packet, cb) => cb(null)
    server.broker.authorizeSubscribe = (_client, s, cb) => cb(null, s)
    expect(
      await pub(op, "vso/cmd/lounge-light-12", {
        commandId: "ad57-mqtt-off",
        target: { power: "on" },
        generation: gen,
      }),
      "MQTT 토픽 막음이 빠짐"
    ).toBe(0)
    const before = snapshot(server)
    const tokens: [string, string][] = [
      ["operator", opToken],
      ["user", await login(server, "demo-user")],
      ["kiosk", await trialToken(server)],
    ]
    const got: string[] = []
    for (const [name, token] of tokens)
      for (const o of ADMIN_OPS)
        got.push(`${name} ${o.name} ${(await call(server, o, token)).status}`)
    expect(got).toEqual(
      tokens.flatMap(([name]) => ADMIN_OPS.map((o) => `${name} ${o.name} 403`))
    )
    expect(snapshot(server)).toBe(before)
  })
})
