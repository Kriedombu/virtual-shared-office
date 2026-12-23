// 연결 — 토큰 검증 · 연결마다의 주체와 서버가 매긴 연결 ID · 토픽 권한 · 한도(D-015)
// 화면이 보낸 Client ID · 사용자 ID · 연결 ID는 쓰지 않는다. 주체는 서버가 검증한 토큰과 지금 저장소로 만들고,
// 연결 ID는 브로커가 매긴 Client ID(Assigned Client Identifier — D-010 3번 방식 ①)다
import type { AedesPublishPacket, Client, PublishPacket } from "aedes"
import {
  authorizePublish,
  authorizeSubscribe,
  kioskRoomIds,
  principalScope,
  type Connection,
  type Principal,
} from "@vso/core"
import { REASON, type AuthResult, type BrokerHooks } from "./broker.ts"
import type { Store } from "./store.ts"
import type { TokenClaims, TokenSigner } from "./tokens.ts"
import type { TimerGroup, TimerId, Clock } from "./clock.ts"

/** 한도 — D-015(사용자 결정 2026-12-17) */
export type Limits = {
  /** MQTT 패킷 크기(바이트) — 넘으면 DISCONNECT 149 */
  readonly packetBytes: number
  /** 연결마다 초당 발행 — 넘으면 DISCONNECT 150 */
  readonly publishPerSecond: number
  /** 한 사용자(단말)의 연결 — 넘으면 CONNACK 136 */
  readonly perUser: number
  /** 한 주소의 연결 — 넘으면 CONNACK 136 */
  readonly perAddress: number
}

export const LIMITS: Limits = {
  packetBytes: 16 * 1024,
  publishPerSecond: 20,
  perUser: 5,
  perAddress: 20,
}

export type Session = {
  readonly connectionId: string
  readonly principal: Principal
  /** 같은 사람 · 같은 단말을 묶는 열쇠(`user:<ID>` · `terminal:<ID>`) */
  readonly key: string
  readonly address: string
  /** 서버가 이 연결을 받아들인 때(서버 시계 — 관리자 서버 상태 · 계약 1.7.0) */
  readonly connectedAt: number
  expTimer?: TimerId
  rateWindowStart: number
  rateCount: number
}

/** 한 사용자의 연결 수 한도 · 고른 연결 끊기의 열쇠 — 같은 요청 기록의 범위와 같은 이름(core principalScope) */
export function principalKey(p: Principal): string {
  return principalScope(p)
}

export type ConnectionDeps = {
  readonly store: () => Store
  readonly signer: () => TokenSigner
  readonly timers: () => TimerGroup
  readonly clock: Clock
  readonly limits: Limits
  /** 빈도 한도의 시계 — 실제 단조 시계(시험의 가짜 시계와 따로) */
  readonly rateNow: () => number
  /** 앞단 프록시가 붙인 X-Forwarded-For의 첫 주소를 믿을지(공개 배포에서만) */
  readonly trustProxy: boolean
  readonly onCommand: (session: Session, packet: AedesPublishPacket) => void
  /** 발행 허가에서 거절한 발행(빈도 한도 뒤 · 권한 판정) — 접수기가 권한 거절을 제어 기록에 남긴다(S-67) */
  readonly onDenied?: (
    session: Session,
    packet: PublishPacket,
    reason: string
  ) => void
  readonly log: (event: string, fields?: Record<string, unknown>) => void
}

export class Connections {
  /** 연결 ID → 그 연결 */
  readonly sessions = new Map<string, Session>()
  /** 연결 ID → aedes 연결 객체 */
  private readonly clients = new Map<string, Client>()

  private readonly deps: ConnectionDeps

  constructor(deps: ConnectionDeps) {
    this.deps = deps
  }

  /**
   * 토큰 → 주체. 서명 · 만료 · 세대 · 권한 판을 지금 저장소와 견준다(REST와 MQTT가 함께 씀).
   * 세대가 다르거나(앞 세대의 토큰) 권한 판이 다르면(권한이 바뀌었거나 단말이 폐기 · 다시 내줌) 받지 않는다
   */
  resolve(
    token: string | undefined
  ): { principal: Principal; claims: TokenClaims } | undefined {
    const claims = this.deps.signer().verify(token)
    if (claims === undefined) return undefined
    const store = this.deps.store()
    if (claims.gen !== store.generation) return undefined
    if (claims.exp <= this.deps.clock.now()) return undefined
    if (claims.typ === "user") {
      const a = store.accounts.get(claims.sub)
      if (a === undefined || a.rev !== claims.rev) return undefined
      const principal: Principal =
        a.role === "operator"
          ? { role: "operator", userId: a.userId, zoneIds: [...a.zoneIds] }
          : { role: a.role, userId: a.userId }
      return { principal, claims }
    }
    const t = store.terminals.get(claims.sub)
    if (t === undefined || t.revoked || t.rev !== claims.rev) return undefined
    return {
      principal: {
        role: "kiosk",
        terminalId: t.terminalId,
        kind: t.kind,
        roomId: t.roomId,
        // 볼 수 있는 방은 지금 저장소의 방에서(문 앞 = 맡은 방 · 층 입구 = 그 층 방 모두 — D-045)
        roomIds: kioskRoomIds(t, [...store.rooms.values()]),
        // 허용 기능은 토큰이 아니라 지금 저장소의 단말에서 읽는다(REST · MQTT 같은 주체 — AD-49)
        abilities: { ...t.abilities },
      },
      claims,
    }
  }

  private addressOf(client: Client): string {
    const req = client.req
    if (this.deps.trustProxy) {
      const fwd = req?.headers["x-forwarded-for"]
      const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim()
      if (first) return first
    }
    return req?.socket.remoteAddress ?? "unknown"
  }

  private count(pred: (s: Session) => boolean): number {
    let n = 0
    for (const s of this.sessions.values()) if (pred(s)) n += 1
    return n
  }

  private release(connectionId: string): void {
    const s = this.sessions.get(connectionId)
    if (s?.expTimer !== undefined) this.deps.timers().cancel(s.expTimer)
    this.sessions.delete(connectionId)
    this.clients.delete(connectionId)
  }

  private connection(s: Session): Connection {
    return { principal: s.principal, connectionId: s.connectionId }
  }

  hooks(): BrokerHooks {
    return {
      authenticate: (client, _username, password): AuthResult => {
        const store = this.deps.store()
        const resolved = this.resolve(password)
        if (resolved === undefined) {
          store.reject({
            at: this.deps.clock.now(),
            where: "connect",
            reason: "token",
            connectionId: client.id,
          })
          return { ok: false, returnCode: REASON.connectBadToken }
        }
        const key = principalKey(resolved.principal)
        const address = this.addressOf(client)
        const { perUser, perAddress } = this.deps.limits
        if (
          this.count((s) => s.key === key) >= perUser ||
          this.count((s) => s.address === address) >= perAddress
        ) {
          store.reject({
            at: this.deps.clock.now(),
            where: "connect",
            reason: "limit",
            connectionId: client.id,
          })
          return { ok: false, returnCode: REASON.connectLimit }
        }
        const session: Session = {
          connectionId: client.id,
          principal: resolved.principal,
          key,
          address,
          connectedAt: this.deps.clock.now(),
          rateWindowStart: this.deps.rateNow(),
          rateCount: 0,
        }
        // 붙어 있는 동안 토큰이 만료되면 끊는다(플랜 3장 3번 「만료」)
        session.expTimer = this.deps
          .timers()
          .after(resolved.claims.exp - this.deps.clock.now(), () =>
            client.disconnect({ reasonCode: REASON.disconnectExpired })
          )
        this.sessions.set(client.id, session)
        this.clients.set(client.id, client)
        client.conn.once("close", () => this.release(client.id))
        this.deps.log("connect", {
          connectionId: client.id,
          role: resolved.principal.role,
          key,
        })
        return { ok: true }
      },

      authorizePublish: (client: Client, packet: PublishPacket) => {
        const s = this.sessions.get(client.id)
        if (s === undefined) return "session"
        // 빈도 한도 — 연결마다 1초 창 안의 발행 수(첫날 확인 7a)
        const now = this.deps.rateNow()
        if (now - s.rateWindowStart >= 1000) {
          s.rateWindowStart = now
          s.rateCount = 0
        }
        s.rateCount += 1
        if (s.rateCount > this.deps.limits.publishPerSecond) {
          client.disconnect({ reasonCode: REASON.disconnectRate })
          return "rate"
        }
        const store = this.deps.store()
        const verdict = authorizePublish(
          this.connection(s),
          packet.topic,
          packet.retain,
          store.lookup,
          store.permissionContext(s.principal, this.deps.clock.now())
        )
        if (verdict.ok) return undefined
        store.reject({
          at: this.deps.clock.now(),
          where: "publish",
          reason: verdict.reason,
          connectionId: s.connectionId,
          topic: packet.topic,
        })
        this.deps.onDenied?.(s, packet, verdict.reason)
        return verdict.reason
      },

      authorizeSubscribe: (client: Client, filter: string) => {
        const s = this.sessions.get(client.id)
        if (s === undefined) return "session"
        const store = this.deps.store()
        const verdict = authorizeSubscribe(
          this.connection(s),
          filter,
          store.lookup,
          store.permissionContext(s.principal, this.deps.clock.now())
        )
        if (verdict.ok) return undefined
        store.reject({
          at: this.deps.clock.now(),
          where: "subscribe",
          reason: verdict.reason,
          connectionId: s.connectionId,
          topic: filter,
        })
        return verdict.reason
      },

      onClientPublish: (client, packet) => {
        const s = this.sessions.get(client.id)
        if (s !== undefined) this.deps.onCommand(s, packet)
      },
    }
  }

  client(connectionId: string): Client | undefined {
    return this.clients.get(connectionId)
  }

  /** 고른 연결을 곧바로 끊는다(권한 변경 · 단말 폐기) — 다른 연결은 그대로 */
  disconnectWhere(pred: (s: Session) => boolean, reasonCode: number): number {
    let n = 0
    for (const s of [...this.sessions.values()]) {
      if (!pred(s)) continue
      this.clients.get(s.connectionId)?.disconnect({ reasonCode })
      this.release(s.connectionId)
      n += 1
    }
    return n
  }
}
