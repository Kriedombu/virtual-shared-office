// 시험용 가짜 — 시계 · 소켓(가짜 브로커) · REST. 시험 파일만 가져다 쓴다(진입점에 들지 않음)
// 서버 쪽 패킷은 codec의 serverPackets로 쓰고, 화면이 보낸 패킷은 decodeClientPacket으로 읽는다
import {
  decodeClientPacket,
  serverPackets,
  utf8Decode,
  utf8Encode,
  type ClientPacket,
} from "../mqtt/codec.ts"
import type {
  Clock,
  HttpGet,
  LifecycleSource,
  LifecycleState,
  SocketFactory,
  SocketLike,
  TimerId,
} from "../env.ts"

/** 네트워크처럼 비동기로 — 마이크로태스크 하나 뒤 */
const later = (fn: () => void): void => {
  void Promise.resolve().then(fn)
}

/** 약속(Promise) 사슬이 다 풀릴 때까지 — 고정 시간을 기다리지 않는다(마이크로태스크만 비움) */
export async function settle(turns = 50): Promise<void> {
  for (let i = 0; i < turns; i += 1) await Promise.resolve()
}

/** 가짜 시계 — advance가 때가 된 타이머를 차례대로 돌리고 그때마다 약속 사슬을 비운다 */
export class FakeClock implements Clock {
  private t: number
  private seq = 1
  private readonly timers = new Map<TimerId, { at: number; fn: () => void }>()

  constructor(start = 1_000_000) {
    this.t = start
  }

  now = (): number => this.t

  setTimeout = (fn: () => void, ms: number): TimerId => {
    const id = this.seq++
    this.timers.set(id, { at: this.t + Math.max(0, ms), fn })
    return id
  }

  clearTimeout = (id: TimerId): void => {
    this.timers.delete(id)
  }

  /** 걸려 있는 타이머의 남은 시간 */
  pending(): number[] {
    return [...this.timers.values()].map((x) => x.at - this.t)
  }

  /** 타이머를 돌리지 않고 시간만 건너뜀(기기가 잠들었다 깬 것처럼) — 밀린 타이머는 다음 advance에서 */
  jump(ms: number): void {
    this.t += ms
  }

  async advance(ms: number): Promise<void> {
    const target = this.t + ms
    await settle()
    let fired = 0
    for (;;) {
      fired += 1
      // 타이머가 끝없이 다시 걸리면(맞춤이 돌고 돎) 기다리지 않고 실패로 드러낸다
      if (fired > 10_000) throw new Error("타이머가 끝없이 다시 걸립니다")
      let next: [TimerId, { at: number; fn: () => void }] | undefined
      for (const e of this.timers)
        if (e[1].at <= target && (next === undefined || e[1].at < next[1].at))
          next = e
      if (next === undefined) break
      this.timers.delete(next[0])
      this.t = Math.max(this.t, next[1].at)
      next[1].fn()
      await settle()
    }
    this.t = target
    await settle()
  }
}

/** 손으로 움직이는 화면 한살이 */
export class FakeLifecycle implements LifecycleSource {
  state: LifecycleState = "foreground"
  private readonly listeners = new Set<(s: LifecycleState) => void>()

  current = (): LifecycleState => this.state

  subscribe = (l: (s: LifecycleState) => void): (() => void) => {
    this.listeners.add(l)
    return () => this.listeners.delete(l)
  }

  set(s: LifecycleState): void {
    this.state = s
    for (const l of this.listeners) l(s)
  }
}

const matches = (filter: string, topic: string): boolean => {
  const f = filter.split("/")
  const t = topic.split("/")
  if (f.length !== t.length) return false
  return f.every((p, i) => p === "+" || p === t[i])
}

/** 가짜 소켓 하나 — 화면 쪽은 WebSocket 꼴, 시험 쪽은 가짜 브로커가 다룬다 */
export class FakeSocket implements SocketLike {
  binaryType = "blob"
  onopen: ((ev: unknown) => void) | null = null
  onmessage: ((ev: { readonly data: unknown }) => void) | null = null
  onclose: ((ev: unknown) => void) | null = null
  onerror: ((ev: unknown) => void) | null = null
  readonly sent: ClientPacket[] = []
  readonly subscriptions: string[] = []
  closedByClient = false
  serverClosed = false
  connected = false
  connectionId = ""
  readonly url: string
  readonly protocols: string[]
  private readonly broker: FakeBroker

  constructor(broker: FakeBroker, url: string, protocols: string[]) {
    this.broker = broker
    this.url = url
    this.protocols = protocols
  }

  send(data: Uint8Array): void {
    if (this.closedByClient || this.serverClosed)
      throw new Error("닫힌 소켓에 보냄")
    const p = decodeClientPacket(data)
    this.sent.push(p)
    this.broker.handle(this, p)
  }

  close(): void {
    this.closedByClient = true
  }

  /** 서버 → 화면 바이트(마이크로태스크로 — 네트워크처럼 비동기) */
  deliver(bytes: Uint8Array): void {
    later(() => {
      if (this.closedByClient || this.serverClosed) return
      const buf = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength
      )
      this.onmessage?.({
        data: this.binaryType === "arraybuffer" ? buf : bytes,
      })
    })
  }

  /** 네트워크 끊김 · 서버가 소켓을 닫음 */
  drop(): void {
    if (this.serverClosed || this.closedByClient) return
    this.serverClosed = true
    later(() => this.onclose?.({ code: 1006 }))
  }

  get open(): boolean {
    return !this.closedByClient && !this.serverClosed
  }
}

export type BrokerMode = "accept" | "refuse" | "hang"

/** 가짜 브로커 — CONNECT · SUBSCRIBE(보관 세대 알림) · PUBLISH(명령) · PINGREQ에 답한다 */
export class FakeBroker {
  mode: BrokerMode = "accept"
  /** CONNACK 이유 코드(0 받음) */
  connackCode = 0
  /** CONNACK의 Server Keep Alive(없으면 넣지 않음) */
  serverKeepAlive: number | undefined
  /** PINGREQ에 답하지 않음 */
  silentPings = false
  generation: string | undefined
  readonly sockets: FakeSocket[] = []
  /** 화면이 발행한 명령(토픽 · 본문) */
  readonly commands: { topic: string; body: Record<string, unknown> }[] = []
  /** 명령을 받으면 부름 — 시험이 접수 결과 · 응답을 보낸다 */
  onCommand?: (socket: FakeSocket, body: Record<string, unknown>) => void
  private ids = 0

  factory: SocketFactory = (url, protocols) => {
    const s = new FakeSocket(this, url, protocols)
    this.sockets.push(s)
    later(() => {
      if (this.mode === "accept") s.onopen?.({})
      else if (this.mode === "refuse") s.drop()
    })
    return s
  }

  get last(): FakeSocket {
    const s = this.sockets[this.sockets.length - 1]
    if (s === undefined) throw new Error("소켓 없음")
    return s
  }

  handle(s: FakeSocket, p: ClientPacket): void {
    switch (p.type) {
      case "connect": {
        if (this.connackCode !== 0) {
          s.deliver(serverPackets.connack(this.connackCode))
          return
        }
        this.ids += 1
        s.connectionId = `conn-${this.ids}`
        s.connected = true
        s.deliver(
          serverPackets.connack(0, {
            assignedClientIdentifier: s.connectionId,
            ...(this.serverKeepAlive === undefined
              ? {}
              : { serverKeepAlive: this.serverKeepAlive }),
          })
        )
        return
      }
      case "subscribe":
        s.subscriptions.push(...p.filters)
        s.deliver(
          serverPackets.suback(
            p.packetId,
            p.filters.map(() => 1)
          )
        )
        if (this.generation !== undefined && p.filters.includes("vso/gen"))
          s.deliver(
            serverPackets.publish(
              "vso/gen",
              utf8Encode(
                JSON.stringify({
                  type: "generation",
                  generation: this.generation,
                })
              ),
              { retain: true }
            )
          )
        return
      case "publish": {
        const body = JSON.parse(utf8Decode(p.payload)) as Record<
          string,
          unknown
        >
        this.commands.push({ topic: p.topic, body })
        if (p.packetId !== undefined)
          s.deliver(serverPackets.puback(p.packetId, 0))
        this.onCommand?.(s, body)
        return
      }
      case "pingreq":
        if (!this.silentPings) s.deliver(serverPackets.pingresp())
        return
      default:
        return
    }
  }

  /** 붙어 있는 연결 가운데 그 토픽을 구독한 곳에 보낸다 */
  publish(topic: string, body: unknown, only?: FakeSocket): void {
    for (const s of this.sockets) {
      if (!s.open || !s.connected) continue
      if (only !== undefined && s !== only) continue
      if (!s.subscriptions.some((f) => matches(f, topic))) continue
      s.deliver(serverPackets.publish(topic, utf8Encode(JSON.stringify(body))))
    }
  }

  /** 그 연결에만 직접(명령 응답) — 구독 없이 */
  sendTo(s: FakeSocket, topic: string, body: unknown): void {
    s.deliver(serverPackets.publish(topic, utf8Encode(JSON.stringify(body))))
  }

  /** 새 세대 — 보관 세대 알림을 구독한 연결에 보낸다 */
  setGeneration(g: string): void {
    this.generation = g
    this.publish("vso/gen", { type: "generation", generation: g })
  }

  /** 서버가 DISCONNECT(이유 코드)를 보낸다 — 소켓은 닫지 않는다(화면이 스스로 닫아야 함) */
  disconnect(s: FakeSocket, reasonCode: number): void {
    s.deliver(serverPackets.disconnect(reasonCode))
  }
}

export type RestReply = { status: number; body?: unknown } | "network"

/** 가짜 REST — /api/state 요청마다 handler를 부른다. hold()로 응답을 붙들 수 있다 */
export class FakeRest {
  readonly calls: {
    url: string
    headers: Record<string, string>
    cache: string
  }[] = []
  handler: () => RestReply = () => ({ status: 503 })
  private held: { release: () => void }[] = []
  private holding = false

  /** 다음 요청부터 응답을 붙든다 — 돌려준 함수를 부르면 그때의 handler로 답한다 */
  hold(): void {
    this.holding = true
  }

  /** 붙든 응답을 하나 놓는다(handler는 놓는 때에 부른다) */
  releaseOne(): void {
    this.holding = false
    const h = this.held.shift()
    h?.release()
  }

  get waiting(): number {
    return this.held.length
  }

  http: HttpGet = (url, init) => {
    this.calls.push({ url, headers: { ...init.headers }, cache: init.cache })
    const answer = (): Promise<{
      status: number
      json(): Promise<unknown>
    }> => {
      const r = this.handler()
      if (r === "network") return Promise.reject(new Error("network"))
      return Promise.resolve({
        status: r.status,
        json: () => Promise.resolve(r.body),
      })
    }
    if (!this.holding) return answer()
    return new Promise((resolve, reject) => {
      this.held.push({ release: () => answer().then(resolve, reject) })
    })
  }
}

// ── 전체 상태 만들기 ──

export type DeviceSpec = {
  id: string
  kind?: "light" | "hvac" | "outlet" | "envSensor" | "occupancySensor"
  roomId?: string
  power?: "on" | "off"
  stateVersion?: number
  appliedSeq?: number
}

export function lightValues(power: "on" | "off") {
  return { kind: "light" as const, power }
}

export function fullState(
  generation: string,
  devices: DeviceSpec[],
  rooms: string[] = []
) {
  return {
    generation,
    startedAt: "2026-12-17T09:00:00+09:00",
    seedVersion: 1,
    site: "시험 사무실",
    floor: { id: "f1", name: "1층" },
    zones: [],
    devices: devices.map((d) => ({
      id: d.id,
      kind: d.kind ?? "light",
      floorId: "f1",
      zoneId: "z1",
      ...(d.roomId === undefined ? {} : { roomId: d.roomId }),
      shared: d.roomId === undefined,
      demo: false,
      state:
        d.kind === "occupancySensor"
          ? {
              values: { kind: "occupancySensor", count: 0 },
              stateVersion: d.stateVersion ?? 1,
              reportSeq: d.stateVersion ?? 1,
              appliedSeq: 0,
              lastReportAt: "2026-12-17T09:00:00+09:00",
            }
          : {
              values: lightValues(d.power ?? "off"),
              stateVersion: d.stateVersion ?? 1,
              reportSeq: d.stateVersion ?? 1,
              appliedSeq: d.appliedSeq ?? 0,
              lastReportAt: "2026-12-17T09:00:00+09:00",
            },
      fault: null,
    })),
    rooms: rooms.map((id) => ({
      id,
      floorId: "f1",
      zoneId: "z1",
      name: id,
      occupancy: { view: "vacant", count: 0, lastOkAt: null },
    })),
    reservations: [],
  }
}

export function stateEvent(
  generation: string,
  deviceId: string,
  stateVersion: number,
  power: "on" | "off",
  appliedSeq = 0
) {
  return {
    type: "state",
    generation,
    deviceId,
    stateVersion,
    reportSeq: stateVersion,
    appliedSeq,
    values: lightValues(power),
    lastReportAt: "2026-12-17T09:00:01+09:00",
  }
}

/** 가짜 브로커를 WebSocket 생성자 꼴로 — 어댑터 시험용 */
export function fakeWebSocket(broker: FakeBroker) {
  return class {
    constructor(url: string, protocols?: string | string[]) {
      const list =
        protocols === undefined
          ? []
          : Array.isArray(protocols)
            ? protocols
            : [protocols]
      return broker.factory(url, list)
    }
  } as unknown as new (url: string, protocols?: string | string[]) => SocketLike
}

/** 가짜 REST를 fetch 꼴로 — 어댑터 시험용 */
export function fakeFetch(rest: FakeRest) {
  return (
    url: string,
    init: { headers: Record<string, string>; cache: "no-store" }
  ) => rest.http(url, init)
}

/** 가짜 document(visibilityState) */
export class FakeDocument {
  visibilityState: "visible" | "hidden" = "visible"
  private readonly listeners = new Set<() => void>()

  addEventListener(_type: "visibilitychange", l: () => void): void {
    this.listeners.add(l)
  }

  removeEventListener(_type: "visibilitychange", l: () => void): void {
    this.listeners.delete(l)
  }

  set(v: "visible" | "hidden"): void {
    this.visibilityState = v
    for (const l of this.listeners) l()
  }
}

/** 가짜 React Native AppState */
export class FakeAppState {
  currentState: string = "active"
  private readonly listeners = new Set<(s: string) => void>()

  addEventListener(_type: "change", l: (s: string) => void) {
    this.listeners.add(l)
    return { remove: () => this.listeners.delete(l) }
  }

  set(s: string): void {
    this.currentState = s
    for (const l of this.listeners) l(s)
  }
}
