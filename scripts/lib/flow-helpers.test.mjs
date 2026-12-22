// 흐름 E2E 리셋 도우미의 시계 옮김(`dailyResetShift`) — 하루 어느 때 돌려도 시드 예약이 한 날 안에 들고
// 매일 04:00 되돌림 한 시간 앞에서 시작하지 않는다(58 W3-70이 21:15 이후 늘 빨강이던 시각 의존 — 10 검증기록)
import assert from "node:assert/strict"
import { test } from "node:test"

import { createServer } from "node:http"

import {
  dailyResetShift,
  isWebkitUnloadFetch,
  keepInterception,
  NEVER_URL,
  nextDailyReset,
  SEED_SPAN_MS,
  simApi,
  waitFor,
} from "./flow-helpers.mjs"

const SEOUL = 9 * 3_600_000
const MIN = 60_000
/** 한국 시간 그날 0시(UTC ms) — 시험 날짜는 아무 날 */
const DAY0 = Date.parse("2026-12-19T00:00:00+09:00")
const seoulDayOf = (ms) => Math.floor((ms + SEOUL) / 86_400_000)

test("하루 모든 분 — 옮긴 뒤 시드 끝까지 같은 날 · 03:00-04:00에 시작하지 않음", () => {
  for (let m = 0; m < 24 * 60; m++) {
    const now = DAY0 + m * MIN
    const t0 = dailyResetShift(now)?.to ?? now
    assert.ok(t0 >= now, `${m}분 — 시계를 뒤로 옮김`)
    assert.equal(
      seoulDayOf(t0 + SEED_SPAN_MS),
      seoulDayOf(t0),
      `${m}분 — 시드 끝이 자정을 넘음`
    )
    const hour = Math.floor(((t0 + SEOUL) % 86_400_000) / 3_600_000)
    assert.notEqual(hour, 3, `${m}분 — 되돌림 한 시간 앞에서 시작`)
  }
})

test("옮기지 않아도 되는 낮에는 옮기지 않음(시계를 건드리는 모듈 수를 늘리지 않음)", () => {
  for (const hhmm of ["04:00", "09:00", "12:00", "18:59"]) {
    const [h, mm] = hhmm.split(":").map(Number)
    assert.equal(dailyResetShift(DAY0 + (h * 60 + mm) * MIN), undefined, hhmm)
  }
})

test("저녁 · 새벽은 다음 04:00:30으로", () => {
  const next0430 = DAY0 + 86_400_000 + 4 * 3_600_000 + 30_000
  assert.equal(dailyResetShift(DAY0 + 21 * 3_600_000 + 27 * MIN)?.to, next0430)
  assert.equal(dailyResetShift(DAY0 + 23 * 3_600_000 + 59 * MIN)?.to, next0430)
  assert.equal(
    dailyResetShift(DAY0 + 3 * 3_600_000 + 30 * MIN)?.to,
    DAY0 + 4 * 3_600_000 + 30_000
  )
})

test("웹킷 — 문서를 내리는 동안 막힌 같은 출처 fetch만 거름(다른 출처 · 다른 오류는 그대로)", () => {
  // Playwright 웹킷이 넘기는 꼴 그대로(name은 「http」 앞까지 — 첫 「:」에서 자름 · stack 첫 줄이 원문)
  const blocked = (url) => {
    const e = new Error("")
    e.name = "Fetch API cannot load http"
    e.message = `${url.slice(5)} due to access control checks.`
    e.stack = `Fetch API cannot load ${url} due to access control checks.\n    at unknown (x.js:1:1)`
    return e
  }
  const page = "http://127.0.0.1:4173/dashboard"
  assert.equal(
    isWebkitUnloadFetch(blocked("http://127.0.0.1:4173/api/anomalies"), page),
    true
  )
  assert.equal(
    isWebkitUnloadFetch(blocked("http://127.0.0.1:9999/api/anomalies"), page),
    false
  )
  assert.equal(
    isWebkitUnloadFetch(blocked("http://127.0.0.1:4173/api/x"), "about:blank"),
    false
  )
  assert.equal(
    isWebkitUnloadFetch(
      new Error("Unhandled Promise Rejection: TypeError: Load failed"),
      page
    ),
    false
  )
  assert.equal(
    isWebkitUnloadFetch(new TypeError("x is undefined"), page),
    false
  )
})

// 조건 한 번 읽기가 막히면 버리고 다시 읽는다 — 닫힌 대화상자의 글을 자동 대기로 읽어 바깥 한도를 다 쓰던 꼴(37 W3-6 · 검증기록 13 §11-13)
test("waitFor — 막힌 한 번 읽기를 버리고 다음 읽기로 참을 받는다", async () => {
  let calls = 0
  const fn = () => {
    calls += 1
    // 첫 읽기는 사라진 요소를 기다리듯 오래 막힘 · 둘째부터 참
    return calls === 1
      ? new Promise((r) => setTimeout(() => r(false), 3_000).unref())
      : true
  }
  const t = Date.now()
  assert.equal(
    await waitFor("주입", fn, { timeout: 1_000, every: 10, probe: 100 }),
    true
  )
  assert.ok(Date.now() - t < 1_000, `${Date.now() - t}ms`)
  assert.equal(calls, 2)
})

test("waitFor — 막힌 읽기만 되풀이되면 한도에서 까닭과 함께 실패", async () => {
  await assert.rejects(
    waitFor(
      "막힘",
      () => new Promise((r) => setTimeout(() => r(true), 2_000).unref()),
      {
        timeout: 300,
        every: 10,
        probe: 100,
      }
    ),
    /조건 한 번 읽기가 100ms 넘게 막혀 버림/
  )
})

test("keepInterception — 엔진을 가리지 않고 맞지 않는 route 하나(마지막 route를 걷어도 가로채기가 꺼지지 않게)", async () => {
  const routes = []
  await keepInterception({ route: async (url, h) => routes.push([url, h]) })
  assert.equal(routes.length, 1)
  assert.equal(routes[0][0], NEVER_URL)
  assert.equal(NEVER_URL.test("http://127.0.0.1/api/reservations"), false)
})

// ── 세대가 바뀌는 길마다 시드 「영업 시작 09:00」 규칙을 다시 끔(D-069) ──
// 가짜 simulator — 시험 시계(바탕 시각은 멈춰 둠 · 옮김 · 고정) · 매일 04:00 되돌림(새 세대 = 시드 규칙 켜짐) · 09:00 영업 시작(그 세대 규칙이
// 켜져 있으면 돎) · 관리자 초기화 · 처음 상태로. 옮김 하나가 04:00과 09:00을 함께 지나면 새 세대의 09:00이 끄기 전에 돈다(실제 서버와 같은 차례)

const HOUR = 3_600_000

async function fakeSim(base) {
  const st = {
    shift: 0,
    fixed: null,
    gen: 1,
    enabled: true,
    revision: 1,
    fired: [],
    posts: 0,
  }
  const now = () => st.fixed ?? base + st.shift
  const reseed = () => {
    st.gen += 1
    st.enabled = true
    st.revision = 1
  }
  const move = (to) => {
    const from = now()
    for (let t = nextDailyReset(from); t <= to; t += 86_400_000) {
      // 그 04:00 앞의 09:00들을 먼저(되돌림 전 세대) — 이 시험의 옮김은 하루 안이라 하나뿐
      reseed()
      const nine = t + 5 * HOUR
      if (nine <= to && st.enabled) st.fired.push(nine)
    }
  }
  const server = createServer(async (req, res) => {
    let body = ""
    for await (const c of req) body += c
    const json = body ? JSON.parse(body) : {}
    const send = (code, value) => {
      res.writeHead(code, { "content-type": "application/json" })
      res.end(value === undefined ? "" : JSON.stringify(value))
    }
    const route = `${req.method} ${req.url}`
    if (route === "GET /api/review/clock")
      return send(200, {
        now: new Date(now()).toISOString(),
        shiftMs: now() - base,
      })
    if (route === "POST /api/review/clock") {
      st.posts += 1
      const to =
        json.at != null ? Date.parse(json.at) : base + (json.shiftMs ?? 0)
      move(to)
      if (json.at != null) st.fixed = to
      else {
        st.fixed = null
        st.shift = json.shiftMs ?? 0
      }
      return send(200, { now: new Date(now()).toISOString() })
    }
    if (route === "POST /api/review/reset") {
      st.shift = 0
      st.fixed = null
      reseed()
      return send(204)
    }
    if (route === "POST /api/admin/reset") {
      reseed()
      return send(200, { generation: String(st.gen) })
    }
    if (route === "POST /api/login")
      return send(200, { token: `t${st.gen}`, generation: String(st.gen) })
    if (route === "GET /api/rules")
      return send(200, {
        rules: [
          { id: "rule-opening", enabled: st.enabled, revision: st.revision },
        ],
      })
    if (route === "PUT /api/rules/rule-opening/enabled") {
      if (json.revision !== st.revision)
        return send(409, { code: "RULE_CHANGED" })
      st.enabled = json.enabled
      st.revision += 1
      return send(200, {})
    }
    return send(404, { code: "ROUTE_NOT_FOUND" })
  })
  await new Promise((r) => server.listen(0, "127.0.0.1", r))
  return {
    st,
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((r) => server.close(r)),
  }
}

test("시계 옮김이 04:00 되돌림과 그 날 09:00을 함께 지나도 새 세대의 영업 시작이 돌지 않음(04:00:30에서 끄고 나머지)", async () => {
  const at0350 = DAY0 + 3 * HOUR + 50 * MIN
  const sim = await fakeSim(at0350)
  try {
    const api = simApi(sim.url)
    await api.shift(6 * HOUR) // 03:50 → 09:50
    assert.deepEqual(sim.st.fired, [])
    assert.equal(sim.st.enabled, false)
    assert.equal(sim.st.posts, 2) // 04:00:30에서 한 번 멈춤
    assert.equal(Date.parse((await api.clock()).now), at0350 + 6 * HOUR)
  } finally {
    await sim.close()
  }
})

test("04:00만 지나는 옮김은 한 번에 · 새 세대에서 끔 / 규칙을 보는 모듈(openingRule)은 그대로 — 끄지 않아 09:00이 돎", async () => {
  const at0350 = DAY0 + 3 * HOUR + 50 * MIN
  const sim = await fakeSim(at0350)
  try {
    await simApi(sim.url).shift(30 * MIN) // 03:50 → 04:20
    assert.equal(sim.st.posts, 1)
    assert.equal(sim.st.enabled, false)
  } finally {
    await sim.close()
  }
  const kept = await fakeSim(at0350)
  try {
    await simApi(kept.url, { openingRule: true }).shift(6 * HOUR)
    assert.deepEqual(kept.st.fired, [DAY0 + 9 * HOUR])
    assert.equal(kept.st.posts, 1)
  } finally {
    await kept.close()
  }
})

test("처음 상태로(저녁이면 다음 04:00:30으로 — 되돌림이 세대를 다시 바꿈) · 관리자 초기화 · 고정 시각 옮김 뒤 규칙 꺼짐", async () => {
  const sim = await fakeSim(DAY0 + 21 * HOUR)
  try {
    const api = simApi(sim.url)
    const r = await api.reset()
    assert.equal(r.movedPastDailyReset, true)
    assert.equal(sim.st.enabled, false)
    assert.equal(
      Date.parse((await api.clock()).now),
      DAY0 + 86_400_000 + 4 * HOUR + 30_000
    )
    await api.adminReset("t")
    assert.equal(sim.st.enabled, false)
    // 이미 꺼진 세대에서 다시 불러도 아무것도 안 함(수정 순번을 읽어 씀 — 409 없음)
    assert.equal(await api.openingRuleOff(), 0)
    await api.setClock({
      at: new Date(DAY0 + 2 * 86_400_000 + 9 * HOUR + MIN).toISOString(),
    })
    assert.deepEqual(sim.st.fired, [])
    assert.equal(sim.st.enabled, false)
  } finally {
    await sim.close()
  }
})
