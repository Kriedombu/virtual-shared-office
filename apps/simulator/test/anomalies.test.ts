// 판정 표 03 — 이상 기록 · 확인(S-61-S-65 · 계약 1.6.0 CR-07 · 판정 표 07 「사람이 정할 것」 12 · 13 · 18번)
// 값은 시험 약속 「기기 값 넣기」로 넣는다(검토 모드 · 늦춤 0). 해소 대기 · 끊김은 1초 주기 보고를 켜고 가짜 시계로 감는다
// 시드(뜬 때 09:00): 일반 사용자는 회의실 A(rsv-seed-1) · C(rsv-seed-3)를 예약함 — 회의실 B · D는 볼 수 없음. 운영자는 동쪽 구역(z-east — 회의실 A · B)
import { describe, expect, test } from "vitest"
import { toSeoulIso, type Device } from "@vso/core"
import { ANOMALY_KEEP, AnomalyLog, RESOLVE_WAIT_MS } from "../src/anomalies.ts"
import { api, login, start, trialToken, waitFor } from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

type Row = {
  id: string
  deviceId: string
  roomId: string | null
  metric: string
  side: string
  limit: number
  startedAt: string
  worstValue: number
  repeats: number
  backInRangeAt: string | null
  resolvedAt: string | null
  ack: { userId: string; name: string; role: string; at: string } | null
}

/** 검토 모드 · 늦춤 0 · 1초 주기 보고 켬(해소 대기의 끊김 판단이 보고에 기대므로) */
const boot = (opts: { periodicReports?: boolean; slowMs?: number } = {}) =>
  start({ review: true, slowMs: 0, periodicReports: true, ...opts })

async function setValues(
  server: SimulatorServer,
  deviceId: string,
  values: Record<string, number>
): Promise<void> {
  const r = await api(server, `/api/review/devices/${deviceId}/values`, {
    body: { values },
  })
  if (r.status !== 200) throw new Error(`값 넣기 실패 ${r.status}`)
  await server.idle()
}

async function list(server: SimulatorServer, userId = "demo-admin") {
  const token = await login(server, userId)
  const r = await api(server, "/api/anomalies", { token })
  return { ...r, rows: (r.body.anomalies ?? []) as Row[] }
}

const rowsOf = async (server: SimulatorServer, deviceId: string) =>
  (await list(server)).rows.filter((r) => r.deviceId === deviceId)

const ack = async (
  server: SimulatorServer,
  id: string,
  userId: string,
  key?: string
) =>
  api(server, `/api/anomalies/${id}/ack`, {
    token:
      userId === "kiosk"
        ? await trialToken(server)
        : await login(server, userId),
    body: {},
    ...(key === undefined ? {} : { headers: { "idempotency-key": key } }),
  })

describe("이상 기록(계약 1.6.0)", () => {
  test("S-61 받아들인 보고의 값이 기준을 넘으면 열린 줄 하나 · 경계 값 자체는 넘음이 아님 · 콘센트 전력 · 공용 기기는 방 없음", async () => {
    const { server, clock } = await boot()
    await setValues(server, "room-c-env", { pm25: 82 })
    const t = clock.now()
    expect(await rowsOf(server, "room-c-env")).toEqual([
      {
        id: expect.stringMatching(/^[A-Za-z0-9_-]+$/),
        deviceId: "room-c-env",
        roomId: "room-c",
        metric: "pm25",
        side: "high",
        limit: 50,
        startedAt: toSeoulIso(t),
        worstValue: 82,
        repeats: 0,
        backInRangeAt: null,
        resolvedAt: null,
        ack: null,
      },
    ])
    // 경계 값 자체 — 미세먼지 50 · 습도 40 · 60 · 온도 18 · 28 · 콘센트 150은 넘음이 아님(core exceedOf)
    await setValues(server, "room-d-env", {
      pm25: 50,
      humidity: 60,
      temperature: 28,
    })
    await setValues(server, "room-d-env", { humidity: 40, temperature: 18 })
    await setValues(server, "lounge-outlet-1", { watts: 150 })
    expect(await rowsOf(server, "room-d-env")).toEqual([])
    expect(await rowsOf(server, "lounge-outlet-1")).toEqual([])
    // 아래로 넘음 · 콘센트 전력(공용 기기 — 방 없음)
    await setValues(server, "room-d-env", { humidity: 39.9 })
    await setValues(server, "lounge-outlet-1", { watts: 151 })
    expect(await rowsOf(server, "room-d-env")).toMatchObject([
      { metric: "humidity", side: "low", limit: 40, worstValue: 39.9 },
    ])
    expect(await rowsOf(server, "lounge-outlet-1")).toMatchObject([
      { metric: "outletWatts", side: "high", limit: 150, roomId: null },
    ])
  })

  test("S-61 거절된 늦은 옛 보고(late-old-report)로는 줄을 만들지도 고치지도 않음", async () => {
    const { server, clock } = await boot()
    const admin = await login(server, "demo-admin")
    const dev = "room-a-outlet-1"
    await setValues(server, dev, { watts: 200 })
    // 넘은 보고를 붙잡았다가 5초 뒤 다시 보냄(순번이 낮아 거절) — 그 사이 값은 기준 안으로
    const injected = await api(server, "/api/faults", {
      token: admin,
      body: { deviceId: dev, scenario: "late-old-report" },
    })
    expect(injected.status).toBe(200)
    await setValues(server, dev, { watts: 60 })
    const back = clock.now()
    await clock.advance(6_000)
    expect(
      server
        .world()
        .store.rejects.some((r) => r.where === "report" && r.deviceId === dev)
    ).toBe(true)
    await clock.advance(back + RESOLVE_WAIT_MS - clock.now())
    expect(await rowsOf(server, dev)).toMatchObject([
      { repeats: 0, worstValue: 200, resolvedAt: toSeoulIso(back) },
    ])
  })

  test("S-62 열린 줄 동안 다시 넘으면 새 줄 없이 repeats +1 · 가장 크게 넘은 값 · 해소 대기 29.999초는 열린 채 · 30초에 해소(= 돌아온 때) · 해소 뒤 다시 넘으면 새 줄", async () => {
    const { server, clock } = await boot()
    const dev = "room-c-env"
    await setValues(server, dev, { pm25: 82 })
    await clock.advance(1_000)
    await setValues(server, dev, { pm25: 20 })
    const firstBack = clock.now()
    expect(await rowsOf(server, dev)).toMatchObject([
      { backInRangeAt: toSeoulIso(firstBack), resolvedAt: null },
    ])
    await clock.advance(10_000)
    await setValues(server, dev, { pm25: 90 })
    await setValues(server, dev, { pm25: 85 })
    expect(await rowsOf(server, dev)).toMatchObject([
      { repeats: 1, worstValue: 90, backInRangeAt: null, resolvedAt: null },
    ])
    await clock.advance(1_000)
    await setValues(server, dev, { pm25: 20 })
    const back = clock.now()
    await clock.advance(RESOLVE_WAIT_MS - 1)
    expect(await rowsOf(server, dev)).toMatchObject([
      { backInRangeAt: toSeoulIso(back), resolvedAt: null },
    ])
    await clock.advance(1)
    const resolved = await rowsOf(server, dev)
    expect(resolved).toMatchObject([
      { repeats: 1, worstValue: 90, resolvedAt: toSeoulIso(back) },
    ])
    // 해소 뒤 다시 넘음 → 새 줄(확인도 새로)
    await setValues(server, dev, { pm25: 70 })
    const again = await rowsOf(server, dev)
    expect(again).toHaveLength(2)
    expect(again[0]).toMatchObject({
      repeats: 0,
      worstValue: 70,
      resolvedAt: null,
      ack: null,
    })
    expect(again[0]!.id).not.toBe(resolved[0]!.id)
  })

  test("S-62 보고가 끊긴 기기(값 없음)는 해소로 치지 않음 — 끊김 뒤 처음 보고부터 대기를 새로", async () => {
    const { server, clock } = await boot()
    const admin = await login(server, "demo-admin")
    const dev = "room-a-outlet-1"
    await setValues(server, dev, { watts: 200 })
    await clock.advance(1_000)
    await setValues(server, dev, { watts: 60 })
    const back = clock.now()
    // 60초 동안 보고 멈춤(시연용 기기의 장애 주입)
    expect(
      (
        await api(server, "/api/faults", {
          token: admin,
          body: { deviceId: dev, scenario: "sensor-silence" },
        })
      ).status
    ).toBe(200)
    await clock.advance(RESOLVE_WAIT_MS + 5_000)
    expect(await rowsOf(server, dev)).toMatchObject([
      { backInRangeAt: toSeoulIso(back), resolvedAt: null },
    ])
    // 보고가 돌아옴(값은 기준 안 그대로) — 대기를 새로 시작
    await clock.advance(back + 61_000 - clock.now())
    const [reopened] = await rowsOf(server, dev)
    expect(reopened?.resolvedAt).toBeNull()
    expect(reopened?.backInRangeAt).not.toBe(toSeoulIso(back))
    const newBack = reopened!.backInRangeAt!
    await clock.advance(RESOLVE_WAIT_MS)
    expect(await rowsOf(server, dev)).toMatchObject([
      { resolvedAt: newBack, repeats: 0 },
    ])
  })

  test("S-63 확인 — 맡은 구역 운영자 · 관리자 200 · 같은 키 = 처음 결과 · 다른 사람이 덮지 않음 · 확인해도 열린 채 · 403 · 404", async () => {
    const { server } = await boot({ periodicReports: false })
    await setValues(server, "room-a-env", { pm25: 82 }) // z-east · 일반 사용자 예약 방
    await setValues(server, "room-c-env", { pm25: 82 }) // z-west · 일반 사용자 예약 방
    await setValues(server, "room-b-env", { pm25: 82 }) // z-east · 일반 사용자가 볼 수 없는 방
    const [a] = await rowsOf(server, "room-a-env")
    const [c] = await rowsOf(server, "room-c-env")
    const [b] = await rowsOf(server, "room-b-env")
    // 운영자(동쪽) — 맡은 구역 기기
    const first = await ack(server, a!.id, "demo-operator", "ack-1")
    expect(first.status).toBe(200)
    expect(first.body).toMatchObject({
      id: a!.id,
      resolvedAt: null,
      ack: { userId: "demo-operator", name: "윤서진", role: "operator" },
    })
    // 같은 키 다시 → 처음 결과 그대로
    const again = await ack(server, a!.id, "demo-operator", "ack-1")
    expect([again.status, again.body]).toEqual([200, first.body])
    // 다른 사람(관리자)이 다시 확인 → 200 · 처음 확인 그대로
    const other = await ack(server, a!.id, "demo-admin", "ack-2")
    expect(other.status).toBe(200)
    expect(other.body.ack).toEqual(first.body.ack)
    // 확인해도 열린 채
    expect(await rowsOf(server, "room-a-env")).toMatchObject([
      { resolvedAt: null, backInRangeAt: null, ack: first.body.ack },
    ])
    // 관리자 — 다른 구역도
    expect((await ack(server, c!.id, "demo-admin")).body.ack).toMatchObject({
      userId: "demo-admin",
      role: "admin",
    })
    // 403 — 맡은 구역 밖 운영자 · 볼 수 있는 기기의 일반 사용자 · 키오스크
    const out = await ack(server, c!.id, "demo-operator")
    expect([out.status, out.body.code]).toEqual([403, "FORBIDDEN"])
    const user = await ack(server, a!.id, "demo-user")
    expect([user.status, user.body.code]).toEqual([403, "FORBIDDEN"])
    const kiosk = await ack(server, a!.id, "kiosk")
    expect([kiosk.status, kiosk.body.code]).toEqual([403, "FORBIDDEN"])
    // 404 — 볼 수 없는 기기의 줄 · 없는 ID
    const hidden = await ack(server, b!.id, "demo-user")
    expect([hidden.status, hidden.body.code]).toEqual([404, "NOT_FOUND"])
    const none = await ack(server, "anm-none", "demo-admin")
    expect([none.status, none.body.code]).toEqual([404, "NOT_FOUND"])
    // 404 — 앞 세대 ID(처음 상태로 뒤)
    const reset = await api(server, "/api/admin/reset", {
      token: await login(server, "demo-admin"),
      body: {},
    })
    expect(reset.status).toBe(200)
    const old = await ack(server, b!.id, "demo-admin")
    expect([old.status, old.body.code]).toEqual([404, "NOT_FOUND"])
  })

  test("S-63 · B-14 확인은 명령 — 검토 모드 늦춤(MOCK_SLOW_MS)을 받음 · 처리는 곧바로", async () => {
    const { server, clock } = await boot({
      periodicReports: false,
      slowMs: 600,
    })
    await setValues(server, "room-a-env", { pm25: 82 })
    const [row] = await rowsOf(server, "room-a-env")
    const token = await login(server, "demo-admin")
    let settled = false
    const p = api(server, `/api/anomalies/${row!.id}/ack`, {
      token,
      body: {},
    }).finally(() => (settled = true))
    await waitFor(
      () => (server.world().anomalies.get(row!.id)?.ack ?? null) !== null,
      "확인 처리됨"
    )
    await clock.advance(599)
    expect(settled).toBe(false)
    await clock.advance(1)
    expect((await p).status).toBe(200)
  })

  test("S-64 보관 200건 — 넘으면 가장 오래 전에 해소된 줄부터 버림 · 열린 줄은 버리지 않음", () => {
    let now = 0
    const due: { at: number; fn: () => void }[] = []
    const log = new AnomalyLog({
      now: () => now,
      after: (ms, fn) => due.push({ at: now + ms, fn }),
    })
    /** 1초마다 그 기기가 값을 보고하며 시간이 감(끊김 없음) · 때가 된 타이머를 돌림 */
    const hold = (i: number, watts: number, ms: number) => {
      for (let k = 0; k < ms; k += 1_000) {
        now += 1_000
        report(i, watts)
        for (const d of due.filter((x) => x.at <= now)) {
          due.splice(due.indexOf(d), 1)
          d.fn()
        }
      }
    }
    const outlet = (i: number): Device => ({
      id: `o-${i}`,
      kind: "outlet",
      floorId: "f",
      zoneId: "z",
      shared: true,
      demo: false,
    })
    const report = (i: number, watts: number) =>
      log.observe(outlet(i), { kind: "outlet", power: "on", watts }, now)
    // 가장 오래된 줄은 열린 채로 둔다
    report(0, 200)
    // 해소된 줄 199개(해소 차례 = 번호 차례)
    for (let i = 1; i < ANOMALY_KEEP; i += 1) {
      now += 1_000
      report(i, 200)
      report(i, 60)
      hold(i, 60, RESOLVE_WAIT_MS)
    }
    expect(log.list()).toHaveLength(ANOMALY_KEEP)
    // 201번째(열린 줄) → 가장 오래 전에 해소된 o-1이 빠짐 · 가장 오래된 열린 줄 o-0은 남음
    now += 1_000
    report(500, 200)
    const ids = log.list().map((r) => r.deviceId)
    expect(ids).toHaveLength(ANOMALY_KEEP)
    expect(ids).toContain("o-0")
    expect(ids).not.toContain("o-1")
    expect(ids).toContain("o-2")
    // 하나 더 → o-2
    now += 1_000
    report(501, 200)
    const next = log.list().map((r) => r.deviceId)
    expect(next).toContain("o-0")
    expect(next).not.toContain("o-2")
    expect(next).toContain("o-3")
  })

  test("S-64 처음 상태로(관리자 단추 · 시험 약속 testReset)에서 비움 — 새 세대", async () => {
    const { server } = await boot({ periodicReports: false })
    await setValues(server, "room-a-env", { pm25: 82 })
    expect(await rowsOf(server, "room-a-env")).toHaveLength(1)
    await api(server, "/api/admin/reset", {
      token: await login(server, "demo-admin"),
      body: {},
    })
    const afterReset = await list(server)
    expect(afterReset.rows).toEqual([])
    expect(afterReset.body.generation).toBe(server.world().store.generation)
    await setValues(server, "room-a-env", { pm25: 82 })
    expect(await rowsOf(server, "room-a-env")).toHaveLength(1)
    expect((await api(server, "/api/review/reset", { body: {} })).status).toBe(
      204
    )
    expect((await list(server)).rows).toEqual([])
  })

  test("S-65 보기 범위(core canViewDevice) · 키오스크 403 · Cache-Control: no-store · 세대 · 차례(열린 줄 startedAt 새것 먼저 → 해소 줄 resolvedAt 새것 먼저)", async () => {
    const { server, clock } = await boot()
    // 해소될 줄 둘(R1 먼저 해소 · R2 나중) · 열린 줄 둘(O1 먼저 · O2 나중)
    await setValues(server, "room-a-env", { pm25: 82 }) // R1
    await clock.advance(1_000)
    await setValues(server, "lounge-env-1", { pm25: 82 }) // R2
    await clock.advance(1_000)
    await setValues(server, "room-a-env", { pm25: 20 })
    await clock.advance(1_000)
    await setValues(server, "lounge-env-1", { pm25: 20 })
    await clock.advance(RESOLVE_WAIT_MS)
    await setValues(server, "room-b-env", { pm25: 82 }) // O1 — 일반 사용자가 볼 수 없는 방
    await clock.advance(1_000)
    await setValues(server, "room-c-env", { pm25: 82 }) // O2
    const admin = await list(server)
    expect(admin.status).toBe(200)
    expect(admin.headers.get("cache-control")).toBe("no-store")
    expect(admin.body.generation).toBe(server.world().store.generation)
    expect(
      admin.rows.map((r) => [
        r.deviceId,
        r.resolvedAt === null ? "열림" : "해소",
      ])
    ).toEqual([
      ["room-c-env", "열림"],
      ["room-b-env", "열림"],
      ["lounge-env-1", "해소"],
      ["room-a-env", "해소"],
    ])
    // 일반 사용자 — 공용 기기 + 예약한 방(회의실 A · C)만
    const user = await list(server, "demo-user")
    expect(user.rows.map((r) => r.deviceId)).toEqual([
      "room-c-env",
      "lounge-env-1",
      "room-a-env",
    ])
    // 운영자는 모두 봄(확인은 맡은 구역만 — S-63)
    expect((await list(server, "demo-operator")).rows).toHaveLength(4)
    // 키오스크 403 · 인증 없음 401
    const kiosk = await api(server, "/api/anomalies", {
      token: await trialToken(server),
    })
    expect([kiosk.status, kiosk.body.code]).toEqual([403, "FORBIDDEN"])
    expect((await api(server, "/api/anomalies")).status).toBe(401)
  })
})
