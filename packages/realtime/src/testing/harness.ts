// 단위 시험 도우미 — 가짜 시계 · 가짜 브로커 · 가짜 REST로 RealtimeClient 하나를 띄운다
import { expect } from "vitest"
import {
  RealtimeClient,
  type RealtimeOptions,
  type RealtimeSnapshot,
} from "../client.ts"
import {
  FakeBroker,
  FakeClock,
  FakeLifecycle,
  FakeRest,
  fullState,
  type DeviceSpec,
} from "./fakes.ts"

export const DEVICES: DeviceSpec[] = [
  { id: "L1" },
  { id: "L2" },
  { id: "room-1-occ", kind: "occupancySensor", roomId: "room-1" },
]

export const TOPICS = ["vso/state/f1/+", "vso/occupancy/room-1"]

export type Harness = ReturnType<typeof harness>

export function harness(over: Partial<RealtimeOptions> = {}) {
  const clock = new FakeClock()
  const broker = new FakeBroker()
  const rest = new FakeRest()
  const lifecycle = new FakeLifecycle()
  let n = 0
  const client = new RealtimeClient({
    wsUrl: "ws://test.invalid/mqtt",
    httpUrl: "http://test.invalid",
    credentials: async () => ({ token: "tok" }),
    topics: () => TOPICS,
    socket: broker.factory,
    http: rest.http,
    clock,
    random: () => 0.5,
    newCommandId: () => `cmd-${++n}`,
    lifecycle,
    ...over,
  })
  const snaps: RealtimeSnapshot[] = []
  client.subscribe(() => snaps.push(client.getSnapshot()))
  return {
    clock,
    broker,
    rest,
    lifecycle,
    client,
    snaps,
    snap: () => client.getSnapshot(),
    /** 서버가 이 세대 · 이 기기들로 전체 상태를 낸다 */
    serve(generation: string, devices: DeviceSpec[] = DEVICES) {
      broker.generation = generation
      rest.handler = () => ({
        status: 200,
        body: fullState(generation, devices, ["room-1"]),
      })
    },
  }
}

/** 붙어 맞춤까지 끝낸다 */
export async function goLive(
  h: Harness,
  generation = "g1",
  devices: DeviceSpec[] = DEVICES
): Promise<void> {
  h.serve(generation, devices)
  h.client.start()
  await h.clock.advance(0)
  expect(h.snap().phase).toBe("live")
  expect(h.snap().generation).toBe(generation)
}

export function power(h: Harness, id: string): string | undefined {
  const v = h.snap().data?.devices.get(id)?.state?.values
  return v !== undefined && "power" in v ? v.power : undefined
}

export function version(h: Harness, id: string): number | undefined {
  return h.snap().data?.devices.get(id)?.state?.stateVersion
}

export function subscribeCount(h: Harness): number {
  return h.broker.sockets.reduce(
    (n, s) => n + s.sent.filter((p) => p.type === "subscribe").length,
    0
  )
}
