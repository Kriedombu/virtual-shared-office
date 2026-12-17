// MQTT 5.0 패킷 꼴 — 화면 연결이 쓰는 것만(CONNECT · CONNACK · PUBLISH · PUBACK · SUBSCRIBE · SUBACK · PINGREQ · PINGRESP · DISCONNECT)
// 출처: OASIS MQTT Version 5.0 명세 2장(고정 머리글 · 남은 길이 · 속성) · 3장(패킷마다의 꼴)
// Buffer · TextEncoder에 기대지 않는다(React Native Hermes · 브라우저 · Node가 같은 코드) — Uint8Array와 직접 짠 UTF-8만

export const PACKET = {
  connect: 1,
  connack: 2,
  publish: 3,
  puback: 4,
  subscribe: 8,
  suback: 9,
  pingreq: 12,
  pingresp: 13,
  disconnect: 14,
  auth: 15,
} as const

// ── UTF-8 ──────────────────────────────────────────────────────────

export function utf8Encode(s: string): Uint8Array {
  const out: number[] = []
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0
    if (c < 0x80) out.push(c)
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f))
    else if (c < 0x10000)
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f))
    else
      out.push(
        0xf0 | (c >> 18),
        0x80 | ((c >> 12) & 0x3f),
        0x80 | ((c >> 6) & 0x3f),
        0x80 | (c & 0x3f)
      )
  }
  return Uint8Array.from(out)
}

export function utf8Decode(b: Uint8Array): string {
  let s = ""
  let i = 0
  while (i < b.length) {
    const x = b[i] ?? 0
    let c: number
    if (x < 0x80) {
      c = x
      i += 1
    } else if (x >= 0xf0) {
      c =
        ((x & 0x07) << 18) |
        (((b[i + 1] ?? 0) & 0x3f) << 12) |
        (((b[i + 2] ?? 0) & 0x3f) << 6) |
        ((b[i + 3] ?? 0) & 0x3f)
      i += 4
    } else if (x >= 0xe0) {
      c =
        ((x & 0x0f) << 12) |
        (((b[i + 1] ?? 0) & 0x3f) << 6) |
        ((b[i + 2] ?? 0) & 0x3f)
      i += 3
    } else {
      c = ((x & 0x1f) << 6) | ((b[i + 1] ?? 0) & 0x3f)
      i += 2
    }
    s += String.fromCodePoint(c)
  }
  return s
}

// ── 속성(명세 2.2.2.2) ────────────────────────────────────────────

type PropType = "byte" | "u16" | "u32" | "varint" | "string" | "binary" | "pair"

/** 속성 번호 → 이름 · 꼴 */
const PROPS: Readonly<Record<number, readonly [string, PropType]>> = {
  0x01: ["payloadFormatIndicator", "byte"],
  0x02: ["messageExpiryInterval", "u32"],
  0x03: ["contentType", "string"],
  0x08: ["responseTopic", "string"],
  0x09: ["correlationData", "binary"],
  0x0b: ["subscriptionIdentifier", "varint"],
  0x11: ["sessionExpiryInterval", "u32"],
  0x12: ["assignedClientIdentifier", "string"],
  0x13: ["serverKeepAlive", "u16"],
  0x15: ["authenticationMethod", "string"],
  0x16: ["authenticationData", "binary"],
  0x17: ["requestProblemInformation", "byte"],
  0x18: ["willDelayInterval", "u32"],
  0x19: ["requestResponseInformation", "byte"],
  0x1a: ["responseInformation", "string"],
  0x1c: ["serverReference", "string"],
  0x1f: ["reasonString", "string"],
  0x21: ["receiveMaximum", "u16"],
  0x22: ["topicAliasMaximum", "u16"],
  0x23: ["topicAlias", "u16"],
  0x24: ["maximumQoS", "byte"],
  0x25: ["retainAvailable", "byte"],
  0x26: ["userProperty", "pair"],
  0x27: ["maximumPacketSize", "u32"],
  0x28: ["wildcardSubscriptionAvailable", "byte"],
  0x29: ["subscriptionIdentifiersAvailable", "byte"],
  0x2a: ["sharedSubscriptionAvailable", "byte"],
}

export type Properties = Readonly<Record<string, unknown>>

// ── 읽기 ───────────────────────────────────────────────────────────

export class MalformedPacket extends Error {}

class Reader {
  private pos = 0
  private readonly b: Uint8Array

  constructor(b: Uint8Array) {
    this.b = b
  }

  get left(): number {
    return this.b.length - this.pos
  }

  byte(): number {
    if (this.pos >= this.b.length) throw new MalformedPacket("짧은 패킷")
    return this.b[this.pos++] ?? 0
  }

  u16(): number {
    return (this.byte() << 8) | this.byte()
  }

  u32(): number {
    return ((this.u16() << 16) >>> 0) + this.u16()
  }

  varint(): number {
    let mul = 1
    let value = 0
    for (let i = 0; i < 4; i += 1) {
      const x = this.byte()
      value += (x & 0x7f) * mul
      if ((x & 0x80) === 0) return value
      mul *= 128
    }
    throw new MalformedPacket("남은 길이가 4바이트를 넘음")
  }

  bytes(n: number): Uint8Array {
    if (n > this.left) throw new MalformedPacket("짧은 패킷")
    const out = this.b.subarray(this.pos, this.pos + n)
    this.pos += n
    return out
  }

  rest(): Uint8Array {
    return this.bytes(this.left)
  }

  string(): string {
    return utf8Decode(this.bytes(this.u16()))
  }

  binary(): Uint8Array {
    return this.bytes(this.u16())
  }

  properties(): Properties {
    const len = this.varint()
    const r = new Reader(this.bytes(len))
    const out: Record<string, unknown> = {}
    while (r.left > 0) {
      const id = r.varint()
      const spec = PROPS[id]
      if (spec === undefined) throw new MalformedPacket(`모르는 속성 ${id}`)
      const [name, type] = spec
      let v: unknown
      if (type === "byte") v = r.byte()
      else if (type === "u16") v = r.u16()
      else if (type === "u32") v = r.u32()
      else if (type === "varint") v = r.varint()
      else if (type === "string") v = r.string()
      else if (type === "binary") v = r.binary()
      else v = [r.string(), r.string()]
      if (name === "userProperty" || name === "subscriptionIdentifier")
        out[name] = [...((out[name] as unknown[] | undefined) ?? []), v]
      else out[name] = v
    }
    return out
  }
}

export type ServerPacket =
  | {
      readonly type: "connack"
      readonly sessionPresent: boolean
      readonly reasonCode: number
      readonly properties: Properties
    }
  | {
      readonly type: "publish"
      readonly topic: string
      readonly qos: 0 | 1 | 2
      readonly retain: boolean
      readonly dup: boolean
      readonly packetId?: number
      readonly properties: Properties
      readonly payload: Uint8Array
    }
  | {
      readonly type: "puback"
      readonly packetId: number
      readonly reasonCode: number
    }
  | {
      readonly type: "suback"
      readonly packetId: number
      readonly reasonCodes: readonly number[]
    }
  | { readonly type: "pingresp" }
  | {
      readonly type: "disconnect"
      readonly reasonCode: number
      readonly properties: Properties
    }
  | { readonly type: "other"; readonly packetType: number }

function decodeBody(first: number, body: Uint8Array): ServerPacket {
  const kind = first >> 4
  const r = new Reader(body)
  switch (kind) {
    case PACKET.connack: {
      const flags = r.byte()
      const reasonCode = r.byte()
      const properties = r.left > 0 ? r.properties() : {}
      return {
        type: "connack",
        sessionPresent: (flags & 1) === 1,
        reasonCode,
        properties,
      }
    }
    case PACKET.publish: {
      const q = (first >> 1) & 3
      if (q === 3) throw new MalformedPacket("QoS 3")
      const qos = q as 0 | 1 | 2
      const topic = r.string()
      const packetId = qos > 0 ? r.u16() : undefined
      const properties = r.properties()
      return {
        type: "publish",
        topic,
        qos,
        retain: (first & 1) === 1,
        dup: (first & 8) === 8,
        ...(packetId === undefined ? {} : { packetId }),
        properties,
        payload: r.rest(),
      }
    }
    case PACKET.puback: {
      const packetId = r.u16()
      return { type: "puback", packetId, reasonCode: r.left > 0 ? r.byte() : 0 }
    }
    case PACKET.suback: {
      const packetId = r.u16()
      r.properties()
      return { type: "suback", packetId, reasonCodes: [...r.rest()] }
    }
    case PACKET.pingresp:
      return { type: "pingresp" }
    case PACKET.disconnect: {
      const reasonCode = r.left > 0 ? r.byte() : 0
      const properties = r.left > 0 ? r.properties() : {}
      return { type: "disconnect", reasonCode, properties }
    }
    default:
      return { type: "other", packetType: kind }
  }
}

/**
 * 받은 바이트를 패킷으로 — WebSocket 메시지 하나에 패킷이 여럿이거나 패킷 하나가 메시지 여럿에 나뉘어 와도 된다(명세 6장)
 */
export class PacketDecoder {
  private buf = new Uint8Array(0)

  push(chunk: Uint8Array): ServerPacket[] {
    const joined = new Uint8Array(this.buf.length + chunk.length)
    joined.set(this.buf, 0)
    joined.set(chunk, this.buf.length)
    this.buf = joined
    const out: ServerPacket[] = []
    for (;;) {
      if (this.buf.length < 2) break
      let len = 0
      let mul = 1
      let i = 1
      let complete = false
      for (; i <= 4 && i < this.buf.length; i += 1) {
        const x = this.buf[i] ?? 0
        len += (x & 0x7f) * mul
        mul *= 128
        if ((x & 0x80) === 0) {
          complete = true
          break
        }
      }
      if (!complete) {
        if (i > 4) throw new MalformedPacket("남은 길이가 4바이트를 넘음")
        break
      }
      const start = i + 1
      if (this.buf.length < start + len) break
      out.push(
        decodeBody(this.buf[0] ?? 0, this.buf.subarray(start, start + len))
      )
      this.buf = this.buf.slice(start + len)
    }
    return out
  }
}

// ── 쓰기 ───────────────────────────────────────────────────────────

class Writer {
  readonly out: number[] = []

  byte(x: number): this {
    this.out.push(x & 0xff)
    return this
  }

  u16(x: number): this {
    return this.byte(x >> 8).byte(x)
  }

  varint(x: number): this {
    let n = x
    do {
      let d = n % 128
      n = Math.floor(n / 128)
      if (n > 0) d |= 0x80
      this.byte(d)
    } while (n > 0)
    return this
  }

  bytes(b: Uint8Array): this {
    for (const x of b) this.out.push(x)
    return this
  }

  string(s: string): this {
    const b = utf8Encode(s)
    return this.u16(b.length).bytes(b)
  }

  binary(b: Uint8Array): this {
    return this.u16(b.length).bytes(b)
  }
}

function frame(first: number, body: Writer): Uint8Array {
  const head = new Writer().byte(first).varint(body.out.length)
  return Uint8Array.from([...head.out, ...body.out])
}

export function encodeConnect(input: {
  readonly keepaliveS: number
  readonly username?: string
  readonly password?: string
}): Uint8Array {
  let flags = 0x02 // Clean Start
  if (input.username !== undefined) flags |= 0x80
  if (input.password !== undefined) flags |= 0x40
  const w = new Writer()
    .string("MQTT")
    .byte(5)
    .byte(flags)
    .u16(input.keepaliveS)
    .varint(0) // 속성 없음(세션 만료 0 = 기본값)
    .string("") // Client ID는 비운다 — 서버가 매긴다(D-010 3번)
  if (input.username !== undefined) w.string(input.username)
  if (input.password !== undefined) w.binary(utf8Encode(input.password))
  return frame(PACKET.connect << 4, w)
}

export function encodeSubscribe(
  packetId: number,
  filters: readonly string[]
): Uint8Array {
  const w = new Writer().u16(packetId).varint(0)
  // 구독 선택 1 = 최대 QoS 1 · 보관 처리 0(구독할 때 보관 메시지를 받음 — 세대 알림)
  for (const f of filters) w.string(f).byte(1)
  return frame((PACKET.subscribe << 4) | 0x02, w)
}

export function encodePublish(input: {
  readonly topic: string
  readonly payload: Uint8Array
  readonly packetId: number
}): Uint8Array {
  const w = new Writer()
    .string(input.topic)
    .u16(input.packetId)
    .varint(0)
    .bytes(input.payload)
  return frame((PACKET.publish << 4) | 0x02, w) // QoS 1 · 보관 없음
}

export function encodePuback(packetId: number): Uint8Array {
  return frame(PACKET.puback << 4, new Writer().u16(packetId))
}

export function encodePingreq(): Uint8Array {
  return Uint8Array.from([PACKET.pingreq << 4, 0])
}

export function encodeDisconnect(reasonCode = 0): Uint8Array {
  return reasonCode === 0
    ? Uint8Array.from([PACKET.disconnect << 4, 0])
    : Uint8Array.from([PACKET.disconnect << 4, 1, reasonCode])
}

// ── 시험 · 가짜 브로커용: 서버 쪽 패킷 쓰기 / 클라이언트 패킷 읽기 ─────────

export type ClientPacket =
  | {
      readonly type: "connect"
      readonly keepaliveS: number
      readonly username?: string
      readonly password?: string
      readonly clientId: string
    }
  | {
      readonly type: "subscribe"
      readonly packetId: number
      readonly filters: readonly string[]
    }
  | {
      readonly type: "publish"
      readonly topic: string
      readonly packetId?: number
      readonly qos: number
      readonly payload: Uint8Array
    }
  | { readonly type: "puback"; readonly packetId: number }
  | { readonly type: "pingreq" }
  | { readonly type: "disconnect"; readonly reasonCode: number }
  | { readonly type: "other"; readonly packetType: number }

/** 클라이언트가 보낸 패킷 하나(고정 머리글 포함)를 읽는다 — 가짜 브로커용 */
export function decodeClientPacket(packet: Uint8Array): ClientPacket {
  const first = packet[0] ?? 0
  const r = new Reader(packet.subarray(1))
  const len = r.varint()
  const body = new Reader(r.bytes(len))
  switch (first >> 4) {
    case PACKET.connect: {
      body.string()
      body.byte()
      const flags = body.byte()
      const keepaliveS = body.u16()
      body.properties()
      const clientId = body.string()
      const username = flags & 0x80 ? body.string() : undefined
      const password = flags & 0x40 ? utf8Decode(body.binary()) : undefined
      return {
        type: "connect",
        keepaliveS,
        clientId,
        ...(username === undefined ? {} : { username }),
        ...(password === undefined ? {} : { password }),
      }
    }
    case PACKET.subscribe: {
      const packetId = body.u16()
      body.properties()
      const filters: string[] = []
      while (body.left > 0) {
        filters.push(body.string())
        body.byte()
      }
      return { type: "subscribe", packetId, filters }
    }
    case PACKET.publish: {
      const qos = (first >> 1) & 3
      const topic = body.string()
      const packetId = qos > 0 ? body.u16() : undefined
      body.properties()
      return {
        type: "publish",
        topic,
        qos,
        ...(packetId === undefined ? {} : { packetId }),
        payload: body.rest(),
      }
    }
    case PACKET.puback:
      return { type: "puback", packetId: body.u16() }
    case PACKET.pingreq:
      return { type: "pingreq" }
    case PACKET.disconnect:
      return {
        type: "disconnect",
        reasonCode: body.left > 0 ? body.byte() : 0,
      }
    default:
      return { type: "other", packetType: first >> 4 }
  }
}

function writeProps(
  w: Writer,
  props: Readonly<Record<string, string | number>>
) {
  const p = new Writer()
  for (const [name, value] of Object.entries(props)) {
    const entry = Object.entries(PROPS).find(([, [n]]) => n === name)
    if (entry === undefined) throw new Error(`모르는 속성 ${name}`)
    const [idText, [, type]] = entry
    p.varint(Number(idText))
    if (type === "byte") p.byte(Number(value))
    else if (type === "u16") p.u16(Number(value))
    else if (type === "string") p.string(String(value))
    else if (type === "u32")
      p.u16(Math.floor(Number(value) / 65536)).u16(Number(value) % 65536)
    else throw new Error(`쓰지 않는 속성 꼴 ${type}`)
  }
  w.varint(p.out.length).bytes(Uint8Array.from(p.out))
}

/** 서버 쪽 패킷 쓰기 — 가짜 브로커용 */
export const serverPackets = {
  connack(
    reasonCode: number,
    props: Readonly<Record<string, string | number>> = {}
  ): Uint8Array {
    const w = new Writer().byte(0).byte(reasonCode)
    writeProps(w, props)
    return frame(PACKET.connack << 4, w)
  },
  suback(packetId: number, codes: readonly number[]): Uint8Array {
    const w = new Writer().u16(packetId).varint(0)
    for (const c of codes) w.byte(c)
    return frame(PACKET.suback << 4, w)
  },
  publish(
    topic: string,
    payload: Uint8Array,
    opts: { qos?: 0 | 1; packetId?: number; retain?: boolean } = {}
  ): Uint8Array {
    const qos = opts.qos ?? 0
    const w = new Writer().string(topic)
    if (qos > 0) w.u16(opts.packetId ?? 1)
    w.varint(0).bytes(payload)
    return frame((PACKET.publish << 4) | (qos << 1) | (opts.retain ? 1 : 0), w)
  },
  puback(packetId: number, reasonCode = 0): Uint8Array {
    return frame(
      PACKET.puback << 4,
      new Writer().u16(packetId).byte(reasonCode).varint(0)
    )
  },
  pingresp(): Uint8Array {
    return Uint8Array.from([PACKET.pingresp << 4, 0])
  },
  disconnect(reasonCode: number): Uint8Array {
    const w = new Writer().byte(reasonCode).varint(0)
    return frame(PACKET.disconnect << 4, w)
  },
}
