// 공개 데모 채움(B-17 · 바깥 검토 R-4 · D-122) — 언제 들어와도 진행 중 예약 · 다가올 예약 · 기준 넘은 기기 한 대 · 회의실 B 빈 칸
import { seoulInstant } from "@vso/core"
import { describe, expect, test } from "vitest"

import {
  FILL_ANOMALY_DEVICE_ID,
  FILL_CHECK_MS,
  FILL_ROOM_IDS,
  UPCOMING_WITHIN_MS,
} from "../src/demo-fill.ts"
import { RESERVATIONS } from "../src/seed.ts"
import type { SimulatorServer } from "../src/server.ts"
import { api, login, start } from "./helpers.ts"

type Row = {
  id: string
  roomId: string
  startAt: string
  endAt: string
  status: string
  automation: { kind: string }[]
}
type AnomalyRow = {
  deviceId: string
  metric: string
  resolvedAt: string | null
}

const MINUTE = 60 * 1000
const SEED_IDS = new Set(RESERVATIONS.map((r) => r.id))

async function view(server: SimulatorServer, now: number) {
  const token = await login(server, "demo-admin")
  const state = (await api(server, "/api/state", { token })).body as {
    reservations: Row[]
    rooms: { id: string; occupancy: { view: string; count: number | null } }[]
  }
  const anomalies = (await api(server, "/api/anomalies", { token })).body
    .anomalies as AnomalyRow[]
  const live = state.reservations.filter(
    (r) => r.status !== "cancelled" && r.status !== "released"
  )
  const inFill = live.filter((r) => FILL_ROOM_IDS.includes(r.roomId))
  const at = (s: string) => Date.parse(s)
  return {
    token,
    state,
    ongoing: inFill.filter((r) => at(r.startAt) <= now && now < at(r.endAt)),
    upcoming: inFill.filter(
      (r) => at(r.startAt) > now && at(r.startAt) <= now + UPCOMING_WITHIN_MS
    ),
    // 회의실 B에는 시드 예약 말고 채운 것이 없어야 함(체험 빈 칸)
    roomBFilled: state.reservations.filter(
      (r) => r.roomId === "room-b" && !SEED_IDS.has(r.id)
    ),
    openAnomaly: anomalies.filter(
      (a) =>
        a.deviceId === FILL_ANOMALY_DEVICE_ID &&
        a.metric === "pm25" &&
        a.resolvedAt === null
    ),
  }
}

function expectFilled(v: Awaited<ReturnType<typeof view>>, label: string) {
  expect(v.ongoing.length, `${label} 진행 중`).toBeGreaterThanOrEqual(1)
  expect(v.upcoming.length, `${label} 다가올`).toBeGreaterThanOrEqual(1)
  expect(v.openAnomaly.length, `${label} 기준 넘은 기기`).toBe(1)
  expect(v.roomBFilled, `${label} 회의실 B`).toEqual([])
}

describe("B-17 공개 데모 채움(R-4)", () => {
  // 2026-12-28은 월요일 · 2026-12-26은 토요일
  const times: [string, number][] = [
    ["평일 10:00", seoulInstant("2026-12-28", "10:00")],
    ["평일 13:00", seoulInstant("2026-12-28", "13:00")],
    ["평일 16:59", seoulInstant("2026-12-28", "16:59")],
    ["주말 13:00", seoulInstant("2026-12-26", "13:00")],
    ["자정 앞 23:50", seoulInstant("2026-12-28", "23:50")],
  ]
  for (const [label, at] of times)
    test(`B-17 ${label}에 뜸 — 진행 중 · 다가올 예약 · 기준 넘은 기기 하나 · 회의실 B는 비움 · 진행 중 예약은 체크인 · 재실 있음`, async () => {
      const { server } = await start({ demo: true, at })
      const v = await view(server, at)
      expectFilled(v, label)
      const filled = v.ongoing.find((r) => !SEED_IDS.has(r.id))
      if (filled !== undefined) {
        expect(filled.status).toBe("inUse")
        // 시작 기록이 있어 화면이 「자동화가 실행되지 않았습니다」로 보이지 않음(web rooms model missedStart)
        expect(filled.automation.map((a) => a.kind)).toContain("start")
        const room = v.state.rooms.find((r) => r.id === filled.roomId)
        expect(room?.occupancy.view).toBe("present")
      }
    })

  // 이 시험은 주기 보고를 끈다(13시간 감기) — 재실 체크인이 없어 채운 다가올 예약은 시작 10분 뒤 풀리고 다음 점검에 다시 채워진다.
  // 실제 서버의 재실 체크인으로 풀리지 않는 것은 아래 「주기 보고 켬」 시험이 본다
  test("B-17 04:00에 다시 뜬 뒤 17:00까지 30분마다 — 늘 채워져 있음(끝남 · 풀림 뒤 다시 채움)", async () => {
    const at = seoulInstant("2026-12-28", "04:00")
    const { server, clock } = await start({ demo: true, at })
    for (let t = at; t <= seoulInstant("2026-12-28", "17:00");) {
      const v = await view(server, clock.now())
      expectFilled(v, new Date(clock.now()).toISOString())
      await clock.advance(30 * MINUTE)
      t = clock.now()
    }
  })

  test("B-17 주기 보고 켬 — 채운 다가올 예약이 시작되면 재실 체크인으로 「사용 중」 · 10분이 지나도 풀리지 않음", async () => {
    const at = seoulInstant("2026-12-28", "13:00")
    const { server, clock } = await start({
      demo: true,
      at,
      periodicReports: true,
    })
    const v = await view(server, at)
    // 시드의 다가올 예약을 모두 취소 → 다음 점검이 다가올 예약을 채움
    for (const r of v.upcoming)
      expect(
        (
          await api(server, `/api/reservations/${r.id}/cancel`, {
            token: v.token,
            body: {},
          })
        ).status
      ).toBe(200)
    await clock.advance(FILL_CHECK_MS)
    const filled = (await view(server, clock.now())).upcoming.find(
      (r) => !SEED_IDS.has(r.id)
    )
    expect(filled).toBeDefined()
    const startAt = Date.parse(filled!.startAt)
    await clock.advance(startAt - clock.now() + 11 * MINUTE)
    const r = server.world().store.reservations.get(filled!.id)!
    expect(r.released).toBe(false)
    expect(r.checkIn?.by).toBe("occupancy")
    expectFilled(await view(server, clock.now()), "시작 11분 뒤")
  })

  test("B-17 방문자가 채운 예약을 취소하면 다음 점검에 다시 채움", async () => {
    const at = seoulInstant("2026-12-28", "13:00")
    const { server, clock } = await start({ demo: true, at })
    const v = await view(server, at)
    for (const r of [...v.ongoing, ...v.upcoming]) {
      const res = await api(server, `/api/reservations/${r.id}/cancel`, {
        token: v.token,
        body: {},
      })
      expect(res.status).toBe(200)
    }
    const empty = await view(server, clock.now())
    expect(empty.ongoing.length + empty.upcoming.length).toBe(0)
    await clock.advance(FILL_CHECK_MS)
    expectFilled(await view(server, clock.now()), "취소 뒤")
  })

  test("B-17 데모가 아니면 채우지 않음 — 시드 예약뿐 · 이상 기록 없음", async () => {
    const at = seoulInstant("2026-12-28", "13:00")
    const { server } = await start({ at })
    const v = await view(server, at)
    expect(v.state.reservations.map((r) => r.id).sort()).toEqual(
      [...SEED_IDS].sort()
    )
    expect(v.openAnomaly).toEqual([])
  })
})
