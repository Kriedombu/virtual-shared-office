// 판정 표 18 — 자동화 규칙이 도는 법(AR-12 - AR-25 · AR-27 · 통합+)
// 시드 규칙 둘: rule-opening(09:00 · 매일 · 방 넷 · 조명 · 냉난방 켜기) · rule-empty(재실 0명 10분 · 방 넷 · 조명 · 냉난방 끄기)
// 시드 예약 rsv-seed-1: 회의실 A · 뜬 때 + 20분 - + 80분
import { describe, expect, test } from "vitest"
import { occupancyView, seoulInstant } from "@vso/core"
import { api, login, start } from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"
import type { FakeClock } from "./helpers.ts"

const at = (time: string, date = "2026-12-17") => seoulInstant(date, time)
const ROOM_A = ["room-a-light-1", "room-a-light-2", "room-a-hvac"]

function powers(server: SimulatorServer, ids = ROOM_A) {
  const s = server.world().store
  return ids.map((id) => {
    const v = s.deviceStates.get(id)?.values
    return v && "power" in v ? v.power : undefined
  })
}

const run = (server: SimulatorServer, id: string) =>
  server.world().store.ruleRuns.get(id)

const emptyOffs = (server: SimulatorServer) =>
  server
    .world()
    .store.automationLog.filter(
      (e) => e.kind === "emptyOff" && e.roomId === "room-a"
    )

async function rules(server: SimulatorServer, token: string) {
  const r = await api(server, "/api/rules", { token })
  return r.body.rules as {
    id: string
    revision: number
    enabled: boolean
    condition: unknown
    lastRun: { at: string; rooms: { roomId: string; note: string }[] } | null
  }[]
}

async function put(
  server: SimulatorServer,
  token: string,
  path: string,
  body: unknown
) {
  return api(server, path, { method: "PUT", token, body })
}

const OPENING = {
  name: "영업 시작 — 조명 · 냉난방 켜기",
  condition: { kind: "openingTime", time: "09:00" },
  roomIds: ["room-a", "room-b", "room-c", "room-d"],
  kinds: ["light", "hvac"],
}

/** 08:50에 뜬 서버(1초 주기 보고 없음 — 재실 「알 수 없음」이라 0명 규칙은 돌지 않음) */
async function beforeOpening() {
  const { server, clock } = await start({ at: at("08:50") })
  const token = await login(server, "demo-admin")
  return { server, clock, token }
}

describe("시드 규칙 둘(AR-12 · AR-13)", () => {
  test("AR-12 · AR-13 시드에 영업 시작 09:00 · 재실 0명 10분 — 켜짐 · 아직 돌지 않음", async () => {
    const { server, token } = await beforeOpening()
    expect(
      (await rules(server, token)).map((r) => [
        r.id,
        r.condition,
        r.enabled,
        r.lastRun,
      ])
    ).toEqual([
      ["rule-opening", { kind: "openingTime", time: "09:00" }, true, null],
      ["rule-empty", { kind: "emptyFor", minutes: 10 }, true, null],
    ])
  })
})

describe("영업 시작 규칙(AR-14 - AR-18)", () => {
  test("AR-14 · AR-15 09:00에 대상 방의 꺼진 조명 · 냉난방을 켬 · 이미 켜진 기기는 그대로 · 실행 기록에 규칙 수정 순번", async () => {
    const { server, clock, token } = await beforeOpening()
    // 08:55에 회의실 A 조명만 켜는 규칙 — 09:00에는 조명이 이미 켜져 있다
    const early = await api(server, "/api/rules", {
      token,
      body: {
        ...OPENING,
        name: "조명 먼저",
        condition: { kind: "openingTime", time: "08:55" },
        roomIds: ["room-a"],
        kinds: ["light"],
      },
    })
    expect(early.status).toBe(201)
    await clock.advance(at("08:59:59") - clock.now())
    expect(powers(server)).toEqual(["on", "on", "off"])
    expect(run(server, "rule-opening")).toBeUndefined()
    await clock.advance(at("09:00:01") - clock.now())
    expect(powers(server)).toEqual(["on", "on", "on"])
    const r = run(server, "rule-opening")!
    expect(r.at).toBe(at("09:00"))
    expect(r.ruleRevision).toBe(1)
    const a = r.rooms.find((x) => x.roomId === "room-a")!
    expect(a.commands.map((c) => [c.deviceId, c.power])).toEqual([
      ["room-a-hvac", "on"],
    ])
    expect(a.kept).toEqual(["room-a-light-1", "room-a-light-2"])
    expect(a.note).toBe("켬")
    expect(r.rooms.map((x) => x.roomId)).toEqual(OPENING.roomIds)
    const view = (await rules(server, await login(server, "demo-admin")))[0]!
    expect(view.lastRun?.at).toBe("2026-12-17T09:00:00+09:00")
  })

  test("AR-16 규칙을 끈 뒤 · 시각을 고친 뒤 옛 작업은 아무것도 안 함 · 새 시각에 돎", async () => {
    const { server, clock, token } = await beforeOpening()
    const stale0 = server.world().automation.staleJobs
    expect(
      (
        await put(server, token, "/api/rules/rule-opening", {
          ...OPENING,
          revision: 1,
          condition: { kind: "openingTime", time: "09:30" },
        })
      ).status
    ).toBe(200)
    await clock.advance(at("09:00:01") - clock.now())
    expect(run(server, "rule-opening")).toBeUndefined()
    expect(server.world().automation.staleJobs).toBe(stale0 + 1)
    await clock.advance(at("09:30:01") - clock.now())
    expect(run(server, "rule-opening")?.ruleRevision).toBe(2)
    // 끈 규칙 — 다음 날 작업도 아무것도 안 함(토큰은 15분 — 다시 받음)
    const later = await login(server, "demo-admin")
    expect(
      (
        await put(server, later, "/api/rules/rule-opening/enabled", {
          revision: 2,
          enabled: false,
        })
      ).status
    ).toBe(200)
    const before = run(server, "rule-opening")
    await clock.advance(at("03:59", "2026-12-18") - clock.now())
    expect(run(server, "rule-opening")).toBe(before)
  })

  test("AR-17 오늘 이미 지난 시각으로 고치면 오늘은 돌지 않음", async () => {
    const { server, clock, token } = await beforeOpening()
    expect(
      (
        await put(server, token, "/api/rules/rule-opening/enabled", {
          revision: 1,
          enabled: false,
        })
      ).status
    ).toBe(200)
    await clock.advance(at("09:10") - clock.now())
    // 08:50에 받은 토큰은 15분이 지나 끝났다 — 다시 받는다(끝난 토큰이면 401로 아무것도 바뀌지 않아 시험이 헛돈다)
    const later = await login(server, "demo-admin")
    expect(
      (
        await put(server, later, "/api/rules/rule-opening/enabled", {
          revision: 2,
          enabled: true,
        })
      ).status
    ).toBe(200)
    expect(
      (
        await put(server, later, "/api/rules/rule-opening", {
          ...OPENING,
          revision: 3,
          condition: { kind: "openingTime", time: "09:05" },
        })
      ).status
    ).toBe(200)
    // 다음 04:00 되돌림 앞까지 — 오늘 09:05는 이미 지났다
    await clock.advance(at("03:59", "2026-12-18") - clock.now())
    expect(run(server, "rule-opening")).toBeUndefined()
  })

  test("AR-18 같은 규칙 · 같은 날 두 번 돌지 않음(돈 뒤 같은 날 뒤 시각으로 고쳐도)", async () => {
    const { server, clock, token } = await beforeOpening()
    await clock.advance(at("09:00:01") - clock.now())
    const first = run(server, "rule-opening")!
    await put(server, token, "/api/rules/rule-opening", {
      ...OPENING,
      revision: 1,
      condition: { kind: "openingTime", time: "09:20" },
    })
    await clock.advance(at("09:30") - clock.now())
    expect(run(server, "rule-opening")).toBe(first)
  })

  test("사람이 정할 것 9번 — 손 조작이 앞서는 방은 영업 시작에도 그대로 둠", async () => {
    const { server, clock } = await beforeOpening()
    server.world().store.manualOverride.set("room-a", "rsv-seed-1")
    await clock.advance(at("09:00:01") - clock.now())
    const a = run(server, "rule-opening")!.rooms.find(
      (x) => x.roomId === "room-a"
    )!
    expect(a).toMatchObject({ note: "손 조작이 앞서 그대로 둠", commands: [] })
    expect(powers(server)).toEqual(["off", "off", "off"])
  })
})

/** 09:21 — 회의실 A 예약이 시작돼 켜짐 · 사람 0명으로 둔 때 */
async function emptyRoom() {
  const { server, clock } = await start({ periodicReports: true })
  await clock.advance(at("09:21") - clock.now())
  expect(powers(server)).toEqual(["on", "on", "on"])
  server.setPeople("room-a", 0)
  await server.idle()
  const token = await login(server, "demo-admin")
  return { server, clock, token, t0: clock.now() }
}

async function walk(clock: FakeClock, to: number) {
  // 1초 보고가 이어지게 20초씩(한 번에 건너뛰면 「알 수 없음」으로 셈이 다시 시작)
  while (clock.now() < to)
    await clock.advance(Math.min(20_000, to - clock.now()))
}

describe("재실 0명 규칙(AR-19 - AR-22)", () => {
  test("AR-23 덧 — 0명 규칙이 먼저 다 끈 뒤 예약이 끝나면 종료 기록 글은 「이미 꺼져 있어 그대로 둠」(끈 것이 없는데 「끔」이라 적지 않음)", async () => {
    const { server, clock, t0 } = await emptyRoom()
    await walk(clock, t0 + 11 * 60_000)
    expect(powers(server)).toEqual(["off", "off", "off"])
    const store = server.world().store
    const end = () =>
      store.automationLog.find((e) => e.roomId === "room-a" && e.kind === "end")
    while (!end() && clock.now() < t0 + 3 * 60 * 60_000)
      await walk(clock, clock.now() + 10 * 60_000)
    expect(end()).toMatchObject({
      commands: [],
      note: "이미 꺼져 있어 그대로 둠",
    })
  })

  test("AR-13 시드 0명 규칙 — 10분 뒤 끔 · 기록에 규칙 ID · 수정 순번", async () => {
    const { server, clock, t0 } = await emptyRoom()
    await walk(clock, t0 + 9 * 60_000)
    expect(emptyOffs(server)).toEqual([])
    await walk(clock, t0 + 11 * 60_000)
    expect(powers(server)).toEqual(["off", "off", "off"])
    expect(emptyOffs(server)).toMatchObject([
      {
        ruleId: "rule-empty",
        ruleRevision: 1,
        reservationId: "rsv-seed-1",
        note: "재실 0명 10분 — 끔",
      },
    ])
  })

  test("AR-23 덧 — 체크인 없이 풀릴 때 0명 규칙이 이미 다 껐으면 기록 글은 「체크인이 없어 풂 — 이미 꺼져 있어 그대로 둠」", async () => {
    // 08:50에 뜸 → 시드 예약 rsv-seed-1(회의실 A)은 09:10 시작 · 사람 0명이라 체크인이 없어 10분 뒤 풀림 · 0명 규칙은 3분
    const { server, clock } = await start({
      periodicReports: true,
      at: at("08:50"),
    })
    server.setPeople("room-a", 0)
    await server.idle()
    const token = await login(server, "demo-admin")
    await put(server, token, "/api/rules/rule-empty", {
      name: "재실 0명 3분",
      condition: { kind: "emptyFor", minutes: 3 },
      roomIds: ["room-a"],
      kinds: ["light", "hvac"],
      revision: 1,
    })
    await walk(clock, at("09:40"))
    const store = server.world().store
    expect(
      store.automationLog.find(
        (e) => e.roomId === "room-a" && e.kind === "release"
      )
    ).toMatchObject({
      commands: [],
      note: "체크인이 없어 풂 — 이미 꺼져 있어 그대로 둠",
    })
  })

  test("AR-19 분을 바꾸면 곧바로 새 분으로 셈(사람이 정할 것 7번)", async () => {
    const { server, clock, token, t0 } = await emptyRoom()
    await walk(clock, t0 + 2 * 60_000)
    await put(server, token, "/api/rules/rule-empty", {
      name: "재실 0명 3분",
      condition: { kind: "emptyFor", minutes: 3 },
      roomIds: ["room-a"],
      kinds: ["light", "hvac"],
      revision: 1,
    })
    await walk(clock, t0 + 2 * 60_000 + 50_000)
    expect(emptyOffs(server)).toEqual([])
    await walk(clock, t0 + 4 * 60_000)
    expect(emptyOffs(server)).toMatchObject([
      { ruleRevision: 2, note: "재실 0명 3분 — 끔" },
    ])
  })

  test("AR-20 분을 바꾼 규칙(3분)도 「알 수 없음」 동안 안 끔(15분 끊김 — S-38 꼴)", async () => {
    const { server, clock, token, t0 } = await emptyRoom()
    expect(
      (
        await put(server, token, "/api/rules/rule-empty", {
          name: "재실 0명 3분",
          condition: { kind: "emptyFor", minutes: 3 },
          roomIds: ["room-a"],
          kinds: ["light", "hvac"],
          revision: 1,
        })
      ).status
    ).toBe(200)
    expect(
      (
        await api(server, "/api/faults", {
          token,
          body: { deviceId: "room-a-occ", scenario: "long-sensor-silence" },
        })
      ).status
    ).toBe(200)
    // 3분이 지나도, 14분이 지나도 「알 수 없음」 동안은 끄지 않는다
    for (const minutes of [4, 14]) {
      await walk(clock, t0 + minutes * 60_000 + 1000)
      expect({
        minutes,
        view: occupancyView(
          server.world().store.occupancy.get("room-a"),
          clock.now()
        ),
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

  test("AR-20 분을 바꾼 규칙(3분)도 「알 수 없음」을 지나면 셈을 다시 시작(60초 끊김 — S-36 꼴)", async () => {
    const { server, clock, token, t0 } = await emptyRoom()
    expect(
      (
        await put(server, token, "/api/rules/rule-empty", {
          name: "재실 0명 3분",
          condition: { kind: "emptyFor", minutes: 3 },
          roomIds: ["room-a"],
          kinds: ["light", "hvac"],
          revision: 1,
        })
      ).status
    ).toBe(200)
    // 재실 센서가 60초 말을 멈춤(S-36과 같은 시나리오) — 31초 뒤 「알 수 없음」
    expect(
      (
        await api(server, "/api/faults", {
          token,
          body: { deviceId: "room-a-occ", scenario: "sensor-silence" },
        })
      ).status
    ).toBe(200)
    await walk(clock, t0 + 31_000)
    expect(
      occupancyView(server.world().store.occupancy.get("room-a"), clock.now())
    ).toBe("unknown")
    // 「0명」이 처음 보고된 때부터 3분이 지나도 끄지 않는다(그 사이 「알 수 없음」이었다)
    await walk(clock, t0 + 3 * 60_000 + 5000)
    expect(emptyOffs(server)).toEqual([])
    expect(powers(server)).toEqual(["on", "on", "on"])
    // 다시 보고가 온 때(60초 뒤)부터 새로 세어 3분 — 그때 끈다
    await walk(clock, t0 + 60_000 + 3 * 60_000 + 5000)
    const offs = emptyOffs(server)
    expect(offs).toMatchObject([{ ruleRevision: 2, note: "재실 0명 3분 — 끔" }])
    expect(offs[0]!.at).toBeGreaterThanOrEqual(t0 + 60_000 + 3 * 60_000)
  })

  test("AR-20 분을 바꾼 규칙(3분)도 손 조작이 앞서는 동안 안 끔(D-026)", async () => {
    const { server, clock, token, t0 } = await emptyRoom()
    await put(server, token, "/api/rules/rule-empty", {
      name: "재실 0명 3분",
      condition: { kind: "emptyFor", minutes: 3 },
      roomIds: ["room-a"],
      kinds: ["light", "hvac"],
      revision: 1,
    })
    server.world().store.manualOverride.set("room-a", "rsv-seed-1")
    await walk(clock, t0 + 6 * 60_000)
    expect(emptyOffs(server)).toEqual([])
    expect(powers(server)).toEqual(["on", "on", "on"])
  })

  test("AR-20 분을 바꾼 규칙(3분)도 30초 넘게 늦은 「0명」은 셈에 쓰지 않음(late-zero 35초 — S-34 · S-49 꼴)", async () => {
    // 09:21 — 회의실 A 예약이 시작돼 켜짐 · 사람 3명(시드)
    const { server, clock } = await start({ periodicReports: true })
    await walk(clock, at("09:21"))
    expect(powers(server)).toEqual(["on", "on", "on"])
    const token = await login(server, "demo-admin")
    expect(
      (
        await put(server, token, "/api/rules/rule-empty", {
          name: "재실 0명 3분",
          condition: { kind: "emptyFor", minutes: 3 },
          roomIds: ["room-a"],
          kinds: ["light", "hvac"],
          revision: 1,
        })
      ).status
    ).toBe(200)
    // 다음 0명 보고를 35초 붙잡았다 보냄(만든 때는 붙잡기 시작) — 붙잡은 사이 사람이 나감
    expect(
      (
        await api(server, "/api/faults", {
          token,
          body: { deviceId: "room-a-occ", scenario: "late-zero" },
        })
      ).status
    ).toBe(200)
    const held = clock.now()
    server.setPeople("room-a", 0)
    await server.idle()
    await walk(clock, held + 35_000 + 1000)
    const late = server.world().store.occupancy.get("room-a")!
    expect(late.count).toBe(0)
    // 늦은 0명의 만든 때(붙잡기 시작)에서 3분 + 10초 — 늦은 보고로 셌다면 이미 껐다
    await walk(clock, held + 3 * 60_000 + 10_000)
    expect(emptyOffs(server)).toEqual([])
    expect(powers(server)).toEqual(["on", "on", "on"])
    // 그 뒤 첫 정상 보고(붙잡기 끝 + 1초 안)부터 3분이 지나면 끔 · 기록에 바뀐 규칙의 수정 순번
    await walk(clock, held + 36_000 + 3 * 60_000 + 2000)
    const offs = emptyOffs(server)
    expect(offs).toMatchObject([{ ruleRevision: 2, note: "재실 0명 3분 — 끔" }])
    expect(offs[0]!.at).toBeGreaterThanOrEqual(held + 35_000 + 3 * 60_000)
    expect(powers(server)).toEqual(["off", "off", "off"])
  })

  test("AR-21 끈 동안은 안 끔 · 다시 켠 뒤 그때부터 셈(몰아 돌리지 않음)", async () => {
    const { server, clock, token, t0 } = await emptyRoom()
    await put(server, token, "/api/rules/rule-empty/enabled", {
      revision: 1,
      enabled: false,
    })
    await walk(clock, t0 + 15 * 60_000)
    expect(emptyOffs(server)).toEqual([])
    const later = await login(server, "demo-admin")
    await put(server, later, "/api/rules/rule-empty/enabled", {
      revision: 2,
      enabled: true,
    })
    const on = clock.now()
    await walk(clock, on + 9 * 60_000)
    expect(emptyOffs(server)).toEqual([])
    await walk(clock, on + 11 * 60_000)
    expect(emptyOffs(server)).toHaveLength(1)
  })

  test("AR-22 자동화가 켠 빈 방 — 켠 때부터 셈해 10분 뒤 끔(사람이 정할 것 8번)", async () => {
    // 회의실 D — 예약이 없는 동안(풀림 · 종료 자동화가 끼지 않음) 08:30부터 빈 방 · 09:00 영업 시작 규칙이 켬
    const { server, clock } = await start({
      periodicReports: true,
      at: at("08:30"),
    })
    server.setPeople("room-d", 0)
    await server.idle()
    const roomD = [...server.world().store.devices.values()]
      .filter(
        (d) =>
          d.roomId === "room-d" && (d.kind === "light" || d.kind === "hvac")
      )
      .map((d) => d.id)
    await walk(clock, at("09:00:30"))
    expect(powers(server, roomD).every((p) => p === "on")).toBe(true)
    await walk(clock, at("09:09:30"))
    expect(powers(server, roomD).every((p) => p === "on")).toBe(true)
    await walk(clock, at("09:11"))
    expect(powers(server, roomD).every((p) => p === "off")).toBe(true)
    expect(
      server
        .world()
        .store.automationLog.filter(
          (e) => e.kind === "emptyOff" && e.roomId === "room-d"
        )
        .map((e) => e.at)
    ).toEqual([at("09:10")])
  })
})

/** 자동화가 회의실 A 기기에 낸 명령(예약 자동화 기록 + 규칙 실행 기록) — [때, 까닭, 전원] */
function roomACommands(server: SimulatorServer) {
  const store = server.world().store
  const out: [number, string, string][] = []
  for (const e of store.automationLog)
    if (e.roomId === "room-a")
      for (const c of e.commands) out.push([e.at, e.kind, c.power])
  for (const [id, r] of store.ruleRuns)
    for (const room of r.rooms)
      if (room.roomId === "room-a")
        for (const c of room.commands) out.push([r.at, id, c.power])
  return out
}

describe("예약 자동화와 맞물림(AR-23)", () => {
  test("AR-23 영업 시작 켜기와 예약 시작 켜기가 같은 때 · 예약 종료 끄기와 0명 끄기가 겹쳐도 끝 상태가 같고 깜박임 없음 · 기록이 따로 남음", async () => {
    // 08:50에 뜸 → 시드 예약 rsv-seed-1(회의실 A)은 09:10-10:10. 영업 시작 규칙을 09:10으로 옮겨 겹치게 한다
    const { server, clock } = await start({
      periodicReports: true,
      at: at("08:50"),
    })
    server.setPeople("room-a", 2)
    await server.idle()
    const token = await login(server, "demo-admin")
    expect(
      (
        await put(server, token, "/api/rules/rule-opening", {
          ...OPENING,
          revision: 1,
          condition: { kind: "openingTime", time: "09:10" },
        })
      ).status
    ).toBe(200)
    await walk(clock, at("09:10:05"))
    expect(powers(server)).toEqual(["on", "on", "on"])
    const store = server.world().store
    // 기록이 따로 — 예약 시작 기록 하나 · 영업 시작 규칙 실행 기록(회의실 A 칸) 하나
    expect(
      store.automationLog
        .filter((e) => e.roomId === "room-a" && e.kind === "start")
        .map((e) => e.reservationId)
    ).toEqual(["rsv-seed-1"])
    expect(
      run(server, "rule-opening")?.rooms.some((x) => x.roomId === "room-a")
    ).toBe(true)
    // 깜박임 없음 — 켜는 때에 끄는 명령이 없다(명령은 목표 상태 「켜짐」뿐)
    expect(roomACommands(server).map((c) => c[2])).not.toContain("off")
    // 10:00부터 사람 0명 → 10:10 예약 종료 끄기와 재실 0명 10분 끄기가 겹침
    await walk(clock, at("10:00"))
    server.setPeople("room-a", 0)
    await server.idle()
    await walk(clock, at("10:12"))
    expect(powers(server)).toEqual(["off", "off", "off"])
    expect(
      store.automationLog
        .filter((e) => e.roomId === "room-a" && e.kind === "end")
        .map((e) => e.reservationId)
    ).toEqual(["rsv-seed-1"])
    // 10:00 뒤 회의실 A에 낸 명령은 모두 「꺼짐」 — 껐다 다시 켜는 깜박임이 없다
    expect(
      roomACommands(server)
        .filter((c) => c[0] >= at("10:00"))
        .map((c) => c[2])
    ).not.toContain("on")
  })
})

describe("다시 뜸 · 처음 상태로(AR-24 · AR-25)", () => {
  test("AR-24 다시 뜬 뒤 — 멈춘 사이 지난 영업 시작 09:00은 돌지 않음 · 실행 기록 없음 · 규칙은 시드", async () => {
    // 09:00:30에 뜸(그 앞의 09:00에는 서버가 없었다)
    const { server, clock } = await start({ at: at("09:00:30") })
    const token = await login(server, "demo-admin")
    expect(
      (await rules(server, token)).map((r) => [r.id, r.revision, r.lastRun])
    ).toEqual([
      ["rule-opening", 1, null],
      ["rule-empty", 1, null],
    ])
    // 다음 04:00 되돌림 앞까지 — 지난 09:00을 몰아 돌리지 않는다
    await clock.advance(at("03:59", "2026-12-18") - clock.now())
    expect(run(server, "rule-opening")).toBeUndefined()
    expect(
      (await rules(server, await login(server, "demo-admin")))[0]!.lastRun
    ).toBeNull()
  })

  test("AR-24 · AR-25 처음 상태로 → 새 세대 · 시드 둘로 · 편집 · 만든 규칙 · 실행 기록 사라짐 · 뜨기 전 지난 시각은 돌지 않음", async () => {
    const { server, clock, token } = await beforeOpening()
    await clock.advance(at("09:00:01") - clock.now())
    await api(server, "/api/rules", {
      token,
      body: { ...OPENING, name: "덧 규칙" },
    })
    await put(server, token, "/api/rules/rule-empty/enabled", {
      revision: 1,
      enabled: false,
    })
    expect(
      (await api(server, "/api/admin/reset", { token, body: {} })).status
    ).toBe(200)
    const fresh = await login(server, "demo-admin")
    const after = await rules(server, fresh)
    expect(after.map((r) => [r.id, r.enabled, r.revision, r.lastRun])).toEqual([
      ["rule-opening", true, 1, null],
      ["rule-empty", true, 1, null],
    ])
    // 뜬 때(09:00:01 뒤) 앞의 09:00은 다시 돌지 않는다
    await clock.advance(at("09:30") - clock.now())
    expect(run(server, "rule-opening")).toBeUndefined()
  })
})

describe("같은 입력 같은 결과(AR-27)", () => {
  test("AR-27 같은 시드 · 같은 시험 시계로 두 번 → 규칙 실행 기록 같음", async () => {
    const once = async () => {
      const { server, clock } = await beforeOpening()
      await clock.advance(at("09:00:01") - clock.now())
      const r = run(server, "rule-opening")!
      return JSON.stringify({
        at: r.at,
        rooms: r.rooms.map((x) => [
          x.roomId,
          x.note,
          x.kept,
          x.commands.map((c) => [c.deviceId, c.power, c.commandId]),
        ]),
      })
    }
    expect(await once()).toBe(await once())
  })
})
