// 통합 시험 도우미 — 실제 서버(aedes · ws · REST)를 포트 0(운영체제가 고른 빈 포트)으로 띄우고 mqtt.js로 붙는다.
// 시계는 가짜(앞으로 감기). 고정 시간 기다리기를 쓰지 않고 사건 · 상태를 기다린다(waitFor · idle)
import { afterEach } from "vitest"
import mqtt, { type IClientPublishOptions, type MqttClient } from "mqtt"
import { seoulInstant } from "@vso/core"
import { recordKey } from "@vso/core/sim"
import type { Clock, TimerId } from "../src/clock.ts"
import {
  startServer,
  type ServerOptions,
  type SimulatorServer,
} from "../src/server.ts"

/** 가짜 시계 — advance가 때가 된 타이머를 차례로 돌리고, 하나 돌릴 때마다 서버가 조용해질 때까지 기다린다 */
export class FakeClock implements Clock {
  private t: number
  private seq = 1
  private readonly timers = new Map<
    TimerId,
    { at: number; fn: () => void; order: number }
  >()
  server?: SimulatorServer

  constructor(start: number) {
    this.t = start
  }

  now = (): number => this.t

  setTimeout = (fn: () => void, ms: number): TimerId => {
    const id = this.seq++
    this.timers.set(id, { at: this.t + ms, fn, order: id })
    return id
  }

  clearTimeout = (id: TimerId): void => {
    this.timers.delete(id)
  }

  async advance(ms: number): Promise<void> {
    const target = this.t + ms
    for (;;) {
      let next:
        [TimerId, { at: number; fn: () => void; order: number }] | undefined
      for (const entry of this.timers) {
        if (entry[1].at > target) continue
        if (
          next === undefined ||
          entry[1].at < next[1].at ||
          (entry[1].at === next[1].at && entry[1].order < next[1].order)
        )
          next = entry
      }
      if (next === undefined) break
      // 같은 시각에 걸린 타이머는 Node 이벤트 루프처럼 한 번(timers 단계)에 차례대로 돌리고 서버를 한 번 기다린다 —
      // 타이머마다 기다리면 하루를 감을 때 기다림이 15만 번이라 부하에 약했다(rules AR-16 시간 초과 · D-068)
      this.t = next[1].at
      const mark = this.server?.activity()
      for (;;) {
        let due:
          [TimerId, { at: number; fn: () => void; order: number }] | undefined
        for (const entry of this.timers) {
          if (entry[1].at !== this.t) continue
          if (due === undefined || entry[1].order < due[1].order) due = entry
        }
        if (due === undefined) break
        this.timers.delete(due[0])
        due[1].fn()
      }
      if (this.server) {
        // 조용한 시각(그 시각 타이머가 서버 안 일을 하나도 시작하지 않음)은 이벤트 루프를 한 바퀴만 양보한다 —
        // 그 사이 들어온 요청 · 연결이 일을 만들면 끝까지 기다린다. 초마다 세 바퀴씩 기다리면 하루 감기(AR-16)가
        // 기다림 6만 9천 번(약 4.7초)이라 다른 프로세스가 CPU를 쓰면 20초를 넘었다(D-070 · @sinonjs/fake-timers tickAsync 꼴)
        await new Promise((resolve) => setImmediate(resolve))
        if (this.server.activity() !== mark || this.server.busy())
          await this.server.idle()
      }
    }
    this.t = target
    if (this.server) await this.server.idle()
  }
}

/** 시험의 기준 때 — 2026-12-17 09:00(Asia/Seoul) */
export const T0 = seoulInstant("2026-12-17", "09:00")

const servers: SimulatorServer[] = []
const clients: MqttClient[] = []

afterEach(async () => {
  for (const c of clients.splice(0)) c.end(true)
  for (const s of servers.splice(0)) await s.close()
})

export async function start(
  opts: ServerOptions & { at?: number } = {}
): Promise<{ server: SimulatorServer; clock: FakeClock }> {
  const clock = new FakeClock(opts.at ?? T0)
  const server = await startServer({ periodicReports: false, ...opts, clock })
  clock.server = server
  servers.push(server)
  await server.idle()
  return { server, clock }
}

export type ApiResult = {
  status: number
  body: Record<string, unknown> & { code?: string }
  headers: Headers
}

export async function api(
  server: SimulatorServer,
  path: string,
  init: {
    method?: string
    token?: string
    body?: unknown
    headers?: Record<string, string>
  } = {}
): Promise<ApiResult> {
  const res = await fetch(`${server.httpUrl}${path}`, {
    method: init.method ?? (init.body === undefined ? "GET" : "POST"),
    headers: {
      ...init.headers,
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      ...(init.body === undefined
        ? {}
        : { "content-type": "application/json" }),
    },
    ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
  })
  const text = await res.text()
  const body = text ? (JSON.parse(text) as ApiResult["body"]) : {}
  return { status: res.status, body, headers: res.headers }
}

export async function login(
  server: SimulatorServer,
  userId: string
): Promise<string> {
  const r = await api(server, "/api/login", { body: { userId } })
  if (r.status !== 200) throw new Error(`로그인 실패 ${r.status}`)
  return r.body.token as string
}

/**
 * 서명이 맞지 않는 토큰 — 서명(마지막 `.` 뒤 base64url) 가운데 한 글자를 바꾼다(scripts/lib/flow-admin.mjs `tamperToken`과 같은 꼴).
 * 끝 글자는 바꾸지 않는다: 32바이트 서명의 base64url 끝 글자는 낮은 2비트를 쓰지 않아(`A` ↔ `B` · `C` · `D`는 같은 바이트로 풀림)
 * 끝 두 글자를 바꾸던 옛 꼴은 서명이 「…BA」로 끝나면 같은 바이트가 되어 서버가 받아들였다(약 1/1,024 — auth.test.ts S-1 꼴 시험)
 */
export function tamperSignature(token: string): string {
  const dot = token.lastIndexOf(".")
  if (dot < 0 || token.length - dot < 8) throw new Error("서명이 짧은 토큰")
  const at = dot + 1 + Math.floor((token.length - dot - 1) / 2)
  return (
    token.slice(0, at) + (token[at] === "A" ? "B" : "A") + token.slice(at + 1)
  )
}

/** 체험 단말 토큰 — 꼴을 고르지 않으면 문 앞(계약 1.8.0 · 본문 없음 = door) */
export async function trialToken(
  server: SimulatorServer,
  kind?: "door" | "floor"
): Promise<string> {
  const r = await api(server, "/api/terminal/trial", {
    body: kind === undefined ? {} : { kind },
  })
  return r.body.token as string
}

export type Conn = {
  client: MqttClient
  /** 서버가 매긴 연결 ID(Assigned Client Identifier) */
  id: string
  messages: { topic: string; payload: Record<string, unknown> }[]
  closed: () => boolean
  disconnectReason: () => number | undefined
}

/** 붙는다 — username도 늘 함께(mqtt.js는 password만 주면 보내지 않음 — 첫날 확인) */
export function connect(
  server: SimulatorServer,
  token: string | undefined,
  opts: mqtt.IClientOptions = {}
): Promise<Conn> {
  return new Promise((resolve, reject) => {
    const client = mqtt.connect(server.wsUrl, {
      protocolVersion: 5,
      clientId: "",
      reconnectPeriod: 0,
      connectTimeout: 4000,
      keepalive: 10,
      ...(token === undefined ? {} : { username: "demo", password: token }),
      ...opts,
    })
    clients.push(client)
    const messages: Conn["messages"] = []
    let closed = false
    let reason: number | undefined
    client.on("message", (topic, payload) => {
      let parsed: Record<string, unknown> = {}
      try {
        parsed = JSON.parse(payload.toString()) as Record<string, unknown>
      } catch {
        parsed = { raw: payload.toString() }
      }
      messages.push({ topic, payload: parsed })
    })
    client.on("close", () => {
      closed = true
    })
    // 서버가 보낸 DISCONNECT(이유 코드)가 「서버가 끊음」의 사건이다. 받으면 화면 앱처럼 이쪽도 닫는다(MQTT 5 3.14.4).
    // 소켓 닫힘이 클라이언트 라이브러리에 닿는 때는 늦음에 따라 0.5-10초(Keep Alive)로 흔들려 판정에 쓰지 않는다
    client.on("disconnect", (p) => {
      reason = p.reasonCode
      client.end(true)
    })
    client.once("connect", (connack) => {
      resolve({
        client,
        id: connack.properties?.assignedClientIdentifier ?? "",
        messages,
        closed: () => closed || reason !== undefined,
        disconnectReason: () => reason,
      })
    })
    client.once("error", (err) => {
      client.end(true)
      reject(err)
    })
  })
}

export async function tryConnect(
  server: SimulatorServer,
  token: string | undefined
): Promise<{ connected: boolean; code?: number }> {
  try {
    const c = await connect(server, token)
    c.client.end(true)
    return { connected: true }
  } catch (e) {
    return { connected: false, code: (e as { code?: number }).code }
  }
}

/** 구독 — 받은 QoS(허용) 또는 이유 코드(135 거절) */
export function sub(c: Conn, topic: string): Promise<number> {
  return new Promise((resolve, reject) =>
    c.client.subscribe(topic, { qos: 1 }, (err, granted) => {
      // mqtt.js 5.18은 SUBACK 거절(135)을 오류로 넘긴다 — 그 패킷의 이유 코드를 돌려준다
      const suback = (err as { packet?: { granted?: number[] } } | null)?.packet
      if (suback?.granted?.[0] !== undefined) resolve(suback.granted[0])
      else if (err) reject(err)
      else resolve(granted?.[0]?.qos ?? -1)
    })
  )
}

/** 발행 — 성공이면 0, PUBACK 거절이면 이유 코드 */
export function pub(
  c: Conn,
  topic: string,
  payload: unknown,
  opts: IClientPublishOptions = {}
): Promise<number> {
  return new Promise((resolve) =>
    c.client.publish(
      topic,
      typeof payload === "string" ? payload : JSON.stringify(payload),
      { qos: 1, ...opts },
      (err) => resolve(err ? ((err as { code?: number }).code ?? -1) : 0)
    )
  )
}

/** 조건이 참이 될 때까지 기다린다(사건 · 상태 기다리기). 한도를 넘으면 실패 */
export async function waitFor(
  cond: () => boolean,
  what: string,
  timeoutMs = 4000
): Promise<void> {
  const until = performance.now() + timeoutMs
  while (!cond()) {
    if (performance.now() > until)
      throw new Error(`기다리다 한도를 넘음: ${what}`)
    await new Promise((r) => setTimeout(r, 5))
  }
}

/** 명령 하나 발행 */
export function command(
  c: Conn,
  deviceId: string,
  body: {
    commandId: string
    target: unknown
    generation: string
    [k: string]: unknown
  }
): Promise<number> {
  return pub(c, `vso/cmd/${deviceId}`, body)
}

/** 그 명령의 응답 메시지들 */
export function responses(c: Conn, commandId: string) {
  return c.messages
    .filter((m) => m.topic === `vso/resp/${c.id}/${commandId}`)
    .map((m) => m.payload)
}

/** 서버 안 토픽에 직접 넣는다(서버 → 기기 구간 · 기기 → 서버 구간의 사건을 만들 때) */
export function injectInternal(
  server: SimulatorServer,
  topic: string,
  payload: unknown
): Promise<void> {
  return new Promise((resolve) =>
    server.broker.publish(
      {
        cmd: "publish",
        topic,
        payload: Buffer.from(JSON.stringify(payload)),
        qos: 0,
        retain: false,
        dup: false,
      },
      () => resolve()
    )
  )
}

/** 서버 안 기록 열쇠(주체 범위 + 명령 ID — core recordKey) — 사람 계정의 명령 */
export function keyFor(userId: string, commandId: string): string {
  return recordKey({ role: "user", userId }, commandId)
}

/** 그 명령 ID의 접수 기록(접수 · 거절)이 있는지 — 주체와 상관없이 */
export function hasRecord(server: SimulatorServer, commandId: string): boolean {
  return [...server.world().store.intake.records.values()].some(
    (r) => r.commandId === commandId
  )
}

/** 접수된 명령(거절 기록은 뺌) */
export function acceptances(server: SimulatorServer) {
  return [...server.world().store.intake.records.values()].flatMap((r) =>
    r.result.ok ? [r.result.acceptance] : []
  )
}

/** 단말의 허용 기능 셋 모두 켬(계약 1.7.0 `TerminalAbilities` — 단말 만들기 본문의 필수 칸) */
export const ALL_ABILITIES = { instant: true, extend: true, cancel: true }

export function generationOf(server: SimulatorServer): string {
  return server.world().store.generation
}

// ── 예약 규칙 R1-R5(계약 1.5.0 — 판정 표 03 S-52-S-60) 뒤 시험 자료의 공용 도우미 ──

const SLOT_MS = 15 * 60 * 1000

/**
 * 다음 15분 칸으로 올린다(이미 칸이면 그대로) — 사람 계정이 보내는 시각은 15분 칸이어야 한다(R2 · BAD_STEP).
 * 뜬 때 · 시드 · 지금에서 잰 상대 시각으로 예약을 만들 때 이 함수를 거친다(시드 예약은 B-5대로 분이 어긋난다)
 */
export function slot(ms: number): number {
  return Math.ceil(ms / SLOT_MS) * SLOT_MS
}

/**
 * 체크인(사람 계정 — 기본 관리자) — 시작 뒤 10분 안에 체크인이 없으면 풀린다(R5 · S-54).
 * 시험의 서버는 1초 주기 보고를 끄므로 재실 「있음」 체크인(S-53)이 저절로 나지 않는다 — 종료 · 연장 · 손 조작처럼 「사람이 쓰는 중」을 보는 시험은 시작 뒤 이것을 부른다
 */
export async function checkIn(
  server: SimulatorServer,
  reservationId: string,
  userId = "demo-admin"
): Promise<void> {
  const token = await login(server, userId)
  const r = await api(server, `/api/reservations/${reservationId}/check-in`, {
    token,
    body: {},
  })
  if (r.status !== 200)
    throw new Error(`체크인 실패 ${r.status} ${r.body.code}`)
}
