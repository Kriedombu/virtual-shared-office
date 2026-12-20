// 흐름 E2E 리셋 도우미의 시계 옮김(`dailyResetShift`) — 하루 어느 때 돌려도 시드 예약이 한 날 안에 들고
// 매일 04:00 되돌림 한 시간 앞에서 시작하지 않는다(58 W3-70이 21:15 이후 늘 빨강이던 시각 의존 — 10 검증기록)
import assert from "node:assert/strict"
import { test } from "node:test"

import {
  dailyResetShift,
  isWebkitUnloadFetch,
  SEED_SPAN_MS,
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
