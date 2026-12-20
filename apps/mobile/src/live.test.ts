// 판정 표 15 MB-30-MB-37 · MB-31 — 받은 데이터 → 이상 알림(AlertFeed · core AlertBook) → 오늘 줄(todayLines). 시계는 기기 보고 시각(ServerClock)
// 실시간 연결 없이 데이터만 넣는다(같은 입력 같은 결과 — MB-56)
import {
  ANOMALY_RESOLVE_WAIT_MS,
  DEVICE_STALE_MS,
  topics,
  type DeviceValues,
} from "@vso/core"
import { describe, expect, test } from "vitest"
import { AlertFeed, ServerClock, topicsFor } from "./live.ts"
import { messages } from "./messages.ts"
import { todayLines } from "./model/alerts.ts"
import { T0, office, type OfficeInput } from "./testing/office.ts"

const t = messages.alerts
const env = (temperature: number, pm25 = 12): DeviceValues => ({
  kind: "envSensor",
  temperature,
  humidity: 45,
  pm25,
})
/** 모든 기기가 at에 보고한 데이터 */
const at = (ms: number, extra: OfficeInput = {}) => {
  const ids = [...office().devices.keys()]
  return office({
    ...extra,
    reportAt: Object.fromEntries(ids.map((id) => [id, ms])),
  })
}

/** 기기 모두가 매초 기준 안 값을 보고함(from-to 포함) */
function reportEachSecond(feed: AlertFeed, from: number, to: number) {
  for (let ms = from; ms <= to; ms += 1000)
    feed.observe(at(ms, { values: { "room-a-env": env(22) } }), false)
}

describe("ServerClock", () => {
  test("MB-30 감으면 때가 된 일을 시각 · 건 차례로 · 그 시각을 now로", () => {
    const c = new ServerClock()
    c.advance(1000)
    const seen: string[] = []
    c.after(20, () => seen.push(`b@${c.now()}`))
    c.after(10, () => seen.push(`a@${c.now()}`))
    c.after(20, () => seen.push(`c@${c.now()}`))
    c.advance(1015)
    expect(seen).toEqual(["a@1010"])
    c.advance(1100)
    expect(seen).toEqual(["a@1010", "b@1020", "c@1020"])
    expect(c.now()).toBe(1100)
  })

  test("MB-30 뒤로 감지 않는다", () => {
    const c = new ServerClock()
    c.advance(1000)
    c.advance(500)
    expect(c.now()).toBe(1000)
  })
})

describe("MB-30 · MB-32 알림 만들기", () => {
  test("MB-30 온도가 기준을 넘으면 열린 알림 · 위험 · 그 기기", () => {
    const feed = new AlertFeed()
    feed.observe(at(T0, { values: { "room-a-env": env(31) } }), false)
    const data = at(T0)
    const { lines, todayTotal } = todayLines(
      feed.list(),
      data,
      feed.serverNow()!,
      "all"
    )
    expect(todayTotal).toBe(1)
    expect(lines[0]).toMatchObject({
      kind: "metric",
      severity: "danger",
      state: "open",
      stateText: t.open,
      // 센서는 M-1 타일이 없어 그 방으로(MB-32)
      deviceId: null,
      roomId: "room-a",
      local: false,
    })
    expect(lines[0]!.title).toContain(messages.metrics.temperature.name)
  })

  test("MB-30 기준 안으로 돌아와도 해소 대기(30초) 동안은 「해소 확인 중」 → 매초 보고가 이어지면 풀림", () => {
    const feed = new AlertFeed()
    feed.observe(at(T0, { values: { "room-a-env": env(31) } }), false)
    feed.observe(at(T0 + 1000, { values: { "room-a-env": env(22) } }), false)
    let line = todayLines(feed.list(), at(T0), feed.serverNow()!, "all")
      .lines[0]!
    expect(line.state).toBe("waiting")
    reportEachSecond(
      feed,
      T0 + 2000,
      T0 + 1000 + ANOMALY_RESOLVE_WAIT_MS - 1000
    )
    expect(
      todayLines(feed.list(), at(T0), feed.serverNow()!, "all").lines[0]!.state
    ).toBe("waiting")
    reportEachSecond(
      feed,
      T0 + 1000 + ANOMALY_RESOLVE_WAIT_MS,
      T0 + 1000 + ANOMALY_RESOLVE_WAIT_MS
    )
    line = todayLines(feed.list(), at(T0), feed.serverNow()!, "all").lines[0]!
    expect(line.state).toBe("resolved")
    expect(line.severity).toBe("warning")
    expect(line.time).toContain("-")
  })

  test("MB-30 해소 대기 동안 보고가 끊긴 기기는 풀지 않는다(core AnomalyLog — 서버와 같은 규칙)", () => {
    const feed = new AlertFeed()
    feed.observe(at(T0, { values: { "room-a-env": env(31) } }), false)
    feed.observe(at(T0 + 1000, { values: { "room-a-env": env(22) } }), false)
    feed.observe(at(T0 + 1000 + ANOMALY_RESOLVE_WAIT_MS), false)
    expect(
      todayLines(feed.list(), at(T0), feed.serverNow()!, "all").lines[0]!.state
    ).not.toBe("resolved")
  })

  test("MB-30 끊김 — 가장 늦은 보고보다 DEVICE_STALE_MS 넘게 늦은 기기", () => {
    const feed = new AlertFeed()
    const ids = [...office().devices.keys()]
    const reportAt = Object.fromEntries(
      // 서버 시각 글은 초 단위 — 1초 넘게 더 늦게
      ids.map((id) => [id, T0 + DEVICE_STALE_MS + 1000])
    )
    feed.observe(
      office({ reportAt: { ...reportAt, "room-b-light-1": T0 } }),
      false
    )
    const lines = todayLines(
      feed.list(),
      at(T0),
      feed.serverNow()!,
      "stale"
    ).lines
    expect(lines.map((l) => l.deviceId)).toEqual(["room-b-light-1"])
    expect(lines[0]!.title).toBe(t.stale)
  })

  test("MB-33 재실 알 수 없음은 0명이 아님 — 방 알림 · 마지막 정상 보고", () => {
    const feed = new AlertFeed()
    feed.observe(
      at(T0, {
        occupancy: { "room-a": { view: "unknown", lastOkAt: T0 - 40_000 } },
      }),
      false
    )
    const line = todayLines(
      feed.list(),
      at(T0),
      feed.serverNow()!,
      "occupancyUnknown"
    ).lines[0]!
    expect(line.title).toBe(t.occupancyUnknown)
    expect(line.roomId).toBe("room-a")
    expect(line.deviceId).toBeNull()
    expect(line.extra).toBe(t.lastOk("14:02:32"))
  })

  test("MB-36 로컬 시뮬레이션에서 생긴 알림은 local", () => {
    const feed = new AlertFeed()
    feed.observe(at(T0, { values: { "room-a-env": env(31) } }), true)
    expect(
      todayLines(feed.list(), at(T0), feed.serverNow()!, "all").lines[0]!.local
    ).toBe(true)
  })

  test("MB-34 미세먼지 알림은 웹 기준 도움말과 같은 뜻의 한 줄(지침은 8시간 평균 · 알림은 지금 값) · 다른 알림은 없음", () => {
    const feed = new AlertFeed()
    feed.observe(at(T0, { values: { "room-a-env": env(22, 80) } }), false)
    const pm = todayLines(feed.list(), at(T0), feed.serverNow()!, "pm25")
    expect(pm.lines[0]!.note).toBe(t.pm25Note)
    const feed2 = new AlertFeed()
    feed2.observe(at(T0, { values: { "room-a-env": env(31) } }), false)
    const temp = todayLines(feed2.list(), at(T0), feed2.serverNow()!, "all")
    expect(temp.lines[0]!.note).toBeNull()
  })

  test("MB-35 뒤에 있던 동안 이어진 이상 — 돌아와 맞춘 뒤 같은 알림이 「이어지는 중」으로 다시 보임(새 알림으로 갈라지지 않음)", () => {
    const feed = new AlertFeed()
    feed.observe(at(T0, { values: { "room-a-env": env(31) } }), false)
    // 앱이 뒤로 가 60초 동안 아무것도 받지 않음 → 돌아와 맞춘 첫 데이터도 기준 밖
    feed.observe(at(T0 + 60_000, { values: { "room-a-env": env(31) } }), false)
    const r = todayLines(feed.list(), at(T0), feed.serverNow()!, "all")
    const temps = r.lines.filter((l) => l.kind === "metric")
    expect(temps).toHaveLength(1)
    expect(temps[0]!.state).toBe("open")
    expect(temps[0]!.stateText).toBe(t.open)
  })

  test("MB-35 뒤에 있던 동안 생긴 이상은 모른다 — 돌아와 처음 본 때부터로 적힘", () => {
    const feed = new AlertFeed()
    feed.observe(at(T0, { values: { "room-a-env": env(22) } }), false)
    feed.observe(at(T0 + 60_000, { values: { "room-a-env": env(31) } }), false)
    const a = feed.list().find((x) => x.kind === "metric")!
    expect(a.startedAt).toBe(T0 + 60_000)
  })

  test("MB-32 누르면 — 제어할 수 있는 기기의 알림은 그 기기 시트 · 센서 알림은 그 방의 M-1(시트 없음 — M-1은 제어 기기만)", () => {
    const feed = new AlertFeed()
    const reportAt = Object.fromEntries(
      [...office().devices.keys()].map((id) => [id, T0])
    )
    feed.observe(
      office({
        values: { "room-a-env": env(31) },
        reportAt: {
          ...reportAt,
          "room-a-light-1": T0 - DEVICE_STALE_MS - 1000,
        },
      }),
      false
    )
    const lines = todayLines(
      feed.list(),
      at(T0),
      feed.serverNow()!,
      "all"
    ).lines
    const sensor = lines.find((l) => l.kind === "metric")!
    expect(sensor.deviceId).toBeNull()
    expect(sensor.roomId).toBe("room-a")
    expect(sensor.place).toBe(office().rooms.get("room-a")!.name)
    const stale = lines.find((l) => l.kind === "stale")!
    expect(stale.deviceId).toBe("room-a-light-1")
    expect(stale.roomId).toBe("room-a")
  })

  test("MB-32 거르기 — 고른 종류가 0건이면 lines 0 · 오늘 전체는 그대로", () => {
    const feed = new AlertFeed()
    feed.observe(at(T0, { values: { "room-a-env": env(31) } }), false)
    const r = todayLines(feed.list(), at(T0), feed.serverNow()!, "pm25")
    expect(r.lines).toEqual([])
    expect(r.todayTotal).toBe(1)
  })

  test("MB-31 「오늘」만 — 어제 풀린 알림은 빠진다", () => {
    const feed = new AlertFeed()
    feed.observe(at(T0, { values: { "room-a-env": env(31) } }), false)
    reportEachSecond(feed, T0 + 1000, T0 + 1000 + ANOMALY_RESOLVE_WAIT_MS)
    expect(feed.list()[0]!.resolvedAt).not.toBeNull()
    const nextDay = T0 + 24 * 60 * 60 * 1000
    expect(todayLines(feed.list(), at(T0), nextDay, "all").todayTotal).toBe(0)
  })

  test("MB-51 세대가 바뀌면 앞 세대 알림을 버린다", () => {
    const feed = new AlertFeed()
    feed.observe(at(T0, { values: { "room-a-env": env(31) } }), false)
    feed.observe(at(T0 + 1000, { generation: "g2" }), false)
    expect(feed.list()).toEqual([])
  })

  test("MB-56 같은 데이터 · 같은 모드는 다시 넣지 않는다", () => {
    const feed = new AlertFeed()
    const data = at(T0, { values: { "room-a-env": env(31) } })
    feed.observe(data, false)
    const first = feed.list()
    feed.observe(data, false)
    expect(feed.list()).toEqual(first)
    feed.observe(undefined, false)
    expect(feed.list()).toEqual(first)
  })
})

describe("구독 주제", () => {
  test("MB-26 관리자 · 운영자는 층 와일드카드 · 일반 사용자는 기기마다 + 방마다 재실 · 예약", () => {
    const data = office()
    const admin = topicsFor("admin", data)
    expect(admin).toContain(topics.floorStates("f3"))
    expect(admin).toContain(topics.occupancy("room-a"))
    expect(admin).toContain(topics.reservation("room-b"))
    const user = topicsFor("user", data)
    expect(user).toContain(topics.state("f3", "room-a-light-1"))
    expect(user).not.toContain(topics.floorStates("f3"))
    expect(topicsFor("user", undefined)).toEqual([])
  })
})
