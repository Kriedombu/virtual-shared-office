// REST 클라이언트 — 계약(contract/openapi.yaml)의 연산 그대로(타입은 schema.d.ts에서 · 판정 표 05 A-4)
// React 없음 · Node 내장 모듈 없음(웹 앱 셋과 모바일이 함께 쓴다 — D-004). fetch · 기본 주소 · 토큰은 부르는 쪽이 넘긴다
// - 인증은 `Authorization: Bearer` 머리글로만 — 주소 쿼리 · 오류 글에 토큰을 싣지 않는다(A-8 · D-010 5번)
// - 모든 요청 `cache: "no-store"`(전체 상태를 캐시하지 않는다 — 플랜 3장 3번 · A-6)
// - 바꾸는 요청(명령)은 `Idempotency-Key`를 붙인다 — 한 시도에 키 하나 · 「다시 시도」는 같은 키 · 새 시도는 새 키(A-18 · commandAttempt)
// - 실패는 ApiError 하나에 꼴(kind)로 가른다: auth(401) · forbidden(403) · problem(그 밖의 problem+json — code) · network · timeout · unexpected(A-7)
//   부르는 쪽(앱 · 로컬 시뮬레이션 넘어가기)은 kind로 가른다 — 인증 오류를 네트워크 장애로 섞지 않는다(플랜 3장 4번 412행)
// 출처: web `lib/api/client.ts`(명령마다 key 인자 · interpret 한 곳에서 응답 해석 · problem+json이 아닌 응답은 예상 밖 · newIdempotencyKey)
import type { OkBody, Problem } from "./types.ts"
import type {
  AccountPatch,
  ExtendInput,
  FaultInput,
  KioskReservationInput,
  ReservationInput,
  ReservationTimes,
  RuleEnabledInput,
  RuleInput,
  RuleUpdate,
  TerminalInput,
  TerminalKind,
  TrialTerminalInput,
} from "./types.ts"

/** 주입하는 fetch의 꼴 — 브라우저 · React Native · Node 26의 전역 fetch가 모두 맞는다 */
export type FetchLike = (
  url: string,
  init: {
    method: string
    headers: Record<string, string>
    body?: string
    cache: "no-store"
    signal?: AbortSignalLike
  }
) => Promise<ResponseLike>

export type ResponseLike = {
  readonly status: number
  readonly headers: { get(name: string): string | null }
  text(): Promise<string>
}

/** 중단 신호(브라우저 · React Native AbortSignal의 쓰는 부분) */
export type AbortSignalLike = {
  readonly aborted: boolean
  readonly reason?: unknown
  addEventListener(type: "abort", fn: () => void): void
  removeEventListener(type: "abort", fn: () => void): void
}

type AbortControllerLike = { readonly signal: AbortSignalLike; abort(): void }

/** 전역에서 쓰는 것(DOM 형 없이) — fetch · AbortController · 타이머 · crypto */
const g = globalThis as unknown as {
  fetch?: FetchLike
  AbortController?: new () => AbortControllerLike
  setTimeout(fn: () => void, ms: number): unknown
  clearTimeout(id: unknown): void
  crypto?: { randomUUID?: () => string }
}

export type ApiClientOptions = {
  /** 서버 주소(예: `https://example.test`) — 요청은 `{baseUrl}/api{경로}`(계약 servers `/api`) */
  readonly baseUrl: string
  /** 기본은 전역 fetch */
  readonly fetch?: FetchLike
  /** 지금 토큰(사람 계정 · 단말) — 없으면 인증 머리글 없이 */
  readonly token?: () => string | undefined
  /** 조회 키의 주체 범위(예: 「user:demo-admin」) — 주체가 바뀌면 캐시가 섞이지 않게. 기본 「anon」 */
  readonly scope?: () => string
  /** 응답을 기다리는 한도(ms) — 넘으면 timeout. 기본 10초 [추가] */
  readonly timeoutMs?: number
}

export const DEFAULT_TIMEOUT_MS = 10_000

/** 실패의 꼴 — kind로 가른다(A-7) */
export type ApiFailure =
  | {
      readonly kind: "auth"
      readonly status: 401
      readonly problem: Problem | undefined
    }
  | {
      readonly kind: "forbidden"
      readonly status: 403
      readonly problem: Problem | undefined
    }
  | {
      readonly kind: "problem"
      readonly status: number
      readonly problem: Problem
    }
  | { readonly kind: "network" }
  | { readonly kind: "timeout" }
  | { readonly kind: "unexpected"; readonly status: number }

export class ApiError extends Error {
  readonly failure: ApiFailure

  constructor(failure: ApiFailure) {
    // 글에는 꼴 · 상태 · 코드만(토큰 · 본문을 싣지 않는다 — A-8)
    super(
      `api ${failure.kind}` +
        ("status" in failure ? ` ${failure.status}` : "") +
        ("problem" in failure && failure.problem !== undefined
          ? ` ${failure.problem.code}`
          : "")
    )
    this.name = "ApiError"
    this.failure = failure
  }

  /** 계약 problem의 code(있으면) */
  get code(): string | undefined {
    return "problem" in this.failure ? this.failure.problem?.code : undefined
  }
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError

/** 새 시도의 키 — crypto.randomUUID가 없는 곳(React Native 등)은 시각 + 난수 */
export function newIdempotencyKey(): string {
  return (
    g.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  )
}

/**
 * 명령 한 시도 — submit은 새 키, retry는 마지막 시도의 입력 · 키 그대로(같은 키면 서버에서 한 번 — A-18).
 * 출처: web 흐름 검사 「끊김 → 다시 시도」(`list-cart.mjs:161-193` — 두 요청의 키가 같고 수량은 한 번만)
 */
export function commandAttempt<I, R>(
  run: (input: I, key: string) => Promise<R>,
  newKey: () => string = newIdempotencyKey
) {
  let last: { readonly input: I; readonly key: string } | undefined
  return {
    submit(input: I): Promise<R> {
      last = { input, key: newKey() }
      return run(last.input, last.key)
    },
    retry(): Promise<R> {
      if (last === undefined)
        return Promise.reject(new Error("다시 시도할 앞 시도가 없습니다"))
      return run(last.input, last.key)
    },
    /** 마지막 시도의 키(없으면 undefined) */
    lastKey: (): string | undefined => last?.key,
  }
}

const isJson = (media: string) => /^application\/([\w.+-]+\+)?json$/.test(media)

/** 받은 응답 하나를 결과로 — 응답 해석은 이 함수 한 곳(원문 interpret) */
export function interpret<T>(
  status: number,
  contentType: string | null,
  text: string
): T {
  const media = (contentType ?? "").split(";")[0]!.trim().toLowerCase()
  let json: unknown = undefined
  try {
    json = text ? JSON.parse(text) : undefined
  } catch {
    json = undefined
  }
  if (status >= 200 && status < 300) {
    if (!text) return null as T
    if (json !== undefined && isJson(media)) return json as T
    throw new ApiError({ kind: "unexpected", status })
  }
  const problem =
    media === "application/problem+json" &&
    typeof json === "object" &&
    json !== null &&
    typeof (json as { code?: unknown }).code === "string"
      ? (json as Problem)
      : undefined
  if (status === 401) throw new ApiError({ kind: "auth", status, problem })
  if (status === 403) throw new ApiError({ kind: "forbidden", status, problem })
  if (problem !== undefined)
    throw new ApiError({ kind: "problem", status, problem })
  throw new ApiError({ kind: "unexpected", status })
}

export type RequestOptions = {
  /** 부르는 쪽의 중단(TanStack Query의 signal 등) — 중단되면 그 사유를 그대로 던진다 */
  readonly signal?: AbortSignalLike
}

const seg = (v: string) => encodeURIComponent(v)

export function createApiClient(options: ApiClientOptions) {
  const base = options.baseUrl.replace(/\/+$/, "")
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const scope = options.scope ?? (() => "anon")

  async function request<T>(
    method: string,
    path: string,
    init: { body?: unknown; key?: string } & RequestOptions = {}
  ): Promise<T> {
    const doFetch = options.fetch ?? g.fetch
    if (doFetch === undefined) throw new ApiError({ kind: "network" })
    const headers: Record<string, string> = {}
    const token = options.token?.()
    if (token !== undefined && token !== "")
      headers.authorization = `Bearer ${token}`
    if (init.body !== undefined) headers["content-type"] = "application/json"
    if (init.key !== undefined) headers["idempotency-key"] = init.key

    const controller = g.AbortController ? new g.AbortController() : undefined
    let timedOut = false
    // 한도 · 부르는 쪽의 중단은 fetch를 기다리지 않고 곧바로 끝낸다(중단 신호를 받지 않는 fetch도)
    let stop: (e: unknown) => void = () => {}
    const stopped = new Promise<never>((_, reject) => (stop = reject))
    const timer = g.setTimeout(() => {
      timedOut = true
      controller?.abort()
      stop(new Error("timeout"))
    }, timeoutMs)
    const onAbort = () => {
      controller?.abort()
      stop(init.signal?.reason ?? new Error("aborted"))
    }
    init.signal?.addEventListener("abort", onAbort)
    if (init.signal?.aborted) onAbort()
    try {
      const read = async () => {
        const r = await doFetch(`${base}/api${path}`, {
          method,
          headers,
          cache: "no-store",
          ...(init.body === undefined
            ? {}
            : { body: JSON.stringify(init.body) }),
          ...(controller === undefined ? {} : { signal: controller.signal }),
        })
        // 본문 읽기가 끊겨도 연결 끊김(network)
        return { r, text: await r.text() }
      }
      const { r, text } = await Promise.race([read(), stopped])
      return interpret<T>(r.status, r.headers.get("content-type"), text)
    } catch (e) {
      if (e instanceof ApiError) throw e
      if (timedOut) throw new ApiError({ kind: "timeout" })
      if (init.signal?.aborted) throw init.signal.reason ?? e
      throw new ApiError({ kind: "network" })
    } finally {
      g.clearTimeout(timer)
      init.signal?.removeEventListener("abort", onAbort)
    }
  }

  const get = <T>(path: string, o?: RequestOptions) =>
    request<T>("GET", path, o)
  const send = <T>(method: string, path: string, key: string, body?: unknown) =>
    request<T>(method, path, { key, ...(body === undefined ? {} : { body }) })

  return {
    scope,
    // ── 조회 ──
    /** GET /demo-accounts — 데모 계정(인증 없음) */
    listDemoAccounts: (o?: RequestOptions) =>
      get<OkBody<"listDemoAccounts">>("/demo-accounts", o),
    /** GET /state — 전체 상태(캐시 없음 · A-6) */
    getState: (o?: RequestOptions) => get<OkBody<"getState">>("/state", o),
    /** GET /reservations */
    listReservations: (o?: RequestOptions) =>
      get<OkBody<"listReservations">>("/reservations", o),
    /** GET /admin/accounts */
    adminListAccounts: (o?: RequestOptions) =>
      get<OkBody<"adminListAccounts">>("/admin/accounts", o),
    /** GET /admin/terminals */
    adminListTerminals: (o?: RequestOptions) =>
      get<OkBody<"adminListTerminals">>("/admin/terminals", o),
    /** GET /admin/status — 서버 상태(세대 · 뜬 시각 · 계정마다 · 단말마다 열린 연결 — 계약 1.7.0 · 관리자만) */
    adminGetStatus: (o?: RequestOptions) =>
      get<OkBody<"adminGetStatus">>("/admin/status", o),
    /** GET /faults */
    listFaults: (o?: RequestOptions) => get<OkBody<"listFaults">>("/faults", o),
    /** GET /anomalies — 볼 수 있는 기기의 이상 기록(계약 1.6.0 · 다시 받는 간격은 앱 몫) */
    listAnomalies: (o?: RequestOptions) =>
      get<OkBody<"listAnomalies">>("/anomalies", o),
    /** GET /rules — 자동화 규칙(계약 1.9.0 · 관리자 · 운영자 · 다시 받는 간격은 앱 몫) */
    listRules: (o?: RequestOptions) => get<OkBody<"listRules">>("/rules", o),
    /** GET /suggestions — 승인형 제안(계약 1.10.0 · 관리자 · 운영자 · 실시간 토픽 없음 — 다시 받는 간격은 앱 몫) */
    listSuggestions: (o?: RequestOptions) =>
      get<OkBody<"listSuggestions">>("/suggestions", o),
    /** GET /usage/today — 오늘 회의실 사용(계약 1.11.0 · 관리자 · 운영자 · 다시 받는 간격은 앱 몫) */
    getTodayUsage: (o?: RequestOptions) =>
      get<OkBody<"getTodayUsage">>("/usage/today", o),
    /** GET /admin/control-log — 제어 기록 최근 100건(계약 1.11.0 · 관리자만 · 다시 받는 간격은 앱 몫) */
    adminListControlLog: (o?: RequestOptions) =>
      get<OkBody<"adminListControlLog">>("/admin/control-log", o),

    // ── 로그인 · 단말 자격(명령이 아님 — 키 없음 · D-021) ──
    /** POST /login — 데모 로그인 */
    login: (userId: string) =>
      request<OkBody<"login">>("POST", "/login", { body: { userId } }),
    /** POST /terminal/register — 일회용 등록 코드 → 단말 토큰 + 갱신 자격 */
    registerTerminal: (code: string) =>
      request<OkBody<"registerTerminal">>("POST", "/terminal/register", {
        body: { code },
      }),
    /** POST /terminal/refresh */
    refreshTerminal: (refreshCredential: string) =>
      request<OkBody<"refreshTerminal">>("POST", "/terminal/refresh", {
        body: { refreshCredential },
      }),
    /** POST /terminal/trial — 체험 단말(꼴: 문 앞 `door` · 층 입구 `floor` — 계약 1.8.0 · 고르지 않으면 서버가 문 앞) */
    startTrialTerminal: (kind?: TerminalKind) =>
      request<OkBody<"startTrialTerminal">>(
        "POST",
        "/terminal/trial",
        kind === undefined
          ? {}
          : { body: { kind } satisfies TrialTerminalInput }
      ),

    // ── 명령(Idempotency-Key — 한 시도에 키 하나) ──
    /** POST /reservations */
    createReservation: (input: ReservationInput, key: string) =>
      send<OkBody<"createReservation", 201>>(
        "POST",
        "/reservations",
        key,
        input
      ),
    /** PATCH /reservations/{id} */
    retimeReservation: (id: string, times: ReservationTimes, key: string) =>
      send<OkBody<"retimeReservation">>(
        "PATCH",
        `/reservations/${seg(id)}`,
        key,
        times
      ),
    /** POST /reservations/{id}/extend — 키오스크는 input 없이(30분) */
    extendReservation: (id: string, input: ExtendInput, key: string) =>
      send<OkBody<"extendReservation">>(
        "POST",
        `/reservations/${seg(id)}/extend`,
        key,
        input
      ),
    /** POST /reservations/{id}/cancel */
    cancelReservation: (id: string, key: string) =>
      send<OkBody<"cancelReservation">>(
        "POST",
        `/reservations/${seg(id)}/cancel`,
        key
      ),
    /** POST /reservations/{id}/check-in — 체크인(계약 1.5.0 · 수정 순번은 그대로) */
    checkInReservation: (id: string, key: string) =>
      send<OkBody<"checkInReservation">>(
        "POST",
        `/reservations/${seg(id)}/check-in`,
        key
      ),
    /** POST /reservations/{id}/finish — 지금 끝내기(계약 1.5.0 · 종료 = 서버 지금) */
    finishReservation: (id: string, key: string) =>
      send<OkBody<"finishReservation">>(
        "POST",
        `/reservations/${seg(id)}/finish`,
        key
      ),
    /** POST /kiosk/reservations — 키오스크 즉시 예약 */
    createKioskReservation: (input: KioskReservationInput, key: string) =>
      send<OkBody<"createKioskReservation", 201>>(
        "POST",
        "/kiosk/reservations",
        key,
        input
      ),
    /** PATCH /admin/accounts/{userId} */
    adminUpdateAccount: (userId: string, patch: AccountPatch, key: string) =>
      send<OkBody<"adminUpdateAccount">>(
        "PATCH",
        `/admin/accounts/${seg(userId)}`,
        key,
        patch
      ),
    /** POST /admin/terminals */
    adminCreateTerminal: (input: TerminalInput, key: string) =>
      send<OkBody<"adminCreateTerminal", 201>>(
        "POST",
        "/admin/terminals",
        key,
        input
      ),
    /** POST /admin/terminals/{id}/revoke */
    adminRevokeTerminal: (terminalId: string, key: string) =>
      send<OkBody<"adminRevokeTerminal">>(
        "POST",
        `/admin/terminals/${seg(terminalId)}/revoke`,
        key
      ),
    /** POST /admin/terminals/{id}/reissue */
    adminReissueTerminal: (terminalId: string, key: string) =>
      send<OkBody<"adminReissueTerminal">>(
        "POST",
        `/admin/terminals/${seg(terminalId)}/reissue`,
        key
      ),
    /** POST /admin/reset — 처음 상태로 */
    adminReset: (key: string) =>
      send<OkBody<"adminReset">>("POST", "/admin/reset", key),
    /** POST /anomalies/{id}/ack — 이상 확인(계약 1.6.0 · 처음 확인만 남음) */
    ackAnomaly: (id: string, key: string) =>
      send<OkBody<"ackAnomaly">>("POST", `/anomalies/${seg(id)}/ack`, key),
    /** POST /rules — 자동화 규칙 만들기(계약 1.9.0) */
    createRule: (input: RuleInput, key: string) =>
      send<OkBody<"createRule", 201>>("POST", "/rules", key, input),
    /** PUT /rules/{id} — 고치기(수정 순번이 다르면 409 RULE_CHANGED) */
    updateRule: (id: string, input: RuleUpdate, key: string) =>
      send<OkBody<"updateRule">>("PUT", `/rules/${seg(id)}`, key, input),
    /** POST /suggestions/{id}/approve — 승인 → 적용 한 덩어리(관리자만 · 409 SUGGESTION_FINISHED · RULE_CHANGED) */
    approveSuggestion: (id: string, key: string) =>
      send<OkBody<"approveSuggestion">>(
        "POST",
        `/suggestions/${seg(id)}/approve`,
        key
      ),
    /** POST /suggestions/{id}/reject — 거절(관리자만 · 규칙 그대로) */
    rejectSuggestion: (id: string, key: string) =>
      send<OkBody<"rejectSuggestion">>(
        "POST",
        `/suggestions/${seg(id)}/reject`,
        key
      ),
    /** PUT /rules/{id}/enabled — 켜고 끄기(수정 순번이 다르면 409 RULE_CHANGED) */
    setRuleEnabled: (id: string, input: RuleEnabledInput, key: string) =>
      send<OkBody<"setRuleEnabled">>(
        "PUT",
        `/rules/${seg(id)}/enabled`,
        key,
        input
      ),
    /** POST /faults */
    injectFault: (input: FaultInput, key: string) =>
      send<OkBody<"injectFault">>("POST", "/faults", key, input),
    /** DELETE /faults(deviceId가 없으면 모두) */
    clearFaults: (deviceId: string | undefined, key: string) =>
      send<OkBody<"clearFaults">>(
        "DELETE",
        deviceId === undefined
          ? "/faults"
          : `/faults?deviceId=${seg(deviceId)}`,
        key
      ),
  }
}

export type ApiClient = ReturnType<typeof createApiClient>
