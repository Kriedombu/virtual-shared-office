// MQTT 브로커 — 전달만 한다. 상태를 판단하지 않는다(설계 초안 5-4)
// 연결 인증 · 토픽 권한은 훅으로 받아 부른다(판단은 connections.ts가 core 권한 규칙으로 한다)
// aedes 2.1.0(D-006). 아래 고침과 쓰는 법은 첫날 확인(scratch/mqtt server-aedes.mjs · test-aedes.mjs)에서 직접 돌려 잰 것이다
import type { IncomingMessage, Server as HttpServer } from "node:http"
import type { Duplex } from "node:stream"
import {
  Aedes,
  type AedesPublishPacket,
  type AuthenticateError,
  type Client,
  type PublishPacket,
} from "aedes"
import { WebSocketServer, createWebSocketStream, type WebSocket } from "ws"

/**
 * Node 26 고침 — Node 26.0.0부터 `readable.read()`가 버퍼 조각 하나만 돌려준다(nodejs/node#60441).
 * aedes는 'readable' 한 번에 read(null)을 한 번만 부르므로, 한 틱에 여러 조각이 쌓이면(브라우저 · mqtt.js · ws가 그렇게 보냄)
 * CONNECT를 끝까지 읽지 못해 붙지 않는다(aedes #1181). 브로커에 넘기는 스트림의 read(null)을 「쌓인 것 전부」로 바꾼다.
 * 첫날 확인에서 이 감싸기를 빼면 붙지 않고(빨강) 넣으면 붙음(초록)을 잼 — 판정 표 S-43
 */
export function drainAllOnRead<T extends Duplex>(stream: T): T {
  const orig = stream.read.bind(stream)
  stream.read = (n?: number) =>
    n == null && stream.readableLength > 0
      ? orig(stream.readableLength)
      : orig(n)
  return stream
}

/**
 * 패킷 하나를 WebSocket 프레임 하나로 — mqtt-packet은 패킷을 머리 · 길이 · 토픽 · 본문으로 나눠 쓰고 그동안 스트림을 cork한다
 * (`writeToStream.js` — 다음 틱에 uncork). 그런데 ws `createWebSocketStream`에는 `_write`만 있어 묶인 쓰기가 다시 하나씩
 * `ws.send`로 나가 패킷 하나가 프레임 약 여섯이 됐다(관제 화면 하나가 초당 MQTT 패킷 64 · 프레임 384를 받음 — 브라우저는 프레임마다
 * 메시지 사건 · firefox는 프레임마다 프로세스 사이 전달 → CI 2코어에서 주 스레드 포화 · 검증기록 13 §11-11).
 * `_writev`를 두면 Node가 uncork 때 묶인 쓰기를 한 번에 넘긴다 → 이어 붙여 한 번 보낸다(mqtt-websocket-stream의 `_writev`와 같은 꼴).
 * MQTT over WebSocket은 패킷과 프레임 경계가 맞지 않아도 되므로(MQTT 5 6장) 받는 쪽 계약은 그대로다
 */
export function writeTogether<T extends Duplex>(stream: T): T {
  const s = stream as T & {
    _writev?: (
      chunks: { chunk: Buffer }[],
      cb: (error?: Error | null) => void
    ) => void
  }
  s._writev = (chunks, cb) => {
    const one =
      chunks.length === 1
        ? chunks[0]!.chunk
        : Buffer.concat(chunks.map((c) => c.chunk))
    // Node가 Buffer 쓰기에 넘기는 값과 같게(형 정의의 BufferEncoding에는 없음 — ws는 읽지 않음)
    stream._write(one, "buffer" as BufferEncoding, cb)
  }
  return stream
}

/** MQTT 5 이유 코드 — 쓰는 것만 */
export const REASON = {
  /** CONNACK 134 Bad User Name or Password — aedes returnCode 4가 이것으로 나감(첫날 확인) */
  connectBadToken: 4,
  /** CONNACK 136 Server unavailable — aedes returnCode 3(첫날 확인) */
  connectLimit: 3,
  /** DISCONNECT 0x87 Not authorized — 붙어 있는 동안 토큰 만료 */
  disconnectExpired: 0x87,
  /** DISCONNECT 0x8B Server shutting down — 처음 상태로(다시 뜸과 같은 길) */
  disconnectRestart: 0x8b,
  /** DISCONNECT 0x96 Message rate too high — 빈도 한도 */
  disconnectRate: 0x96,
  /** DISCONNECT 0x98 Administrative action — 권한 변경 · 단말 폐기 */
  disconnectAdmin: 0x98,
} as const

export type AuthResult =
  { readonly ok: true } | { readonly ok: false; readonly returnCode: 3 | 4 }

export type BrokerHooks = {
  /** 붙을 때 토큰 검증 · 연결 수 한도 */
  readonly authenticate: (
    client: Client,
    username: string | undefined,
    password: string | undefined
  ) => AuthResult
  /** 발행 권한 · 빈도 한도 — 거절이면 까닭 */
  readonly authorizePublish: (
    client: Client,
    packet: PublishPacket
  ) => string | undefined
  /** 구독 권한 — 거절이면 까닭 */
  readonly authorizeSubscribe: (
    client: Client,
    filter: string
  ) => string | undefined
  /** 허락된 화면 발행(명령) — 접수기로 넘긴다 */
  readonly onClientPublish: (client: Client, packet: AedesPublishPacket) => void
}

export type BrokerOptions = {
  readonly hooks: BrokerHooks
  /** 패킷 크기 한도(D-015 — 16KB) · CONNACK에 알림 */
  readonly maximumPacketSize: number
  /** Keep Alive 상한(D-010 2번 — 10초) */
  readonly keepaliveLimit: number
}

const RESP_PREFIX = "vso/resp/"

export async function createBroker(opts: BrokerOptions): Promise<Aedes> {
  const { hooks } = opts
  const broker = await Aedes.createBroker({
    maximumPacketSize: opts.maximumPacketSize,
    keepaliveLimit: opts.keepaliveLimit,
    // 붙기 전: MQTT 5만 · 화면이 보낸 Client ID를 비워 브로커가 매기게(Assigned Client Identifier — 방식 ①)
    // · 새 세션 강제(clean start · 세션 만료 0 — 끊긴 동안 쌓인 것을 몰아 주지 않음). 첫날 확인 4 · 10번
    preConnect(_client, packet, cb) {
      if (packet.protocolVersion !== 5) {
        cb(new Error("MQTT 5만 받습니다"), false)
        return
      }
      packet.clientId = ""
      packet.clean = true
      packet.properties = { ...packet.properties, sessionExpiryInterval: 0 }
      cb(null, true)
    },
    authenticate(client, username, password, done) {
      const result = hooks.authenticate(client, username, password?.toString())
      if (result.ok) {
        done(null, true)
        return
      }
      const err = new Error("연결을 받지 않았습니다") as AuthenticateError
      ;(err as { returnCode: number }).returnCode = result.returnCode
      done(err, false)
    },
    authorizePublish(client, packet, cb) {
      // 서버 안의 발행(broker.publish)은 여기를 지나지 않는다
      if (client === null) {
        cb(null)
        return
      }
      const reason = hooks.authorizePublish(client, packet)
      // QoS 1 거절은 PUBACK 135(첫날 확인 6번)
      cb(reason === undefined ? null : new Error(reason))
    },
    authorizeSubscribe(client, sub, cb) {
      // cb(err)는 연결을 끊는다. cb(null, null)은 연결을 두고 SUBACK 135만 돌려준다(첫날 확인 debug-sub)
      const reason = hooks.authorizeSubscribe(client, sub.topic)
      if (reason !== undefined) cb(null, null)
      else cb(null, sub)
    },
    authorizeForward(client, packet) {
      // 응답 토픽은 그 연결에만 — 전달 단계에서 한 번 더 막는다(D-010 3번)
      if (packet.topic.startsWith(RESP_PREFIX)) {
        const id = packet.topic.slice(RESP_PREFIX.length).split("/")[0]
        if (id !== client.id) return null
      }
      return packet
    },
  })
  broker.on("publish", (packet, client) => {
    if (client !== null) hooks.onClientPublish(client, packet)
  })
  return broker
}

export type WsOptions = {
  /** WebSocket 메시지 크기 한도 — MQTT 패킷 한도보다 넉넉히(그 사이는 브로커가 DISCONNECT 149로 끊는다) */
  readonly maxPayload: number
  /** Node 26 스트림 감싸기 — 시험의 위반 주입(S-43)에서만 끈다 */
  readonly streamFix: boolean
  /** 패킷 하나 = 프레임 하나(`writeTogether`) — 시험의 위반 주입(S-66)에서만 끈다 */
  readonly writeTogether: boolean
  /** `/mqtt` 밖에서 받을 업그레이드 경로 — 경로 → 받는 함수(쿼리는 받는 쪽이 판단 · Expo Go 개발 연결 `/message` — D-075) */
  readonly others?: Readonly<
    Record<string, (req: IncomingMessage, socket: Duplex, head: Buffer) => void>
  >
}

/** 연결들이 아직 내보내지 못한 바이트 — 연결 수 · 합 · 가장 많은 연결 */
export type BufferedBytes = {
  readonly connections: number
  readonly total: number
  readonly max: number
}

/** 같은 포트의 HTTP 서버에 MQTT over WebSocket(`/mqtt`)을 붙인다 */
export function attachWebSocket(
  httpServer: HttpServer,
  broker: Aedes,
  opts: WsOptions
): { close: () => Promise<void>; buffered: () => BufferedBytes } {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: opts.maxPayload,
    handleProtocols: (protocols) => (protocols.has("mqtt") ? "mqtt" : false),
  })
  const sockets = new Set<WebSocket>()
  const streams = new Map<WebSocket, Duplex>()
  httpServer.on("upgrade", (req: IncomingMessage, socket: Duplex, head) => {
    const url = new URL(req.url ?? "/", "http://localhost")
    const other = opts.others?.[url.pathname]
    if (other !== undefined) {
      other(req, socket, head)
      return
    }
    if (url.pathname !== "/mqtt") {
      socket.end("HTTP/1.1 404 Not Found\r\n\r\n")
      return
    }
    // 토큰을 주소(쿼리)에 싣지 않는다 — 쿼리가 있으면 업그레이드를 막는다(플랜 3장 3번 · 첫날 확인 1번)
    if (url.search !== "") {
      socket.end("HTTP/1.1 400 Bad Request\r\n\r\n")
      return
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      sockets.add(ws)
      const stream = createWebSocketStream(ws)
      streams.set(ws, stream)
      ws.on("close", () => {
        sockets.delete(ws)
        streams.delete(ws)
      })
      if (opts.writeTogether) writeTogether(stream)
      stream.on("error", () => {})
      broker.handle(opts.streamFix ? drainAllOnRead(stream) : stream, req)
    })
  })
  return {
    // 연결마다 아직 내보내지 못한 양 — 스트림 쓰기 버퍼 + WebSocket 보낼 버퍼(판정 표 17 PF-11 ①)
    buffered: () => {
      let total = 0
      let max = 0
      for (const ws of sockets) {
        const bytes = ws.bufferedAmount + (streams.get(ws)?.writableLength ?? 0)
        total += bytes
        if (bytes > max) max = bytes
      }
      return { connections: sockets.size, total, max }
    },
    close: async () => {
      for (const ws of sockets) ws.terminate()
      await new Promise<void>((resolve) => wss.close(() => resolve()))
    },
  }
}
