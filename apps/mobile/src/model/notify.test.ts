// 판정 표 20(M-4 이상 발생 알림) — 어느 이상에 운영체제 알림을 낼지 고르는 함수를 고정한 사건 줄로(NT-27 같은 입력 같은 결과)
// NT-3 한 이상에 한 번 · NT-4 풀린 뒤 60초 안 다시 생김 · NT-5 한꺼번에 여럿 · NT-6 글 · NT-12 뒤에서 돌아옴 · NT-13 맞춤 전 · 세대 · NT-14 로컬
import type { Alert } from "@vso/core"
import type { Phase } from "@vso/realtime"
import { describe, expect, test } from "vitest"
import { ga } from "../messages.ts"
import { office, T0 } from "../testing/office.ts"
import {
  BATCH_OVER,
  FLAP_MS,
  keyOf,
  noteOf,
  NotifyPicker,
  type Note,
} from "./notify.ts"

const SEC = 1_000

function al(id: string, over: Partial<Alert> = {}): Alert {
  return {
    id,
    kind: "metric",
    deviceId: "room-a-env",
    roomId: "room-a",
    metric: "pm25",
    side: "high",
    worstValue: 58,
    repeats: 0,
    startedAt: T0,
    backInRangeAt: null,
    resolvedAt: null,
    lastOkAt: null,
    local: false,
    ...over,
  }
}

type Line = {
  readonly alerts: readonly Alert[]
  readonly phase?: Phase
  readonly generation?: string
  readonly local?: boolean
  readonly at?: number
}

/** 사건 줄을 차례로 넣고 줄마다 낸 알림 · 놓친 수 */
function run(lines: readonly Line[], picker = new NotifyPicker()) {
  return lines.map((l) =>
    picker.step({
      alerts: l.alerts,
      data: office({ generation: l.generation ?? "g1" }),
      phase: l.phase ?? "live",
      local: l.local ?? false,
      serverNow: l.at ?? T0,
    })
  )
}

const titles = (notes: readonly Note[]) => notes.map((n) => n.title)
const START: Line = { alerts: [] }

describe("NT-3 · NT-4 한 이상에 한 번", () => {
  test("NT-3 이어지는 동안 매초 다시 울리지 않음 · 풀렸다 다시 생기면(60초 뒤) 새 알림", () => {
    const a1 = al("a1")
    const out = run([
      START,
      { alerts: [a1], at: T0 + SEC },
      { alerts: [a1], at: T0 + 2 * SEC },
      { alerts: [{ ...a1, repeats: 1, worstValue: 70 }], at: T0 + 3 * SEC },
      { alerts: [{ ...a1, resolvedAt: T0 + 40 * SEC }], at: T0 + 40 * SEC },
      {
        alerts: [{ ...a1, resolvedAt: T0 + 40 * SEC }, al("a2")],
        at: T0 + 40 * SEC + FLAP_MS,
      },
    ])
    expect(out.map((o) => o.notes.length)).toEqual([0, 1, 0, 0, 0, 1])
    expect(out[5]!.notes[0]!.alertId).toBe("a2")
  })

  test("NT-4 경계에서 오락가락 — 풀린 뒤 60초 안에 같은 열쇠가 다시 생기면 울리지 않음(M-2에는 보임)", () => {
    const lines: Line[] = [START]
    // 30초마다 풀렸다 다시 생김 × 10 — 처음 한 번만
    for (let i = 0; i < 10; i++) {
      const at = T0 + i * 30 * SEC
      lines.push({ alerts: [al(`b${i}`, { startedAt: at })], at })
      lines.push({
        alerts: [al(`b${i}`, { startedAt: at, resolvedAt: at + 15 * SEC })],
        at: at + 15 * SEC,
      })
    }
    const notes = run(lines).flatMap((o) => o.notes)
    expect(notes.length).toBe(1)
  })

  test("NT-3 열쇠는 기기 · 방 · 종류 · 지표 — 같은 기기의 다른 지표는 따로", () => {
    expect(keyOf(al("x"))).not.toBe(keyOf(al("y", { metric: "humidity" })))
    expect(keyOf(al("x"))).toBe(keyOf(al("z", { startedAt: T0 + 99 })))
    const out = run([
      START,
      { alerts: [al("x"), al("y", { metric: "humidity", worstValue: 81 })] },
    ])
    expect(out[1]!.notes.length).toBe(2)
  })
})

describe("NT-5 한꺼번에 여럿", () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) =>
      al(`m${i}`, { deviceId: `dev-${i}`, roomId: "room-a" })
    )
  test(`한 번에 ${BATCH_OVER}건까지는 한 장씩 · 넘으면 한 장으로 묶음(누르면 M-2 맨 위)`, () => {
    expect(run([START, { alerts: many(BATCH_OVER) }])[1]!.notes.length).toBe(
      BATCH_OVER
    )
    const batch = run([START, { alerts: many(BATCH_OVER + 2) }])[1]!.notes
    expect(batch).toEqual([
      {
        title: `이상 ${BATCH_OVER + 2}건이 생겼습니다`,
        body: "눌러서 이상 알림 목록에서 봅니다",
        alertId: null,
      },
    ])
  })
})

describe("NT-12 · NT-13 · NT-14 언제 울리지 않는가", () => {
  test("앱을 연 첫 맞춤은 울리지 않음 — 이미 있던 이상은 M-2에 보인다 · 그 뒤 새 이상부터", () => {
    const out = run([
      { alerts: [al("a1")] },
      { alerts: [al("a1"), al("a2", { metric: "temperature" })] },
    ])
    expect(out.map((o) => o.notes.length)).toEqual([0, 1])
  })

  test("NT-13 맞춤이 끝나기 전(live가 아님)에는 고르지 않음 · 맞춘 뒤 새 이상이면 울림", () => {
    const out = run([
      START,
      { alerts: [al("a1")], phase: "fetching" },
      { alerts: [al("a1")], phase: "verifying" },
      { alerts: [al("a1")] },
    ])
    expect(out.map((o) => o.notes.length)).toEqual([0, 0, 0, 1])
  })

  test("NT-13 세대가 바뀌면 앞 세대 열쇠를 지우고 새 세대 전체 상태로 다시 고름", () => {
    const out = run([
      START,
      { alerts: [al("a1")] },
      { alerts: [al("n1")], generation: "g2" },
      { alerts: [al("n1")], generation: "g2" },
    ])
    expect(out.map((o) => o.notes.length)).toEqual([0, 1, 1, 0])
  })

  test("NT-12 뒤로 가 연결을 놓았다(released) 돌아오면 새 이상은 울리지 않고 건수만 · 앞서 열려 있던 것은 세지 않음 · 그 뒤 새 이상은 울림", () => {
    const picker = new NotifyPicker()
    const out = run(
      [
        START,
        { alerts: [al("a1")] },
        { alerts: [al("a1")], phase: "released" },
        { alerts: [al("a1")], phase: "connecting" },
        {
          alerts: [
            al("a1"),
            al("b1", { metric: "temperature" }),
            al("c1", {
              kind: "stale",
              metric: null,
              deviceId: "room-b-light-1",
            }),
          ],
        },
        {
          alerts: [
            al("a1"),
            al("b1", { metric: "temperature" }),
            al("c1", {
              kind: "stale",
              metric: null,
              deviceId: "room-b-light-1",
            }),
            al("d1", { metric: "humidity" }),
          ],
        },
      ],
      picker
    )
    expect(out.map((o) => o.notes.length)).toEqual([0, 1, 0, 0, 0, 1])
    expect(out.map((o) => o.missed)).toEqual([0, 0, 0, 0, 2, 2])
    picker.ackMissed()
    expect(
      picker.step({
        alerts: [],
        data: office(),
        phase: "live",
        local: false,
        serverNow: T0,
      }).missed
    ).toBe(0)
  })

  test("NT-14 로컬 시뮬레이션에서 생긴 이상은 운영체제 알림을 내지 않음", () => {
    const out = run([
      START,
      { alerts: [al("l1", { local: true })], local: true },
      {
        alerts: [
          al("l1", { local: true }),
          al("l2", { local: true, metric: "humidity" }),
        ],
        local: true,
      },
    ])
    expect(out.flatMap((o) => o.notes)).toEqual([])
  })
})

describe("NT-6 알림 글 — 방 · 기기 · 값 · 시각(한국 시간)", () => {
  const data = office()
  test("기준 지표 · 끊김 · 재실 알 수 없음", () => {
    expect(noteOf(al("a1"), data)).toEqual({
      title: "Room A 미세먼지가 기준을 넘었습니다",
      body: "Room A 환경 센서 · 58㎍/㎥ · 14:03:12",
      alertId: "a1",
    })
    expect(
      noteOf(
        al("w1", {
          deviceId: "lounge-outlet-1",
          roomId: null,
          metric: "outletWatts",
          worstValue: 2150,
        }),
        data
      ).title
    ).toBe("라운지 콘센트 전력이 기준을 넘었습니다")
    expect(
      noteOf(
        al("s1", {
          kind: "stale",
          metric: null,
          deviceId: "room-b-light-1",
          roomId: null,
        }),
        data
      )
    ).toEqual({
      title: "Room B 조명 1 연결이 끊겼습니다",
      body: "보고가 5초 넘게 오지 않습니다 · 14:03:12",
      alertId: "s1",
    })
    expect(
      noteOf(
        al("o1", {
          kind: "occupancyUnknown",
          metric: null,
          deviceId: null,
          roomId: "room-b",
        }),
        data
      ).title
    ).toBe("Room B 재실을 알 수 없습니다")
  })

  test("조사 이 · 가 — 받침이 있으면 「이」", () => {
    expect(["온도", "습도", "미세먼지", "콘센트 전력"].map(ga)).toEqual([
      "가",
      "가",
      "가",
      "이",
    ])
  })
})

test("NT-27 같은 사건 줄이면 같은 알림 목록", () => {
  const lines: Line[] = [
    START,
    { alerts: [al("a1")], at: T0 + SEC },
    { alerts: [al("a1"), al("b1", { metric: "humidity" })], at: T0 + 2 * SEC },
  ]
  expect(run(lines).map((o) => titles(o.notes))).toEqual(
    run(lines).map((o) => titles(o.notes))
  )
})
