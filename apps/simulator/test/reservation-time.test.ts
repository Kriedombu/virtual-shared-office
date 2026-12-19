// 판정 표 03 — 예약의 시간(S-24부터 S-28까지)
// 이 파일은 `pnpm test`가 서버 프로세스의 TZ를 바꿔(UTC · America/Los_Angeles · Pacific/Kiritimati) 세 번 돌린다 — S-28
import { describe, expect, test } from "vitest"
import { api, login, start } from "./helpers.ts"

type Case = {
  name: string
  body: Record<string, string>
  status: number
  startAt?: string
  endAt?: string
}

/** S-24부터 S-27까지 — 회의실 D · 2026-12-18(Asia/Seoul — 서버 시계 T0 2026-12-17 09:00의 다음 날 · 예약 규칙 R1-R4 안) · 시간대가 적힌 ISO 8601 */
async function runTimeCases() {
  const { server } = await start()
  const token = await login(server, "demo-admin")
  const post = (body: Record<string, string>) =>
    api(server, "/api/reservations", {
      token,
      body: { roomId: "room-d", title: "시간 규칙", ...body },
    })
  const cases: Case[] = []
  const record = async (name: string, body: Record<string, string>) => {
    const r = await post(body)
    const rsv = r.body.reservation as
      { startAt?: string; endAt?: string } | undefined
    cases.push({
      name,
      body,
      status: r.status,
      ...(rsv?.startAt ? { startAt: rsv.startAt, endAt: rsv.endAt } : {}),
    })
  }
  // S-24 잇단 예약
  await record("10-11", {
    startAt: "2026-12-18T10:00:00+09:00",
    endAt: "2026-12-18T11:00:00+09:00",
  })
  await record("11-12", {
    startAt: "2026-12-18T02:00:00Z",
    endAt: "2026-12-18T12:00:00+09:00",
  })
  // S-25 15분 겹침(15분 칸 — 10:59는 R2로 400 BAD_STEP · S-57)
  await record("10:45-12", {
    startAt: "2026-12-18T10:45:00+09:00",
    endAt: "2026-12-18T12:00:00+09:00",
  })
  // S-26 종료가 시작보다 이름 · 같음
  await record("거꾸로", {
    startAt: "2026-12-18T15:00:00+09:00",
    endAt: "2026-12-18T14:00:00+09:00",
  })
  await record("같음", {
    startAt: "2026-12-18T15:00:00+09:00",
    endAt: "2026-12-18T15:00:00+09:00",
  })
  // 시간대 없는 시각은 받지 않는다(운영체제 시간대에 기대지 않음)
  await record("시간대 없음", {
    startAt: "2026-12-18T16:00:00",
    endAt: "2026-12-18T17:00:00",
  })
  // S-27 자정을 넘김 → 한 예약 · 다음 날 00:00-00:30도 그 예약과 겹침
  await record("23:30-00:30", {
    startAt: "2026-12-18T23:30:00+09:00",
    endAt: "2026-12-19T00:30:00+09:00",
  })
  await record("다음 날 00:00-00:30", {
    startAt: "2026-12-19T00:00:00+09:00",
    endAt: "2026-12-19T00:30:00+09:00",
  })
  await record("다음 날 00:30-01:00", {
    startAt: "2026-12-19T00:30:00+09:00",
    endAt: "2026-12-19T01:00:00+09:00",
  })
  const list = await api(server, "/api/reservations", { token })
  const made = (
    list.body.reservations as {
      roomId: string
      title: string
      startAt: string
      endAt: string
    }[]
  )
    .filter((r) => r.roomId === "room-d" && r.title === "시간 규칙")
    .map((r) => `${r.startAt}/${r.endAt}`)
  return {
    cases: cases.map((c) => [
      c.name,
      c.status,
      c.startAt ?? null,
      c.endAt ?? null,
    ]),
    made,
  }
}

/** TZ와 상관없이 같아야 하는 결과 */
const EXPECTED = {
  cases: [
    ["10-11", 201, "2026-12-18T10:00:00+09:00", "2026-12-18T11:00:00+09:00"],
    ["11-12", 201, "2026-12-18T11:00:00+09:00", "2026-12-18T12:00:00+09:00"],
    ["10:45-12", 409, null, null],
    ["거꾸로", 400, null, null],
    ["같음", 400, null, null],
    ["시간대 없음", 400, null, null],
    [
      "23:30-00:30",
      201,
      "2026-12-18T23:30:00+09:00",
      "2026-12-19T00:30:00+09:00",
    ],
    ["다음 날 00:00-00:30", 409, null, null],
    [
      "다음 날 00:30-01:00",
      201,
      "2026-12-19T00:30:00+09:00",
      "2026-12-19T01:00:00+09:00",
    ],
  ],
  made: [
    "2026-12-18T10:00:00+09:00/2026-12-18T11:00:00+09:00",
    "2026-12-18T11:00:00+09:00/2026-12-18T12:00:00+09:00",
    "2026-12-18T23:30:00+09:00/2026-12-19T00:30:00+09:00",
    "2026-12-19T00:30:00+09:00/2026-12-19T01:00:00+09:00",
  ],
}

describe("예약의 시간", () => {
  test("S-24 10:00-11:00과 11:00-12:00 → 둘 다 됨", async () => {
    const { cases } = await runTimeCases()
    expect(cases.slice(0, 2)).toEqual(EXPECTED.cases.slice(0, 2))
  })

  test("S-25 10:00-11:00과 10:45-12:00 → 뒤가 충돌로 거절", async () => {
    const { cases } = await runTimeCases()
    expect(cases[2]).toEqual(["10:45-12", 409, null, null])
  })

  test("S-26 종료가 시작보다 이름 → 거절", async () => {
    const { cases } = await runTimeCases()
    expect(cases.slice(3, 6)).toEqual(EXPECTED.cases.slice(3, 6))
  })

  test("S-27 자정을 넘기는 예약 → 한 예약으로 다뤄짐", async () => {
    const { cases, made } = await runTimeCases()
    expect(cases.slice(6)).toEqual(EXPECTED.cases.slice(6))
    expect(made.filter((m) => m.startsWith("2026-12-18T23:30"))).toEqual([
      "2026-12-18T23:30:00+09:00/2026-12-19T00:30:00+09:00",
    ])
  })

  test(`S-28 서버 프로세스 TZ=${process.env.TZ ?? "(없음)"}에서 S-24부터 S-27까지 → 결과 같음`, async ({
    annotate,
  }) => {
    const result = await runTimeCases()
    await annotate(
      `TZ=${process.env.TZ ?? "(없음)"} · 운영체제 오프셋(분)=${new Date(Date.UTC(2026, 11, 18)).getTimezoneOffset()}`
    )
    expect(result).toEqual(EXPECTED)
  })
})
