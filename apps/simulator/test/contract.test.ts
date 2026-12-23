// 판정 표 05 — 계약 대조(A-2 · A-3 · A-14 · A-15 · A-16 · A-17의 통합 줄)
// 실제 서버(포트 0)의 응답마다 계약의 그 연산 응답(상태 코드 · 본문 형식 · 스키마)과 대조한다(scripts/lib/contract-check.mjs — 원문 꼴)
// 마지막 시험이 rest.ts의 모든 경로가 계약 연산과 하나씩 맞는지 · 모든 연산을 한 번 이상 대조했는지 본다
// 이 파일은 판정 표 잠금(contract/lock.json)에 들어 있다 — 고치면 pnpm lock:update와 계약 변경 기록을 한 커밋에
import { describe, expect, test } from "vitest"
import { COMMAND_REJECTION_CODES } from "../src/contract-types.ts"
import { allRoutes } from "../src/rest.ts"
import {
  ALL_ABILITIES,
  checkIn,
  command,
  connect,
  generationOf,
  login,
  responses,
  slot,
  start,
  T0,
  trialToken,
  waitFor,
} from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

type Check = (
  method: string,
  url: string,
  status: number,
  contentType: string | null,
  body: unknown
) => string[] | null
type ContractOp = {
  method: string
  path: string
  operationId: string
  testOnly: boolean
  re: RegExp
}

// 루트 scripts(레포 루트의 판정 스크립트 — 패키지가 아니다)를 경로로 불러온다
const root = new URL("../../../", import.meta.url)
const { contractChecker, schemaChecker } = (await import(
  new URL("scripts/lib/contract-check.mjs", root).href
)) as {
  contractChecker: () => Check
  schemaChecker: () => (name: string, value: unknown) => string[]
}
const { contractOps } = (await import(
  new URL("scripts/lib/contract-ops.mjs", root).href
)) as { contractOps: () => ContractOp[] }

const check = contractChecker()
const checkSchema = schemaChecker()
const OPS = contractOps()
const MIN = 60_000

/** 연산마다 대조한 상태 코드 */
const covered = new Map<string, Set<number>>()
/** 받은 오류 본문(A-15 — 꼴을 한 번에 본다) */
const problems: { label: string; status: number; ct: string; body: unknown }[] =
  []

type Reply = { status: number; body: Record<string, unknown>; ct: string }

/** 요청 하나 — 응답을 계약과 대조하고 어긋나면 그 자리에서 빨강 */
async function call(
  server: SimulatorServer,
  method: string,
  path: string,
  opts: {
    token?: string
    body?: unknown
    raw?: string
    headers?: Record<string, string>
  } = {}
): Promise<Reply> {
  const payload =
    opts.raw ??
    (opts.body === undefined ? undefined : JSON.stringify(opts.body))
  const res = await fetch(`${server.httpUrl}${path}`, {
    method,
    headers: {
      ...opts.headers,
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      ...(payload === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(payload === undefined ? {} : { body: payload }),
  })
  const text = await res.text()
  const body = text ? (JSON.parse(text) as Record<string, unknown>) : null
  const ct = res.headers.get("content-type") ?? ""
  const label = `${method} ${path} → ${res.status}`
  const fails = check(method, path, res.status, ct, body)
  expect(fails, `${label}: 계약에 없는 주소`).not.toBeNull()
  expect(fails, label).toEqual([])
  const op = OPS.find(
    (o) => o.method === method && o.re.test(new URL(path, "http://x").pathname)
  )!
  const set = covered.get(op.operationId) ?? new Set<number>()
  set.add(res.status)
  covered.set(op.operationId, set)
  if (res.status >= 400) problems.push({ label, status: res.status, ct, body })
  return { status: res.status, body: body ?? {}, ct }
}

const admin = (s: SimulatorServer) => login(s, "demo-admin")

describe("A-2 · A-15 · A-16 연산마다 성공 · 오류 응답이 계약과 맞음", () => {
  test("A-2 로그인 · 전체 상태 · 예약 목록", async () => {
    const { server } = await start()
    expect((await call(server, "GET", "/api/demo-accounts")).status).toBe(200)
    expect(
      (
        await call(server, "POST", "/api/login", {
          body: { userId: "demo-user" },
        })
      ).status
    ).toBe(200)
    expect(
      (await call(server, "POST", "/api/login", { body: { userId: "nobody" } }))
        .status
    ).toBe(404)
    expect(
      (await call(server, "POST", "/api/login", { raw: "{" })).status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", "/api/login", {
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    const token = await admin(server)
    expect((await call(server, "GET", "/api/state", { token })).status).toBe(
      200
    )
    expect((await call(server, "GET", "/api/state")).status).toBe(401)
    expect(
      (await call(server, "GET", "/api/state", { token: "wrong-token" })).status
    ).toBe(401)
    expect(
      (await call(server, "GET", "/api/reservations", { token })).status
    ).toBe(200)
    expect((await call(server, "GET", "/api/reservations")).status).toBe(401)
  })

  test("A-2 예약 만들기 · 바꾸기 · 연장 · 취소 · 키오스크 즉시 예약", async () => {
    const { server, clock } = await start()
    let token = await admin(server)
    let user = await login(server, "demo-user")
    let kiosk = await trialToken(server)
    // 뜬 때(09:00)에서 15분 단위로 — 사람 계정 시각은 15분 칸(R2 · 계약 1.5.0)
    const at = (m: number) => new Date(T0 + m * MIN).toISOString()
    const make = (body: unknown, t = token) =>
      call(server, "POST", "/api/reservations", { token: t, body })
    const made = await make({
      roomId: "room-c",
      startAt: at(405),
      endAt: at(465),
      title: "계약 대조",
    })
    expect(made.status).toBe(201)
    const id = (made.body.reservation as { id: string }).id
    expect(
      (await make({ roomId: "room-c", startAt: at(420), endAt: at(435) }))
        .status
    ).toBe(409)
    expect(
      (await make({ roomId: "room-c", startAt: "어제", endAt: at(435) })).status
    ).toBe(400)
    expect(
      (await make({ roomId: "room-c", startAt: at(510), endAt: at(495) }))
        .status
    ).toBe(400)
    expect(
      (await make({ roomId: "room-z", startAt: at(510), endAt: at(525) }))
        .status
    ).toBe(404)
    expect(
      (
        await make(
          { roomId: "room-c", startAt: at(510), endAt: at(525) },
          kiosk
        )
      ).status
    ).toBe(403)
    expect((await make({ roomId: "room-c" }, "")).status).toBe(401)
    expect(
      (await call(server, "POST", "/api/reservations", { token, raw: "[]" }))
        .status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", "/api/reservations", {
          token,
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)

    const path = `/api/reservations/${id}`
    expect(
      (
        await call(server, "PATCH", path, {
          token,
          body: { startAt: at(405), endAt: at(480) },
        })
      ).status
    ).toBe(200)
    expect(
      (
        await call(server, "PATCH", path, {
          token: user,
          body: { startAt: at(405), endAt: at(480) },
        })
      ).status
    ).toBe(403)
    expect(
      (
        await call(server, "PATCH", "/api/reservations/none", {
          token,
          body: { startAt: at(405), endAt: at(480) },
        })
      ).status
    ).toBe(404)
    expect((await call(server, "PATCH", path, { body: {} })).status).toBe(401)
    expect(
      (
        await call(server, "PATCH", path, {
          token,
          body: { startAt: at(405), endAt: "x" },
        })
      ).status
    ).toBe(400)
    expect(
      (
        await call(server, "PATCH", path, {
          token,
          body: { startAt: at(135), endAt: at(180) },
        })
      ).status
    ).toBe(409)
    expect(
      (
        await call(server, "PATCH", path, {
          token,
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)

    expect(
      (
        await call(server, "POST", `${path}/extend`, {
          token,
          body: { minutes: 30 },
        })
      ).status
    ).toBe(200)
    expect(
      (
        await call(server, "POST", `${path}/extend`, {
          token,
          body: { minutes: 0 },
        })
      ).status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", `${path}/extend`, {
          token: user,
          body: { minutes: 30 },
        })
      ).status
    ).toBe(403)
    expect(
      (
        await call(server, "POST", "/api/reservations/none/extend", {
          token,
          body: { minutes: 30 },
        })
      ).status
    ).toBe(404)
    expect(
      (await call(server, "POST", `${path}/extend`, { body: {} })).status
    ).toBe(401)
    expect(
      (
        await call(server, "POST", `${path}/extend`, {
          token,
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)

    // 키오스크(체험 단말 — 회의실 B): 즉시 예약 → 연장 둘 → 한도 409 · 취소
    const kmade = await call(server, "POST", "/api/kiosk/reservations", {
      token: kiosk,
      body: { minutes: 30 },
    })
    // 회의실 B는 시드 예약(뜬 때 -30-+30분)이 있어 겹침
    expect(kmade.status).toBe(409)
    await clock.advance(31 * MIN)
    // 토큰은 15분 — 감은 뒤에 다시 받는다
    kiosk = await trialToken(server)
    token = await admin(server)
    user = await login(server, "demo-user")
    const k2 = await call(server, "POST", "/api/kiosk/reservations", {
      token: kiosk,
      body: { minutes: 30 },
    })
    expect(k2.status).toBe(201)
    const kid = (k2.body.reservation as { id: string }).id
    expect(
      (
        await call(server, "POST", "/api/kiosk/reservations", {
          token: kiosk,
          body: { minutes: 45 },
        })
      ).status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", "/api/kiosk/reservations", {
          token,
          body: { minutes: 30 },
        })
      ).status
    ).toBe(403)
    expect(
      (
        await call(server, "POST", "/api/kiosk/reservations", {
          body: { minutes: 30 },
        })
      ).status
    ).toBe(401)
    expect(
      (
        await call(server, "POST", "/api/kiosk/reservations", {
          token: kiosk,
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    const kpath = `/api/reservations/${kid}`
    expect(
      (await call(server, "POST", `${kpath}/extend`, { token: kiosk })).status
    ).toBe(200)
    expect(
      (await call(server, "POST", `${kpath}/extend`, { token: kiosk })).status
    ).toBe(200)
    expect(
      (await call(server, "POST", `${kpath}/extend`, { token: kiosk })).status
    ).toBe(409)
    expect(
      (await call(server, "POST", `${kpath}/cancel`, { token: kiosk })).status
    ).toBe(200)
    expect(
      (await call(server, "POST", `${kpath}/cancel`, { token: kiosk })).status
    ).toBe(409)
    expect(
      (await call(server, "POST", `${path}/cancel`, { token: kiosk })).status
    ).toBe(403)
    expect(
      (await call(server, "POST", "/api/reservations/none/cancel", { token }))
        .status
    ).toBe(404)
    expect((await call(server, "POST", `${path}/cancel`)).status).toBe(401)
    expect(
      (await call(server, "POST", `${path}/cancel`, { token, raw: "1" })).status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", `${path}/cancel`, {
          token,
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    expect(
      (await call(server, "POST", `${path}/cancel`, { token })).status
    ).toBe(200)
  })

  test("A-2 단말 등록 · 갱신 · 체험 · 관리자 단말", async () => {
    const { server } = await start()
    const token = await admin(server)
    const user = await login(server, "demo-user")
    const created = await call(server, "POST", "/api/admin/terminals", {
      token,
      body: { roomId: "room-c", name: "계약 단말", abilities: ALL_ABILITIES },
    })
    expect(created.status).toBe(201)
    const tid = (created.body.terminal as { terminalId: string }).terminalId
    expect(
      (
        await call(server, "POST", "/api/admin/terminals", {
          token,
          body: { roomId: "room-z" },
        })
      ).status
    ).toBe(404)
    expect(
      (
        await call(server, "POST", "/api/admin/terminals", {
          token: user,
          body: { roomId: "room-c" },
        })
      ).status
    ).toBe(403)
    expect(
      (await call(server, "POST", "/api/admin/terminals", { body: {} })).status
    ).toBe(401)
    expect(
      (await call(server, "POST", "/api/admin/terminals", { token, raw: "{" }))
        .status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", "/api/admin/terminals", {
          token,
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    const code = created.body.registrationCode as string
    const reg = await call(server, "POST", "/api/terminal/register", {
      body: { code },
    })
    expect(reg.status).toBe(200)
    expect(
      (await call(server, "POST", "/api/terminal/register", { body: { code } }))
        .status
    ).toBe(401)
    expect(
      (await call(server, "POST", "/api/terminal/register", { raw: "{" }))
        .status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", "/api/terminal/register", {
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    const refresh = reg.body.refreshCredential as string
    expect(
      (
        await call(server, "POST", "/api/terminal/refresh", {
          body: { refreshCredential: refresh },
        })
      ).status
    ).toBe(200)
    expect(
      (
        await call(server, "POST", "/api/terminal/refresh", {
          body: { refreshCredential: "없음" },
        })
      ).status
    ).toBe(401)
    expect(
      (await call(server, "POST", "/api/terminal/refresh", { raw: "{" })).status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", "/api/terminal/refresh", {
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    expect((await call(server, "POST", "/api/terminal/trial")).status).toBe(200)

    expect(
      (await call(server, "GET", "/api/admin/terminals", { token })).status
    ).toBe(200)
    expect(
      (await call(server, "GET", "/api/admin/terminals", { token: user }))
        .status
    ).toBe(403)
    expect((await call(server, "GET", "/api/admin/terminals")).status).toBe(401)
    const t = `/api/admin/terminals/${tid}`
    for (const action of ["revoke", "reissue"]) {
      expect(
        (await call(server, "POST", `${t}/${action}`, { token })).status
      ).toBe(200)
      expect(
        (
          await call(server, "POST", `/api/admin/terminals/none/${action}`, {
            token,
          })
        ).status
      ).toBe(404)
      expect(
        (await call(server, "POST", `${t}/${action}`, { token: user })).status
      ).toBe(403)
      expect((await call(server, "POST", `${t}/${action}`)).status).toBe(401)
      expect(
        (await call(server, "POST", `${t}/${action}`, { token, raw: "{" }))
          .status
      ).toBe(400)
      expect(
        (
          await call(server, "POST", `${t}/${action}`, {
            token,
            raw: JSON.stringify({ pad: "x".repeat(20_000) }),
          })
        ).status
      ).toBe(413)
    }
    // 해지된 체험 단말 → 체험 토큰 401(관리자가 일반 실행에서 체험 단말을 해지함)
    expect(
      (
        await call(server, "POST", "/api/admin/terminals/kiosk-trial/revoke", {
          token,
        })
      ).status
    ).toBe(200)
    expect((await call(server, "POST", "/api/terminal/trial")).status).toBe(401)
  })

  test("A-2 관리자 계정 · 처음 상태로 · 장애 주입", async () => {
    const { server } = await start()
    const token = await admin(server)
    const user = await login(server, "demo-user")
    const kiosk = await trialToken(server)
    expect(
      (await call(server, "GET", "/api/admin/accounts", { token })).status
    ).toBe(200)
    expect(
      (await call(server, "GET", "/api/admin/accounts", { token: user })).status
    ).toBe(403)
    expect((await call(server, "GET", "/api/admin/accounts")).status).toBe(401)
    const acc = "/api/admin/accounts/demo-operator"
    expect(
      (
        await call(server, "PATCH", acc, {
          token,
          body: { role: "operator", zoneIds: ["z-west"] },
        })
      ).status
    ).toBe(200)
    expect(
      (await call(server, "PATCH", acc, { token, body: { role: "owner" } }))
        .status
    ).toBe(400)
    expect(
      (
        await call(server, "PATCH", acc, {
          token,
          body: { zoneIds: ["z-none"] },
        })
      ).status
    ).toBe(400)
    expect(
      (
        await call(server, "PATCH", "/api/admin/accounts/nobody", {
          token,
          body: {},
        })
      ).status
    ).toBe(404)
    expect(
      (await call(server, "PATCH", acc, { token: user, body: {} })).status
    ).toBe(403)
    expect((await call(server, "PATCH", acc, { body: {} })).status).toBe(401)
    expect(
      (
        await call(server, "PATCH", acc, {
          token,
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)

    expect((await call(server, "GET", "/api/faults", { token })).status).toBe(
      200
    )
    expect(
      (await call(server, "GET", "/api/faults", { token: kiosk })).status
    ).toBe(403)
    expect((await call(server, "GET", "/api/faults")).status).toBe(401)
    const inject = (body: unknown, t: string | null = token) =>
      call(server, "POST", "/api/faults", {
        ...(t === null ? {} : { token: t }),
        body,
      })
    expect(
      (await inject({ deviceId: "room-a-light-1", scenario: "slow-response" }))
        .status
    ).toBe(200)
    expect((await inject({ random: { seed: 7, count: 3 } })).status).toBe(200)
    expect(
      (await inject({ deviceId: "room-a-light-1", scenario: "없는-것" })).status
    ).toBe(400)
    expect(
      (await inject({ deviceId: "no-device", scenario: "slow-response" }))
        .status
    ).toBe(404)
    expect(
      (await inject({ deviceId: "lounge-light-1", scenario: "slow-response" }))
        .status
    ).toBe(409)
    expect((await inject({}, kiosk)).status).toBe(403)
    expect((await inject({}, null)).status).toBe(401)
    expect(
      (
        await call(server, "POST", "/api/faults", {
          token,
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    // 장애가 걸린 뒤의 전체 상태 · 장애 기록(fault · log 칸)
    expect((await call(server, "GET", "/api/state", { token })).status).toBe(
      200
    )
    expect((await call(server, "GET", "/api/faults", { token })).status).toBe(
      200
    )
    expect(
      (
        await call(server, "DELETE", "/api/faults?deviceId=room-a-light-1", {
          token,
        })
      ).status
    ).toBe(200)
    expect(
      (await call(server, "DELETE", "/api/faults", { token })).status
    ).toBe(200)
    expect(
      (await call(server, "DELETE", "/api/faults", { token: kiosk })).status
    ).toBe(403)
    expect((await call(server, "DELETE", "/api/faults")).status).toBe(401)
    expect(
      (await call(server, "DELETE", "/api/faults", { token, raw: "{" })).status
    ).toBe(400)
    expect(
      (
        await call(server, "DELETE", "/api/faults", {
          token,
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)

    expect(
      (await call(server, "POST", "/api/admin/reset", { token: user })).status
    ).toBe(403)
    expect((await call(server, "POST", "/api/admin/reset")).status).toBe(401)
    expect(
      (await call(server, "POST", "/api/admin/reset", { token, raw: "{" }))
        .status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", "/api/admin/reset", {
          token,
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    expect(
      (await call(server, "POST", "/api/admin/reset", { token })).status
    ).toBe(200)
  })

  test("A-16 공통 응답 — DEMO_LOCKED(x-demo-locked 연산) · IDEMPOTENCY_KEY_REUSED(명령) · INTERNAL(처리하지 못한 오류)", async () => {
    const demo = await start({ demo: true })
    const token = await admin(demo.server)
    for (const [method, path] of [
      ["PATCH", "/api/admin/accounts/demo-user"],
      ["POST", "/api/admin/terminals/kiosk-trial/revoke"],
      ["POST", "/api/admin/terminals/kiosk-trial/reissue"],
    ] as const) {
      const r = await call(demo.server, method, path, {
        token,
        body: { role: "user" },
      })
      expect([r.status, r.body.code]).toEqual([403, "DEMO_LOCKED"])
    }
    const { server } = await start()
    const t = await admin(server)
    const key = { "idempotency-key": "a16-key" }
    const first = await call(server, "POST", "/api/faults", {
      token: t,
      headers: key,
      body: { random: { seed: 1, count: 1 } },
    })
    const again = await call(server, "POST", "/api/faults", {
      token: t,
      headers: key,
      body: { random: { seed: 1, count: 1 } },
    })
    expect(again).toEqual(first)
    const reused = await call(server, "POST", "/api/faults", {
      token: t,
      headers: key,
      body: { random: { seed: 2, count: 1 } },
    })
    expect([reused.status, reused.body.code]).toEqual([
      422,
      "IDEMPOTENCY_KEY_REUSED",
    ])
    // 처리하다 던진 오류(저장소를 깨뜨려 주입) → 500 INTERNAL problem+json
    const store = server.world().store
    const broken = () => {
      throw new Error("A-16 주입")
    }
    store.createReservation = broken
    const r = await call(server, "POST", "/api/reservations", {
      token: t,
      body: {
        roomId: "room-c",
        startAt: new Date(T0 + 600 * MIN).toISOString(),
        endAt: new Date(T0 + 660 * MIN).toISOString(),
      },
    })
    expect([r.status, r.body.code]).toEqual([500, "INTERNAL"])
  })

  test("A-2 · A-17 시험 약속(검토 모드) — x-test-only 연산", async () => {
    const { server } = await start({ review: true, slowMs: 0 })
    expect((await call(server, "GET", "/api/review/clock")).status).toBe(200)
    expect(
      (
        await call(server, "POST", "/api/review/clock", {
          body: { shiftMs: 60 * MIN },
        })
      ).status
    ).toBe(200)
    expect(
      (
        await call(server, "POST", "/api/review/clock", {
          body: { at: "2026-12-18T09:00:00+09:00" },
        })
      ).status
    ).toBe(200)
    expect(
      (await call(server, "POST", "/api/review/clock", { body: { at: "x" } }))
        .status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", "/api/review/clock", {
          body: { at: "2026-12-18T09:00:00+09:00", shiftMs: 1 },
        })
      ).status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", "/api/review/clock", {
          body: { shiftMs: 1.5 },
        })
      ).status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", "/api/review/clock", {
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    expect((await call(server, "POST", "/api/review/reset")).status).toBe(204)
    // 기기 값 넣기 · 방 인원 넣기(CR-02 — 판정 표 07 W1-23 · W1-21)
    const values = (deviceId: string, body: unknown) =>
      call(server, "POST", `/api/review/devices/${deviceId}/values`, { body })
    const pm = await values("room-a-env", { values: { pm25: 82 } })
    expect([pm.status, (pm.body.values as { pm25: number }).pm25]).toEqual([
      200, 82,
    ])
    expect((await values("room-a-env", { values: { pm25: "x" } })).status).toBe(
      400
    )
    expect((await values("room-a-env", { values: { power: 1 } })).status).toBe(
      400
    )
    expect((await values("room-a-occ", { values: { count: 1 } })).status).toBe(
      400
    )
    expect((await values("nothing", { values: { pm25: 1 } })).status).toBe(404)
    expect(
      (
        await call(server, "POST", "/api/review/devices/room-a-env/values", {
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    const people = (roomId: string, body: unknown) =>
      call(server, "POST", `/api/review/rooms/${roomId}/people`, { body })
    expect((await people("room-b", { count: 0 })).status).toBe(200)
    expect((await people("room-b", { count: null })).status).toBe(200)
    expect((await people("room-b", { count: -1 })).status).toBe(400)
    expect((await people("nowhere", { count: 1 })).status).toBe(404)
    expect(
      (
        await call(server, "POST", "/api/review/rooms/room-b/people", {
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    // 명령 추적 읽기(CR-04 — 판정 표 08 W2-41-W2-43)
    const trace = await call(server, "GET", "/api/review/trace")
    expect([trace.status, Array.isArray(trace.body.events)]).toEqual([
      200,
      true,
    ])
    // 계약의 x-test-only = rest.ts의 시험 약속(이름까지)
    expect(OPS.filter((o) => o.testOnly).map((o) => o.operationId)).toEqual([
      "testReset",
      "testGetClock",
      "testSetClock",
      "testSetDeviceValues",
      "testSetRoomPeople",
      "testGetTrace",
    ])
  })

  test("A-2 1.4.0 — 실행 기록 kept · keptForNext · 손 조작 칸 manualOverride · 장애 단계 lateZero가 계약과 맞음", async () => {
    const { server, clock } = await start()
    const token = await login(server, "demo-admin")
    const gen = generationOf(server)
    // 같은 방 다음 예약(끝 10:20 → 10:30 시작) — 종료 기록 keptForNext
    expect(
      (
        await call(server, "POST", "/api/reservations", {
          token,
          body: {
            roomId: "room-a",
            startAt: "2026-12-17T10:30:00+09:00",
            endAt: "2026-12-17T11:00:00+09:00",
          },
        })
      ).status
    ).toBe(201)
    await clock.advance(T0 + 21 * MIN - clock.now())
    await checkIn(server, "rsv-seed-1") // 풀리지 않게(R5 — 계약 1.5.0)
    const t2 = await login(server, "demo-admin")
    const conn = await connect(server, t2)
    await command(conn, "room-a-light-1", {
      commandId: "c14-off",
      target: { power: "off" },
      generation: gen,
    })
    await waitFor(
      () => server.world().store.manualOverride.get("room-a") === "rsv-seed-1",
      "손 조작"
    )
    const list = await call(server, "GET", "/api/reservations", { token: t2 })
    const seed = (list.body.reservations as Record<string, unknown>[]).find(
      (r) => r.id === "rsv-seed-1"
    )
    expect(seed).toMatchObject({
      manualOverride: true,
      automation: [{ kind: "start", kept: [] }],
    })
    await clock.advance(T0 + 81 * MIN - clock.now())
    const t3 = await login(server, "demo-admin")
    const after = await call(server, "GET", "/api/reservations", { token: t3 })
    const ended = (after.body.reservations as Record<string, unknown>[]).find(
      (r) => r.id === "rsv-seed-1"
    )
    expect(ended).toMatchObject({ manualOverride: false })
    expect((ended!.automation as unknown[]).at(-1)).toMatchObject({
      kind: "end",
      keptForNext: true,
    })
    expect(
      (
        await call(server, "POST", "/api/faults", {
          token: t3,
          body: { deviceId: "room-a-occ", scenario: "late-zero" },
        })
      ).status
    ).toBe(200)
    const board = await call(server, "GET", "/api/faults", { token: t3 })
    expect(
      (board.body.log as { step: { kind: string } }[]).map((e) => e.step.kind)
    ).toContain("lateZero")
    expect(
      (board.body.scenarios as { name: string }[]).map((s) => s.name)
    ).toContain("late-zero")
  })

  test("A-2 · A-23 1.5.0 — 체크인 · 지금 끝내기 · 상태 칸 · 키오스크 checkedIn(체크인 주체 없음) · 새 거절 코드가 계약과 맞음", async () => {
    const { server, clock } = await start()
    let token = await admin(server)
    const ci = (id: string, t: string) =>
      call(server, "POST", `/api/reservations/${id}/check-in`, { token: t })
    const fin = (id: string, t: string) =>
      call(server, "POST", `/api/reservations/${id}/finish`, { token: t })
    // 시작 전 409 NOT_STARTED · 없음 404 · 인증 없음 401 · 권한 403 · 본문 413
    expect((await ci("rsv-seed-1", token)).body.code).toBe("NOT_STARTED")
    expect((await fin("rsv-seed-1", token)).body.code).toBe("NOT_STARTED")
    expect((await ci("none", token)).status).toBe(404)
    expect((await fin("none", token)).status).toBe(404)
    expect((await ci("rsv-seed-1", "")).status).toBe(401)
    expect((await fin("rsv-seed-1", "")).status).toBe(401)
    const user = await login(server, "demo-user")
    expect((await ci("rsv-seed-4", user)).status).toBe(403)
    expect((await fin("rsv-seed-4", user)).status).toBe(403)
    for (const op of ["check-in", "finish"])
      expect(
        (
          await call(server, "POST", `/api/reservations/rsv-seed-1/${op}`, {
            token,
            raw: JSON.stringify({ pad: "x".repeat(20_000) }),
          })
        ).status
      ).toBe(413)
    // 키오스크(체험 단말 — 회의실 B) — 뜬 때 진행 중인 시드에 체크인 · 응답은 KioskReservation(checkedIn만)
    const kiosk = await trialToken(server)
    const kc = await ci("rsv-seed-2", kiosk)
    expect(kc.status).toBe(200)
    expect(kc.body.reservation).toMatchObject({ checkedIn: true })
    expect(kc.body.reservation).not.toHaveProperty("checkIn")
    expect(JSON.stringify(kc.body)).not.toContain("terminal")
    const klist = await call(server, "GET", "/api/reservations", {
      token: kiosk,
    })
    for (const r of klist.body.reservations as Record<string, unknown>[])
      expect(r).not.toHaveProperty("checkIn")
    // 사람 계정 — 체크인 · 상태 칸 · 지금 끝내기 · 끝난 뒤 409 ENDED
    await clock.advance(T0 + 21 * MIN - clock.now())
    token = await admin(server)
    const c = await ci("rsv-seed-1", token)
    expect(c.body.reservation).toMatchObject({
      status: "inUse",
      checkIn: { by: "user" },
    })
    const f = await fin("rsv-seed-1", token)
    expect(f.body.reservation).toMatchObject({ status: "ended" })
    expect((await ci("rsv-seed-1", token)).body.code).toBe("ENDED")
    expect((await fin("rsv-seed-1", token)).body.code).toBe("ENDED")
    // 풀림 · 취소 · 실행 기록 kind release
    await clock.advance(T0 + 130 * MIN - clock.now())
    token = await admin(server)
    expect((await ci("rsv-seed-3", token)).body.code).toBe("RELEASED")
    expect((await fin("rsv-seed-3", token)).body.code).toBe("RELEASED")
    const list = await call(server, "GET", "/api/reservations", { token })
    const seed3 = (list.body.reservations as Record<string, unknown>[]).find(
      (r) => r.id === "rsv-seed-3"
    )
    expect(seed3).toMatchObject({
      status: "released",
      automation: [{ kind: "start" }, { kind: "release" }],
    })
    await call(server, "POST", "/api/reservations/rsv-seed-4/cancel", {
      token,
    })
    expect((await ci("rsv-seed-4", token)).body.code).toBe("CANCELLED")
    expect((await fin("rsv-seed-4", token)).body.code).toBe("CANCELLED")
    // 예약 규칙 400 — 본문이 계약 BadRequestProblem과 맞음
    expect(
      (
        await call(server, "POST", "/api/reservations", {
          token,
          body: {
            roomId: "room-d",
            startAt: new Date(T0 + 24 * 60 * MIN + 7 * MIN).toISOString(),
            endAt: new Date(T0 + 25 * 60 * MIN).toISOString(),
          },
        })
      ).body.code
    ).toBe("BAD_STEP")
  })
})

describe("A-2 · A-24 1.6.0 이상 기록", () => {
  test("A-2 · A-24 listAnomalies · ackAnomaly — 성공 · 401 · 403 · 404 · 400 · 413이 계약과 맞음(열린 줄 · 확인한 줄 · 해소된 줄 · 공용 기기의 방 null)", async () => {
    const { server, clock } = await start({ periodicReports: true })
    const sim = server.world().sim
    sim.setValues("room-a-env", { pm25: 82 })
    sim.setValues("lounge-outlet-1", { watts: 200 })
    sim.setValues("room-c-env", { humidity: 30 })
    await server.idle()
    await clock.advance(1_000)
    // 해소된 줄 하나(기준 안으로 돌아와 30초)
    sim.setValues("room-c-env", { humidity: 50 })
    await server.idle()
    await clock.advance(30_000)
    const token = await admin(server)
    const list = await call(server, "GET", "/api/anomalies", { token })
    const rows = list.body.anomalies as {
      id: string
      deviceId: string
      roomId: string | null
      resolvedAt: string | null
    }[]
    expect(rows.map((r) => [r.deviceId, r.resolvedAt === null])).toEqual([
      ["lounge-outlet-1", true],
      ["room-a-env", true],
      ["room-c-env", false],
    ])
    expect(rows[0]!.roomId).toBeNull()
    const path = (id: string) => `/api/anomalies/${id}/ack`
    const acked = await call(server, "POST", path(rows[0]!.id), { token })
    expect(acked.body).toMatchObject({ ack: { role: "admin" } })
    expect(
      (await call(server, "POST", path(rows[2]!.id), { token })).status
    ).toBe(200)
    // 확인한 줄 · 해소된 줄이 함께 담긴 목록
    expect(
      (await call(server, "GET", "/api/anomalies", { token })).status
    ).toBe(200)
    expect((await call(server, "GET", "/api/anomalies")).status).toBe(401)
    const kiosk = await trialToken(server)
    expect(
      (await call(server, "GET", "/api/anomalies", { token: kiosk })).status
    ).toBe(403)
    expect(
      (await call(server, "POST", path(rows[0]!.id), { token: kiosk })).status
    ).toBe(403)
    expect((await call(server, "POST", path(rows[0]!.id))).status).toBe(401)
    expect(
      (await call(server, "POST", path("anm-none"), { token })).status
    ).toBe(404)
    expect(
      (await call(server, "POST", path(rows[0]!.id), { token, raw: "{" }))
        .status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", path(rows[0]!.id), {
          token,
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
  })
})

describe("A-2 1.9.0 자동화 규칙(판정 표 18 AR-7 - AR-11)", () => {
  test("A-2 · AR-7 listRules · createRule · updateRule · setRuleEnabled — 성공 · 400 BAD_RULE · 400 · 401 · 403 · 404 · 409 RULE_CHANGED · 413이 계약과 맞음", async () => {
    const { server } = await start()
    const token = await admin(server)
    const operator = await login(server, "demo-operator")
    const user = await login(server, "demo-user")
    const kiosk = await trialToken(server)
    const list = await call(server, "GET", "/api/rules", { token })
    expect((list.body.rules as { id: string }[]).map((r) => r.id)).toEqual([
      "rule-opening",
      "rule-empty",
    ])
    expect(
      (await call(server, "GET", "/api/rules", { token: operator })).status
    ).toBe(200)
    expect((await call(server, "GET", "/api/rules")).status).toBe(401)
    for (const t of [user, kiosk])
      expect(
        (await call(server, "GET", "/api/rules", { token: t })).status
      ).toBe(403)
    const input = {
      name: "저녁 끄기 전 확인",
      condition: { kind: "emptyFor", minutes: 30 },
      roomIds: ["room-c"],
      kinds: ["light", "outlet"],
    }
    const made = await call(server, "POST", "/api/rules", {
      token: operator,
      body: input,
    })
    expect(made.status).toBe(201)
    expect(made.body).toMatchObject({
      power: "off",
      revision: 1,
      lastRun: null,
    })
    const id = made.body.id as string
    const bad = await call(server, "POST", "/api/rules", {
      token,
      body: { ...input, name: "", condition: { kind: "emptyFor", minutes: 0 } },
    })
    expect(bad.body).toMatchObject({ code: "BAD_RULE" })
    expect(
      (bad.body.errors as { field: string }[]).map((e) => e.field)
    ).toEqual(["name", "condition.minutes"])
    for (const t of [user, kiosk])
      expect(
        (await call(server, "POST", "/api/rules", { token: t, body: input }))
          .status
      ).toBe(403)
    expect(
      (await call(server, "POST", "/api/rules", { token, raw: "{" })).status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", "/api/rules", {
          token,
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    const path = `/api/rules/${id}`
    const updated = await call(server, "PUT", path, {
      token,
      body: { ...input, revision: 1, name: "저녁 끄기" },
    })
    expect(updated.body).toMatchObject({ name: "저녁 끄기", revision: 2 })
    // 옛 수정 순번 → 409 RULE_CHANGED · 규칙 그대로
    expect(
      (
        await call(server, "PUT", path, {
          token,
          body: { ...input, revision: 1 },
        })
      ).body
    ).toMatchObject({ code: "RULE_CHANGED", status: 409 })
    expect(
      (await call(server, "PUT", path, { token, body: input })).body
    ).toMatchObject({ code: "BAD_REQUEST" })
    expect(
      (
        await call(server, "PUT", "/api/rules/rule-none", {
          token,
          body: { ...input, revision: 1 },
        })
      ).status
    ).toBe(404)
    expect(
      (await call(server, "PUT", path, { token: user, body: input })).status
    ).toBe(403)
    expect((await call(server, "PUT", path, { body: input })).status).toBe(401)
    const enabled = `${path}/enabled`
    const off = await call(server, "PUT", enabled, {
      token,
      body: { revision: 2, enabled: false },
    })
    expect(off.body).toMatchObject({ enabled: false, revision: 3 })
    expect(
      (
        await call(server, "PUT", enabled, {
          token,
          body: { revision: 2, enabled: true },
        })
      ).status
    ).toBe(409)
    expect(
      (
        await call(server, "PUT", enabled, {
          token,
          body: { revision: 3, enabled: "yes" },
        })
      ).body
    ).toMatchObject({ code: "BAD_REQUEST" })
    expect(
      (
        await call(server, "PUT", "/api/rules/rule-none/enabled", {
          token,
          body: { revision: 1, enabled: true },
        })
      ).status
    ).toBe(404)
    expect(
      (
        await call(server, "PUT", enabled, {
          token: kiosk,
          body: { revision: 3, enabled: true },
        })
      ).status
    ).toBe(403)
  })
})

describe("A-2 1.10.0 승인형 제안(판정 표 19 SG-4 · SG-13 · SG-15 · SG-16)", () => {
  test("A-2 listSuggestions · approveSuggestion · rejectSuggestion — 성공 · 401 · 403 · 404 · 409 SUGGESTION_FINISHED · 409 RULE_CHANGED가 계약과 맞음", async () => {
    const { server } = await start()
    const token = await admin(server)
    const operator = await login(server, "demo-operator")
    const user = await login(server, "demo-user")
    const kiosk = await trialToken(server)
    const list = await call(server, "GET", "/api/suggestions", { token })
    expect(
      (list.body.suggestions as { id: string }[]).map((s) => s.id)
    ).toEqual(["sg-empty-minutes", "sg-opening-time", "sg-empty-outlet"])
    expect(
      (await call(server, "GET", "/api/suggestions", { token: operator }))
        .status
    ).toBe(200)
    expect((await call(server, "GET", "/api/suggestions")).status).toBe(401)
    for (const t of [user, kiosk])
      expect(
        (await call(server, "GET", "/api/suggestions", { token: t })).status
      ).toBe(403)
    const approve = (id: string) => `/api/suggestions/${id}/approve`
    const reject = (id: string) => `/api/suggestions/${id}/reject`
    // 차례 401 → 403 → 404 → 409
    expect((await call(server, "POST", approve("sg-none"))).status).toBe(401)
    expect(
      (await call(server, "POST", approve("sg-none"), { token: operator }))
        .status
    ).toBe(403)
    expect(
      (await call(server, "POST", reject("sg-none"), { token: operator }))
        .status
    ).toBe(403)
    expect(
      (await call(server, "POST", approve("sg-none"), { token })).status
    ).toBe(404)
    expect(
      (await call(server, "POST", reject("sg-none"), { token })).status
    ).toBe(404)
    const ok = await call(server, "POST", approve("sg-empty-minutes"), {
      token,
    })
    expect(ok.status).toBe(200)
    expect(ok.body).toMatchObject({
      suggestion: { status: "applied", stale: false },
      rule: { id: "rule-empty", revision: 2 },
      overlaps: [],
    })
    // 같은 규칙의 다른 제안은 이제 낡음 — 승인 409 RULE_CHANGED · 거절은 됨
    const stale = await call(server, "POST", approve("sg-empty-outlet"), {
      token,
    })
    expect(stale.status).toBe(409)
    expect(stale.body).toMatchObject({ code: "RULE_CHANGED" })
    const done = await call(server, "POST", approve("sg-empty-minutes"), {
      token,
    })
    expect(done.status).toBe(409)
    expect(done.body).toMatchObject({ code: "SUGGESTION_FINISHED" })
    const rejected = await call(server, "POST", reject("sg-empty-outlet"), {
      token,
    })
    expect(rejected.status).toBe(200)
    expect(rejected.body).toMatchObject({ status: "rejected", stale: false })
    expect(
      (await call(server, "POST", reject("sg-empty-outlet"), { token })).body
    ).toMatchObject({ code: "SUGGESTION_FINISHED" })
  })
})

describe("A-2 · A-26 1.11.0 운영 기록(판정 표 03 S-67 - S-70)", () => {
  test("A-2 · A-26 getTodayUsage · adminListControlLog — 성공(사람 · 자동화 · 거절 · 시간 초과 줄) · 401 · 403이 계약과 맞음", async () => {
    const { server, clock } = await start({ at: T0 - 10_000 })
    const token = await admin(server)
    const operator = await login(server, "demo-operator")
    const user = await login(server, "demo-user")
    const kiosk = await trialToken(server)
    const generation = generationOf(server)
    // 사람 명령 · 권한 거절 · 시간 초과(아주 늦은 응답) · 09:00 영업 시작 자동화
    server.intake.submit(
      { role: "admin", userId: "demo-admin" },
      {
        commandId: "c-1",
        deviceId: "room-c-light-1",
        target: { power: "on" },
        generation,
      }
    )
    server.intake.submit(
      { role: "user", userId: "demo-user" },
      {
        commandId: "c-2",
        deviceId: "room-b-light-1",
        target: { power: "on" },
        generation,
      }
    )
    await call(server, "POST", "/api/faults", {
      token,
      body: { deviceId: "room-a-light-1", scenario: "very-slow-response" },
    })
    server.intake.submit(
      { role: "admin", userId: "demo-admin" },
      {
        commandId: "c-3",
        deviceId: "room-a-light-1",
        target: { power: "on" },
        generation,
      }
    )
    await clock.advance(11_000)
    const log = await call(server, "GET", "/api/admin/control-log", { token })
    expect(log.status).toBe(200)
    const results = new Set(
      (log.body.entries as { result: string }[]).map((e) => e.result)
    )
    for (const r of ["applied", "rejected", "timedOut"])
      expect(results.has(r), r).toBe(true)
    expect(
      (log.body.entries as { actor: { kind: string } }[]).some(
        (e) => e.actor.kind === "automation"
      )
    ).toBe(true)
    for (const t of [operator, user, kiosk])
      expect(
        (await call(server, "GET", "/api/admin/control-log", { token: t }))
          .status
      ).toBe(403)
    expect((await call(server, "GET", "/api/admin/control-log")).status).toBe(
      401
    )
    for (const t of [token, operator])
      expect(
        (await call(server, "GET", "/api/usage/today", { token: t })).status
      ).toBe(200)
    for (const t of [user, kiosk])
      expect(
        (await call(server, "GET", "/api/usage/today", { token: t })).status
      ).toBe(403)
    expect((await call(server, "GET", "/api/usage/today")).status).toBe(401)
  })
})

describe("A-2 1.7.0 관리자 서버 상태 · 단말의 할 수 있는 일(판정 표 10 「사람이 정할 것」 1 · 2번)", () => {
  test("A-2 · AD-21 · AD-49 adminGetStatus(200 · 401 · 403) · Terminal abilities · lastRefreshedAt · 할 수 있는 일 400 · 꺼진 일 403이 계약과 맞음", async () => {
    const { server } = await start()
    const token = await admin(server)
    const operator = await login(server, "demo-operator")
    const kiosk = await trialToken(server)
    await connect(server, token)
    await connect(server, kiosk)
    const status = await call(server, "GET", "/api/admin/status", { token })
    expect(status.status).toBe(200)
    expect(status.body.connections).toBe(2)
    for (const t of [operator, kiosk])
      expect(
        (await call(server, "GET", "/api/admin/status", { token: t })).status
      ).toBe(403)
    expect((await call(server, "GET", "/api/admin/status")).status).toBe(401)

    const created = await call(server, "POST", "/api/admin/terminals", {
      token,
      body: {
        roomId: "room-c",
        abilities: { instant: false, extend: true, cancel: false },
      },
    })
    expect(created.status).toBe(201)
    expect(created.body.terminal).toMatchObject({
      abilities: { instant: false, extend: true, cancel: false },
      lastRefreshedAt: null,
    })
    for (const body of [
      { roomId: "room-c" },
      { roomId: "room-c", abilities: { instant: true, extend: true } },
      {
        roomId: "room-c",
        abilities: { instant: true, extend: true, cancel: "yes" },
      },
      {
        roomId: "room-c",
        abilities: { instant: true, extend: true, cancel: true, floor: true },
      },
    ]) {
      const r = await call(server, "POST", "/api/admin/terminals", {
        token,
        body,
      })
      expect([r.status, r.body.code]).toEqual([400, "BAD_REQUEST"])
    }
    const reg = await call(server, "POST", "/api/terminal/register", {
      body: { code: created.body.registrationCode },
    })
    expect(reg.status).toBe(200)
    expect(
      typeof (reg.body.terminal as { lastRefreshedAt: unknown }).lastRefreshedAt
    ).toBe("string")
    const off = await call(server, "POST", "/api/kiosk/reservations", {
      token: reg.body.token as string,
      body: { minutes: 30 },
    })
    expect([off.status, off.body.code]).toEqual([403, "FORBIDDEN"])
    const list = await call(server, "GET", "/api/admin/terminals", { token })
    expect(list.status).toBe(200)
  })
})

describe("A-2 1.8.0 단말 꼴 — 문 앞 · 층 입구(판정 표 11 「사람이 정할 것」 1 · 2번 · D-045)", () => {
  test("A-2 · KI-61 startTrialTerminal 꼴 고르기(200 · 400 · 413) · Terminal kind · floorId · roomId null · 층 입구의 전체 상태 · 바꾸는 요청 403 · 문 앞의 환경 센서 한 대가 계약과 맞음", async () => {
    const { server } = await start()
    const door = await call(server, "POST", "/api/terminal/trial", {
      body: { kind: "door" },
    })
    expect(door.status).toBe(200)
    expect(door.body.terminal).toMatchObject({
      terminalId: "kiosk-trial",
      kind: "door",
      roomId: "room-b",
      floorId: "f3",
    })
    const floor = await call(server, "POST", "/api/terminal/trial", {
      body: { kind: "floor" },
    })
    expect(floor.status).toBe(200)
    expect(floor.body.terminal).toMatchObject({
      terminalId: "kiosk-trial-floor",
      kind: "floor",
      roomId: null,
      floorId: "f3",
      abilities: { instant: false, extend: false, cancel: false },
    })
    expect("refreshCredential" in floor.body).toBe(false)
    for (const body of [{ kind: "lobby" }, { kind: 1 }]) {
      const r = await call(server, "POST", "/api/terminal/trial", { body })
      expect([r.status, r.body.code]).toEqual([400, "BAD_REQUEST"])
    }
    expect(
      (await call(server, "POST", "/api/terminal/trial", { raw: "{" })).status
    ).toBe(400)
    expect(
      (
        await call(server, "POST", "/api/terminal/trial", {
          raw: JSON.stringify({ pad: "x".repeat(20_000) }),
        })
      ).status
    ).toBe(413)
    // 층 입구: 그 층 방 넷의 재실 · 예약(KioskReservation) · 기기 없음
    const ft = floor.body.token as string
    const fs = await call(server, "GET", "/api/state", { token: ft })
    expect(fs.status).toBe(200)
    expect((fs.body.rooms as { id: string }[]).map((r) => r.id)).toEqual([
      "room-a",
      "room-b",
      "room-c",
      "room-d",
    ])
    expect(fs.body.devices).toEqual([])
    expect(
      new Set(
        (fs.body.reservations as { roomId: string }[]).map((r) => r.roomId)
      ).size
    ).toBe(4)
    // 문 앞: 맡은 방의 환경 센서 한 대만
    const ds = await call(server, "GET", "/api/state", {
      token: door.body.token as string,
    })
    expect((ds.body.devices as { id: string }[]).map((d) => d.id)).toEqual([
      "room-b-env",
    ])
    // 층 입구의 바꾸는 요청은 모두 403
    const writes: [string, unknown][] = [
      ["/api/kiosk/reservations", { minutes: 30 }],
      ["/api/reservations/rsv-seed-2/extend", {}],
      ["/api/reservations/rsv-seed-2/cancel", {}],
      ["/api/reservations/rsv-seed-2/check-in", {}],
      ["/api/reservations/rsv-seed-2/finish", {}],
    ]
    for (const [path, body] of writes) {
      const r = await call(server, "POST", path, { token: ft, body })
      expect([path, r.status, r.body.code]).toEqual([path, 403, "FORBIDDEN"])
    }
  })
})

describe("A-3 키오스크 자격의 응답 — 이름 원문 · 연락처 칸이 없음", () => {
  test("A-3 사람 계정이 만든 예약(연락처 있음)을 키오스크가 보면 성만 · 연락처 없음 — 계약 KioskReservation과 맞음", async () => {
    const { server, clock } = await start()
    const user = await login(server, "demo-user")
    // 회의실 B(체험 단말의 방)에 사람 계정 예약 — 주최자 이름 · 연락처가 실린다
    const made = await call(server, "POST", "/api/reservations", {
      token: user,
      body: {
        roomId: "room-b",
        startAt: new Date(T0 + 120 * MIN).toISOString(),
        endAt: new Date(T0 + 150 * MIN).toISOString(),
      },
    })
    expect(made.status).toBe(201)
    const full = made.body.reservation as {
      organizer: { name: string; contact?: string }
    }
    expect(full.organizer.contact).toBeTruthy()
    const kiosk = await trialToken(server)
    await clock.advance(MIN)
    const views = [
      (await call(server, "GET", "/api/state", { token: kiosk })).body,
      (await call(server, "GET", "/api/reservations", { token: kiosk })).body,
    ]
    for (const v of views) {
      const list = v.reservations as Record<string, unknown>[]
      expect(list.length).toBeGreaterThan(0)
      const text = JSON.stringify(list)
      expect(text).not.toContain(full.organizer.name)
      expect(text).not.toContain(full.organizer.contact)
      expect(text).not.toContain("contact")
      for (const r of list) expect(r.organizer).toMatch(/^(.○○|현장 예약)?$/u)
    }
    // 계약에도 없음 — 받은 키오스크 예약에 연락처 · 이름 원문 칸을 더하면 계약 KioskReservation이 거절한다
    const sample = (views[1]!.reservations as Record<string, unknown>[])[0]!
    expect(checkSchema("KioskReservation", sample)).toEqual([])
    expect(
      checkSchema("KioskReservation", { ...sample, contact: "x" })
    ).not.toEqual([])
    expect(
      checkSchema("KioskReservation", {
        ...sample,
        organizer: { name: full.organizer.name },
      })
    ).not.toEqual([])
    expect(
      checkSchema("KioskReservation", {
        ...sample,
        organizer: full.organizer.name,
      })
    ).not.toEqual([])
  })
})

describe("A-14 MQTT 명령 접수 응답이 계약 스키마와 맞음 · 거절 우선순위", () => {
  test("A-14 접수(accepted) · 거절(rejected — 거절 코드마다)이 CommandAccepted · CommandRejected와 맞음", async () => {
    const { server } = await start()
    const gen = generationOf(server)
    const conn = await connect(server, await admin(server))
    const kioskConn = await connect(server, await trialToken(server))
    const LIGHT = "room-a-light-2"
    const send = (
      c: typeof conn,
      id: string,
      body: Record<string, unknown>,
      device = LIGHT
    ) =>
      command(c, device, {
        commandId: id,
        target: { power: "on" },
        generation: gen,
        ...body,
      })
    await send(conn, "a14-ok", {})
    await send(conn, "a14-ok", { target: { power: "off" } }) // IDEMPOTENCY_KEY_REUSED
    await send(conn, "a14-gen", { generation: "앞-세대" }) // GENERATION_MISMATCH
    await send(conn, "a14-bad", { target: { toggle: true } }) // INVALID_TARGET
    await command(conn, LIGHT, {
      target: { power: "on" },
      generation: gen,
    } as never) // MALFORMED(명령 ID 없음)
    // 없는 기기 · 권한 없음은 브로커 발행 권한이 먼저 막는다(PUBACK 135) — 접수기에 닿는 것은 권한이 그 사이 바뀐 경우뿐이라 접수기를 바로 부른다(응답은 그 연결로)
    server.intake.submit(
      { role: "admin", userId: "demo-admin" },
      {
        commandId: "a14-none",
        deviceId: "no-such",
        target: { power: "on" },
        generation: gen,
      },
      conn.id
    )
    server.intake.submit(
      {
        role: "kiosk",
        terminalId: "kiosk-trial",
        kind: "door",
        roomId: "room-b",
        roomIds: ["room-b"],
        abilities: { instant: true, extend: true, cancel: true },
      },
      {
        commandId: "a14-kiosk",
        deviceId: "room-b-light-1",
        target: { power: "on" },
        generation: gen,
      },
      kioskConn.id
    )
    const want = {
      "a14-ok": 2,
      "a14-gen": 1,
      "a14-bad": 1,
      invalid: 1,
      "a14-none": 1,
    }
    await waitFor(
      () =>
        Object.entries(want).every(
          ([id, n]) => responses(conn, id).length >= n
        ) && responses(kioskConn, "a14-kiosk").length >= 1,
      "접수 응답"
    )
    // 접수 응답만(기기 처리 결과 type response는 접수 계약 밖)
    const all = [
      ...Object.keys(want).flatMap((id) => responses(conn, id)),
      ...responses(kioskConn, "a14-kiosk"),
    ].filter((m) => m.type === "accepted" || m.type === "rejected")
    const reasons = new Set<string>()
    for (const m of all) {
      const name = m.type === "accepted" ? "CommandAccepted" : "CommandRejected"
      expect(checkSchema(name, m), JSON.stringify(m)).toEqual([])
      if (m.type === "rejected") reasons.add(m.reason as string)
    }
    expect([...reasons].sort()).toEqual([...COMMAND_REJECTION_CODES].sort())
    // 옛 이름(소문자)은 계약에 없다
    expect(
      checkSchema("CommandRejected", {
        type: "rejected",
        generation: gen,
        commandId: "x",
        deviceId: LIGHT,
        reason: "generation",
      })
    ).not.toEqual([])
  })

  test("A-14 REST 거절이 겹치면 enum 순서의 첫째 하나", async () => {
    const { server, clock } = await start()
    let token = await admin(server)
    // ReservationRejectionCode: CANCELLED > ENDED — 취소한 뒤 끝난 예약
    const first = slot(T0 + 1 * MIN)
    const made = await call(server, "POST", "/api/reservations", {
      token,
      body: {
        roomId: "room-c",
        startAt: new Date(first).toISOString(),
        endAt: new Date(first + 15 * MIN).toISOString(),
      },
    })
    const id = (made.body.reservation as { id: string }).id
    await call(server, "POST", `/api/reservations/${id}/cancel`, { token })
    await clock.advance(first + 20 * MIN - clock.now())
    token = await admin(server)
    const both = await call(server, "POST", `/api/reservations/${id}/extend`, {
      token,
      body: { minutes: 15 },
    })
    expect(both.body.code).toBe("CANCELLED")
    // EXTEND_LIMIT > CONFLICT — 키오스크 연장 둘을 쓴 예약 뒤에 다음 예약을 붙이고 셋째 연장
    await clock.advance(T0 + 35 * MIN - clock.now()) // 시드 예약(회의실 B · 뜬 때 +30분까지)이 끝남
    // 토큰은 15분 — 감은 뒤에 다시 받는다
    const kiosk = await trialToken(server)
    token = await admin(server)
    const k = await call(server, "POST", "/api/kiosk/reservations", {
      token: kiosk,
      body: { minutes: 30 },
    })
    const kid = (k.body.reservation as { id: string; endAt: string }).id
    await call(server, "POST", `/api/reservations/${kid}/extend`, {
      token: kiosk,
    })
    const ext = await call(server, "POST", `/api/reservations/${kid}/extend`, {
      token: kiosk,
    })
    // 셋째 연장(+30분)과 겹치는 다음 예약 — 사람 계정 시각은 15분 칸(키오스크 종료 뒤 첫 칸)
    const end = slot(
      Date.parse((ext.body.reservation as { endAt: string }).endAt)
    )
    expect(
      (
        await call(server, "POST", "/api/reservations", {
          token,
          body: {
            roomId: "room-b",
            startAt: new Date(end).toISOString(),
            endAt: new Date(end + 30 * MIN).toISOString(),
          },
        })
      ).status
    ).toBe(201)
    const limit = await call(
      server,
      "POST",
      `/api/reservations/${kid}/extend`,
      { token: kiosk }
    )
    expect(limit.body.code).toBe("EXTEND_LIMIT")
    // BadRequestCode: BAD_ROLE > BAD_ZONE
    const role = await call(
      server,
      "PATCH",
      "/api/admin/accounts/demo-operator",
      { token, body: { role: "owner", zoneIds: ["z-none"] } }
    )
    expect(role.body.code).toBe("BAD_ROLE")
  })
})

describe("A-15 오류 본문 = problem+json + code", () => {
  test("A-15 받은 오류 본문 모두 — content-type · type /problems/<code slug> · title · status · code · detail(이유 + 다음에 할 일)", () => {
    expect(problems.length).toBeGreaterThan(50)
    for (const p of problems) {
      const b = p.body as Record<string, unknown>
      expect(p.ct, p.label).toMatch(/^application\/problem\+json/)
      expect(b.status, p.label).toBe(p.status)
      expect(b.type, p.label).toBe(
        `/problems/${String(b.code).toLowerCase().replaceAll("_", "-")}`
      )
      expect(typeof b.title === "string" && b.title.length > 0, p.label).toBe(
        true
      )
      // detail: 두 문장 이상(이유 · 다음에 할 일) · 합니다체 · 범위는 하이픈
      const detail = String(b.detail)
      expect(detail, p.label).toMatch(/니다\. \S/)
      expect(detail, p.label).toMatch(/십시오/)
      expect(detail, p.label).not.toMatch(/[~〜]/)
      for (const e of (b.errors ?? []) as { message: string }[])
        expect(e.message, p.label).toMatch(/니다\. .*십시오/)
    }
    // 칸 값 오류는 errors[](칸 이름)
    const fieldErrors = problems.filter((p) =>
      Array.isArray((p.body as { errors?: unknown }).errors)
    )
    expect(fieldErrors.length).toBeGreaterThan(0)
  })
})

describe("A-2 덮음 — rest.ts 경로 = 계약 연산 · 모든 연산을 대조함", () => {
  test("A-2 rest.ts의 경로와 계약 연산이 하나씩 맞고, 모든 연산을 한 번 이상(2xx 포함) 대조했다", () => {
    const routes = allRoutes()
    // 계약 연산마다 경로 하나(같은 메서드 · 매개변수 자리에 꼴에 맞는 값)
    for (const o of OPS) {
      const sample = "/api" + o.path.replace(/\{[^}]+\}/g, "x-1")
      const hits = routes.filter(([m, re]) => m === o.method && re.test(sample))
      expect(hits.length, `${o.method} ${o.path}`).toBe(1)
    }
    expect(routes.length).toBe(OPS.length)
    const missing = OPS.filter((o) => !covered.has(o.operationId)).map(
      (o) => o.operationId
    )
    expect(missing, "대조하지 않은 연산").toEqual([])
    const noSuccess = OPS.filter(
      (o) => ![...(covered.get(o.operationId) ?? [])].some((s) => s < 300)
    ).map((o) => o.operationId)
    expect(noSuccess, "성공 응답을 대조하지 않은 연산").toEqual([])
  })
})

// 이 파일의 서버는 helpers의 afterEach가 닫는다
