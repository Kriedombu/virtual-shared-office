// 판정 표 03 S-67 - S-70 — 운영 기록(계약 1.11.0 CR-12 · 업계 대조 B12 · I7 · 화면 A-7 · A-8의 서버 몫)
// 제어 기록: 사람 · 자동화 명령 모두 · 권한 거절 한 줄 · 다시 보낸 것은 더하지 않음 · 결과가 서버 쪽 기록을 따라 고쳐짐 · 10분 뒤에도 남음 · 100건 · 관리자만 · 다시 뜨면 비움
// 오늘 회의실 사용: 오늘(Asia/Seoul) 경계 · 세대 안 · 예약 분 · 재실 있음 분(재실 표시가 바뀐 점) · 풀린 예약 수 · 관리자 · 운영자
// 시간은 가짜 시계(FakeClock)로 감는다 — 고정 sleep 없음
import { describe, expect, test } from "vitest"
import { seoulInstant, type Principal } from "@vso/core"
import {
  api,
  command,
  connect,
  generationOf,
  login,
  responses,
  start,
  trialToken,
  waitFor,
} from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

const at = (time: string, date = "2026-12-17") => seoulInstant(date, time)
const MIN = 60_000
const ADMIN: Principal = { role: "admin", userId: "demo-admin" }

type Entry = {
  id: string
  at: string
  actor: { kind: string; id: string; name: string | null; role: string | null }
  cause: {
    kind: string
    reservationId: string | null
    reservationTitle: string | null
    ruleId: string | null
    ruleName: string | null
  } | null
  deviceId: string
  roomId: string | null
  target: Record<string, unknown>
  commandId: string
  seq: number | null
  result: string
  reason: string | null
  resultAt: string
}

async function controlLog(server: SimulatorServer, token: string) {
  const r = await api(server, "/api/admin/control-log", { token })
  expect(r.status).toBe(200)
  return r.body as {
    generation: string
    limit: number
    entries: Entry[]
  }
}

/** 서버 접수 길에 곧바로(MQTT를 거치지 않음 — 줄 수 · 결과만 보는 시험) */
function submit(
  server: SimulatorServer,
  commandId: string,
  deviceId = "room-a-light-1",
  target: unknown = { power: "on" },
  principal: Principal = ADMIN
) {
  return server.intake.submit(principal, {
    commandId,
    deviceId,
    target,
    generation: generationOf(server),
  })
}

describe("S-67 제어 기록 — 사람 · 자동화 · 권한 거절 · 누가 · 까닭", () => {
  test("S-67 사람(MQTT) 명령 한 줄 · 같은 명령 ID로 다시 보내도 한 줄 · 자동화(영업 시작) 줄에 까닭 · 권한 거절도 한 줄 · 새것 먼저", async () => {
    const { server, clock } = await start({ at: at("08:59:50") })
    const token = await login(server, "demo-admin")
    const c = await connect(server, token)
    const body = {
      commandId: "c-person",
      target: { power: "on" },
      generation: generationOf(server),
    }
    await command(c, "room-b-light-1", body)
    await waitFor(
      () => responses(c, "c-person").some((m) => m.type === "accepted"),
      "접수 응답"
    )
    await command(c, "room-b-light-1", body)
    await waitFor(
      () =>
        responses(c, "c-person").filter((m) => m.type === "accepted").length ===
        2,
      "다시 보낸 접수 응답"
    )
    // 일반 사용자가 예약하지 않은 방의 기기 — FORBIDDEN(권한 거절 · 같은 ID로 두 번)
    const user: Principal = { role: "user", userId: "demo-user" }
    for (let i = 0; i < 2; i += 1)
      expect(
        submit(server, "c-denied", "room-b-light-2", { power: "on" }, user)
      ).toEqual({ ok: false, reason: "FORBIDDEN" })
    // 09:00 영업 시작 규칙 — 방 넷의 꺼진 조명 · 냉난방
    await clock.advance(at("09:00:01") - clock.now())
    const log = await controlLog(server, token)
    expect(log.limit).toBe(100)
    const person = log.entries.filter((e) => e.commandId === "c-person")
    expect(person).toHaveLength(1)
    expect(person[0]).toMatchObject({
      actor: {
        kind: "person",
        id: "demo-admin",
        name: "정하늘",
        role: "admin",
      },
      cause: null,
      deviceId: "room-b-light-1",
      roomId: "room-b",
      target: { power: "on" },
      seq: 1,
    })
    const denied = log.entries.filter((e) => e.commandId === "c-denied")
    expect(denied).toHaveLength(1)
    expect(denied[0]).toMatchObject({
      actor: { kind: "person", id: "demo-user", role: "user" },
      result: "rejected",
      reason: "FORBIDDEN",
      seq: null,
    })
    const auto = log.entries.filter((e) => e.actor.kind === "automation")
    expect(auto.length).toBeGreaterThan(0)
    for (const e of auto)
      expect(e).toMatchObject({
        actor: {
          kind: "automation",
          id: "system-automation",
          name: null,
          role: null,
        },
        cause: {
          kind: "openingTime",
          ruleId: "rule-opening",
          ruleName: "영업 시작 — 조명 · 냉난방 켜기",
          reservationId: null,
        },
        target: { power: "on" },
      })
    // 이미 켠 room-b-light-1은 영업 시작이 그대로 둠 — 자동화 줄에 없음
    expect(auto.some((e) => e.deviceId === "room-b-light-1")).toBe(false)
    // 새것 먼저 — 줄 ID 번호 내림
    const ids = log.entries.map((e) => Number(e.id.slice(4)))
    expect(ids).toEqual([...ids].sort((a, b) => b - a))
    expect(log.entries.at(-1)!.commandId).toBe("c-person")
  })

  test("S-67 실제 MQTT 길의 권한 거절(브로커 발행 허가 — PUBACK 135)도 한 줄 · 같은 ID로 다시 보내도 한 줄 · 꼴이 틀린 것 · 다른 세대 · 맞지 않는 목표는 남기지 않음", async () => {
    // 운영자(윤서진)는 동쪽 구역만 — 서쪽 회의실 C 기기는 브로커가 발행 허가에서 거절해 접수에 닿지 않는다(화면이 보내는 길)
    const { server } = await start({ at: at("10:00") })
    const token = await login(server, "demo-operator")
    const c = await connect(server, token)
    const gen = generationOf(server)
    const send = (commandId: string, target: unknown, generation = gen) =>
      command(c, "room-c-light-1", { commandId, target, generation })
    expect(await send("c-west", { power: "on" })).toBe(135)
    expect(await send("c-west", { power: "on" })).toBe(135)
    expect(await send("c-west-stale", { power: "on" }, "old-generation")).toBe(
      135
    )
    expect(await send("c-west-bad", { setpoint: 22 })).toBe(135)
    expect(await send("bad id!", { power: "on" })).toBe(135)
    const log = await controlLog(server, await login(server, "demo-admin"))
    expect(log.entries.map((e) => e.commandId)).toEqual(["c-west"])
    expect(log.entries[0]).toMatchObject({
      actor: {
        kind: "person",
        id: "demo-operator",
        name: "윤서진",
        role: "operator",
      },
      cause: null,
      deviceId: "room-c-light-1",
      roomId: "room-c",
      target: { power: "on" },
      seq: null,
      result: "rejected",
      reason: "FORBIDDEN",
    })
  })

  test("S-67 예약 시작 · 종료 자동화 줄 — 까닭에 예약 ID · 제목", async () => {
    // 시드 rsv-seed-1(회의실 A · 뜬 때 + 20분 - + 80분 · 「주간 회의」)
    const { server, clock } = await start({ at: at("10:00") })
    await clock.advance(21 * MIN)
    // 토큰은 15분 — 감은 뒤에 받음
    const log = await controlLog(server, await login(server, "demo-admin"))
    const starts = log.entries.filter((e) => e.cause?.kind === "start")
    expect(starts.map((e) => e.deviceId).sort()).toEqual([
      "room-a-hvac",
      "room-a-light-1",
      "room-a-light-2",
    ])
    for (const e of starts)
      expect(e.cause).toMatchObject({
        reservationId: "rsv-seed-1",
        reservationTitle: "주간 회의",
        ruleId: null,
      })
  })

  test("S-67 관리자만 — 운영자 · 일반 사용자 · 키오스크 403 · 토큰 없음 401", async () => {
    const { server } = await start()
    for (const id of ["demo-operator", "demo-user"]) {
      const t = await login(server, id)
      expect(
        (await api(server, "/api/admin/control-log", { token: t })).body.code
      ).toBe("FORBIDDEN")
    }
    const kiosk = await trialToken(server)
    expect(
      (await api(server, "/api/admin/control-log", { token: kiosk })).status
    ).toBe(403)
    expect((await api(server, "/api/admin/control-log")).status).toBe(401)
  })
})

describe("S-68 제어 기록의 결과 — 서버 쪽 명령 기록을 따라 고쳐짐 · 중복 기록(10분)과 따로 남음", () => {
  test("S-68 반영 확인 · 기기 실패 · 시간 초과(늦은 응답이 되살리지 않음) · 10분 뒤 중복 기록이 지워져도 줄과 결과 그대로", async () => {
    const { server, clock } = await start()
    const token = await login(server, "demo-admin")
    expect(submit(server, "c-ok", "room-c-light-1").ok).toBe(true)
    // 시연용 조명에 실패 응답 · 아주 늦은 응답
    await api(server, "/api/faults", {
      token,
      body: { deviceId: "room-a-light-1", scenario: "fail-response" },
    })
    expect(submit(server, "c-fail", "room-a-light-1").ok).toBe(true)
    await server.idle()
    await clock.advance(2000)
    let log = await controlLog(server, token)
    const of = (id: string) => log.entries.find((e) => e.commandId === id)!
    expect(of("c-ok")).toMatchObject({ result: "applied", reason: null })
    expect(of("c-fail").result).toBe("failed")
    expect(of("c-fail").reason).not.toBeNull()
    await api(server, "/api/faults", {
      token,
      body: { deviceId: "room-a-light-1", scenario: "very-slow-response" },
    })
    expect(
      submit(server, "c-slow", "room-a-light-1", { power: "off" }).ok
    ).toBe(true)
    const sentAt = clock.now()
    await server.idle()
    log = await controlLog(server, token)
    expect(of("c-slow").result).toBe("accepted")
    await clock.advance(6000)
    log = await controlLog(server, token)
    // 응답 기다림 5초가 지남 — 결과가 된 때는 기다림이 끝난 때
    expect(of("c-slow")).toMatchObject({ result: "timedOut" })
    expect(Date.parse(of("c-slow").resultAt)).toBe(sentAt + 5000)
    // 8초 뒤 늦게 온 응답 · 보고는 결과를 되살리지 않음(core C-2)
    await clock.advance(5000)
    log = await controlLog(server, token)
    expect(of("c-slow")).toMatchObject({ result: "timedOut" })
    // 중복 기록 10분이 지나 서버 쪽 기록이 지워져도 줄 · 결과는 남음
    await clock.advance(11 * MIN)
    const store = server.world().store
    expect(
      [...store.commands.values()].some((r) => r.commandId === "c-ok")
    ).toBe(false)
    log = await controlLog(server, await login(server, "demo-admin"))
    expect(of("c-ok").result).toBe("applied")
    expect(of("c-fail").result).toBe("failed")
  })
})

describe("S-69 제어 기록 100건 · 다시 뜨면 비움", () => {
  test("S-69 105건을 내면 최근 100건 · 가장 오래된 다섯은 버림 · 처음 상태로 뒤 빈 기록 · 새 세대", async () => {
    const { server } = await start()
    const token = await login(server, "demo-admin")
    for (let i = 1; i <= 105; i += 1)
      expect(
        submit(server, `c-${i}`, "room-d-light-1", {
          power: i % 2 ? "on" : "off",
        }).ok
      ).toBe(true)
    await server.idle()
    const log = await controlLog(server, token)
    expect(log.entries).toHaveLength(100)
    expect(log.entries[0]!.commandId).toBe("c-105")
    expect(log.entries.at(-1)!.commandId).toBe("c-6")
    expect(server.world().store.controlLog.size).toBe(100)
    const before = log.generation
    await server.reset()
    const after = await controlLog(server, await login(server, "demo-admin"))
    expect(after.generation).not.toBe(before)
    expect(after.entries).toEqual([])
  })
})

describe("S-70 오늘 회의실 사용 — 오늘(Asia/Seoul) · 세대 안 · 예약 분 · 재실 있음 분 · 풀린 예약", () => {
  type Usage = {
    date: string
    since: string
    until: string
    rooms: {
      roomId: string
      name: string
      reservations: number
      reservedMinutes: number
      presentMinutes: number
      releasedCount: number
    }[]
  }
  /** 재실 유효 30초 — 「있음」을 잇도록 20초마다 다시 보고(1초 주기 보고는 시험에서 꺼 둠) */
  async function keep(
    server: SimulatorServer,
    clock: { advance: (ms: number) => Promise<void> },
    roomId: string,
    ms: number
  ) {
    for (let t = 0; t < ms; t += 20_000) {
      await clock.advance(20_000)
      server.setPeople(roomId, 2)
      await server.idle()
    }
  }
  async function usage(server: SimulatorServer, userId = "demo-admin") {
    const r = await api(server, "/api/usage/today", {
      token: await login(server, userId),
    })
    expect(r.status).toBe(200)
    return r.body as unknown as Usage
  }

  test("S-70 예약 분은 지난 몫만 · 풀린 예약은 풀린 때까지 · 풀린 수 · 재실 있음 분 · 셈 구간은 뜬 때부터", async () => {
    const { server, clock } = await start({ at: at("10:00") })
    // 회의실 D에 2명(10:00-10:30) — 시드 예약 rsv-seed-4는 14:00부터라 체크인과 상관없음
    server.setPeople("room-d", 2)
    await server.idle()
    await keep(server, clock, "room-d", 30 * MIN)
    server.setPeople("room-d", 0)
    await server.idle()
    // 회의실 A rsv-seed-1(10:20-11:20)은 체크인이 없어 10:30에 풀림 · 회의실 B rsv-seed-2(09:30-10:30)는 뜬 때(10:00)부터 셈
    await clock.advance(30 * MIN) // 11:00
    const u = await usage(server)
    expect(u.date).toBe("2026-12-17")
    expect(u.since).toBe("2026-12-17T10:00:00+09:00")
    expect(u.until).toBe("2026-12-17T11:00:00+09:00")
    const room = (id: string) => u.rooms.find((r) => r.roomId === id)!
    expect(u.rooms.map((r) => r.roomId)).toEqual([
      "room-a",
      "room-b",
      "room-c",
      "room-d",
    ])
    expect(room("room-a")).toMatchObject({
      name: "회의실 A",
      reservations: 1,
      reservedMinutes: 10,
      releasedCount: 1,
    })
    expect(room("room-b")).toMatchObject({
      reservations: 1,
      reservedMinutes: 30,
    })
    // 회의실 C rsv-seed-3(12:00-13:00)은 오늘 남은 예약 — 수에는 들고 분은 0
    expect(room("room-c")).toMatchObject({
      reservations: 1,
      reservedMinutes: 0,
    })
    expect(room("room-d")).toMatchObject({
      reservations: 1,
      reservedMinutes: 0,
      presentMinutes: 30,
      releasedCount: 0,
    })
  })

  test("S-70 오늘 경계 — 자정을 넘으면 오늘 00:00부터 · 어제의 재실 · 예약 분은 세지 않음 · 처음 상태로 뒤 처음으로", async () => {
    const { server, clock } = await start({ at: at("23:30", "2026-12-16") })
    server.setPeople("room-d", 2)
    await server.idle()
    await keep(server, clock, "room-d", 45 * MIN) // 00:15
    let u = await usage(server)
    expect(u.date).toBe("2026-12-17")
    expect(u.since).toBe("2026-12-17T00:00:00+09:00")
    expect(u.rooms.find((r) => r.roomId === "room-d")!.presentMinutes).toBe(15)
    // 운영자도 봄 · 일반 사용자 · 키오스크 403 · 토큰 없음 401
    expect((await usage(server, "demo-operator")).date).toBe("2026-12-17")
    expect(
      (
        await api(server, "/api/usage/today", {
          token: await login(server, "demo-user"),
        })
      ).status
    ).toBe(403)
    expect(
      (
        await api(server, "/api/usage/today", {
          token: await trialToken(server),
        })
      ).status
    ).toBe(403)
    expect((await api(server, "/api/usage/today")).status).toBe(401)
    // 처음 상태로 — 새 세대의 뜬 때부터
    await server.reset()
    await clock.advance(5 * MIN)
    u = await usage(server)
    expect(u.since).toBe("2026-12-17T00:15:00+09:00")
    expect(u.rooms.every((r) => r.presentMinutes === 0)).toBe(true)
  })
})
