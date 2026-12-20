// MQTT 5 연결 하나 — WebSocket 표준 API 위에서 CONNECT → CONNACK → 구독 · 발행 · Keep Alive · 끊김 판정
// 다시 붙기는 하지 않는다(연결 하나의 한살이만). 다시 붙기 · 다시 맞추기는 client.ts가 한다
// 끊김 판정(D-010 2번): 소켓이 닫히면 곧바로 · 닫히지 않고 PINGRESP가 없으면 Keep Alive 한 번 뒤 · 서버가 보낸 DISCONNECT는 받자마자 스스로 닫음(R-19)
// PINGREQ: 마지막으로 보낸 뒤 Keep Alive가 지나면 — 쉼 타이머 + 받을 때마다 시각 확인(바쁜 브라우저가 타이머만 굶겨도 메시지를 받는 동안은 나감 · D-049)
import type { Clock, SocketFactory, SocketLike, TimerId } from "../env.ts"
import {
  encodeConnect,
  encodeDisconnect,
  encodePingreq,
  encodePuback,
  encodePublish,
  encodeSubscribe,
  PacketDecoder,
  utf8Encode,
  type Properties,
  type ServerPacket,
} from "./codec.ts"

/** 연결이 끝난 까닭 — 한 연결에 한 번만 알린다 */
export type LinkClose =
  /** 소켓이 닫힘(네트워크 끊김 · 서버가 소켓을 닫음 · 붙지 못함) */
  | { readonly kind: "socket"; readonly opened: boolean }
  /** 서버가 보낸 DISCONNECT — 이유 코드 */
  | {
      readonly kind: "serverDisconnect"
      readonly reasonCode: number
      readonly reasonString?: string
    }
  /** PINGREQ를 보냈는데 Keep Alive 한 번 안에 PINGRESP가 없음 */
  | { readonly kind: "pingTimeout" }
  /** CONNACK이 정한 시간 안에 오지 않음 */
  | { readonly kind: "connectTimeout" }
  /** CONNACK 거절 — 이유 코드(134 · 135는 인증 거절) */
  | { readonly kind: "connackRejected"; readonly reasonCode: number }
  /** 꼴이 틀린 패킷 */
  | { readonly kind: "protocol" }
  /** 이쪽이 닫음 */
  | { readonly kind: "local" }

export type Connack = {
  /** 서버가 매긴 연결 ID(Assigned Client Identifier) */
  readonly connectionId: string
  /** 화면이 청한 Keep Alive(초) */
  readonly requestedKeepaliveS: number
  /** 실제로 걸린 Keep Alive(초) — CONNACK의 Server Keep Alive가 있으면 그 값(MQTT 5 3.2.2.3.14) */
  readonly keepaliveS: number
  readonly serverKeepAliveS?: number
  readonly properties: Properties
}

export type LinkOptions = {
  readonly url: string
  readonly socket: SocketFactory
  readonly clock: Clock
  readonly keepaliveS: number
  readonly connectTimeoutMs: number
  readonly username: string
  readonly password: string
  readonly onConnack: (info: Connack) => void
  readonly onMessage: (topic: string, payload: Uint8Array) => void
  readonly onClose: (why: LinkClose) => void
  /** 시험 · 잼용 — PINGREQ를 보낸 때 */
  readonly onPing?: (at: number) => void
}

type Pending = {
  resolve: (codes: readonly number[]) => void
}

function toBytes(data: unknown): Uint8Array | undefined {
  if (data instanceof Uint8Array) return data
  if (data instanceof ArrayBuffer) return new Uint8Array(data)
  if (ArrayBuffer.isView(data))
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
  return undefined
}

export class MqttLink {
  private readonly opts: LinkOptions
  private readonly sock: SocketLike
  private readonly decoder = new PacketDecoder()
  private closed = false
  private opened = false
  private connected = false
  private keepaliveMs: number
  private idleTimer: TimerId | undefined
  /** PINGREQ를 보낼 시각(주입한 시계) — 쉼 타이머가 늦게 돌아도 받을 때 확인 */
  private idleDue: number | undefined
  private pingDeadline: TimerId | undefined
  private connectTimer: TimerId | undefined
  private nextId = 1
  private readonly pending = new Map<number, Pending>()

  constructor(opts: LinkOptions) {
    if (!(opts.keepaliveS > 0))
      throw new Error("Keep Alive는 0보다 커야 합니다(D-010 2번)")
    this.opts = opts
    this.keepaliveMs = opts.keepaliveS * 1000
    this.sock = opts.socket(opts.url, ["mqtt"])
    this.sock.binaryType = "arraybuffer"
    this.sock.onopen = () => {
      if (this.closed) return
      this.opened = true
      this.write(
        encodeConnect({
          keepaliveS: opts.keepaliveS,
          username: opts.username,
          password: opts.password,
        })
      )
    }
    this.sock.onmessage = (ev) => this.receive(ev.data)
    this.sock.onclose = () =>
      this.finish({ kind: "socket", opened: this.opened })
    this.sock.onerror = () =>
      this.finish({ kind: "socket", opened: this.opened })
    this.connectTimer = opts.clock.setTimeout(
      () => this.finish({ kind: "connectTimeout" }),
      opts.connectTimeoutMs
    )
  }

  get isConnected(): boolean {
    return this.connected && !this.closed
  }

  /** 구독 — SUBACK의 이유 코드(0-2 허용 · 0x80 이상 거절)를 필터 차례대로 */
  subscribe(filters: readonly string[]): Promise<readonly number[]> {
    return new Promise((resolve) => {
      if (!this.isConnected) {
        resolve(filters.map(() => 0x80))
        return
      }
      const id = this.packetId()
      this.pending.set(id, { resolve })
      this.write(encodeSubscribe(id, filters))
    })
  }

  /** QoS 1 발행 — PUBACK의 이유 코드(0 성공 · 0x80 이상 거절). 닫힌 연결이면 -1 */
  publish(topic: string, payload: string): Promise<number> {
    return new Promise((resolve) => {
      if (!this.isConnected) {
        resolve(-1)
        return
      }
      const id = this.packetId()
      this.pending.set(id, { resolve: (codes) => resolve(codes[0] ?? -1) })
      this.write(
        encodePublish({ topic, payload: utf8Encode(payload), packetId: id })
      )
    })
  }

  /** 이쪽이 닫는다 — 붙어 있으면 DISCONNECT(정상 0)를 보낸 뒤 소켓을 닫는다 */
  close(): void {
    if (this.closed) return
    if (this.connected) this.write(encodeDisconnect(0))
    this.finish({ kind: "local" })
  }

  private packetId(): number {
    const id = this.nextId
    this.nextId = this.nextId >= 0xffff ? 1 : this.nextId + 1
    return id
  }

  private write(bytes: Uint8Array, rearm = true): void {
    if (this.closed) return
    try {
      this.sock.send(bytes)
    } catch {
      this.finish({ kind: "socket", opened: this.opened })
      return
    }
    if (this.connected && rearm) this.armIdle()
  }

  /** 마지막으로 보낸 뒤 Keep Alive가 지나면 PINGREQ(MQTT 5 3.1.2.10) */
  private armIdle(): void {
    const { clock } = this.opts
    if (this.idleTimer !== undefined) clock.clearTimeout(this.idleTimer)
    this.idleDue = clock.now() + this.keepaliveMs
    this.idleTimer = clock.setTimeout(() => this.ping(), this.keepaliveMs)
  }

  private ping(): void {
    if (this.closed) return
    const { clock } = this.opts
    if (this.idleTimer !== undefined) clock.clearTimeout(this.idleTimer)
    this.idleTimer = this.idleDue = undefined
    // PINGREQ는 Keep Alive 타이머를 다시 걸지 않는다 — 판정은 PINGRESP 기한 하나
    this.write(encodePingreq(), false)
    this.opts.onPing?.(clock.now())
    if (this.pingDeadline === undefined)
      this.pingDeadline = clock.setTimeout(
        () => this.finish({ kind: "pingTimeout" }),
        this.keepaliveMs
      )
  }

  private receive(data: unknown): void {
    if (this.closed) return
    const bytes = toBytes(data)
    if (bytes === undefined) {
      this.finish({ kind: "protocol" })
      return
    }
    let packets: ServerPacket[]
    try {
      packets = this.decoder.push(bytes)
    } catch {
      this.finish({ kind: "protocol" })
      return
    }
    for (const p of packets) {
      if (this.closed) return
      this.handle(p)
    }
    // 타이머가 밀려도(바쁜 브라우저가 타이머만 굶김) 받는 패킷이 있으면 기한을 여기서 본다 — 검증기록 13 §11-5
    if (
      this.connected &&
      this.idleDue !== undefined &&
      this.opts.clock.now() >= this.idleDue
    )
      this.ping()
  }

  private handle(p: ServerPacket): void {
    const { clock } = this.opts
    switch (p.type) {
      case "connack": {
        if (this.connectTimer !== undefined)
          clock.clearTimeout(this.connectTimer)
        this.connectTimer = undefined
        if (p.reasonCode !== 0) {
          this.finish({ kind: "connackRejected", reasonCode: p.reasonCode })
          return
        }
        this.connected = true
        const serverKeepAlive = p.properties.serverKeepAlive as
          number | undefined
        if (serverKeepAlive !== undefined && serverKeepAlive > 0)
          this.keepaliveMs = serverKeepAlive * 1000
        this.armIdle()
        this.opts.onConnack({
          connectionId: String(p.properties.assignedClientIdentifier ?? ""),
          requestedKeepaliveS: this.opts.keepaliveS,
          keepaliveS: this.keepaliveMs / 1000,
          ...(serverKeepAlive === undefined
            ? {}
            : { serverKeepAliveS: serverKeepAlive }),
          properties: p.properties,
        })
        return
      }
      case "publish":
        if (p.qos === 1 && p.packetId !== undefined)
          this.write(encodePuback(p.packetId))
        this.opts.onMessage(p.topic, p.payload)
        return
      case "puback": {
        const w = this.pending.get(p.packetId)
        this.pending.delete(p.packetId)
        w?.resolve([p.reasonCode])
        return
      }
      case "suback": {
        const w = this.pending.get(p.packetId)
        this.pending.delete(p.packetId)
        w?.resolve(p.reasonCodes)
        return
      }
      case "pingresp":
        if (this.pingDeadline !== undefined)
          clock.clearTimeout(this.pingDeadline)
        this.pingDeadline = undefined
        this.armIdle()
        return
      case "disconnect": {
        // 서버가 끊었다 — 소켓 닫힘을 기다리지 않고 곧바로 스스로 닫는다(MQTT 5 3.14.4 · R-19)
        const reasonString = p.properties.reasonString as string | undefined
        this.finish({
          kind: "serverDisconnect",
          reasonCode: p.reasonCode,
          ...(reasonString === undefined ? {} : { reasonString }),
        })
        return
      }
      case "other":
        // AUTH 같은 쓰지 않는 패킷 — 화면은 확장 인증을 쓰지 않는다
        this.finish({ kind: "protocol" })
        return
    }
  }

  private finish(why: LinkClose): void {
    if (this.closed) return
    this.closed = true
    this.connected = false
    const { clock } = this.opts
    for (const t of [this.idleTimer, this.pingDeadline, this.connectTimer])
      if (t !== undefined) clock.clearTimeout(t)
    this.idleTimer = this.pingDeadline = this.connectTimer = undefined
    this.idleDue = undefined
    for (const w of this.pending.values()) w.resolve([-1])
    this.pending.clear()
    this.sock.onopen = null
    this.sock.onmessage = null
    this.sock.onclose = null
    this.sock.onerror = null
    try {
      this.sock.close()
    } catch {
      // 이미 닫힌 소켓
    }
    this.opts.onClose(why)
  }
}
