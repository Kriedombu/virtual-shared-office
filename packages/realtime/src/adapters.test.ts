// 판정 표 04 — 어댑터(R-27): 브라우저 어댑터와 React Native 어댑터가 같은 연결 인터페이스를 따른다
// 같은 시험 묶음을 두 어댑터에 돌린다(가짜 소켓 · 가짜 fetch · 가짜 시계)
import { describe, expect, test } from "vitest"
import { adapterKind as browserKind, createBrowserRealtime } from "./browser.ts"
import type { RealtimeClient } from "./client.ts"
import {
  adapterKind as nativeKind,
  appStateLifecycle,
  createNativeRealtime,
} from "./native.ts"
import {
  FakeAppState,
  FakeBroker,
  FakeClock,
  FakeDocument,
  FakeRest,
  fakeFetch,
  fakeWebSocket,
  fullState,
  settle,
} from "./testing/fakes.ts"
import { DEVICES, TOPICS } from "./testing/harness.ts"

type Make = (deps: {
  broker: FakeBroker
  rest: FakeRest
  clock: FakeClock
}) => RealtimeClient

const common = (d: {
  broker: FakeBroker
  rest: FakeRest
  clock: FakeClock
}) => ({
  wsUrl: "ws://test.invalid/mqtt",
  httpUrl: "http://test.invalid",
  credentials: async () => ({ token: "tok-1" }),
  topics: () => TOPICS,
  clock: d.clock,
  random: () => 0.5,
  newCommandId: () => "cmd-1",
  WebSocket: fakeWebSocket(d.broker),
  fetch: fakeFetch(d.rest),
})

const ADAPTERS: [string, Make][] = [
  [
    `${browserKind} 어댑터`,
    (d) =>
      createBrowserRealtime({ ...common(d), document: new FakeDocument() }),
  ],
  [
    `${nativeKind} 어댑터`,
    (d) => createNativeRealtime({ ...common(d), appState: new FakeAppState() }),
  ],
]

async function live(make: Make) {
  const clock = new FakeClock()
  const broker = new FakeBroker()
  const rest = new FakeRest()
  broker.generation = "g1"
  rest.handler = () => ({
    status: 200,
    body: fullState("g1", DEVICES, ["room-1"]),
  })
  const client = make({ broker, rest, clock })
  client.start()
  await clock.advance(0)
  return { clock, broker, rest, client }
}

describe.each(ADAPTERS)("R-27 같은 연결 인터페이스 — %s", (_name, make) => {
  test("R-27 붙기 — 하위 프로토콜 mqtt · 바이너리 · MQTT 5 CONNECT(Keep Alive 10 · 빈 Client ID · 토큰)", async () => {
    const { broker, rest, client } = await live(make)
    const s = broker.last
    expect(s.url).toBe("ws://test.invalid/mqtt")
    expect(s.protocols).toEqual(["mqtt"])
    expect(s.binaryType).toBe("arraybuffer")
    expect(s.sent[0]).toEqual({
      type: "connect",
      keepaliveS: 10,
      clientId: "",
      username: "vso",
      password: "tok-1",
    })
    expect(s.sent[1]).toMatchObject({
      type: "subscribe",
      filters: ["vso/gen", ...TOPICS],
    })
    expect(rest.calls[0]).toEqual({
      url: "http://test.invalid/api/state",
      headers: { authorization: "Bearer tok-1" },
      cache: "no-store",
    })
    expect(client.getSnapshot().phase).toBe("live")
    expect(client.getSnapshot().connection.connectionId).toBe("conn-1")
    expect(client.getSnapshot().connection.keepalive).toEqual({
      requestedS: 10,
      appliedS: 10,
    })
  })

  test("R-27 명령 — 명령 토픽에 발행 · 응답 토픽의 접수 결과로 진행", async () => {
    const { broker, clock, client } = await live(make)
    broker.onCommand = (s, body) =>
      broker.sendTo(s, `vso/resp/${s.connectionId}/cmd-1`, {
        type: "accepted",
        generation: "g1",
        commandId: body.commandId,
        deviceId: "L1",
        seq: 1,
        duplicate: false,
      })
    expect(client.sendCommand("L1", { power: "on" })).toEqual({
      ok: true,
      commandId: "cmd-1",
      local: false,
    })
    await clock.advance(0)
    expect(broker.commands).toEqual([
      {
        topic: "vso/cmd/L1",
        body: { commandId: "cmd-1", target: { power: "on" }, generation: "g1" },
      },
    ])
    expect(client.getSnapshot().commands.get("cmd-1")?.status).toBe("accepted")
  })

  test("R-27 서버 DISCONNECT → 곧바로 스스로 닫고 1초 뒤 다시 붙기", async () => {
    const { broker, clock, client } = await live(make)
    const first = broker.last
    broker.disconnect(first, 0x98)
    await clock.advance(0)
    expect(first.closedByClient).toBe(true)
    expect(client.getSnapshot().connection.lastClose).toEqual({
      kind: "serverDisconnect",
      reasonCode: 0x98,
    })
    expect(client.getSnapshot().phase).toBe("waiting")
    await clock.advance(1000)
    expect(broker.sockets).toHaveLength(2)
    expect(client.getSnapshot().phase).toBe("live")
  })

  test("R-27 Keep Alive — 조용하면 10초 뒤 PINGREQ · PINGRESP가 10초 안에 없으면 끊김", async () => {
    const { broker, clock, client } = await live(make)
    const s = broker.last
    await clock.advance(10_000)
    expect(s.sent.filter((p) => p.type === "pingreq")).toHaveLength(1)
    expect(s.open).toBe(true)
    broker.silentPings = true
    await clock.advance(10_000)
    expect(s.sent.filter((p) => p.type === "pingreq")).toHaveLength(2)
    await clock.advance(9_999)
    expect(s.open).toBe(true)
    await clock.advance(1)
    expect(s.closedByClient).toBe(true)
    expect(client.getSnapshot().connection.lastClose).toEqual({
      kind: "pingTimeout",
    })
  })

  test("R-27 Keep Alive — 타이머가 밀려도 받는 패킷이 있으면 기한이 지난 뒤 첫 받음에 PINGREQ 하나", async () => {
    const { broker, clock } = await live(make)
    const s = broker.last
    const pings = () => s.sent.filter((p) => p.type === "pingreq").length
    // 타이머는 돌지 않고 시간만 흐름(바쁜 브라우저가 타이머를 굶김 — 검증기록 13 §11-5)
    clock.jump(9_999)
    broker.sendTo(s, "vso/gen", { type: "generation", generation: "g1" })
    await settle()
    expect(pings()).toBe(0)
    broker.silentPings = true
    clock.jump(1)
    broker.sendTo(s, "vso/gen", { type: "generation", generation: "g1" })
    await settle()
    expect(pings()).toBe(1)
    // 밀린 쉼 타이머가 뒤늦게 돌아도 두 번 보내지 않는다(PINGRESP가 늦을 때)
    await clock.advance(0)
    expect(pings()).toBe(1)
    // 판정 기한은 받을 때 보낸 PINGREQ부터 10초
    await clock.advance(9_999)
    expect(s.open).toBe(true)
    await clock.advance(1)
    expect(s.closedByClient).toBe(true)
  })
})

// 판정 표 15 MB-46 — 앱이 막 떠 currentState가 비어 있으면(null · undefined) inactive와 같게(놓지 않음 · 시계를 걸지 않음)
describe("MB-46 비어 있는 AppState", () => {
  test.each([
    [null, "inactive"],
    [undefined, "inactive"],
    ["active", "foreground"],
    ["background", "background"],
  ] as const)("%s → %s", (state, want) => {
    const appState = {
      currentState: state,
      addEventListener: () => ({ remove() {} }),
    }
    expect(appStateLifecycle(appState).current()).toBe(want)
  })
})
