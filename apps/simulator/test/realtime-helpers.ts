// realtime × simulator 통합 시험 도우미(D-018) — 실제 서버(포트 0)에 realtime 브라우저 어댑터로 붙는다.
// 전송은 Node 26 전역 WebSocket · fetch(브라우저와 같은 표준 API). realtime의 시계는 가짜(앞으로 감기)이고,
// 네트워크 사건은 고정 시간이 아니라 상태를 기다린다(pump · waitFor)
import net from "node:net"
import { afterEach } from "vitest"
import { topics } from "@vso/core"
import {
  createBrowserRealtime,
  type BrowserRealtimeOptions,
  type OfficeData,
  type RealtimeClient,
  type RealtimeSnapshot,
} from "@vso/realtime/browser"
import { FLOOR } from "../src/seed.ts"
import type { SimulatorServer } from "../src/server.ts"
import { FakeClock, login, T0 } from "./helpers.ts"

const clients: RealtimeClient[] = []
const proxies: Proxy[] = []

afterEach(async () => {
  for (const c of clients.splice(0)) c.stop()
  for (const p of proxies.splice(0)) await p.close()
})

/** 관리자 화면이 구독하는 토픽 — 층 전체 기기 상태 + 아는 방마다 재실 · 예약 */
export function adminTopics(data: OfficeData | undefined): string[] {
  const rooms = data === undefined ? [] : [...data.rooms.keys()]
  return [
    topics.floorStates(FLOOR.id),
    ...rooms.flatMap((r) => [topics.occupancy(r), topics.reservation(r)]),
  ]
}

export type Rt = {
  client: RealtimeClient
  clock: FakeClock
  snap: () => RealtimeSnapshot
  snaps: RealtimeSnapshot[]
  /** 연 WebSocket 수 */
  sockets: () => number
}

export function realtime(
  server: SimulatorServer,
  over: Partial<BrowserRealtimeOptions> & { wsUrl?: string } = {}
): Rt {
  const clock = new FakeClock(T0)
  let opened = 0
  const Native = globalThis.WebSocket
  const Counting = class extends Native {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols)
      opened += 1
    }
  }
  let n = 0
  const client = createBrowserRealtime({
    wsUrl: server.wsUrl,
    httpUrl: server.httpUrl,
    credentials: async () => ({ token: await login(server, "demo-admin") }),
    topics: adminTopics,
    clock,
    random: () => 0.5,
    newCommandId: () => `rt-${++n}`,
    WebSocket: Counting as unknown as BrowserRealtimeOptions["WebSocket"],
    ...over,
  })
  const snaps: RealtimeSnapshot[] = []
  client.subscribe(() => snaps.push(client.getSnapshot()))
  clients.push(client)
  return {
    client,
    clock,
    snap: () => client.getSnapshot(),
    snaps,
    sockets: () => opened,
  }
}

const realPause = () => new Promise((r) => setTimeout(r, 5))

/**
 * 조건이 참이 될 때까지 — realtime 시계의 때가 된 타이머(0ms 적용 직전 확인 등)를 돌리고,
 * 다시 붙기를 기다리는 중이면 그 시각까지 감는다(maxAdvanceMs 안에서). 실제 시간 한도를 넘으면 실패
 */
export async function pump(
  rt: Rt,
  cond: () => boolean,
  what: string,
  opts: { maxAdvanceMs?: number; timeoutMs?: number } = {}
): Promise<void> {
  const limit = opts.maxAdvanceMs ?? 0
  const start = rt.clock.now()
  const until = performance.now() + (opts.timeoutMs ?? 8000)
  for (;;) {
    await rt.clock.advance(0)
    if (cond()) return
    const s = rt.snap()
    const next = s.connection.nextRetryAt
    if (
      s.phase === "waiting" &&
      next !== undefined &&
      next - start <= limit &&
      next > rt.clock.now()
    ) {
      await rt.clock.advance(next - rt.clock.now())
      continue
    }
    if (performance.now() > until)
      throw new Error(`기다리다 한도를 넘음: ${what} (phase ${s.phase})`)
    await realPause()
  }
}

export const isLive = (rt: Rt) => () => rt.snap().phase === "live"

/**
 * TCP 중계 — 화면과 서버 사이에 끼워 「소켓은 열린 채 아무것도 오가지 않음」(얼림)과 「붙지 못함」(거절)을 만든다.
 * 얼린 동안에는 한쪽이 닫혀도 다른 쪽에 넘기지 않는다
 */
export class Proxy {
  readonly port: number
  private readonly srv: net.Server
  private readonly pairs = new Set<[net.Socket, net.Socket]>()
  frozen = false
  refuse = false
  /** 화면 → 서버로 마지막으로 넘긴 때(performance.now) */
  lastUp = 0

  private constructor(srv: net.Server, port: number) {
    this.srv = srv
    this.port = port
  }

  static async start(target: number): Promise<Proxy> {
    const holder: { proxy?: Proxy } = {}
    const srv = net.createServer((down) => holder.proxy?.accept(down, target))
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r))
    const addr = srv.address()
    const proxy = new Proxy(
      srv,
      typeof addr === "object" && addr ? addr.port : 0
    )
    holder.proxy = proxy
    proxies.push(proxy)
    return proxy
  }

  private accept(down: net.Socket, target: number): void {
    if (this.refuse) {
      down.destroy()
      return
    }
    const up = net.connect(target, "127.0.0.1")
    const pair: [net.Socket, net.Socket] = [down, up]
    this.pairs.add(pair)
    down.on("data", (b) => {
      if (this.frozen) return
      this.lastUp = performance.now()
      up.write(b)
    })
    up.on("data", (b) => {
      if (!this.frozen) down.write(b)
    })
    const end = () => {
      if (this.frozen) return
      down.destroy()
      up.destroy()
      this.pairs.delete(pair)
    }
    down.on("close", end)
    up.on("close", end)
    down.on("error", () => {})
    up.on("error", () => {})
  }

  get wsUrl(): string {
    return `ws://127.0.0.1:${this.port}/mqtt`
  }

  /** 지금 붙어 있는 연결을 모두 끊는다(네트워크 끊김) */
  cut(): void {
    for (const [a, b] of this.pairs) {
      a.destroy()
      b.destroy()
    }
    this.pairs.clear()
  }

  async close(): Promise<void> {
    this.frozen = false
    this.cut()
    await new Promise<void>((r) => this.srv.close(() => r()))
  }
}
