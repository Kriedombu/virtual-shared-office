// 판정 표 11(apps/kiosk) — 서버 · 통합 몫(층 「통합+」 · 「아래 층」). 화면 줄(E2E)은 apps/kiosk/e2e에서 한다
// 계약 1.8.0(CR-09 · D-045 — 협업 요청 C-9 · C-11 권고안): 단말 꼴 `Terminal.kind`(문 앞 door · 층 입구 floor) ·
// 층 입구는 그 층 방 모두의 재실 · 예약을 읽기만 · 문 앞은 맡은 방 환경 센서 한 대 보기(「사람이 정할 것」 1번) ·
// 키오스크 체크인은 맡은 방의 예약이면 누가 만들었든(KI-76) · 지금 끝내기는 취소와 같은 범위(KI-77)
// 서버의 두 층(REST · MQTT)이 서로 기대지 않음은 판정 표 10 AD-57 꼴(시험 안에서 한 층을 빼고 다른 층을 봄)
import { readFileSync } from "node:fs"
import { describe, expect, test } from "vitest"
import { toSeoulIso } from "@vso/core"
import type { SimulatorServer } from "../src/server.ts"
import {
  ALL_ABILITIES,
  api,
  connect,
  generationOf,
  hasRecord,
  login,
  pub,
  slot,
  start,
  sub,
  T0,
  trialToken,
  waitFor,
} from "./helpers.ts"

const ALLOW = 1 // 구독 허용 — 받은 QoS
const DENY = 135 // SUBACK · PUBACK 거절(Not authorized)
const MIN = 60_000
const ROOMS = ["room-a", "room-b", "room-c", "room-d"]
const NONE = { instant: false, extend: false, cancel: false }

/** 서버가 가진 예약 · 단말 · 자동화 규칙 · 접수 기록 — 거절된 요청 앞뒤로 견준다(「거절해도 상태가 바뀌지 않음」) */
function snapshot(server: SimulatorServer): string {
  const s = server.world().store
  return JSON.stringify({
    generation: s.generation,
    reservations: [...s.reservations.values()].map((r) => [
      r.id,
      r.revision,
      r.endAt,
      r.cancelled,
      r.checkIn,
      r.kioskExtensions,
    ]),
    terminals: [...s.terminals.values()].map((t) => [t.terminalId, t.rev]),
    rules: [...s.rules.values()].map((r) => [r.id, r.revision]),
    idempotency: s.idempotency.entries.size,
  })
}

/** 관리자가 내준 문 앞 단말(등록 코드 → 단말 토큰) */
async function doorTerminal(
  server: SimulatorServer,
  roomId: string,
  abilities: typeof ALL_ABILITIES
): Promise<{ id: string; token: string }> {
  const admin = await login(server, "demo-admin")
  const made = await api(server, "/api/admin/terminals", {
    token: admin,
    body: { roomId, abilities },
  })
  expect(made.status).toBe(201)
  const reg = await api(server, "/api/terminal/register", {
    body: { code: made.body.registrationCode },
  })
  expect(reg.status).toBe(200)
  return {
    id: (made.body.terminal as { terminalId: string }).terminalId,
    token: reg.body.token as string,
  }
}

/** 층 입구 단말의 바꾸는 요청 — 즉시 예약 · 예약마다 연장 · 취소 · 체크인 · 지금 끝내기 */
function floorWrites(reservationIds: readonly string[]): [string, unknown][] {
  return [
    ["/api/kiosk/reservations", { minutes: 30 }],
    ...reservationIds.flatMap((id): [string, unknown][] =>
      ["extend", "cancel", "check-in", "finish"].map((op) => [
        `/api/reservations/${id}/${op}`,
        {},
      ])
    ),
  ]
}

describe("층 입구 단말 — 그 층 방 모두를 읽기만(판정 표 11 KI-61 · 「사람이 정할 것」 2번 · 계약 1.8.0)", () => {
  test("KI-61 REST — 체험 층 입구로 시작 · 방 넷의 재실 · 예약(성만 · 연락처 없음) · 기기 없음 · 바꾸는 요청은 모두 403이고 상태 그대로", async () => {
    const { server } = await start()
    const started = await api(server, "/api/terminal/trial", {
      body: { kind: "floor" },
    })
    expect(started.status).toBe(200)
    expect(started.body.terminal).toMatchObject({
      terminalId: "kiosk-trial-floor",
      kind: "floor",
      roomId: null,
      floorId: "f3",
      trial: true,
      seed: true,
      abilities: NONE,
    })
    expect("refreshCredential" in started.body).toBe(false)
    const token = started.body.token as string
    const state = await api(server, "/api/state", { token })
    expect((state.body.rooms as { id: string }[]).map((r) => r.id)).toEqual(
      ROOMS
    )
    expect(state.body.devices).toEqual([])
    const list = await api(server, "/api/reservations", { token })
    const rows = list.body.reservations as {
      id: string
      roomId: string
      organizer: unknown
      mine: boolean
    }[]
    expect([...new Set(rows.map((r) => r.roomId))].sort()).toEqual(ROOMS)
    expect(rows.every((r) => typeof r.organizer === "string")).toBe(true)
    expect(rows.every((r) => r.mine === false)).toBe(true)
    expect(JSON.stringify(list.body)).not.toContain("내선")
    expect(JSON.stringify(state.body)).not.toContain("내선")

    const before = snapshot(server)
    const ids = rows.map((r) => r.id)
    const got: string[] = []
    for (const [path, body] of floorWrites(ids)) {
      const r = await api(server, path, { token, body })
      got.push(`${path} ${r.status} ${r.body.code}`)
    }
    expect(got).toEqual(
      floorWrites(ids).map(([path]) => `${path} 403 FORBIDDEN`)
    )
    // 사람 계정 예약 만들기 · 관리자 연산도 403(키오스크 자격 — KI-20)
    expect(
      (
        await api(server, "/api/reservations", {
          token,
          body: { roomId: "room-c", startAt: "x", endAt: "y" },
        })
      ).status
    ).toBe(403)
    expect((await api(server, "/api/admin/terminals", { token })).status).toBe(
      403
    )
    expect(snapshot(server)).toBe(before)
  })

  test("KI-61 MQTT — 방 넷의 재실 · 예약 토픽 구독 · 다른 방 예약 이벤트를 받음(연락처 없음) · 기기 상태 구독 · 명령 발행은 거절", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const floor = await connect(server, await trialToken(server, "floor"))
    for (const room of ROOMS)
      for (const kind of ["occupancy", "reservation"])
        expect({
          topic: `vso/${kind}/${room}`,
          code: await sub(floor, `vso/${kind}/${room}`),
        }).toEqual({ topic: `vso/${kind}/${room}`, code: ALLOW })
    for (const id of ["room-a-env", "room-b-env", "room-c-light-1"])
      expect(await sub(floor, `vso/state/f3/${id}`)).toBe(DENY)
    expect(
      await pub(floor, "vso/cmd/room-c-light-1", {
        commandId: "ki61-cmd",
        target: { power: "on" },
        generation: gen,
      })
    ).toBe(DENY)
    expect(hasRecord(server, "ki61-cmd")).toBe(false)
    // 다른 화면(일반 사용자)이 회의실 C를 예약 → 층 입구가 이벤트로 받음 · 이름 원문 · 연락처 없음
    const made = await api(server, "/api/reservations", {
      token: await login(server, "demo-user"),
      body: {
        roomId: "room-c",
        startAt: new Date(slot(T0 + 15 * MIN)).toISOString(),
        endAt: new Date(slot(T0 + 15 * MIN) + 30 * MIN).toISOString(),
        title: "층 입구 이벤트",
      },
    })
    expect(made.status).toBe(201)
    await waitFor(
      () =>
        floor.messages.some(
          (m) =>
            m.topic === "vso/reservation/room-c" &&
            JSON.stringify(m.payload).includes("층 입구 이벤트")
        ),
      "층 입구가 회의실 C 예약 이벤트를 받음"
    )
    expect(JSON.stringify(floor.messages)).not.toContain("내선")
    expect(JSON.stringify(floor.messages)).not.toContain("김민준")
    expect(floor.client.connected).toBe(true)
  })
})

describe("문 앞 단말 — 맡은 방 환경 센서 한 대 보기(판정 표 11 KI-9 · 「사람이 정할 것」 1번 · 계약 1.8.0)", () => {
  test("KI-9 체험 문 앞(회의실 B): 전체 상태의 기기는 그 방 환경 센서 하나 · 그 토픽만 구독되고 값 변화를 받음 · 다른 기기 · 다른 방 센서는 거절 · 센서 명령 발행 거절", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const token = await trialToken(server, "door")
    const state = await api(server, "/api/state", { token })
    const devices = state.body.devices as {
      id: string
      kind: string
      state: { values: Record<string, unknown> } | null
    }[]
    expect(devices.map((d) => [d.id, d.kind])).toEqual([
      ["room-b-env", "envSensor"],
    ])
    expect(devices[0]!.state?.values).toMatchObject({ kind: "envSensor" })
    const door = await connect(server, token)
    expect(await sub(door, "vso/state/f3/room-b-env")).toBe(ALLOW)
    for (const id of ["room-b-light-1", "room-b-occ", "room-a-env"])
      expect({ id, code: await sub(door, `vso/state/f3/${id}`) }).toEqual({
        id,
        code: DENY,
      })
    expect(
      await pub(door, "vso/cmd/room-b-env", {
        commandId: "ki9-env",
        target: { power: "on" },
        generation: gen,
      })
    ).toBe(DENY)
    expect(hasRecord(server, "ki9-env")).toBe(false)
    server.world().sim.setValues("room-b-env", { temperature: 26.5 })
    await server.idle()
    await waitFor(
      () =>
        door.messages.some(
          (m) =>
            m.topic === "vso/state/f3/room-b-env" &&
            JSON.stringify(m.payload).includes("26.5")
        ),
      "맡은 방 센서 값 변화를 받음"
    )
  })
})

describe("키오스크 체크인 · 지금 끝내기(판정 표 11 KI-76 · KI-77 · 협업 요청 C-9 권고안)", () => {
  test("KI-76 체크인 — 문 앞 단말은 맡은 방의 예약이면 누가 만들었든(허용 기능을 모두 꺼도) · 다른 방 단말 · 층 입구는 403", async () => {
    const { server, clock } = await start()
    const start15 = slot(T0 + 15 * MIN)
    const made = await api(server, "/api/reservations", {
      token: await login(server, "demo-user"),
      body: {
        roomId: "room-c",
        startAt: new Date(start15).toISOString(),
        endAt: new Date(start15 + 45 * MIN).toISOString(),
      },
    })
    expect(made.status).toBe(201)
    const id = (made.body.reservation as { id: string }).id
    await clock.advance(start15 - T0 + MIN)
    // 단말 토큰은 15분 — 시작 뒤에 받는다
    const off = await doorTerminal(server, "room-c", NONE)
    const otherRoom = await trialToken(server, "door") // 회의실 B
    const floor = await trialToken(server, "floor")
    for (const token of [otherRoom, floor])
      expect(
        await api(server, `/api/reservations/${id}/check-in`, {
          token,
          body: {},
        })
      ).toMatchObject({ status: 403, body: { code: "FORBIDDEN" } })
    expect(server.world().store.reservations.get(id)!.checkIn).toBeNull()
    const done = await api(server, `/api/reservations/${id}/check-in`, {
      token: off.token,
      body: {},
    })
    expect(done.status).toBe(200)
    expect(done.body.reservation).toMatchObject({
      checkedIn: true,
      mine: false,
    })
    expect(server.world().store.reservations.get(id)!.checkIn).toMatchObject({
      by: "terminal",
    })
  })

  test("KI-77 지금 끝내기 = 취소와 같은 범위 — 그 단말이 만든 예약 · cancel 켜짐일 때만 · 남이 만든 예약 · cancel 꺼짐 · 층 입구는 403 · 상태 그대로", async () => {
    const { server } = await start()
    const a = await doorTerminal(server, "room-c", ALL_ABILITIES)
    const b = await doorTerminal(server, "room-c", ALL_ABILITIES)
    const noCancel = await doorTerminal(server, "room-d", {
      instant: true,
      extend: true,
      cancel: false,
    })
    const floor = await trialToken(server, "floor")
    const mk = async (token: string) => {
      const r = await api(server, "/api/kiosk/reservations", {
        token,
        body: { minutes: 30 },
      })
      expect(r.status).toBe(201)
      return (r.body.reservation as { id: string }).id
    }
    const own = await mk(a.token)
    const dOwn = await mk(noCancel.token)
    const before = snapshot(server)
    const denied: [string, string][] = [
      [b.token, own], // 같은 방 다른 단말이 만든 예약
      [floor, own], // 층 입구
      [a.token, "rsv-seed-3"], // 사람 계정이 만든 예약(맡은 방)
      [noCancel.token, dOwn], // 자기가 만든 예약이어도 cancel 꺼짐
    ]
    for (const [token, id] of denied)
      for (const op of ["finish", "cancel"])
        expect({
          op,
          id,
          got: (
            await api(server, `/api/reservations/${id}/${op}`, {
              token,
              body: {},
            })
          ).status,
        }).toEqual({ op, id, got: 403 })
    expect(snapshot(server)).toBe(before)
    const fin = await api(server, `/api/reservations/${own}/finish`, {
      token: a.token,
      body: {},
    })
    expect(fin.status).toBe(200)
    // 종료 = 서버 지금(초까지 · 시작 + 1초보다 앞으로 당기지 않음 — 계약 finishReservation) · 수정 순번이 오름
    expect(fin.body.reservation).toMatchObject({
      endAt: toSeoulIso(T0 + 1000),
      mine: true,
      revision: 2,
    })
  })
})

describe("체험 층 입구도 시드 고정(판정 표 11 KI-29 · 계약 1.8.0)", () => {
  test("KI-29 데모 모드 — 체험 층 입구 폐기 · 재발급 403 DEMO_LOCKED · 일반 실행에서 폐기하면 층 입구 체험만 401 · 문 앞 체험은 그대로", async () => {
    const demo = await start({ demo: true })
    const dAdmin = await login(demo.server, "demo-admin")
    for (const op of ["revoke", "reissue"])
      expect(
        await api(demo.server, `/api/admin/terminals/kiosk-trial-floor/${op}`, {
          token: dAdmin,
          body: {},
        })
      ).toMatchObject({ status: 403, body: { code: "DEMO_LOCKED" } })
    const { server } = await start()
    const admin = await login(server, "demo-admin")
    expect(
      (
        await api(server, "/api/admin/terminals/kiosk-trial-floor/revoke", {
          token: admin,
          body: {},
        })
      ).status
    ).toBe(200)
    expect(
      await api(server, "/api/terminal/trial", { body: { kind: "floor" } })
    ).toMatchObject({ status: 401, body: { code: "TERMINAL_NOT_REGISTERED" } })
    expect(
      (await api(server, "/api/terminal/trial", { body: { kind: "door" } }))
        .status
    ).toBe(200)
  })
})

describe("두 층이 서로 기대지 않음 — 통합+ 몫(판정 표 10 AD-57 꼴 · 11 KI-61)", () => {
  test("KI-61 REST의 층 입구 막음을 빼도(REST만 층 입구를 회의실 A 문 앞으로 봄) MQTT 거절은 그대로", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const token = await trialToken(server, "floor")
    const floor = await connect(server, token)
    // REST 막음을 뺀다: REST가 토큰을 풀 때 층 입구를 문 앞(회의실 A · 모두 켬)으로 바꿔 넘김
    // (이미 붙은 MQTT 연결의 주체는 서버가 붙을 때 정한 것)
    const resolve = server.connections.resolve.bind(server.connections)
    server.connections.resolve = (t) => {
      const r = resolve(t)
      if (r?.principal.role !== "kiosk" || r.principal.kind !== "floor")
        return r
      return {
        ...r,
        principal: {
          ...r.principal,
          kind: "door",
          roomId: "room-a",
          roomIds: ["room-a"],
          abilities: ALL_ABILITIES,
        },
      }
    }
    const state = await api(server, "/api/state", { token })
    expect(
      (state.body.devices as { id: string }[]).map((d) => d.id),
      "REST 막음이 빠짐"
    ).toEqual(["room-a-env"])
    const cases: [string, string][] = [
      ["sub", "vso/state/f3/room-a-env"],
      ["sub", "vso/state/f3/room-a-light-1"],
      ["pub", "vso/cmd/room-a-light-1"],
      ["pub", "vso/reservation/room-a"],
    ]
    let n = 0
    for (const [kind, topic] of cases) {
      n += 1
      const code =
        kind === "sub"
          ? await sub(floor, topic)
          : await pub(floor, topic, {
              commandId: `ki61-rest-${n}`,
              target: { power: "on" },
              generation: gen,
            })
      expect({ kind, topic, code }).toEqual({ kind, topic, code: DENY })
    }
    expect(
      [...Array(n)].some((_, i) => hasRecord(server, `ki61-rest-${i + 1}`))
    ).toBe(false)
  })

  test("KI-61 MQTT 토픽 권한을 빼도(브로커 발행 · 구독 훅을 모두 허용) 층 입구의 REST 바꾸는 요청은 모두 403 · 상태 그대로", async () => {
    const { server } = await start()
    const token = await trialToken(server, "floor")
    const floor = await connect(server, token)
    server.broker.authorizePublish = (_client, _packet, cb) => cb(null)
    server.broker.authorizeSubscribe = (_client, s, cb) => cb(null, s)
    expect(
      await sub(floor, "vso/state/f3/room-a-env"),
      "MQTT 토픽 막음이 빠짐"
    ).toBe(ALLOW)
    const ids = [...server.world().store.reservations.keys()]
    const before = snapshot(server)
    const got: string[] = []
    for (const [path, body] of floorWrites(ids))
      got.push(`${path} ${(await api(server, path, { token, body })).status}`)
    expect(got).toEqual(floorWrites(ids).map(([path]) => `${path} 403`))
    expect(snapshot(server)).toBe(before)
  })
})

// KI-20 — 단말 토큰으로 닿는 연산 표(docs/키오스크-자격.md 1절)를 읽어 계약의 모든 연산을 부른다
// 표가 기대의 출처다: 계약에 표에 없는 연산이 생기거나 표에 계약에 없는 연산이 남으면 빨강
const ROOT = new URL("../../../", import.meta.url)
const { contractOps } = (await import(
  new URL("scripts/lib/contract-ops.mjs", ROOT).href
)) as {
  contractOps: () => { method: string; path: string; operationId: string }[]
}
type Rule = "됨" | "403" | "규칙" | "토큰 무관" | "시험 약속"
const RULES: readonly Rule[] = ["됨", "403", "규칙", "토큰 무관", "시험 약속"]

/** 표 1절의 줄 — 연산 → [문 앞, 층 입구] */
function kioskTable(): Map<string, [Rule, Rule]> {
  const text = readFileSync(new URL("docs/키오스크-자격.md", ROOT), "utf8")
  const part = text.slice(text.indexOf("## 1."), text.indexOf("## 2."))
  const rows = new Map<string, [Rule, Rule]>()
  for (const line of part.split("\n")) {
    const m = /^\|\s*`(\w+)`\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|/.exec(line)
    const [, id, door, floor] = m ?? []
    if (id === undefined || door === undefined || floor === undefined) continue
    for (const r of [door, floor])
      if (!RULES.includes(r as Rule))
        throw new Error(`표 낱말이 아님: ${id} ${r}`)
    rows.set(id, [door as Rule, floor as Rule])
  }
  return rows
}

describe("닿지 못하는 API 목록 — 표대로(판정 표 11 KI-20 · docs/키오스크-자격.md)", () => {
  test("KI-20 표와 계약 연산이 하나씩 맞음 — 표에 없는 연산 · 계약에 없는 줄 0", () => {
    const table = kioskTable()
    const ops = contractOps().map((o) => o.operationId)
    expect({
      표에_없는_연산: ops.filter((id) => !table.has(id)),
      계약에_없는_줄: [...table.keys()].filter((id) => !ops.includes(id)),
    }).toEqual({ 표에_없는_연산: [], 계약에_없는_줄: [] })
  })

  test("KI-20 문 앞 · 층 입구 단말 토큰으로 계약의 모든 연산 → 표대로(일반 실행)", async () => {
    const { server } = await start()
    const table = kioskTable()
    const tokens = {
      door: await trialToken(server, "door"),
      floor: await trialToken(server, "floor"),
    }
    const doorRoom = (
      server.world().store.terminals.get("kiosk-trial") as { roomId: string }
    ).roomId
    // 문 앞 단말이 맡지 않은 방의 예약 — 「규칙」 줄의 문 앞은 이 예약에 403
    const other = [...server.world().store.reservations.values()].find(
      (r) => r.roomId !== doorRoom
    )
    expect(other, "맡지 않은 방의 시드 예약").toBeDefined()
    const call = (
      op: { method: string; path: string },
      token: string | undefined,
      body: unknown = {}
    ) =>
      api(
        server,
        "/api" +
          op.path
            .replace("{reservationId}", other!.id)
            .replace("{terminalId}", "kiosk-trial")
            .replace("{userId}", "demo-user")
            .replace("{anomalyId}", "anm-none")
            .replace("{ruleId}", "rule-opening")
            .replace("{suggestionId}", "sg-empty-minutes")
            .replace("{deviceId}", "room-a-env")
            .replace("{roomId}", "room-a"),
        {
          method: op.method,
          token,
          body: op.method === "GET" ? undefined : body,
        }
      )
    const got: string[] = []
    const want: string[] = []
    for (const op of contractOps()) {
      const rules = table.get(op.operationId)!
      for (const [i, kind] of (["door", "floor"] as const).entries()) {
        const rule = rules[i]
        const before = snapshot(server)
        // 즉시 예약의 문 앞은 틀린 길이로 부른다 — 권한을 지나 본문 검사(400)에서 멈추면 「규칙」(상태 그대로)
        const body =
          op.operationId === "createKioskReservation" ? { minutes: 15 } : {}
        const r = await call(op, tokens[kind], body)
        const label = `${op.operationId} ${kind}`
        if (rule === "됨") {
          got.push(`${label} ${r.status}`)
          want.push(`${label} 200`)
        } else if (rule === "403" || (rule === "규칙" && kind === "floor")) {
          got.push(
            `${label} ${r.status} ${r.body.code} ${snapshot(server) === before}`
          )
          want.push(`${label} 403 FORBIDDEN true`)
        } else if (rule === "규칙") {
          const expected =
            op.operationId === "createKioskReservation" ? 400 : 403
          got.push(`${label} ${r.status} ${snapshot(server) === before}`)
          want.push(`${label} ${expected} true`)
        } else if (rule === "토큰 무관") {
          const bare = await call(op, undefined, body)
          got.push(`${label} ${r.status}`)
          want.push(`${label} ${bare.status}`)
        } else {
          got.push(`${label} ${r.status} ${r.body.code}`)
          want.push(`${label} 404 ROUTE_NOT_FOUND`)
        }
      }
    }
    expect(got).toEqual(want)
  })
})

describe("예약 시각은 API가 보이는 정밀도(초)로 저장 — 판정 표 11 KI-53(CI 2c3002e firefox 재현)", () => {
  test("칸 경계 0.4초 뒤 즉시 예약 → 연장 끝이 다음 예약 시작과 맞닿으면 200 · 저장 값 = 응답 값", async () => {
    // 서버 지금이 칸 경계 + 0.4초(T0는 09:00 칸) — 즉시 예약 09:00:00.4-09:30:00.4를 응답은 09:00:00-09:30:00으로 보인다
    const { server } = await start({ at: T0 + 400 })
    const door = await doorTerminal(server, "room-d", ALL_ABILITIES)
    const made = await api(server, "/api/kiosk/reservations", {
      token: door.token,
      body: { minutes: 30 },
    })
    expect(made.status).toBe(201)
    const r = made.body.reservation as { id: string; endAt: string }
    const shownEnd = Date.parse(r.endAt)
    // 화면 · 시험이 아는 끝(응답)에서 30분 연장한 때 = 다음 예약 시작
    const next = await api(server, "/api/reservations", {
      token: await login(server, "demo-user"),
      body: {
        roomId: "room-d",
        startAt: toSeoulIso(shownEnd + 30 * MIN),
        endAt: toSeoulIso(shownEnd + 45 * MIN),
      },
    })
    expect(next.status).toBe(201)
    const extended = await api(server, `/api/reservations/${r.id}/extend`, {
      token: door.token,
      body: {},
    })
    expect(extended.status).toBe(200)
    expect(
      Date.parse((extended.body.reservation as { endAt: string }).endAt)
    ).toBe(shownEnd + 30 * MIN)
    const stored = server.world().store.reservations.get(r.id)!
    expect([stored.startAt % 1000, stored.endAt % 1000]).toEqual([0, 0])
    expect(stored.endAt).toBe(shownEnd + 30 * MIN)
  })
})
