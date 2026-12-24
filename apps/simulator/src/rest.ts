// REST — 같은 포트. 데모 로그인 · 전체 상태 · 예약 · 권한 · 단말 · 처음 상태로 · 장애 주입 스위치 · 시험 약속(검토 모드)
// 권한은 MQTT와 같은 core 규칙(canViewDevice · canViewRoom)을 쓴다. 경로 · 본문 · 응답 꼴의 기준은 계약 contract/openapi.yaml(판정 표 05 — 연산마다 operationId)
// 오류 본문은 모두 problem+json(src/problems.ts · 판정 표 05 A-15) — 코드는 계약 enum(src/contract-types.ts)
// 바꾸는 요청(명령)은 모두 Idempotency-Key(머리글 · 선택)를 받는다 — 같은 키면 처음 결과 그대로(src/idempotency.ts · 판정 표 B-12)
// 데모 모드에서 데모 계정 · 체험 단말을 바꾸는 명령은 403 DEMO_LOCKED — 차례는 401 다음 · 다른 403 · 400보다 먼저(src/demo.ts · B-2)
// 검토 모드에서는 명령 응답을 MOCK_SLOW_MS만큼 늦춘다(B-14). 시험 약속(/api/review/*)은 검토 모드에서만 — 일반 실행은 없는 주소 404(B-6 · B-7)
// 로그에 토큰 · 인증 머리글 · 등록 코드 · 갱신 자격을 찍지 않는다
import type { IncomingMessage, ServerResponse } from "node:http"
import {
  canAckAnomaly,
  canManageRules,
  canDecideSuggestion,
  canViewSuggestions,
  canViewControlLog,
  canViewRoomUsage,
  dayWindow,
  roomUsage,
  applySuggestion,
  suggestionFinished,
  suggestionStale,
  checkRuleInput,
  rulePower,
  canKioskAct,
  canKioskCheckIn,
  canKioskEnd,
  canViewDevice,
  canViewRoom,
  checkBookingRules,
  isCheckedIn,
  KIOSK_ABILITIES,
  KIOSK_KINDS,
  kioskMade,
  occupancyView,
  parseInstant,
  principalScope,
  readRange,
  releaseAtOf,
  reservationStatus,
  toSeoulIso,
  toWholeSecond,
  topics,
  type BookingRuleCode,
  type KioskAbilities,
  type KioskAbility,
  type KioskKind,
  type Principal,
  type RuleFieldError,
  type Suggestion,
  type TimeRange,
} from "@vso/core"
import type { Anomaly } from "./anomalies.ts"
import { REASON } from "./broker.ts"
import type { Bus } from "./bus.ts"
import type { Clock, ReviewClock } from "./clock.ts"
import { principalKey, type Connections } from "./connections.ts"
import { isDemoAccount, isDemoTerminal } from "./demo.ts"
import { isScenarioName, SCENARIOS } from "./faults.ts"
import { remembered, type Reply } from "./idempotency.ts"
import { problem, type FieldError, type ProblemCode } from "./problems.ts"
import { FLOOR, SITE_NAME, ZONES } from "./seed.ts"
import type { World } from "./server.ts"
import type {
  Account,
  StoredReservation,
  StoredRule,
  Terminal,
} from "./store.ts"
import {
  REFRESH_TTL_MS,
  REGISTRATION_CODE_TTL_MS,
  TOKEN_TTL_MS,
  hashSecret,
  newRefreshCredential,
  newRegistrationCode,
} from "./tokens.ts"
import type { CommandTrace } from "./trace.ts"

export type RestContext = {
  readonly world: () => World
  readonly connections: Connections
  readonly clock: Clock
  readonly bus: Bus
  readonly reset: () => Promise<void>
  /** 시드 없는 무작위 장애의 시드 — 데모 스위치에서만 */
  readonly randomSeed: () => number
  /** 데모 모드(DEMO_MODE=1) — 데모 계정 · 체험 단말을 바꾸는 명령을 막는다 */
  readonly demo: boolean
  /** 검토 모드의 시험 시계 — 없으면 일반 실행(시험 약속 주소가 404) */
  readonly review: ReviewClock | undefined
  /** 명령 추적(검토 모드에서만 — 판정 표 08 W2-41-W2-43) */
  readonly trace?: CommandTrace | undefined
  /** 명령 응답 늦춤(검토 모드의 MOCK_SLOW_MS) — 일반 실행은 곧바로 */
  readonly slow: () => Promise<void>
  /** 그 방의 사람 수를 정한다(재실 센서가 곧바로 보고) — undefined면 시드 규칙(예약 중이면 기본 인원)으로 */
  readonly setPeople: (roomId: string, count: number | undefined) => void
  /** REST 허용 출처(ALLOWED_ORIGINS — 판정 표 13 DR-5) — 없으면 CORS `*`(D-017) */
  readonly allowedOrigins?: readonly string[] | undefined
  /** 시험 전용 — 제안 승인의 적용 도중 실패 주입(판정 표 19 SG-11 — 던지면 500 · 규칙 · 제안 그대로) */
  readonly suggestionFault?: (() => void) | undefined
}

/** 바꾸는 요청의 재전송 키 머리글(backend 계약 `parameters/IdempotencyKey` — 선택) */
const IDEMPOTENCY_HEADER = "idempotency-key"

const MAX_BODY = 16 * 1024
const MINUTE = 60 * 1000
/** 키오스크 즉시 예약 길이 · 연장(D-010 5번) */
const KIOSK_DURATIONS = new Set([30, 60])
const KIOSK_EXTEND_MIN = 30
const KIOSK_EXTEND_MAX = 2

class HttpError extends Error {
  readonly status: number
  readonly code: ProblemCode
  readonly errors: readonly FieldError[] | undefined

  constructor(
    status: number,
    code: ProblemCode,
    detail: string,
    errors?: readonly FieldError[]
  ) {
    super(detail)
    this.status = status
    this.code = code
    this.errors = errors
  }

  /** 계약 Problem 본문 */
  body() {
    return problem(this.status, this.code, this.message, this.errors)
  }
}

/** 거절 — detail은 「이유 + 다음에 할 일」(합니다체) · 칸 값 오류는 errors[] */
const fail = (
  status: number,
  code: ProblemCode,
  detail: string,
  errors?: readonly FieldError[]
): never => {
  throw new HttpError(status, code, detail, errors)
}

/**
 * CORS 응답 머리글 — 토큰은 Authorization 머리글로만 오가고 쿠키를 쓰지 않는다.
 * 허용 목록이 없으면 출처를 묶지 않는다(`*` — D-017 [추가]) · 있으면(ALLOWED_ORIGINS — 판정 표 13 DR-5) 목록의 출처만 그대로 돌려주고
 * 목록 밖 출처에는 허용 머리글을 싣지 않는다(브라우저가 응답을 막음). 출처마다 응답이 다르므로 `Vary: Origin`
 */
export function corsHeaders(
  allowed: readonly string[] | undefined,
  origin: string | undefined
): Record<string, string> {
  if (allowed === undefined) return { "access-control-allow-origin": "*" }
  if (origin !== undefined && allowed.includes(origin))
    return { "access-control-allow-origin": origin, vary: "Origin" }
  return { vary: "Origin" }
}

function send(
  res: ServerResponse,
  status: number,
  body: unknown,
  cors: Record<string, string>
): void {
  // 응답 전에 끊긴 요청(B-15) — 처리 결과는 기록에 남았고 보낼 곳이 없다
  if (res.destroyed || res.writableEnded) return
  if (status === 204) {
    res.writeHead(204, {
      "cache-control": "no-store",
      ...cors,
    })
    res.end()
    return
  }
  res.writeHead(status, {
    // 400 이상은 problem+json(backend `src/reply.ts` send)
    "content-type":
      status >= 400
        ? "application/problem+json; charset=utf-8"
        : "application/json; charset=utf-8",
    // 전체 상태는 캐시하지 않는다(플랜 3장 3번) — 다른 응답도 같은 머리글
    "cache-control": "no-store",
    ...cors,
  })
  res.end(JSON.stringify(body))
}

async function readBody(
  req: IncomingMessage
): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const buf = chunk as Buffer
    size += buf.length
    if (size > MAX_BODY)
      fail(
        413,
        "TOO_LARGE",
        "요청 본문이 16KB를 넘습니다. 요청 본문을 줄여 다시 보내 주십시오"
      )
    chunks.push(buf)
  }
  if (size === 0) return {}
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"))
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed))
      fail(
        400,
        "BAD_REQUEST",
        "요청 본문이 JSON 객체가 아닙니다. JSON 객체로 다시 보내 주십시오"
      )
    return parsed as Record<string, unknown>
  } catch (e) {
    if (e instanceof HttpError) throw e
    return fail(
      400,
      "BAD_REQUEST",
      "요청 본문을 JSON으로 읽지 못했습니다. JSON 객체로 다시 보내 주십시오"
    )
  }
}

const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.length > 0 ? v : undefined

// ── 보이는 꼴 ──────────────────────────────────────────────────────

/** 이름은 성만(예: 김○○) — 키오스크 자격에 이름 원문을 내지 않는다(D-010 5번) */
function maskName(name: string): string {
  const first = [...name][0]
  return first === undefined ? "" : `${first}○○`
}

function automationOf(world: World, r: StoredReservation) {
  return world.store.automationLog
    .filter((e) => e.reservationId === r.id)
    .map((e) => ({
      kind: e.kind,
      at: toSeoulIso(e.at),
      revision: e.revision,
      note: e.note,
      ...(e.ruleId === undefined
        ? {}
        : { ruleId: e.ruleId, ruleRevision: e.ruleRevision }),
      commands: e.commands,
      kept: e.kept,
      ...(e.keptForNext === true ? { keptForNext: true } : {}),
    }))
}

/** 예약 상태 칸(계약 1.5.0 · S-58) — 응답마다 서버 시계로 계산 · 풀릴 시각은 체크인 전일 때만 */
function statusOf(ctx: RestContext, r: StoredReservation) {
  const status = reservationStatus(
    r,
    ctx.clock.now(),
    ctx.world().store.startedAt
  )
  return {
    status,
    ...(status === "awaitingCheckIn"
      ? { releaseAt: toSeoulIso(releaseAtOf(r.startAt)) }
      : {}),
  }
}

/** 사람 계정이 보는 예약 */
function fullView(ctx: RestContext, r: StoredReservation) {
  const world = ctx.world()
  return {
    id: r.id,
    roomId: r.roomId,
    startAt: toSeoulIso(r.startAt),
    endAt: toSeoulIso(r.endAt),
    title: r.title,
    revision: r.revision,
    cancelled: r.cancelled,
    organizer: {
      name: r.organizerName,
      ...(r.organizerContact === undefined
        ? {}
        : { contact: r.organizerContact }),
    },
    createdBy: r.createdBy,
    kioskExtensions: r.kioskExtensions,
    automation: automationOf(world, r),
    manualOverride: world.store.manualOverride.get(r.roomId) === r.id,
    ...statusOf(ctx, r),
    checkIn:
      r.checkIn === null
        ? null
        : { at: toSeoulIso(r.checkIn.at), by: r.checkIn.by },
  }
}

/** 키오스크 · 공용 토픽이 보는 예약 — 이름은 성만 · 연락처 칸 없음. 공용 토픽(MQTT 예약 이벤트)은 이 칸 그대로(계약 1.5.0 · 판정 표 09 「사람이 정할 것」 18번) */
function publicView(r: StoredReservation) {
  return {
    id: r.id,
    roomId: r.roomId,
    startAt: toSeoulIso(r.startAt),
    endAt: toSeoulIso(r.endAt),
    title: r.title,
    revision: r.revision,
    cancelled: r.cancelled,
    organizer:
      r.createdBy.kind === "terminal"
        ? r.organizerName
        : maskName(r.organizerName),
    kioskExtensions: r.kioskExtensions,
  }
}

/** 자격마다 보는 예약 — 키오스크는 체크인 주체 없이 `checkedIn`만(A-23) */
function reservationView(ctx: RestContext, p: Principal, r: StoredReservation) {
  if (p.role === "kiosk")
    return {
      ...publicView(r),
      mine: r.createdBy.kind === "terminal" && r.createdBy.id === p.terminalId,
      ...statusOf(ctx, r),
      checkedIn: isCheckedIn(r),
    }
  return fullView(ctx, r)
}

function accountView(a: Account) {
  return {
    userId: a.userId,
    role: a.role,
    zoneIds: a.zoneIds,
    label: a.label,
    name: a.name,
  }
}

function terminalView(t: Terminal) {
  return {
    terminalId: t.terminalId,
    name: t.name,
    roomId: t.roomId,
    kind: t.kind,
    floorId: t.floorId,
    trial: t.trial,
    seed: t.seed,
    revoked: t.revoked,
    abilities: { ...t.abilities },
    lastRefreshedAt:
      t.lastRefreshedAt === null ? null : toSeoulIso(t.lastRefreshedAt),
  }
}

// ── 토큰 ──────────────────────────────────────────────────────────

function issueUserToken(ctx: RestContext, a: Account) {
  const w = ctx.world()
  const now = ctx.clock.now()
  const exp = now + TOKEN_TTL_MS
  const token = w.signer.sign({
    typ: "user",
    sub: a.userId,
    role: a.role,
    scope: a.role === "operator" ? { zoneIds: [...a.zoneIds] } : {},
    gen: w.store.generation,
    rev: a.rev,
    iat: now,
    exp,
  })
  return { token, expiresAt: toSeoulIso(exp), generation: w.store.generation }
}

/** 단말 토큰을 낸다(등록 · 갱신 · 체험 시작) — 그 때를 단말의 마지막 갱신으로 적는다(계약 1.7.0 `lastRefreshedAt`) */
function issueTerminalToken(ctx: RestContext, t: Terminal) {
  const w = ctx.world()
  const now = ctx.clock.now()
  t.lastRefreshedAt = now
  const exp = now + TOKEN_TTL_MS
  const token = w.signer.sign({
    typ: "terminal",
    sub: t.terminalId,
    role: "kiosk",
    scope: t.roomId === null ? { floorId: t.floorId } : { roomId: t.roomId },
    gen: w.store.generation,
    rev: t.rev,
    iat: now,
    exp,
  })
  return { token, expiresAt: toSeoulIso(exp), generation: w.store.generation }
}

function authenticate(ctx: RestContext, req: IncomingMessage): Principal {
  const header = req.headers.authorization
  const token =
    typeof header === "string" && header.startsWith("Bearer ")
      ? header.slice("Bearer ".length)
      : undefined
  const resolved = ctx.connections.resolve(token)
  if (resolved === undefined)
    fail(
      401,
      "UNAUTHORIZED",
      "토큰이 없거나 맞지 않습니다. 다시 로그인해 주십시오"
    )
  return resolved!.principal
}

const forbid = (): never =>
  fail(
    403,
    "FORBIDDEN",
    "이 계정에는 이 일을 할 권한이 없습니다. 권한이 있는 계정으로 다시 로그인해 주십시오"
  )

function requireRole(p: Principal, roles: readonly Principal["role"][]): void {
  if (!roles.includes(p.role)) forbid()
}

/** 층 입구 단말(읽기만 — 계약 1.8.0 · D-045)의 바꾸는 요청은 이 글로 403 */
const floorReadOnly = (): never =>
  fail(
    403,
    "FORBIDDEN",
    "층 입구 단말은 현황을 보기만 합니다. 예약 · 연장 · 취소 · 체크인은 회의실 문 앞 단말에서 해 주십시오"
  )

/**
 * 키오스크 단말의 할 수 있는 일(계약 1.7.0 · AD-49) — 층 입구 단말 · 맡지 않은 방은 forbid, 맡은 방인데 그 일이 꺼져 있으면 이 글로 403.
 * 판단은 core canKioskAct(REST · MQTT 같은 주체 — 할 수 있는 일은 지금 저장소의 단말 값)
 */
function requireKioskAbility(
  p: Principal,
  ability: KioskAbility,
  roomId: string
): void {
  if (p.role === "kiosk" && p.kind === "floor") floorReadOnly()
  if (p.role !== "kiosk" || p.roomId !== roomId) forbid()
  if (!canKioskAct(p, ability, roomId))
    fail(
      403,
      "FORBIDDEN",
      "이 단말에서는 이 일이 꺼져 있습니다. 관리자에게 이 일을 켠 단말 등록 코드를 받아 주십시오"
    )
}

/**
 * 키오스크의 취소 · 지금 끝내기(취소와 같은 범위 — 업계 대조 B7 · 계약 1.8.0): 그 단말이 만든 예약이 아니면 forbid ·
 * 층 입구 · 맡지 않은 방 · cancel 꺼짐은 requireKioskAbility 글. 마지막에 core canKioskEnd로 같은 판단을 다시 본다
 */
function kioskEnd(p: Principal, r: StoredReservation): void {
  if (p.role === "kiosk" && p.kind === "floor") floorReadOnly()
  if (!kioskMade(p, r.createdBy)) forbid()
  requireKioskAbility(p, "cancel", r.roomId)
  if (!canKioskEnd(p, r)) forbid()
}

// ── 경로 ──────────────────────────────────────────────────────────

type Route = {
  readonly method: string
  readonly pattern: RegExp
  readonly run: (
    ctx: RestContext,
    req: IncomingMessage,
    params: string[],
    url: URL
  ) => Promise<[number, unknown]>
  /** 시험 약속(계약 `x-test-only`) — 검토 모드에서만 열린다 */
  readonly testOnly: boolean
  /** 명령(바꾸는 요청 — Idempotency-Key를 받음) */
  readonly command: boolean
}

const routes: Route[] = []
const route = (
  method: string,
  pattern: RegExp,
  run: Route["run"],
  testOnly = false,
  isCommand = false
) => routes.push({ method, pattern, run, testOnly, command: isCommand })

/** 모든 경로 — [메서드, 경로 꼴]. 계약 대조 시험(판정 표 05 A-2)이 계약 연산과 하나씩 맞는지 견준다 */
export function allRoutes(): [string, RegExp][] {
  return routes.map((r) => [r.method, r.pattern])
}

/** 명령 경로 목록 — [메서드, 경로 꼴]. 같은 키 다시 보내기 시험(B-13)이 모두 덮는지 견준다 */
export function commandRoutes(): [string, RegExp][] {
  return routes.filter((r) => r.command).map((r) => [r.method, r.pattern])
}

/** 시험 약속 경로 목록 — [메서드, 경로 꼴]. 일반 실행 404 검사(B-7)가 모두 덮는지 견준다 */
export function testOnlyRoutes(): [string, RegExp][] {
  return routes.filter((r) => r.testOnly).map((r) => [r.method, r.pattern])
}

const demoLocked = (): never =>
  fail(
    403,
    "DEMO_LOCKED",
    "공개 데모에서는 데모 계정과 체험 단말을 바꿀 수 없습니다. 다른 동작은 그대로 쓰십시오"
  )

/**
 * 명령(바꾸는 요청) — 차례: 인증(401) → 데모 잠금(403 DEMO_LOCKED) → 본문 읽기(400 · 413) → 같은 요청 기록(Idempotency-Key) 안에서 처리 → 늦춤.
 * 처리의 거절(4xx)도 처음 결과로 기록한다(원문 `remembered`의 Reply). 처리하다 던진 서버 오류는 기록하지 않는다(키 없음 — 원문 `Unremembered`)
 */
type CommandRun = (
  ctx: RestContext,
  p: Principal,
  body: Record<string, unknown>,
  params: string[],
  url: URL
) => Promise<[number, unknown]>

const command = (
  method: string,
  pattern: RegExp,
  run: CommandRun,
  locked?: (ctx: RestContext, params: string[]) => boolean
) =>
  route(
    method,
    pattern,
    async (ctx, req, params, url) => {
      const p = authenticate(ctx, req)
      if (locked?.(ctx, params) === true) demoLocked()
      const body = await readBody(req)
      const header = req.headers[IDEMPOTENCY_HEADER]
      const key = typeof header === "string" ? header : undefined
      const reply = await remembered(
        ctx.world().store.idempotency,
        principalScope(p),
        key,
        [method, url.pathname + url.search, body],
        () => ctx.clock.now(),
        async (): Promise<Reply> => {
          try {
            const [status, out] = await run(ctx, p, body, params, url)
            return { status, body: out }
          } catch (e) {
            if (e instanceof HttpError)
              return { status: e.status, body: e.body() }
            throw e
          }
        }
      )
      await ctx.slow()
      return [reply.status, reply.body]
    },
    false,
    true
  )

// 데모 로그인 — 역할 단추(비밀번호 없음)
route("GET", /^\/api\/demo-accounts$/, async (ctx) => [
  200,
  { accounts: [...ctx.world().store.accounts.values()].map(accountView) },
])

route("POST", /^\/api\/login$/, async (ctx, req) => {
  const body = await readBody(req)
  const a = ctx.world().store.accounts.get(str(body.userId) ?? "")
  if (a === undefined)
    fail(
      404,
      "NOT_FOUND",
      "그 데모 계정이 없습니다. 데모 계정 목록에서 다시 골라 주십시오"
    )
  return [200, { ...issueUserToken(ctx, a!), account: accountView(a!) }]
})

// 전체 상태 — 세대와 기기별 상태 버전을 함께 · 캐시 금지
route("GET", /^\/api\/state$/, async (ctx, req) => {
  const p = authenticate(ctx, req)
  const w = ctx.world()
  const { store } = w
  const now = ctx.clock.now()
  const perm = store.permissionContext(p, now)
  const devices = [...store.devices.values()]
    .filter((d) => canViewDevice(p, d, perm))
    .map((d) => {
      const s = store.deviceStates.get(d.id)
      const fault = w.sim.faultState(d.id)
      return {
        ...d,
        state:
          s === undefined
            ? null
            : {
                values: s.values,
                stateVersion: s.stateVersion,
                reportSeq: s.reportSeq,
                appliedSeq: s.appliedSeq,
                lastReportAt: toSeoulIso(s.lastReportAt),
              },
        fault: fault === undefined ? null : fault,
      }
    })
  const rooms = [...store.rooms.values()]
    .filter((r) => canViewRoom(p, r.id))
    .map((r) => {
      const occ = store.occupancy.get(r.id)
      const view = occupancyView(occ, now)
      return {
        ...r,
        occupancy: {
          view,
          count: view === "unknown" ? null : (occ?.count ?? null),
          lastOkAt: occ === undefined ? null : toSeoulIso(occ.lastOkAt),
        },
      }
    })
  const reservations = [...store.reservations.values()]
    .filter((r) => canViewRoom(p, r.roomId))
    .map((r) => reservationView(ctx, p, r))
  return [
    200,
    {
      generation: store.generation,
      startedAt: toSeoulIso(store.startedAt),
      seedVersion: store.seedVersion,
      site: SITE_NAME,
      floor: FLOOR,
      zones: ZONES,
      devices,
      rooms,
      reservations,
    },
  ]
})

// ── 예약 ──

/** 그 방 토픽 `vso/reservation/{방}`에 예약 이벤트 — 명령 · 풀림 · 재실 체크인(automation.ts)이 함께 쓴다(S-60) */
export function publishReservationEvent(
  bus: Bus,
  generation: string,
  r: StoredReservation
): void {
  bus.publish(topics.reservation(r.roomId), {
    type: "reservation",
    generation,
    roomId: r.roomId,
    reservation: publicView(r),
  })
}

function publishReservation(ctx: RestContext, r: StoredReservation): void {
  publishReservationEvent(ctx.bus, ctx.world().store.generation, r)
}

const TIME_FORMAT =
  "시각에 시간대가 없거나 형식이 올바르지 않습니다. 예: 2026-12-17T10:00:00+09:00 형식으로 다시 보내 주십시오"
const TIME_ORDER =
  "종료 시각이 시작 시각보다 늦지 않습니다. 종료 시각을 시작 시각 뒤로 고쳐 다시 보내 주십시오"

const KIOSK_MINUTES =
  "키오스크 연장은 한 번에 30분입니다. 연장 시간을 30분으로 보내거나 비워 주십시오"
const EXTEND_MINUTES =
  "연장 분이 1-1440 사이 정수가 아닙니다. 1-1440 사이 정수로 다시 보내 주십시오"
const INSTANT_MINUTES =
  "즉시 예약은 30분 또는 60분입니다. 예약 시간을 30분이나 60분으로 보내 주십시오"
const TRIAL_KIND =
  "단말 유형이 문 앞 현황판 · 층 입구 안내 가운데 하나가 아닙니다. 둘 가운데 하나로 보내거나 비워 주십시오"
const BAD_ROLE =
  "역할이 관리자 · 운영자 · 일반 사용자 가운데 하나가 아닙니다. 셋 가운데 하나로 다시 보내 주십시오"
const BAD_ZONE =
  "모르는 구역 ID가 있습니다. 전체 상태의 구역 ID로 다시 보내 주십시오"
const BAD_SCENARIO =
  "모르는 장애 시나리오입니다. 장애 주입 목록의 시나리오 이름으로 다시 보내 주십시오"
const BAD_ABILITIES =
  "허용 기능은 즉시 예약 · 연장 · 취소 세 가지를 켜짐이나 꺼짐으로 정해야 합니다. 세 가지를 모두 정해 다시 보내 주십시오"

/** 예약 규칙 R1-R4(계약 1.5.0 · S-57) — 칸 오류 글(이유 + 다음에 할 일) */
const RULE_TEXT: Record<BookingRuleCode, string> = {
  BAD_STEP:
    "예약 시각은 15분 단위(00 · 15 · 30 · 45분)입니다. 15분 단위로 넣어 주십시오",
  BAD_PAST:
    "지난 시각은 예약할 수 없습니다. 지금 뒤의 시각으로 다시 보내 주십시오",
  BAD_RANGE:
    "오늘부터 7일 안만 예약할 수 있습니다. 7일 안의 날짜로 다시 보내 주십시오",
  BAD_LENGTH:
    "한 번에 4시간까지 예약합니다. 종료 시각을 앞당기거나 연장 분을 줄여 다시 보내 주십시오",
}
const STEP_MINUTES =
  "연장은 15분 단위입니다. 연장 시간을 15분 단위로 다시 보내 주십시오"

/** 사람 계정의 만들기 · 바꾸기 · 연장 — 걸리면 enum 순서의 첫째 코드로 400(409 겹침보다 먼저) */
function checkRules(
  ctx: RestContext,
  range: TimeRange,
  extra: { previous?: TimeRange; extendMinutes?: number } = {}
): void {
  const violations = checkBookingRules({
    range,
    now: ctx.clock.now(),
    ...extra,
  })
  const first = violations[0]
  if (first === undefined) return
  const errors = violations
    .filter((v) => v.code === first.code)
    .map((v) => ({
      field: v.field,
      message:
        v.code === "BAD_STEP" && v.field === "minutes"
          ? STEP_MINUTES
          : RULE_TEXT[v.code],
    }))
  fail(400, first.code, errors[0]!.message, errors)
}

const badOrder = (): never =>
  fail(400, "BAD_ORDER", TIME_ORDER, [{ field: "endAt", message: TIME_ORDER }])

function rangeFrom(body: Record<string, unknown>) {
  const startAt = str(body.startAt) ?? ""
  const endAt = str(body.endAt) ?? ""
  const v = readRange(startAt, endAt)
  if (!v.ok) {
    if (v.reason !== "format") return badOrder()
    const errors = (["startAt", "endAt"] as const)
      .filter(
        (f) => parseInstant(f === "startAt" ? startAt : endAt) === undefined
      )
      .map((field) => ({ field, message: TIME_FORMAT }))
    return fail(
      400,
      "BAD_TIME",
      "시각 형식이 올바르지 않습니다. 표시한 칸을 고쳐 다시 보내 주십시오",
      errors
    )
  }
  return v.range
}

const conflict = (): never =>
  fail(
    409,
    "CONFLICT",
    "같은 방의 다른 예약과 시간이 겹칩니다. 다른 시간이나 다른 방을 골라 주십시오"
  )

const reservationNotFound = (): never =>
  fail(
    404,
    "NOT_FOUND",
    "그 예약이 없습니다. 예약 목록을 새로 불러 다시 골라 주십시오"
  )

const cancelled = (): never =>
  fail(
    409,
    "CANCELLED",
    "이미 취소된 예약입니다. 예약 목록을 새로 불러 확인해 주십시오"
  )

const releasedProblem = (): never =>
  fail(
    409,
    "RELEASED",
    "체크인이 없어 풀린 예약입니다. 다시 쓰려면 새 예약을 만들어 주십시오"
  )

const notStarted = (): never =>
  fail(
    409,
    "NOT_STARTED",
    "아직 시작 전인 예약입니다. 시작 시각 뒤에 다시 해 주십시오"
  )

function retimeFailure(reason: string): never {
  if (reason === "notFound") return reservationNotFound()
  if (reason === "cancelled") return cancelled()
  if (reason === "released") return releasedProblem()
  if (reason === "order") return badOrder()
  return conflict()
}

route("GET", /^\/api\/reservations$/, async (ctx, req) => {
  const p = authenticate(ctx, req)
  const w = ctx.world()
  return [
    200,
    {
      generation: w.store.generation,
      reservations: [...w.store.reservations.values()]
        .filter((r) => canViewRoom(p, r.roomId))
        .map((r) => reservationView(ctx, p, r)),
    },
  ]
})

command("POST", /^\/api\/reservations$/, async (ctx, p, body) => {
  if (p.role === "kiosk") forbid()
  const range = rangeFrom(body)
  const w = ctx.world()
  const a = p.role === "kiosk" ? undefined : w.store.accounts.get(p.userId)
  const roomId = str(body.roomId) ?? ""
  if (!w.store.rooms.has(roomId)) roomNotFound()
  checkRules(ctx, range)
  const result = w.store.createReservation({
    roomId,
    range,
    title: str(body.title)?.slice(0, 40) ?? "회의",
    ...(a === undefined
      ? { organizerName: "" }
      : {
          organizerId: a.userId,
          organizerName: a.name,
          organizerContact: a.contact,
        }),
    createdBy: { kind: "user", id: p.role === "kiosk" ? "" : p.userId },
  })
  if (!result.ok)
    return result.reason === "conflict"
      ? conflict()
      : retimeFailure(result.reason)
  w.automation.schedule(result.reservation)
  publishReservation(ctx, result.reservation)
  return [201, { reservation: fullView(ctx, result.reservation) }]
})

/** 사람 계정이 이 예약을 바꿀 수 있는지 — 일반 사용자는 자기 예약만 · 운영자 · 관리자는 모두 [추가] */
function canEdit(p: Principal, r: StoredReservation): boolean {
  if (p.role === "admin" || p.role === "operator") return true
  if (p.role === "user") return r.organizerId === p.userId
  return false
}

function findReservation(ctx: RestContext, id: string): StoredReservation {
  const r = ctx.world().store.reservations.get(id)
  if (r === undefined) reservationNotFound()
  return r!
}

/** 취소 · 풀림 · 끝남이면 409 — 계약 `ReservationRejectionCode` 순서(CANCELLED → RELEASED → ENDED) */
function notEnded(ctx: RestContext, r: StoredReservation): void {
  if (r.cancelled) cancelled()
  if (r.released) releasedProblem()
  if (r.endAt <= ctx.clock.now())
    fail(
      409,
      "ENDED",
      "이미 끝난 예약은 바꿀 수 없습니다. 새 예약을 만들어 주십시오"
    )
}

command(
  "PATCH",
  /^\/api\/reservations\/([\w-]+)$/,
  async (ctx, p, body, [id]) => {
    const r = findReservation(ctx, id!)
    if (!canEdit(p, r)) forbid()
    notEnded(ctx, r)
    const range = rangeFrom(body)
    checkRules(ctx, range, { previous: r })
    const w = ctx.world()
    const result = w.store.retimeReservation(r.id, range, ctx.clock.now())
    if (!result.ok) return retimeFailure(result.reason)
    w.automation.schedule(result.reservation)
    publishReservation(ctx, result.reservation)
    return [200, { reservation: reservationView(ctx, p, result.reservation) }]
  }
)

command(
  "POST",
  /^\/api\/reservations\/([\w-]+)\/extend$/,
  async (ctx, p, body, [id]) => {
    const r = findReservation(ctx, id!)
    notEnded(ctx, r)
    const w = ctx.world()
    let minutes: number
    let extra = {}
    if (p.role === "kiosk") {
      // 키오스크: 맡은 방 · 할 수 있는 일 extend · 한 번에 30분 · 예약 하나에 2번까지(D-010 5번 · 계약 1.7.0)
      requireKioskAbility(p, "extend", r.roomId)
      minutes = KIOSK_EXTEND_MIN
      if (body.minutes !== undefined && body.minutes !== KIOSK_EXTEND_MIN)
        fail(400, "BAD_MINUTES", KIOSK_MINUTES, [
          {
            field: "minutes",
            message: KIOSK_MINUTES,
          },
        ])
      if (r.kioskExtensions >= KIOSK_EXTEND_MAX)
        fail(
          409,
          "EXTEND_LIMIT",
          "키오스크 연장은 예약 하나에 2번까지입니다. 더 쓰려면 새 예약을 만들어 주십시오"
        )
      extra = { kioskExtensions: r.kioskExtensions + 1 }
    } else {
      if (!canEdit(p, r)) forbid()
      const m = body.minutes
      // 1440 넘음은 예약 규칙(R1 — BAD_LENGTH가 enum에서 앞) 뒤에 본다
      if (typeof m !== "number" || !Number.isInteger(m) || m <= 0)
        fail(400, "BAD_MINUTES", EXTEND_MINUTES, [
          {
            field: "minutes",
            message: EXTEND_MINUTES,
          },
        ])
      minutes = m as number
    }
    const range = { startAt: r.startAt, endAt: r.endAt + minutes * MINUTE }
    // 사람 계정 연장 — 분은 15의 배수 · 연장 뒤 4시간까지(R2 · R4)
    if (p.role !== "kiosk") {
      checkRules(ctx, range, { previous: r, extendMinutes: minutes })
      if (minutes > 24 * 60)
        fail(400, "BAD_MINUTES", EXTEND_MINUTES, [
          { field: "minutes", message: EXTEND_MINUTES },
        ])
    }
    const result = w.store.retimeReservation(
      r.id,
      range,
      ctx.clock.now(),
      extra
    )
    if (!result.ok) return retimeFailure(result.reason)
    w.automation.schedule(result.reservation)
    publishReservation(ctx, result.reservation)
    return [200, { reservation: reservationView(ctx, p, result.reservation) }]
  }
)

command(
  "POST",
  /^\/api\/reservations\/([\w-]+)\/cancel$/,
  async (ctx, p, _body, [id]) => {
    const r = findReservation(ctx, id!)
    if (p.role === "kiosk") {
      // 그 키오스크에서 만든 예약만(D-010 5번) · 할 수 있는 일 cancel(계약 1.7.0) · 층 입구는 읽기만(1.8.0) — core canKioskEnd
      kioskEnd(p, r)
    } else if (!canEdit(p, r)) forbid()
    notEnded(ctx, r)
    const w = ctx.world()
    const result = w.store.cancelReservation(r.id)
    if (!result.ok) return retimeFailure(result.reason)
    publishReservation(ctx, result.reservation)
    return [200, { reservation: reservationView(ctx, p, result.reservation) }]
  }
)

/** 진행 중인지 — 취소 · 풀림 · 끝남 · 시작 전이면 409(계약 enum 순서 CANCELLED → RELEASED → ENDED → NOT_STARTED) */
function inProgress(ctx: RestContext, r: StoredReservation): void {
  notEnded(ctx, r)
  if (ctx.clock.now() < r.startAt) notStarted()
}

// 체크인(계약 1.5.0 · S-52) — 일반 사용자 자기 예약 · 운영자 · 관리자 모두 · 키오스크는 맡은 방의 예약 모두(판정 표 09 「사람이 정할 것」 16번).
// 수정 순번을 올리지 않는다. 풀릴 시각이 지났는데 풀림 작업이 아직 돌지 않았으면 지금 풀고 409 RELEASED(하나만 — S-55)
command(
  "POST",
  /^\/api\/reservations\/([\w-]+)\/check-in$/,
  async (ctx, p, _body, [id]) => {
    const r = findReservation(ctx, id!)
    if (p.role === "kiosk") {
      // 문 앞 단말 · 맡은 방의 예약이면 누가 만들었든(D-035 16 · 판정 표 11 KI-76 — core canKioskCheckIn) · 층 입구는 읽기만(1.8.0)
      if (p.kind === "floor") floorReadOnly()
      if (!canKioskCheckIn(p, r.roomId)) forbid()
    } else if (!canEdit(p, r)) forbid()
    inProgress(ctx, r)
    const w = ctx.world()
    if (isCheckedIn(r))
      return [200, { reservation: reservationView(ctx, p, r) }]
    if (w.automation.releaseIfDue(r)) releasedProblem()
    const next = w.store.checkInReservation(r.id, {
      at: ctx.clock.now(),
      by: p.role === "kiosk" ? "terminal" : "user",
    })
    publishReservation(ctx, next)
    return [200, { reservation: reservationView(ctx, p, next) }]
  }
)

// 지금 끝내기(계약 1.5.0 · S-56) — 종료 = 서버 지금(초까지 · R2 예외) · 수정 순번 올림 · 종료 작업이 그 자리에서 돎(④).
// 사람 계정은 바꾸기와 같은 범위(D-017) · 키오스크는 취소와 같은 범위(그 키오스크에서 만든 예약 · 할 수 있는 일 cancel — 계약 1.8.0 · 판정 표 11 KI-77)
command(
  "POST",
  /^\/api\/reservations\/([\w-]+)\/finish$/,
  async (ctx, p, _body, [id]) => {
    const r = findReservation(ctx, id!)
    if (p.role === "kiosk") kioskEnd(p, r)
    else if (!canEdit(p, r)) forbid()
    inProgress(ctx, r)
    const w = ctx.world()
    if (w.automation.releaseIfDue(r)) releasedProblem()
    const now = ctx.clock.now()
    const endAt = Math.max(toWholeSecond(now), r.startAt + 1000)
    const next = w.store.finishReservation(r.id, endAt)
    w.automation.run({
      reservationId: next.id,
      revision: next.revision,
      generation: w.store.generation,
      kind: "end",
    })
    const done = w.store.reservations.get(r.id) ?? next
    publishReservation(ctx, done)
    return [200, { reservation: reservationView(ctx, p, done) }]
  }
)

// 키오스크 즉시 예약 — 맡은 방 · 지금부터 30분 또는 60분
command("POST", /^\/api\/kiosk\/reservations$/, async (ctx, p, body) => {
  if (p.role !== "kiosk") forbid()
  const kiosk = p as Extract<Principal, { role: "kiosk" }>
  // 층 입구는 읽기만(계약 1.8.0) · 할 수 있는 일 instant(계약 1.7.0) — 403은 분(400)보다 먼저(계약 차례)
  if (kiosk.kind === "floor" || kiosk.roomId === null) return floorReadOnly()
  const roomId = kiosk.roomId
  requireKioskAbility(kiosk, "instant", roomId)
  const minutes = body.minutes
  if (typeof minutes !== "number" || !KIOSK_DURATIONS.has(minutes))
    fail(400, "BAD_MINUTES", INSTANT_MINUTES, [
      {
        field: "minutes",
        message: INSTANT_MINUTES,
      },
    ])
  const now = ctx.clock.now()
  const w = ctx.world()
  const result = w.store.createReservation({
    roomId,
    range: { startAt: now, endAt: now + (minutes as number) * MINUTE },
    title: str(body.title)?.slice(0, 40) ?? "현장 예약",
    organizerName: "현장 예약",
    createdBy: { kind: "terminal", id: kiosk.terminalId },
  })
  if (!result.ok)
    return result.reason === "conflict"
      ? conflict()
      : retimeFailure(result.reason)
  w.automation.schedule(result.reservation)
  publishReservation(ctx, result.reservation)
  return [201, { reservation: reservationView(ctx, p, result.reservation) }]
})

// ── 단말 ──

function issueRegistration(ctx: RestContext, t: Terminal) {
  const code = newRegistrationCode()
  const expiresAt = ctx.clock.now() + REGISTRATION_CODE_TTL_MS
  ctx
    .world()
    .store.codes.set(hashSecret(code), { terminalId: t.terminalId, expiresAt })
  return { registrationCode: code, codeExpiresAt: toSeoulIso(expiresAt) }
}

const noTerminal = (): never =>
  fail(
    401,
    "TERMINAL_NOT_REGISTERED",
    "이 단말의 등록이 없거나 해지되었습니다. 관리자에게 새 등록 코드를 받아 다시 등록해 주십시오"
  )

const roomNotFound = (): never =>
  fail(
    404,
    "NOT_FOUND",
    "그 회의실이 없습니다. 전체 상태를 새로 불러 다시 골라 주십시오"
  )

route("POST", /^\/api\/terminal\/register$/, async (ctx, req) => {
  const body = await readBody(req)
  const store = ctx.world().store
  const hash = hashSecret(str(body.code) ?? "")
  const entry = store.codes.get(hash)
  // 한 번 쓰면 사라진다 — 맞든 만료됐든 지운다
  store.codes.delete(hash)
  if (entry === undefined || entry.expiresAt <= ctx.clock.now())
    fail(
      401,
      "BAD_CODE",
      "등록 코드가 맞지 않거나 만료되었습니다. 관리자에게 새 등록 코드를 받아 주십시오"
    )
  const t = store.terminals.get(entry!.terminalId)
  if (t === undefined || t.revoked) return noTerminal()
  const refresh = newRefreshCredential()
  const refreshExpiresAt = ctx.clock.now() + REFRESH_TTL_MS
  store.refresh.set(hashSecret(refresh), {
    terminalId: t.terminalId,
    expiresAt: refreshExpiresAt,
  })
  return [
    200,
    {
      ...issueTerminalToken(ctx, t),
      refreshCredential: refresh,
      refreshExpiresAt: toSeoulIso(refreshExpiresAt),
      terminal: terminalView(t),
    },
  ]
})

route("POST", /^\/api\/terminal\/refresh$/, async (ctx, req) => {
  const body = await readBody(req)
  const store = ctx.world().store
  const entry = store.refresh.get(hashSecret(str(body.refreshCredential) ?? ""))
  if (entry === undefined || entry.expiresAt <= ctx.clock.now())
    return noTerminal()
  const t = store.terminals.get(entry.terminalId)
  if (t === undefined || t.revoked) return noTerminal()
  return [200, { ...issueTerminalToken(ctx, t), terminal: terminalView(t) }]
})

// 체험 단말 — 고른 꼴(문 앞 · 층 입구 — 계약 1.8.0)의 시드 체험 단말 15분 토큰만(갱신 자격 없음) · 꼴이 없으면 문 앞
route("POST", /^\/api\/terminal\/trial$/, async (ctx, req) => {
  const body = await readBody(req)
  const kind = body.kind === undefined ? "door" : body.kind
  if (!KIOSK_KINDS.includes(kind as KioskKind))
    fail(400, "BAD_REQUEST", TRIAL_KIND, [
      { field: "kind", message: TRIAL_KIND },
    ])
  const t = [...ctx.world().store.terminals.values()].find(
    (x) => x.trial && x.kind === kind && !x.revoked
  )
  if (t === undefined) return noTerminal()
  return [200, { ...issueTerminalToken(ctx, t), terminal: terminalView(t) }]
})

// ── 관리자: 권한 · 단말 · 처음 상태로 ──

route("GET", /^\/api\/admin\/accounts$/, async (ctx, req) => {
  requireRole(authenticate(ctx, req), ["admin"])
  return [
    200,
    { accounts: [...ctx.world().store.accounts.values()].map(accountView) },
  ]
})

command(
  "PATCH",
  /^\/api\/admin\/accounts\/([\w-]+)$/,
  async (ctx, p, body, [id]) => {
    requireRole(p, ["admin"])
    const a = ctx.world().store.accounts.get(id!)
    if (a === undefined)
      return fail(
        404,
        "NOT_FOUND",
        "그 계정이 없습니다. 계정 목록을 새로 불러 다시 골라 주십시오"
      )
    const role = body.role ?? a.role
    if (role !== "admin" && role !== "operator" && role !== "user")
      fail(400, "BAD_ROLE", BAD_ROLE, [
        {
          field: "role",
          message: BAD_ROLE,
        },
      ])
    const zoneIds = body.zoneIds ?? a.zoneIds
    const known = new Set<string>(ZONES.map((z) => z.id))
    if (
      !Array.isArray(zoneIds) ||
      !zoneIds.every((z) => typeof z === "string" && known.has(z))
    )
      fail(400, "BAD_ZONE", BAD_ZONE, [
        {
          field: "zoneIds",
          message: BAD_ZONE,
        },
      ])
    a.role = role as Account["role"]
    a.zoneIds = role === "operator" ? [...(zoneIds as string[])] : []
    a.rev += 1
    // 그 사용자의 열린 연결을 곧바로 끊는다 — 옛 권한으로 붙은 연결이 계속 쓰이지 않게(플랜 3장 3번)
    const key = principalKey({ role: "user", userId: a.userId })
    const dropped = ctx.connections.disconnectWhere(
      (s) => s.key === key,
      REASON.disconnectAdmin
    )
    return [200, { account: accountView(a), disconnected: dropped }]
  },
  (ctx, [id]) => isDemoAccount(ctx.demo, id!)
)

route("GET", /^\/api\/admin\/terminals$/, async (ctx, req) => {
  requireRole(authenticate(ctx, req), ["admin"])
  return [
    200,
    { terminals: [...ctx.world().store.terminals.values()].map(terminalView) },
  ]
})

/** 할 수 있는 일 칸(계약 `TerminalAbilities`) — 세 칸 모두 boolean · 다른 칸 없음. 틀리면 400 BAD_REQUEST + errors[] */
function abilitiesFrom(body: Record<string, unknown>): KioskAbilities {
  const v = body.abilities
  const ok =
    typeof v === "object" &&
    v !== null &&
    !Array.isArray(v) &&
    Object.keys(v).length === KIOSK_ABILITIES.length &&
    KIOSK_ABILITIES.every(
      (a) => typeof (v as Record<string, unknown>)[a] === "boolean"
    )
  if (!ok)
    fail(400, "BAD_REQUEST", BAD_ABILITIES, [
      { field: "abilities", message: BAD_ABILITIES },
    ])
  const a = v as Record<KioskAbility, boolean>
  return { instant: a.instant, extend: a.extend, cancel: a.cancel }
}

// 단말 만들기 — 차례 401 → 400 · 413(본문) → 403 → 404(방) → 400(할 수 있는 일 — 계약 1.7.0). 할 수 있는 일은 여기서만 정한다
command("POST", /^\/api\/admin\/terminals$/, async (ctx, p, body) => {
  requireRole(p, ["admin"])
  const store = ctx.world().store
  const roomId = str(body.roomId) ?? ""
  if (!store.rooms.has(roomId)) roomNotFound()
  const abilities = abilitiesFrom(body)
  const t = store.addTerminal(
    str(body.name)?.slice(0, 40) ?? "새 단말",
    roomId,
    abilities
  )
  return [201, { terminal: terminalView(t), ...issueRegistration(ctx, t) }]
})

function adminTerminal(ctx: RestContext, id: string): Terminal {
  const t = ctx.world().store.terminals.get(id)
  // 없는 단말은 404 — 401은 「토큰이 틀림」으로 읽혀 화면이 다시 로그인으로 가므로 쓰지 않는다(판정 표 05 A-7 · [추가])
  if (t === undefined)
    return fail(
      404,
      "NOT_FOUND",
      "그 단말이 없습니다. 단말 목록을 새로 불러 다시 골라 주십시오"
    )
  // 체험 단말의 폐기 · 다시 내주기는 데모 모드에서만 막는다(명령의 데모 잠금 — B-2 · 앞의 trial_fixed를 DEMO_LOCKED로 합침)
  return t
}

function dropTerminal(ctx: RestContext, t: Terminal): number {
  t.rev += 1
  ctx.world().store.dropTerminalSecrets(t.terminalId)
  const key = `terminal:${t.terminalId}`
  return ctx.connections.disconnectWhere(
    (s) => s.key === key,
    REASON.disconnectAdmin
  )
}

/** 데모 모드의 체험 단말 잠금 */
const trialLocked = (ctx: RestContext, [id]: string[]) =>
  isDemoTerminal(ctx.demo, ctx.world().store.terminals.get(id!))

command(
  "POST",
  /^\/api\/admin\/terminals\/([\w-]+)\/revoke$/,
  async (ctx, p, _body, [id]) => {
    requireRole(p, ["admin"])
    const t = adminTerminal(ctx, id!)
    t.revoked = true
    const dropped = dropTerminal(ctx, t)
    return [200, { terminal: terminalView(t), disconnected: dropped }]
  },
  trialLocked
)

command(
  "POST",
  /^\/api\/admin\/terminals\/([\w-]+)\/reissue$/,
  async (ctx, p, _body, [id]) => {
    requireRole(p, ["admin"])
    const t = adminTerminal(ctx, id!)
    t.revoked = false
    const dropped = dropTerminal(ctx, t)
    return [
      200,
      {
        terminal: terminalView(t),
        disconnected: dropped,
        ...issueRegistration(ctx, t),
      },
    ]
  },
  trialLocked
)

command("POST", /^\/api\/admin\/reset$/, async (ctx, p) => {
  requireRole(p, ["admin"])
  await ctx.reset()
  const store = ctx.world().store
  return [
    200,
    { generation: store.generation, startedAt: toSeoulIso(store.startedAt) },
  ]
})

// 서버 상태(계약 1.7.0 · 판정 표 10 「사람이 정할 것」 1번) — 관리자만. 열린 연결은 서버 연결 목록(connections.sessions) 그대로 ·
// 계정 · 단말은 지금 세대의 것 모두(연결이 없으면 0) · 연결은 받아들인 차례(Map 차례)
route("GET", /^\/api\/admin\/status$/, async (ctx, req) => {
  requireRole(authenticate(ctx, req), ["admin"])
  const { store } = ctx.world()
  const sessions = [...ctx.connections.sessions.values()]
  const openOf = (key: string) => {
    const open = sessions
      .filter((s) => s.key === key)
      .map((s) => ({
        connectionId: s.connectionId,
        connectedAt: toSeoulIso(s.connectedAt),
      }))
    return { connections: open.length, open }
  }
  return [
    200,
    {
      generation: store.generation,
      startedAt: toSeoulIso(store.startedAt),
      connections: sessions.length,
      accounts: [...store.accounts.values()].map((a) => ({
        userId: a.userId,
        ...openOf(principalKey({ role: "user", userId: a.userId })),
      })),
      terminals: [...store.terminals.values()].map((t) => ({
        terminalId: t.terminalId,
        ...openOf(`terminal:${t.terminalId}`),
      })),
    },
  ]
})

// ── 운영 기록(계약 1.11.0 · 업계 대조 B12 · I7 · 판정 표 03 S-67 - S-70) ──

// 오늘 회의실 사용 — 관리자 · 운영자(core canViewRoomUsage). 오늘(Asia/Seoul) · 세대 안([오늘 00:00과 뜬 때 가운데 늦은 쪽, 지금)) · 방 차례는 시드
route("GET", /^\/api\/usage\/today$/, async (ctx, req) => {
  const p = authenticate(ctx, req)
  if (!canViewRoomUsage(p)) forbid()
  const { store } = ctx.world()
  const now = ctx.clock.now()
  const w = dayWindow(now, store.startedAt)
  const all = [...store.reservations.values()]
  return [
    200,
    {
      generation: store.generation,
      startedAt: toSeoulIso(store.startedAt),
      date: w.date,
      since: toSeoulIso(w.since),
      until: toSeoulIso(w.until),
      rooms: [...store.rooms.values()].map((room) => ({
        roomId: room.id,
        name: room.name,
        ...roomUsage(
          all.filter((r) => r.roomId === room.id),
          store.presence.get(room.id) ?? [],
          w
        ),
      })),
    },
  ]
})

// 제어 기록 — 관리자만(core canViewControlLog) · 새것 먼저 · 결과는 지금 기준(시간 초과 포함 — core controlResultOf)
route("GET", /^\/api\/admin\/control-log$/, async (ctx, req) => {
  if (!canViewControlLog(authenticate(ctx, req))) forbid()
  const { store } = ctx.world()
  const now = ctx.clock.now()
  const reservationTitle = (id: string | undefined) =>
    id === undefined ? null : (store.reservations.get(id)?.title ?? null)
  const ruleName = (id: string | undefined) =>
    id === undefined ? null : (store.rules.get(id)?.name ?? null)
  return [
    200,
    {
      generation: store.generation,
      startedAt: toSeoulIso(store.startedAt),
      limit: store.controlLog.limit,
      entries: store.controlLog.view(now).map((e) => {
        const device = store.devices.get(e.line.deviceId)
        const c = e.line.cause
        return {
          id: e.line.id,
          at: toSeoulIso(e.line.at),
          actor: e.line.actor,
          cause:
            c === null
              ? null
              : {
                  kind: c.kind,
                  reservationId: c.reservationId ?? null,
                  reservationTitle: reservationTitle(c.reservationId),
                  ruleId: c.ruleId ?? null,
                  ruleName: ruleName(c.ruleId),
                },
          deviceId: e.line.deviceId,
          deviceKind: device?.kind ?? "light",
          roomId: device?.roomId ?? null,
          target: e.line.target,
          commandId: e.line.commandId,
          seq: e.seq,
          result: e.result,
          reason: e.reason,
          resultAt: toSeoulIso(e.at),
        }
      }),
    },
  ]
})

// ── 장애 주입 스위치(데모 화면) — 「시연용」 기기에만 ──

route("GET", /^\/api\/faults$/, async (ctx, req) => {
  const p = authenticate(ctx, req)
  if (p.role === "kiosk") forbid()
  const w = ctx.world()
  return [
    200,
    {
      scenarios: Object.entries(SCENARIOS).map(([name, s]) => ({
        name,
        label: s.label,
      })),
      active: [...w.store.devices.values()]
        .filter((d) => d.demo)
        .map((d) => ({
          deviceId: d.id,
          fault: w.sim.faultState(d.id) ?? null,
        })),
      log: w.store.faultLog.map((e) => ({ ...e, at: toSeoulIso(e.at) })),
    },
  ]
})

command("POST", /^\/api\/faults$/, async (ctx, p, body) => {
  if (p.role === "kiosk") forbid()
  const w = ctx.world()
  if (typeof body.random === "object" && body.random !== null) {
    const r = body.random as Record<string, unknown>
    const seeded = typeof r.seed === "number" && Number.isInteger(r.seed)
    const seed = seeded ? (r.seed as number) : ctx.randomSeed()
    const count =
      typeof r.count === "number" &&
      Number.isInteger(r.count) &&
      r.count > 0 &&
      r.count <= 50
        ? r.count
        : 8
    w.sim.injectRandom(seed, seeded, count)
    return [200, { seed, seeded, count }]
  }
  const deviceId = str(body.deviceId) ?? ""
  const device = w.store.devices.get(deviceId)
  if (device === undefined)
    fail(
      404,
      "NOT_FOUND",
      "그 기기가 없습니다. 장애 주입 목록의 시연용 기기에서 골라 주십시오"
    )
  const name = body.scenario
  if (!isScenarioName(name))
    fail(400, "BAD_SCENARIO", BAD_SCENARIO, [
      {
        field: "scenario",
        message: BAD_SCENARIO,
      },
    ])
  const ok = w.sim.inject(
    deviceId,
    SCENARIOS[name as keyof typeof SCENARIOS].steps,
    {
      kind: "scenario",
      name: name as string,
    }
  )
  if (!ok)
    fail(
      409,
      "NOT_DEMO",
      "장애는 시연용 기기에만 넣을 수 있습니다. 장애 주입 목록의 시연용 기기를 골라 주십시오"
    )
  return [200, { deviceId, scenario: name }]
})

command("DELETE", /^\/api\/faults$/, async (ctx, p, _body, _params, url) => {
  if (p.role === "kiosk") forbid()
  ctx.world().sim.clearFaults(url.searchParams.get("deviceId") ?? undefined)
  return [200, { cleared: true }]
})

// ── 이상 기록(계약 1.6.0 · S-61-S-65) — 사람 계정 · 키오스크는 403 · MQTT 토픽 없음(판정 표 07 「사람이 정할 것」 14번) ──

/** 계약 Anomaly — 안쪽 칸(만든 차례 · 마지막 보고 때)은 내지 않는다 */
function anomalyView(r: Anomaly) {
  return {
    id: r.id,
    deviceId: r.deviceId,
    roomId: r.roomId,
    metric: r.metric,
    side: r.side,
    limit: r.limit,
    startedAt: toSeoulIso(r.startedAt),
    worstValue: r.worstValue,
    repeats: r.repeats,
    backInRangeAt:
      r.backInRangeAt === null ? null : toSeoulIso(r.backInRangeAt),
    resolvedAt: r.resolvedAt === null ? null : toSeoulIso(r.resolvedAt),
    ack:
      r.ack === null
        ? null
        : {
            userId: r.ack.userId,
            name: r.ack.name,
            role: r.ack.role,
            at: toSeoulIso(r.ack.at),
          },
  }
}

const anomalyNotFound = (): never =>
  fail(
    404,
    "NOT_FOUND",
    "그 이상 기록이 없습니다. 이상 목록을 새로 불러 다시 골라 주십시오"
  )

// 볼 수 있는 기기의 줄만(core canViewDevice — S-65) · 차례는 열린 줄 먼저(anomalies.ts list)
route("GET", /^\/api\/anomalies$/, async (ctx, req) => {
  const p = authenticate(ctx, req)
  if (p.role === "kiosk") forbid()
  const w = ctx.world()
  const perm = w.store.permissionContext(p, ctx.clock.now())
  return [
    200,
    {
      generation: w.store.generation,
      anomalies: w.anomalies
        .list()
        .filter((r) => {
          const d = w.store.devices.get(r.deviceId)
          return d !== undefined && canViewDevice(p, d, perm)
        })
        .map(anomalyView),
    },
  ]
})

// 확인(S-63) — 차례 401 → 400 · 413 → 403(키오스크) → 404(없는 ID · 앞 세대 · 볼 수 없는 기기) → 403(core canAckAnomaly).
// 처음 확인만 남김 · 열린 줄은 열린 채 · 데모 잠금 대상 아님(판정 표 07 「사람이 정할 것」 18번) · 검토 모드 늦춤은 명령 길(command)에서
command(
  "POST",
  /^\/api\/anomalies\/([\w-]+)\/ack$/,
  async (ctx, p, _body, [id]) => {
    if (p.role === "kiosk") return forbid()
    const w = ctx.world()
    const row = w.anomalies.get(id!)
    const device =
      row === undefined ? undefined : w.store.devices.get(row.deviceId)
    if (
      row === undefined ||
      device === undefined ||
      !canViewDevice(p, device, w.store.permissionContext(p, ctx.clock.now()))
    )
      return anomalyNotFound()
    if (!canAckAnomaly(p, device)) forbid()
    const acked = w.anomalies.ack(row.id, {
      userId: p.userId,
      name: w.store.accounts.get(p.userId)?.name ?? "",
      role: p.role === "admin" ? "admin" : "operator",
      at: ctx.clock.now(),
    })!
    return [200, anomalyView(acked)]
  }
)

// ── 자동화 규칙(판정 표 18 · 계약 1.9.0) ──
// 보기 · 바꾸기 = 관리자 · 운영자(core canManageRules — AR-5 · AR-8). 데모 잠금 대상 아님(사람이 정할 것 6번) · MQTT 토픽 없음(AR-42)

/** 규칙의 보이는 꼴 — 「마지막 실행」은 서버 실행 기록에서만(AR-28) */
function ruleView(w: World, r: StoredRule) {
  const run = w.store.ruleRuns.get(r.id)
  return {
    id: r.id,
    name: r.name,
    condition: r.condition,
    power: rulePower(r.condition),
    roomIds: r.roomIds,
    kinds: r.kinds,
    enabled: r.enabled,
    revision: r.revision,
    lastRun:
      run === undefined
        ? null
        : {
            at: toSeoulIso(run.at),
            ruleRevision: run.ruleRevision,
            rooms: run.rooms,
          },
  }
}

const RULE_FIELD_MESSAGES: Record<
  RuleFieldError["reason"],
  Record<string, string>
> = {
  required: {
    name: "규칙 이름이 비었습니다. 1-40자로 넣어 주십시오",
    roomIds: "대상 방이 없습니다. 방을 하나 이상 골라 주십시오",
    kinds: "켜고 끌 기기 종류가 없습니다. 하나 이상 골라 주십시오",
  },
  tooLong: { name: "규칙 이름이 40자를 넘습니다. 줄여 주십시오" },
  badKind: {
    condition:
      "모르는 조건입니다. 영업 시작 시간이나 재실 0명 가운데 하나를 골라 주십시오",
  },
  badTime: {
    "condition.time":
      "시각 형식이 올바르지 않습니다. 00:00-23:59의 HH:MM으로 넣어 주십시오",
  },
  badMinutes: {
    "condition.minutes":
      "재실 0명 시간은 1분 이상이어야 합니다. 1-240분으로 넣어 주십시오",
  },
  unknownRoom: {
    roomIds: "없는 방이 있습니다. 방 목록을 새로 불러 다시 골라 주십시오",
  },
  badDeviceKind: {
    kinds:
      "고를 수 없는 기기 종류입니다. 조명 · 냉난방 · 콘센트 가운데 골라 주십시오",
  },
}

/** 규칙 입력 검사(core checkRuleInput — 화면과 같은 검사 · AR-4) — 틀리면 400 BAD_RULE + errors[] */
function ruleInput(w: World, body: Record<string, unknown>) {
  const v = checkRuleInput(body, new Set(w.store.rooms.keys()))
  if (v.ok) return v.input
  return fail(
    400,
    "BAD_RULE",
    "자동화 규칙 값이 올바르지 않습니다. 표시한 칸을 고쳐 다시 보내 주십시오",
    v.errors.map((e) => ({
      field: e.field,
      message: RULE_FIELD_MESSAGES[e.reason][e.field] ?? e.reason,
    }))
  )
}

const ruleNotFound = (): never =>
  fail(
    404,
    "NOT_FOUND",
    "그 규칙이 없습니다. 규칙 목록을 새로 불러 다시 골라 주십시오"
  )

const ruleChanged = (): never =>
  fail(
    409,
    "RULE_CHANGED",
    "다른 사람이 먼저 이 규칙을 고쳤습니다. 지금 규칙을 다시 받아 확인한 뒤 고쳐 주십시오"
  )

function requireRules(p: Principal): void {
  if (!canManageRules(p)) forbid()
}

function ruleOf(w: World, id: string): StoredRule {
  return w.store.rules.get(id) ?? ruleNotFound()
}

/** 실어 보낸 버전(revision) — 정수가 아니면 400 BAD_REQUEST · 서버 값과 다르면 409 RULE_CHANGED */
function checkRevision(r: StoredRule, revision: unknown): void {
  if (typeof revision !== "number" || !Number.isInteger(revision))
    fail(
      400,
      "BAD_REQUEST",
      "버전이 없습니다. 규칙을 다시 받아 그 버전을 실어 보내 주십시오",
      [
        {
          field: "revision",
          message:
            "버전이 없습니다. 규칙을 다시 받아 그 버전을 실어 보내 주십시오",
        },
      ]
    )
  if (revision !== r.revision) ruleChanged()
}

route("GET", /^\/api\/rules$/, async (ctx, req) => {
  const p = authenticate(ctx, req)
  requireRules(p)
  const w = ctx.world()
  return [
    200,
    {
      generation: w.store.generation,
      rules: [...w.store.rules.values()].map((r) => ruleView(w, r)),
    },
  ]
})

command("POST", /^\/api\/rules$/, async (ctx, p, body) => {
  requireRules(p)
  const w = ctx.world()
  const rule = w.store.createRule(ruleInput(w, body), ctx.clock.now())
  w.automation.scheduleRule(rule)
  return [201, ruleView(w, rule)]
})

command("PUT", /^\/api\/rules\/([\w-]+)$/, async (ctx, p, body, [id]) => {
  requireRules(p)
  const w = ctx.world()
  const old = ruleOf(w, id!)
  const input = ruleInput(w, body)
  checkRevision(old, body.revision)
  const rule = w.store.updateRule(old.id, input)
  w.automation.scheduleRule(rule)
  return [200, ruleView(w, rule)]
})

command(
  "PUT",
  /^\/api\/rules\/([\w-]+)\/enabled$/,
  async (ctx, p, body, [id]) => {
    requireRules(p)
    const w = ctx.world()
    const old = ruleOf(w, id!)
    if (typeof body.enabled !== "boolean")
      fail(
        400,
        "BAD_REQUEST",
        "켜짐 값이 올바르지 않습니다. 켜짐이나 꺼짐으로 보내 주십시오",
        [
          {
            field: "enabled",
            message:
              "켜짐 값이 켜짐 · 꺼짐이 아닙니다. 켜짐이나 꺼짐으로 보내 주십시오",
          },
        ]
      )
    checkRevision(old, body.revision)
    const rule = w.store.setRuleEnabled(
      old.id,
      body.enabled as boolean,
      ctx.clock.now()
    )
    if (rule !== old) w.automation.scheduleRule(rule)
    return [200, ruleView(w, rule)]
  }
)

// ── 승인형 제안(판정 표 19 · 계약 1.10.0) ──
// 보기 = 관리자 · 운영자 · 승인 · 거절 = 관리자만(core canViewSuggestions · canDecideSuggestion — SG-6 · SG-13).
// 승인은 적용과 한 덩어리(Store.applySuggestion) · 끝난 제안 409 SUGGESTION_FINISHED · 제안 뒤 규칙이 바뀜 409 RULE_CHANGED(SG-15 · SG-16) · MQTT 토픽 없음(SG-27)

/** 제안의 보이는 꼴 — 때는 한국 시간 · 낡음은 끝나지 않은 제안만 */
function suggestionView(w: World, s: Suggestion) {
  const rule = w.store.rules.get(s.ruleId)
  return {
    id: s.id,
    title: s.title,
    periodDays: s.periodDays,
    evidence: s.evidence,
    ruleId: s.ruleId,
    ruleRevision: s.ruleRevision,
    change: s.change,
    status: s.status,
    stale:
      !suggestionFinished(s) &&
      (rule === undefined || suggestionStale(s, rule)),
    history: s.history.map((e) => ({
      kind: e.kind,
      at: toSeoulIso(e.at),
      by: e.by,
    })),
  }
}

const suggestionNotFound = (): never =>
  fail(
    404,
    "NOT_FOUND",
    "그 제안이 없습니다. 제안 목록을 새로 불러 다시 골라 주십시오"
  )

/** 승인 · 거절할 수 있는 제안 — 차례 403 → 404 → 409 SUGGESTION_FINISHED */
function openSuggestion(w: World, p: Principal, id: string): Suggestion {
  if (!canDecideSuggestion(p)) forbid()
  const s = w.store.suggestions.get(id) ?? suggestionNotFound()
  if (suggestionFinished(s))
    fail(
      409,
      "SUGGESTION_FINISHED",
      "이미 적용하거나 거절한 제안입니다. 제안 목록을 새로 불러 확인해 주십시오"
    )
  return s
}

/** 이력의 「누가」 — 관리자 계정 이름(시드) */
function deciderOf(w: World, p: Principal) {
  const userId = "userId" in p ? p.userId : ""
  return { userId, name: w.store.accounts.get(userId)?.name ?? userId }
}

route("GET", /^\/api\/suggestions$/, async (ctx, req) => {
  const p = authenticate(ctx, req)
  if (!canViewSuggestions(p)) forbid()
  const w = ctx.world()
  return [
    200,
    {
      generation: w.store.generation,
      suggestions: [...w.store.suggestions.values()].map((s) =>
        suggestionView(w, s)
      ),
    },
  ]
})

command(
  "POST",
  /^\/api\/suggestions\/([\w-]+)\/approve$/,
  async (ctx, p, _body, [id]) => {
    const w = ctx.world()
    const s = openSuggestion(w, p, id!)
    const old = w.store.rules.get(s.ruleId)
    if (old === undefined || suggestionStale(s, old))
      return fail(
        409,
        "RULE_CHANGED",
        "규칙이 이 제안 뒤에 바뀌었습니다. 지금 규칙을 확인하고 이 제안은 거절해 주십시오"
      )
    const v = applySuggestion(old, s.change, new Set(w.store.rooms.keys()))
    // 수정 순번이 같으면 제안을 만든 때의 규칙 그대로라 꼴 검사를 지난다 — 못 지나면 시드 잘못(500 INTERNAL)
    if (!v.ok) throw new Error(`제안을 규칙에 얹지 못함: ${s.id}`)
    const { suggestion, rule } = w.store.applySuggestion(
      s.id,
      v.input,
      deciderOf(w, p),
      ctx.clock.now(),
      ctx.suggestionFault
    )
    w.automation.scheduleRule(rule)
    const power = rulePower(rule.condition)
    const overlaps = rule.roomIds.filter((roomId) =>
      [...w.store.rules.values()].some(
        (r) =>
          r.id !== rule.id &&
          r.enabled &&
          rulePower(r.condition) === power &&
          r.roomIds.includes(roomId)
      )
    )
    return [
      200,
      {
        suggestion: suggestionView(w, suggestion),
        rule: ruleView(w, rule),
        overlaps,
      },
    ]
  }
)

command(
  "POST",
  /^\/api\/suggestions\/([\w-]+)\/reject$/,
  async (ctx, p, _body, [id]) => {
    const w = ctx.world()
    const s = openSuggestion(w, p, id!)
    const next = w.store.rejectSuggestion(
      s.id,
      deciderOf(w, p),
      ctx.clock.now()
    )
    return [200, suggestionView(w, next)]
  }
)

// ── 시험 약속(계약 x-test-only — 검토 모드에서만 · 일반 실행 404) ──
// backend 계약 `/review/reset` · `/review/clock`(testReset · testGetClock · testSetClock) — 인증 없음(security: [])
// 이 절의 오류 글은 공개 배포에 닿지 않아 칸 이름을 그대로 쓴다(D-065 — 공개 경로 오류 글은 화면 말 · test/public-text.test.ts가 이 절 앞까지만 봄)

const SHIFT_MS =
  "shiftMs가 정수(밀리초)가 아닙니다. 밀리초 정수로 다시 보내 주십시오"

/** 계약에 없는 주소(시험 약속은 일반 실행에서 이것) — 자원이 없는 404(NOT_FOUND)와 코드로 가른다(판정 표 05 A-17 · [추가]) */
const NO_ROUTE = new HttpError(
  404,
  "ROUTE_NOT_FOUND",
  "없는 주소입니다. 주소와 메서드를 확인해 주십시오"
)
const noRoute = (): never => {
  throw NO_ROUTE
}

function reviewClock(ctx: RestContext): ReviewClock {
  if (ctx.review === undefined) noRoute()
  return ctx.review!
}

/** 처음 상태로(시계도 실제 시각으로) — 204 */
route(
  "POST",
  /^\/api\/review\/reset$/,
  async (ctx) => {
    reviewClock(ctx).set(undefined)
    await ctx.reset()
    return [204, null]
  },
  true
)

/** 시계 읽기 — 지금 시계와 실제 시각에서 옮긴 ms(고정이면 고정 시각 기준) */
route(
  "GET",
  /^\/api\/review\/clock$/,
  async (ctx) => {
    const clock = reviewClock(ctx)
    return [200, { now: toSeoulIso(clock.now()), shiftMs: clock.shiftMs() }]
  },
  true
)

/** 명령 추적 읽기 — 서버 단조 시계의 지금과 명령마다 서버 쪽 세 때(판정 표 08 W2-41-W2-43) */
route(
  "GET",
  /^\/api\/review\/trace$/,
  async (ctx) => {
    reviewClock(ctx)
    const trace = ctx.trace!
    return [200, { now: trace.now(), events: trace.read() }]
  },
  true
)

/** 시계 — 고정하거나(at: 시간대가 적힌 ISO 8601) 실제 시각에서 옮긴다(shiftMs). 둘 다 없거나 null이면 실제 시각 */
route(
  "POST",
  /^\/api\/review\/clock$/,
  async (ctx, req) => {
    const clock = reviewClock(ctx)
    const body = await readBody(req)
    const at = body.at ?? null
    const shift = body.shiftMs ?? null
    if (at !== null && shift !== null)
      fail(
        400,
        "BAD_REQUEST",
        "at과 shiftMs를 함께 보냈습니다. 둘 가운데 하나만 보내 주십시오"
      )
    if (at !== null) {
      const fixed = typeof at === "string" ? parseInstant(at) : undefined
      if (fixed === undefined)
        fail(400, "BAD_TIME", TIME_FORMAT, [
          { field: "at", message: TIME_FORMAT },
        ])
      clock.set({ fixed: fixed! })
    } else if (shift !== null) {
      if (typeof shift !== "number" || !Number.isSafeInteger(shift))
        fail(400, "BAD_REQUEST", SHIFT_MS, [
          {
            field: "shiftMs",
            message: SHIFT_MS,
          },
        ])
      clock.set({ shiftMs: shift as number })
    } else clock.set(undefined)
    return [200, { now: toSeoulIso(clock.now()) }]
  },
  true
)

/** 시험 약속 「기기 값 넣기」 — 검토 모드에서만. 환경 센서 · 콘센트 값을 기준 밖으로 넣어 「기준 넘음」을 본다(판정 표 07 W1-23 · D-026) */
route(
  "POST",
  /^\/api\/review\/devices\/([\w-]+)\/values$/,
  async (ctx, req, [deviceId]) => {
    reviewClock(ctx)
    const body = await readBody(req)
    const patch = body.values
    const VALUES =
      "values는 그 기기 값의 숫자 칸만 담은 객체입니다. 칸 이름과 숫자를 고쳐 다시 보내 주십시오(예: pm25 82)"
    if (
      typeof patch !== "object" ||
      patch === null ||
      Array.isArray(patch) ||
      Object.values(patch).some(
        (v) => typeof v !== "number" || !Number.isFinite(v)
      )
    )
      fail(400, "BAD_REQUEST", VALUES, [{ field: "values", message: VALUES }])
    const w = ctx.world()
    if (!w.store.devices.has(deviceId ?? ""))
      fail(
        404,
        "NOT_FOUND",
        "그 기기가 없습니다. 전체 상태의 기기 ID로 다시 보내 주십시오"
      )
    const values = w.sim.setValues(deviceId!, patch as Record<string, number>)
    if (values === undefined)
      fail(400, "BAD_REQUEST", VALUES, [{ field: "values", message: VALUES }])
    return [200, { deviceId, values }]
  },
  true
)

/** 시험 약속 「방 인원 넣기」 — 검토 모드에서만. 재실 센서가 곧바로 보고한다 · null이면 시드 규칙으로(판정 표 07 W1-21 · D-026) */
route(
  "POST",
  /^\/api\/review\/rooms\/([\w-]+)\/people$/,
  async (ctx, req, [roomId]) => {
    reviewClock(ctx)
    const body = await readBody(req)
    const count = body.count ?? null
    const COUNT =
      "count는 0 이상의 정수 또는 null입니다. 값을 고쳐 다시 보내 주십시오"
    if (
      count !== null &&
      (typeof count !== "number" || !Number.isSafeInteger(count) || count < 0)
    )
      fail(400, "BAD_REQUEST", COUNT, [{ field: "count", message: COUNT }])
    if (!ctx.world().store.rooms.has(roomId ?? ""))
      fail(
        404,
        "NOT_FOUND",
        "그 방이 없습니다. 전체 상태의 방 ID로 다시 보내 주십시오"
      )
    ctx.setPeople(roomId!, count === null ? undefined : (count as number))
    return [200, { roomId, count }]
  },
  true
)

export async function handleRest(
  req: IncomingMessage,
  res: ServerResponse,
  ctx: RestContext
): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost")
  const cors = corsHeaders(ctx.allowedOrigins, req.headers.origin)
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      ...cors,
      "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
      "access-control-allow-headers":
        "authorization, content-type, idempotency-key",
      "access-control-max-age": "600",
    })
    res.end()
    return
  }
  for (const r of routes) {
    if (r.method !== req.method) continue
    // 시험 약속은 검토 모드에서만 — 일반 실행에서는 없는 주소(아래 404)
    if (r.testOnly && ctx.review === undefined) continue
    const m = r.pattern.exec(url.pathname)
    if (m === null) continue
    try {
      const [status, body] = await r.run(ctx, req, m.slice(1), url)
      send(res, status, body, cors)
    } catch (e) {
      if (e instanceof HttpError) send(res, e.status, e.body(), cors)
      else throw e
    }
    return
  }
  send(res, 404, NO_ROUTE.body(), cors)
}
