// 판정 표 03 S-57 — 예약 규칙 R1-R4(사람 계정의 만들기 · 바꾸기 · 연장 · 계약 1.5.0 CR-06)
// 날짜는 서버 시계(뜬 때 T0 = 2026-12-17 09:00)에서 잰 상대 날짜 · 판정은 core checkBookingRules(C-12)
import { describe, expect, test } from "vitest"
import { seoulDate, seoulInstant, toSeoulIso } from "@vso/core"
import { api, login, start, trialToken, type ApiResult } from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

const DAY = 24 * 60 * 60 * 1000

/** 서버 지금에서 days일 뒤 날짜의 그 시각(Asia/Seoul) */
function day(server: SimulatorServer, days: number, time: string): string {
  return toSeoulIso(
    seoulInstant(seoulDate(server.clock.now() + days * DAY), time)
  )
}

const shape = (r: ApiResult) => [
  r.status,
  r.body.code,
  ((r.body.errors as { field: string }[] | undefined) ?? []).map(
    (e) => e.field
  ),
]

describe("S-57 예약 규칙 R1-R4", () => {
  test("S-57 만들기 — 넷 하나씩 400(칸 errors) · 받는 값 201", async () => {
    const { server } = await start()
    const token = await login(server, "demo-admin")
    const make = (startAt: string, endAt: string) =>
      api(server, "/api/reservations", {
        token,
        body: { roomId: "room-d", startAt, endAt },
      })
    // R2 15분 칸 — 분 · 초
    expect(
      shape(await make(day(server, 1, "10:59"), day(server, 1, "12:00")))
    ).toEqual([400, "BAD_STEP", ["startAt"]])
    expect(
      shape(await make(day(server, 1, "10:00"), day(server, 1, "11:00:30")))
    ).toEqual([400, "BAD_STEP", ["endAt"]])
    // R4 지난 시각(오늘 08:45 — 서버 지금 09:00)
    expect(
      shape(await make(day(server, 0, "08:45"), day(server, 0, "09:30")))
    ).toEqual([400, "BAD_PAST", ["startAt"]])
    // R3 오늘부터 7일 — 6일 뒤는 받고 7일 뒤는 400
    expect(
      shape(await make(day(server, 7, "10:00"), day(server, 7, "11:00")))
    ).toEqual([400, "BAD_RANGE", ["startAt"]])
    expect(
      (await make(day(server, 6, "23:45"), day(server, 7, "00:30"))).status
    ).toBe(201)
    // R1 4시간
    expect(
      shape(await make(day(server, 1, "13:00"), day(server, 1, "17:15")))
    ).toEqual([400, "BAD_LENGTH", ["endAt"]])
    expect(
      (await make(day(server, 1, "13:00"), day(server, 1, "17:00"))).status
    ).toBe(201)
    // 문구 — 이유 + 다음에 할 일(합니다체)
    const step = await make(day(server, 1, "10:10"), day(server, 1, "11:00"))
    expect(step.body.detail).toMatch(/15분 단위.*주십시오$/)
  })

  test("S-57 둘이 겹치면 enum 순서의 앞 코드 · 400이 409(겹침)보다 먼저", async () => {
    const { server } = await start()
    const token = await login(server, "demo-admin")
    const make = (startAt: string, endAt: string, roomId = "room-d") =>
      api(server, "/api/reservations", {
        token,
        body: { roomId, startAt, endAt },
      })
    // BAD_STEP > BAD_PAST
    expect(
      shape(await make(day(server, 0, "08:50"), day(server, 0, "09:30")))
    ).toEqual([400, "BAD_STEP", ["startAt"]])
    // BAD_PAST > BAD_LENGTH
    expect(
      shape(await make(day(server, 0, "08:00"), day(server, 0, "13:00")))
    ).toEqual([400, "BAD_PAST", ["startAt"]])
    // BAD_RANGE > BAD_LENGTH
    expect(
      shape(await make(day(server, 9, "08:00"), day(server, 9, "13:00")))
    ).toEqual([400, "BAD_RANGE", ["startAt"]])
    // BAD_ORDER(앞 코드) > BAD_STEP
    expect(
      shape(await make(day(server, 1, "12:10"), day(server, 1, "11:00")))
    ).toEqual([400, "BAD_ORDER", ["endAt"]])
    // 400 > 409 — 시드 회의실 C 11:00-12:00과 겹치는 칸 아닌 시각
    expect(
      shape(
        await make(day(server, 0, "11:10"), day(server, 0, "11:30"), "room-c")
      )
    ).toEqual([400, "BAD_STEP", ["startAt"]])
    expect(
      (await make(day(server, 0, "11:15"), day(server, 0, "11:30"), "room-c"))
        .status
    ).toBe(409)
  })

  test("S-57 바꾸기는 바뀐 값에만(시작을 그대로 두면 지난 시각 · 칸을 보지 않음) · 연장은 15의 배수 · 연장 뒤 4시간 · 키오스크는 그대로", async () => {
    const { server, clock } = await start()
    await clock.advance(25 * 60_000) // 09:25 — 시드 회의실 A 09:20-10:20 진행 중
    const token = await login(server, "demo-admin")
    const patch = (body: unknown) =>
      api(server, "/api/reservations/rsv-seed-1", {
        method: "PATCH",
        token,
        body,
      })
    const seedStart = toSeoulIso(seoulInstant("2026-12-17", "09:20"))
    // 시작 그대로(지났음) · 끝만 칸으로 → 200
    expect(
      (await patch({ startAt: seedStart, endAt: day(server, 0, "10:30") }))
        .status
    ).toBe(200)
    // 끝이 칸이 아님 → BAD_STEP(endAt)
    expect(
      shape(await patch({ startAt: seedStart, endAt: day(server, 0, "10:40") }))
    ).toEqual([400, "BAD_STEP", ["endAt"]])
    // 시작을 지난 시각으로 바꿈 → BAD_PAST
    expect(
      shape(
        await patch({
          startAt: day(server, 0, "09:15"),
          endAt: day(server, 0, "10:30"),
        })
      )
    ).toEqual([400, "BAD_PAST", ["startAt"]])
    // 연장 — 15의 배수 · 연장 뒤 4시간(09:20-10:30 → 13:20까지)
    const extend = (minutes: number) =>
      api(server, "/api/reservations/rsv-seed-1/extend", {
        token,
        body: { minutes },
      })
    expect(shape(await extend(20))).toEqual([400, "BAD_STEP", ["minutes"]])
    expect(shape(await extend(180))).toEqual([400, "BAD_LENGTH", ["minutes"]])
    expect(shape(await extend(0))).toEqual([400, "BAD_MINUTES", ["minutes"]])
    expect((await extend(165)).status).toBe(200)
    // 키오스크 즉시 예약(지금부터 — 칸이 아님) · 키오스크 연장 30분은 그대로
    await clock.advance(10 * 60_000) // 09:35 — 회의실 B 시드 끝남
    const kiosk = await trialToken(server)
    const k = await api(server, "/api/kiosk/reservations", {
      token: kiosk,
      body: { minutes: 60 },
    })
    expect(k.status).toBe(201)
    const kid = (k.body.reservation as { id: string }).id
    expect(
      (
        await api(server, `/api/reservations/${kid}/extend`, {
          token: kiosk,
          body: {},
        })
      ).status
    ).toBe(200)
  })
})
