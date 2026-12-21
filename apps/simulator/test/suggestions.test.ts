// 판정 표 19 — 승인형 제안의 서버 몫(SG-8 · SG-9 · SG-10 - SG-18 · SG-23 겹침 · 통합+)
// 시드 제안 셋(seed.ts SUGGESTIONS — 모의 분석 결과): sg-empty-minutes(rule-empty 10 → 5분) · sg-opening-time(rule-opening 09:00 → 08:30)
// · sg-empty-outlet(rule-empty 기기 종류에 콘센트). 모두 제안됨 · 규칙 수정 순번 1에서 만든 것
import { describe, expect, test } from "vitest"
import { seoulInstant } from "@vso/core"
import { api, login, start } from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

const at = (time: string, date = "2026-12-17") => seoulInstant(date, time)

type RuleView = {
  id: string
  revision: number
  enabled: boolean
  condition: unknown
  kinds: string[]
  lastRun: { at: string; ruleRevision: number } | null
}
type SuggestionView = {
  id: string
  status: string
  stale: boolean
  ruleRevision: number
  history: { kind: string; at: string; by: { name: string } | null }[]
}

async function rules(server: SimulatorServer, token: string) {
  return (await api(server, "/api/rules", { token })).body.rules as RuleView[]
}

async function suggestions(server: SimulatorServer, token: string) {
  return (await api(server, "/api/suggestions", { token })).body
    .suggestions as SuggestionView[]
}

const suggestion = async (server: SimulatorServer, token: string, id: string) =>
  (await suggestions(server, token)).find((s) => s.id === id)!

const decide = (
  server: SimulatorServer,
  token: string,
  id: string,
  what: "approve" | "reject",
  key?: string
) =>
  api(server, `/api/suggestions/${id}/${what}`, {
    method: "POST",
    token,
    ...(key === undefined ? {} : { headers: { "Idempotency-Key": key } }),
  })

const run = (server: SimulatorServer, id: string) =>
  server.world().store.ruleRuns.get(id)

/** 08:20에 뜬 서버 — 영업 시작 제안(08:30)을 적용하면 오늘 돌 수 있다 */
async function early() {
  const { server, clock } = await start({ at: at("08:20") })
  const token = await login(server, "demo-admin")
  return { server, clock, token }
}

describe("승인 전 · 모의 분석 결과의 출처(SG-8 · SG-9)", () => {
  test("SG-8 제안이 셋 있어도 승인 전에는 규칙 목록 · 수정 순번 · 자동화 동작이 그대로 · 거절한 제안도 같음", async () => {
    const { server, clock, token } = await early()
    expect(
      (await suggestions(server, token)).map((s) => [s.id, s.status, s.stale])
    ).toEqual([
      ["sg-empty-minutes", "proposed", false],
      ["sg-opening-time", "proposed", false],
      ["sg-empty-outlet", "proposed", false],
    ])
    expect(
      (await rules(server, token)).map((r) => [
        r.id,
        r.revision,
        r.condition,
        r.kinds,
      ])
    ).toEqual([
      [
        "rule-opening",
        1,
        { kind: "openingTime", time: "09:00" },
        ["light", "hvac"],
      ],
      ["rule-empty", 1, { kind: "emptyFor", minutes: 10 }, ["light", "hvac"]],
    ])
    expect(
      (await decide(server, token, "sg-opening-time", "reject")).status
    ).toBe(200)
    // 제안의 08:30에는 돌지 않고 시드 09:00에 수정 순번 1로 돎
    await clock.advance(at("08:59:59") - clock.now())
    expect(run(server, "rule-opening")).toBeUndefined()
    await clock.advance(at("09:00:01") - clock.now())
    expect(run(server, "rule-opening")).toMatchObject({
      at: at("09:00"),
      ruleRevision: 1,
    })
    const after = await rules(server, await login(server, "demo-admin"))
    expect(after.map((r) => [r.id, r.revision])).toEqual([
      ["rule-opening", 1],
      ["rule-empty", 1],
    ])
  })

  test("SG-9 같은 시드 · 같은 시각에서 뜬 서버 둘의 제안이 같음(세대 빼고)", async () => {
    const a = await early()
    const b = await early()
    expect(await suggestions(a.server, a.token)).toEqual(
      await suggestions(b.server, b.token)
    )
  })
})

describe("승인 → 적용 · 거절(SG-10 - SG-17)", () => {
  test("SG-10 · SG-17 관리자 승인 → 규칙 칸이 「후」 값 · 수정 순번 +1 · 적용됨 · 이력(누가 · 한국 시간) · 옛 작업은 아무것도 안 함 · 새 시각에 새 수정 순번으로 돎", async () => {
    const { server, clock, token } = await early()
    const stale0 = server.world().automation.staleJobs
    await clock.advance(at("08:21") - clock.now())
    const ok = await decide(server, token, "sg-opening-time", "approve")
    expect(ok.status).toBe(200)
    expect(ok.body).toMatchObject({
      rule: {
        id: "rule-opening",
        revision: 2,
        condition: { kind: "openingTime", time: "08:30" },
      },
      suggestion: { id: "sg-opening-time", status: "applied", stale: false },
      overlaps: [],
    })
    const s = await suggestion(server, token, "sg-opening-time")
    expect(s.history).toEqual([
      { kind: "proposed", at: "2026-12-17T08:20:00+09:00", by: null },
      {
        kind: "approved",
        at: "2026-12-17T08:21:00+09:00",
        by: { userId: "demo-admin", name: expect.any(String) },
      },
      {
        kind: "applied",
        at: "2026-12-17T08:21:00+09:00",
        by: { userId: "demo-admin", name: expect.any(String) },
      },
    ])
    expect(s.history[1]!.by!.name.length).toBeGreaterThan(0)
    // 화면 A-4가 읽는 규칙 목록에도 같은 값
    expect((await rules(server, token))[0]).toMatchObject({
      revision: 2,
      condition: { kind: "openingTime", time: "08:30" },
    })
    await clock.advance(at("08:30:01") - clock.now())
    expect(run(server, "rule-opening")).toMatchObject({
      at: at("08:30"),
      ruleRevision: 2,
    })
    // 옛 09:00 작업은 실행 직전에 다시 읽어 아무것도 안 함
    const first = run(server, "rule-opening")
    await clock.advance(at("09:00:01") - clock.now())
    expect(run(server, "rule-opening")).toBe(first)
    expect(server.world().automation.staleJobs).toBe(stale0 + 1)
    const view = (await rules(server, await login(server, "demo-admin")))[0]!
    expect(view.lastRun).toMatchObject({
      at: "2026-12-17T08:30:00+09:00",
      ruleRevision: 2,
    })
  })

  test("SG-11 적용 도중 실패 → 500 · 규칙 · 제안 모두 그대로(반쯤 남지 않음) · 같은 키로 다시 보내면 적용", async () => {
    let failing = true
    const { server, clock } = await start({
      at: at("08:20"),
      suggestionFault: () => {
        if (failing) throw new Error("시험 — 적용 도중 실패")
      },
    })
    void clock
    const token = await login(server, "demo-admin")
    const bad = await decide(
      server,
      token,
      "sg-empty-minutes",
      "approve",
      "k-1"
    )
    expect(bad.status).toBe(500)
    expect(bad.body).toMatchObject({ code: "INTERNAL" })
    expect((await rules(server, token))[1]).toMatchObject({
      revision: 1,
      condition: { kind: "emptyFor", minutes: 10 },
    })
    const s = await suggestion(server, token, "sg-empty-minutes")
    expect([s.status, s.history.length]).toEqual(["proposed", 1])
    failing = false
    const ok = await decide(server, token, "sg-empty-minutes", "approve", "k-1")
    expect(ok.status).toBe(200)
    expect((await rules(server, token))[1]).toMatchObject({
      revision: 2,
      condition: { kind: "emptyFor", minutes: 5 },
    })
  })

  test("SG-12 거절 → 거절됨 · 이력 · 규칙 그대로", async () => {
    const { server, token } = await early()
    const before = await rules(server, token)
    const r = await decide(server, token, "sg-empty-outlet", "reject")
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ status: "rejected", stale: false })
    const s = await suggestion(server, token, "sg-empty-outlet")
    expect(s.history.map((e) => [e.kind, e.by?.name === undefined])).toEqual([
      ["proposed", true],
      ["rejected", false],
    ])
    expect(await rules(server, token)).toEqual(before)
  })

  test("SG-13 운영자가 승인 · 거절 → 403 · 규칙 · 제안 그대로(보기는 됨)", async () => {
    const { server, token } = await early()
    const operator = await login(server, "demo-operator")
    const before = await rules(server, token)
    const list = await suggestions(server, operator)
    expect(list).toHaveLength(3)
    for (const what of ["approve", "reject"] as const) {
      const r = await decide(server, operator, "sg-empty-minutes", what)
      expect(r.status).toBe(403)
      expect(r.body).toMatchObject({ code: "FORBIDDEN" })
    }
    expect(await rules(server, token)).toEqual(before)
    expect(await suggestions(server, token)).toEqual(list)
  })

  test("SG-14 「승인」을 두 번(같은 키) → 규칙이 한 번만 바뀜 · 두 번째는 처음 응답 그대로", async () => {
    const { server, token } = await early()
    const a = await decide(server, token, "sg-empty-minutes", "approve", "same")
    const b = await decide(server, token, "sg-empty-minutes", "approve", "same")
    expect([a.status, b.status]).toEqual([200, 200])
    expect(b.body).toEqual(a.body)
    expect((await rules(server, token))[1]!.revision).toBe(2)
    expect(
      (await suggestion(server, token, "sg-empty-minutes")).history
    ).toHaveLength(3)
  })

  test("SG-15 다른 관리자가 먼저 승인 · 거절 → 뒤 요청 409 SUGGESTION_FINISHED · 규칙이 두 번 바뀌지 않음(동시에 보내도)", async () => {
    const { server, token } = await early()
    const other = await login(server, "demo-admin")
    const both = await Promise.all([
      decide(server, token, "sg-empty-minutes", "approve", "a"),
      decide(server, other, "sg-empty-minutes", "approve", "b"),
    ])
    expect(both.map((r) => r.status).sort()).toEqual([200, 409])
    expect(both.find((r) => r.status === 409)!.body).toMatchObject({
      code: "SUGGESTION_FINISHED",
    })
    expect((await rules(server, token))[1]!.revision).toBe(2)
    await decide(server, token, "sg-opening-time", "reject")
    const late = await decide(server, other, "sg-opening-time", "approve")
    expect(late.status).toBe(409)
    expect(late.body).toMatchObject({ code: "SUGGESTION_FINISHED" })
    expect((await rules(server, token))[0]!.revision).toBe(1)
  })

  test("SG-16 제안 뒤 규칙이 바뀜 → 낡은 제안 · 승인 409 RULE_CHANGED · 사람이 고친 값 그대로 · 거절은 됨", async () => {
    const { server, token } = await early()
    const fixed = await api(server, "/api/rules/rule-empty", {
      method: "PUT",
      token,
      body: {
        name: "재실 0명 15분 — 전원 차단",
        condition: { kind: "emptyFor", minutes: 15 },
        roomIds: ["room-a", "room-b", "room-c", "room-d"],
        kinds: ["light", "hvac"],
        revision: 1,
      },
    })
    expect(fixed.status).toBe(200)
    const list = await suggestions(server, token)
    expect(list.map((s) => [s.id, s.stale])).toEqual([
      ["sg-empty-minutes", true],
      ["sg-opening-time", false],
      ["sg-empty-outlet", true],
    ])
    const r = await decide(server, token, "sg-empty-minutes", "approve")
    expect(r.status).toBe(409)
    expect(r.body).toMatchObject({ code: "RULE_CHANGED" })
    expect((await rules(server, token))[1]).toMatchObject({
      revision: 2,
      condition: { kind: "emptyFor", minutes: 15 },
    })
    const rej = await decide(server, token, "sg-empty-minutes", "reject")
    expect(rej.status).toBe(200)
    // 끝난 제안은 낡음이 없다
    expect(rej.body).toMatchObject({ status: "rejected", stale: false })
  })

  test("SG-23(서버) 같은 방에 같은 목표 상태로 켜진 다른 규칙이 있으면 overlaps에 그 방 — 적용은 됨", async () => {
    const { server, token } = await early()
    const made = await api(server, "/api/rules", {
      token,
      body: {
        name: "회의실 C 빈 방 30분",
        condition: { kind: "emptyFor", minutes: 30 },
        roomIds: ["room-c"],
        kinds: ["outlet"],
      },
    })
    expect(made.status).toBe(201)
    const r = await decide(server, token, "sg-empty-minutes", "approve")
    expect(r.status).toBe(200)
    expect(r.body).toMatchObject({ overlaps: ["room-c"] })
    // 켜기 규칙(영업 시작)은 다른 목표 상태 — 겹침 아님
    const o = await decide(server, token, "sg-opening-time", "approve")
    expect(o.body).toMatchObject({ overlaps: [] })
  })
})

describe("다시 뜸 · 처음 상태로(SG-18)", () => {
  test("SG-18 처음 상태로 → 새 세대 · 제안 · 규칙이 시드로 · 승인 · 적용 · 거절 이력 사라짐", async () => {
    const { server, token } = await early()
    const seed = await suggestions(server, token)
    const gen = server.world().store.generation
    await decide(server, token, "sg-empty-minutes", "approve")
    await decide(server, token, "sg-opening-time", "reject")
    expect(
      (await api(server, "/api/admin/reset", { token, body: {} })).status
    ).toBe(200)
    expect(server.world().store.generation).not.toBe(gen)
    const fresh = await login(server, "demo-admin")
    const after = await suggestions(server, fresh)
    expect(
      after.map((s) => [s.id, s.status, s.stale, s.history.length])
    ).toEqual(seed.map((s) => [s.id, "proposed", false, 1]))
    expect((await rules(server, fresh)).map((r) => r.revision)).toEqual([1, 1])
  })
})
