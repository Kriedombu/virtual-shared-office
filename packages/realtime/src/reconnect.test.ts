// 판정 표 04 — 재전송 창 · 다시 붙기 간격 · 숨겨진 화면 · 로컬 시뮬레이션 · 모드(단위: 가짜 시계 · 가짜 소켓 · 가짜 visibility)
import {
  DEDUP_TTL_MS,
  RECONNECT_STEPS_MS,
  sendCommand as record,
  type CommandStatus,
} from "@vso/core"
import { describe, expect, test } from "vitest"
import { reconnectDelay } from "./backoff.ts"
import { createBrowserRealtime } from "./browser.ts"
import { mayPoll, type LocalReason, type RealtimeSnapshot } from "./client.ts"
import { createNativeRealtime } from "./native.ts"
import { shouldResend } from "./resend.ts"
import { createLocalSimulator } from "./sim.ts"
import {
  FakeAppState,
  FakeBroker,
  FakeClock,
  FakeDocument,
  FakeRest,
  fakeFetch,
  fakeWebSocket,
  fullState,
} from "./testing/fakes.ts"
import { DEVICES, goLive, harness, power, TOPICS } from "./testing/harness.ts"

const T = 1_000_000

describe("재전송 창(D-010 8번)", () => {
  const rec = (status: CommandStatus = "sent") => ({
    ...record({
      commandId: "c1",
      deviceId: "L1",
      target: { power: "on" },
      generation: "g1",
      at: T,
    }),
    status,
  })
  const ctx = {
    now: T,
    generation: "g1",
    resentCount: 0,
    publishedOnThisConnection: false,
  }

  test("R-14 처음 발행에서 30초가 지난 뒤 · 중복 기록을 지운 뒤에는 다시 보내지 않음", () => {
    expect(shouldResend(rec(), { ...ctx, now: T + 29_999 })).toBe(true)
    expect(shouldResend(rec(), { ...ctx, now: T + 30_000 })).toBe(false)
    expect(shouldResend(rec(), { ...ctx, now: T + DEDUP_TTL_MS })).toBe(false)
    // 그 밖의 조건 — 1번만 · 같은 세대만 · 다시 붙은 연결에서만 · 끝나지 않은 명령만
    expect(shouldResend(rec(), { ...ctx, resentCount: 1 })).toBe(false)
    expect(shouldResend(rec(), { ...ctx, generation: "g2" })).toBe(false)
    expect(
      shouldResend(rec(), { ...ctx, publishedOnThisConnection: true })
    ).toBe(false)
    expect(shouldResend(rec("timedOut"), ctx)).toBe(false)
    expect(shouldResend(rec("accepted"), ctx)).toBe(true)
  })

  test("R-14 기기가 잠들었다 깨어 40초 뒤 다시 붙음 → 다시 보내지 않음(시간 초과로 닫힘)", async () => {
    const h = harness()
    await goLive(h)
    expect(h.client.sendCommand("L1", { power: "on" }).ok).toBe(true)
    await h.clock.advance(0)
    expect(h.broker.commands).toHaveLength(1)
    h.broker.last.drop()
    await h.clock.advance(0)
    h.clock.jump(40_000)
    await h.clock.advance(0)
    expect(h.snap().phase).toBe("live")
    expect(h.broker.commands).toHaveLength(1)
    expect(h.snap().commands.get("cmd-1")?.status).toBe("timedOut")
    expect(h.snap().log.some((l) => l.kind === "resent")).toBe(false)
  })

  test("R-14 같은 세대로 두 번 다시 붙음 → 다시 보내기는 1번만", async () => {
    const h = harness()
    await goLive(h)
    h.broker.onCommand = (s, body) => {
      h.broker.sendTo(
        s,
        `vso/resp/${s.connectionId}/${String(body.commandId)}`,
        {
          type: "accepted",
          generation: "g1",
          commandId: body.commandId,
          deviceId: "L1",
          seq: 1,
          duplicate: h.broker.commands.length > 1,
        }
      )
    }
    h.client.sendCommand("L1", { power: "on" })
    await h.clock.advance(0)
    expect(h.snap().commands.get("cmd-1")?.status).toBe("accepted")
    h.broker.last.drop()
    await h.clock.advance(1000)
    expect(h.broker.commands).toHaveLength(2)
    h.broker.last.drop()
    await h.clock.advance(1000)
    expect(h.snap().phase).toBe("live")
    expect(h.broker.commands).toHaveLength(2)
  })
})

describe("다시 붙기 간격", () => {
  test("R-18 1 · 2 · 4 · 8 · 16 · 30초 뒤 30초마다", async () => {
    const h = harness()
    h.broker.mode = "refuse"
    h.client.start()
    const delays: number[] = []
    for (let i = 0; i < 8; i += 1) {
      await h.clock.advance(0)
      const s = h.snap()
      expect(s.phase).toBe("waiting")
      const d = (s.connection.nextRetryAt ?? 0) - h.clock.now()
      delays.push(d)
      await h.clock.advance(d)
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000])
    expect(h.broker.sockets).toHaveLength(9)
    // 붙어 맞춤이 끝나면 처음(1초)부터
    h.broker.mode = "accept"
    h.serve("g1")
    await h.clock.advance(30000)
    expect(h.snap().phase).toBe("live")
    h.broker.last.drop()
    await h.clock.advance(0)
    expect((h.snap().connection.nextRetryAt ?? 0) - h.clock.now()).toBe(1000)
  })

  test("R-18 흔들기는 ±20% 안", () => {
    for (let i = 0; i < 8; i += 1) {
      const base = RECONNECT_STEPS_MS[Math.min(i, 5)] ?? 0
      expect(reconnectDelay(i, () => 0)).toBe(Math.round(base * 0.8))
      expect(reconnectDelay(i, () => 0.999999)).toBeLessThanOrEqual(base * 1.2)
      expect(reconnectDelay(i, () => 0.999999)).toBeGreaterThan(base * 1.19)
    }
    const h = harness({ random: () => 0 })
    h.broker.mode = "refuse"
    h.client.start()
    return h.clock.advance(0).then(() => {
      expect((h.snap().connection.nextRetryAt ?? 0) - h.clock.now()).toBe(800)
    })
  })
})

function browserHarness(releaseWhenHidden = true) {
  const clock = new FakeClock()
  const broker = new FakeBroker()
  const rest = new FakeRest()
  const doc = new FakeDocument()
  broker.generation = "g1"
  rest.handler = () => ({
    status: 200,
    body: fullState("g1", DEVICES, ["room-1"]),
  })
  const client = createBrowserRealtime({
    wsUrl: "ws://test.invalid/mqtt",
    httpUrl: "http://test.invalid",
    credentials: async () => ({ token: "tok" }),
    topics: () => TOPICS,
    clock,
    random: () => 0.5,
    WebSocket: fakeWebSocket(broker),
    fetch: fakeFetch(rest),
    document: doc,
    releaseWhenHidden,
  })
  return { clock, broker, rest, doc, client }
}

describe("숨겨진 화면", () => {
  test("R-20 탭이 숨겨진 채 2분 → 연결을 놓음 · 다시 보이면 붙어 1단계부터", async () => {
    const h = browserHarness()
    h.client.start()
    await h.clock.advance(0)
    expect(h.client.getSnapshot().phase).toBe("live")
    const first = h.broker.last
    h.doc.set("hidden")
    await h.clock.advance(119_999)
    expect(first.open).toBe(true)
    await h.clock.advance(1)
    expect(first.closedByClient).toBe(true)
    expect(first.sent.at(-1)?.type).toBe("disconnect")
    expect(h.client.getSnapshot().phase).toBe("released")
    expect(h.client.getSnapshot().controlsLocked).toBe(true)
    // 놓은 동안에는 화면의 REST 주기도 멈춘다(DR-14 — 숨긴 탭이 서버를 깨워 두지 않게)
    expect(mayPoll(h.client.getSnapshot())).toBe(false)
    // 놓은 동안에는 다시 붙지 않는다
    await h.clock.advance(10 * 60_000)
    expect(h.broker.sockets).toHaveLength(1)
    h.doc.set("visible")
    await h.clock.advance(0)
    expect(h.broker.sockets).toHaveLength(2)
    expect(h.broker.last.sent.map((p) => p.type).slice(0, 2)).toEqual([
      "connect",
      "subscribe",
    ])
    expect(h.rest.calls).toHaveLength(2)
    expect(h.client.getSnapshot().phase).toBe("live")
    expect(mayPoll(h.client.getSnapshot())).toBe(true)
  })

  test("R-20 키오스크(늘 보이는 화면)는 이 규칙을 끈다", async () => {
    const h = browserHarness(false)
    h.client.start()
    await h.clock.advance(0)
    h.doc.set("hidden")
    await h.clock.advance(10 * 60_000)
    expect(h.broker.sockets).toHaveLength(1)
    expect(h.broker.last.open).toBe(true)
    expect(h.client.getSnapshot().phase).toBe("live")
  })

  test("R-20 모바일 앱 — 뒤로 가면 다시 붙기를 멈추고 30초 뒤 놓음 · inactive는 놓지 않음 · active면 1단계부터", async () => {
    const clock = new FakeClock()
    const broker = new FakeBroker()
    const rest = new FakeRest()
    const appState = new FakeAppState()
    broker.generation = "g1"
    rest.handler = () => ({
      status: 200,
      body: fullState("g1", DEVICES, ["room-1"]),
    })
    const client = createNativeRealtime({
      wsUrl: "ws://test.invalid/mqtt",
      httpUrl: "http://test.invalid",
      credentials: async () => ({ token: "tok" }),
      topics: () => TOPICS,
      clock,
      random: () => 0.5,
      WebSocket: fakeWebSocket(broker),
      fetch: fakeFetch(rest),
      appState,
    })
    client.start()
    await clock.advance(0)
    appState.set("inactive")
    await clock.advance(60_000)
    expect(broker.last.open).toBe(true)
    appState.set("active")
    appState.set("background")
    await clock.advance(29_999)
    expect(broker.last.open).toBe(true)
    await clock.advance(1)
    expect(broker.last.closedByClient).toBe(true)
    expect(client.getSnapshot().phase).toBe("released")
    appState.set("active")
    await clock.advance(0)
    expect(broker.sockets).toHaveLength(2)
    expect(client.getSnapshot().phase).toBe("live")
    // 뒤에 있는 동안 끊기면 다시 붙지 않는다
    appState.set("background")
    broker.last.drop()
    await clock.advance(25_000)
    expect(broker.sockets).toHaveLength(2)
    expect(client.getSnapshot().connection.nextRetryAt).toBeUndefined()
    appState.set("active")
    await clock.advance(0)
    expect(broker.sockets).toHaveLength(3)
    expect(client.getSnapshot().phase).toBe("live")
  })

  test("R-20 · MB-49 모바일 앱 — 뒤에 있는 동안 운영체제가 연결을 끊어도 로컬로 넘어가지 않음 · 돌아온 뒤 첫 실패부터 10초", async () => {
    const clock = new FakeClock()
    const broker = new FakeBroker()
    const rest = new FakeRest()
    const appState = new FakeAppState()
    broker.generation = "g1"
    rest.handler = () => ({
      status: 200,
      body: fullState("g1", DEVICES, ["room-1"]),
    })
    const client = createNativeRealtime({
      wsUrl: "ws://test.invalid/mqtt",
      httpUrl: "http://test.invalid",
      credentials: async () => ({ token: "tok" }),
      topics: () => TOPICS,
      clock,
      random: () => 0.5,
      WebSocket: fakeWebSocket(broker),
      fetch: fakeFetch(rest),
      appState,
      local: createLocalSimulator(),
    })
    client.start()
    await clock.advance(0)
    expect(client.getSnapshot().phase).toBe("live")
    // 홈으로 — 5초 뒤 운영체제가 TCP 연결을 끊음(갤럭시 기록) · 40초 뒤 돌아옴(점검표 P-6)
    appState.set("background")
    await clock.advance(5_000)
    broker.last.drop()
    await clock.advance(35_000)
    expect(client.getSnapshot().mode.kind).toBe("server")
    // 돌아온 첫 시도는 망이 아직 막혀 실패 → 그때부터 10초 안에는 로컬이 아님
    broker.mode = "refuse"
    appState.set("active")
    await clock.advance(9_999)
    expect(client.getSnapshot().mode.kind).toBe("server")
    expect(client.getSnapshot().phase).not.toBe("live")
    // 앞에 있는 채 10초 넘게 닿지 못하면 그때 로컬(MB-53 그대로)
    await clock.advance(1)
    expect(client.getSnapshot().mode).toEqual({
      kind: "local",
      reason: "network",
    })
  })

  test("R-20 · MB-49 모바일 앱 — 뒤에서 끊긴 뒤 돌아와 곧 붙으면 로컬 없이 서버 모드로 다시 맞춤", async () => {
    const clock = new FakeClock()
    const broker = new FakeBroker()
    const rest = new FakeRest()
    const appState = new FakeAppState()
    broker.generation = "g1"
    rest.handler = () => ({
      status: 200,
      body: fullState("g1", DEVICES, ["room-1"]),
    })
    const modes: string[] = []
    const client = createNativeRealtime({
      wsUrl: "ws://test.invalid/mqtt",
      httpUrl: "http://test.invalid",
      credentials: async () => ({ token: "tok" }),
      topics: () => TOPICS,
      clock,
      random: () => 0.5,
      WebSocket: fakeWebSocket(broker),
      fetch: fakeFetch(rest),
      appState,
      local: createLocalSimulator(),
    })
    client.subscribe(() => modes.push(client.getSnapshot().mode.kind))
    client.start()
    await clock.advance(0)
    appState.set("background")
    await clock.advance(5_000)
    broker.last.drop()
    await clock.advance(35_000)
    appState.set("active")
    await clock.advance(0)
    expect(client.getSnapshot().phase).toBe("live")
    expect(modes).not.toContain("local")
  })

  test("R-20 · MB-49 모바일 앱 — 앞에서 끊긴 지 3초에 뒤로 가면 그 셈을 버림 · 돌아와 곧 붙으면 로컬 없음", async () => {
    const clock = new FakeClock()
    const broker = new FakeBroker()
    const rest = new FakeRest()
    const appState = new FakeAppState()
    broker.generation = "g1"
    rest.handler = () => ({
      status: 200,
      body: fullState("g1", DEVICES, ["room-1"]),
    })
    const modes: string[] = []
    const client = createNativeRealtime({
      wsUrl: "ws://test.invalid/mqtt",
      httpUrl: "http://test.invalid",
      credentials: async () => ({ token: "tok" }),
      topics: () => TOPICS,
      clock,
      random: () => 0.5,
      WebSocket: fakeWebSocket(broker),
      fetch: fakeFetch(rest),
      appState,
      local: createLocalSimulator(),
    })
    client.subscribe(() => modes.push(client.getSnapshot().mode.kind))
    client.start()
    await clock.advance(0)
    broker.mode = "refuse"
    broker.last.drop()
    await clock.advance(3_000)
    appState.set("background")
    await clock.advance(40_000)
    expect(modes).not.toContain("local")
    broker.mode = "accept"
    appState.set("active")
    await clock.advance(0)
    expect(client.getSnapshot().phase).toBe("live")
    expect(modes).not.toContain("local")
  })

  // Android는 앱이 뒤에 있으면 JS 타이머가 멈출 수 있다(RN 이슈 #54534 · Doze) — 30초 놓기를 타이머 하나에만 맡기면 놓음이 일어나지 않고,
  // 돌아와도 「놓았다 돌아옴」으로 치지 않아 뒤에 있는 동안 생긴 이상을 울리거나 「n건」을 세지 못한다(검증기록 20 §5-2 · 갤럭시 C-75)
  test("R-20 · NT-12 모바일 앱 — 뒤에서 타이머가 돌지 않아도 돌아온 때 30초 넘게 뒤에 있었으면 놓은 것으로 치고 1단계부터", async () => {
    const clock = new FakeClock()
    const broker = new FakeBroker()
    const rest = new FakeRest()
    const appState = new FakeAppState()
    broker.generation = "g1"
    rest.handler = () => ({
      status: 200,
      body: fullState("g1", DEVICES, ["room-1"]),
    })
    const phases: string[] = []
    const client = createNativeRealtime({
      wsUrl: "ws://test.invalid/mqtt",
      httpUrl: "http://test.invalid",
      credentials: async () => ({ token: "tok" }),
      topics: () => TOPICS,
      clock,
      random: () => 0.5,
      WebSocket: fakeWebSocket(broker),
      fetch: fakeFetch(rest),
      appState,
    })
    client.subscribe(() => phases.push(client.getSnapshot().phase))
    client.start()
    await clock.advance(0)
    appState.set("background")
    // 뒤에 있는 40초 동안 타이머가 하나도 돌지 않음 — 돌아오는 한살이 알림이 밀린 타이머보다 먼저 옴
    clock.jump(40_000)
    phases.length = 0
    appState.set("active")
    await clock.advance(0)
    expect(phases).toContain("released")
    expect(broker.sockets).toHaveLength(2)
    expect(client.getSnapshot().phase).toBe("live")
  })

  test("R-20 · NT-12 모바일 앱 — 뒤에 있는 동안 운영체제가 연결을 끊으면 그 자리에서 놓음(뒤에서는 다시 붙지 않으므로)", async () => {
    const clock = new FakeClock()
    const broker = new FakeBroker()
    const rest = new FakeRest()
    const appState = new FakeAppState()
    broker.generation = "g1"
    rest.handler = () => ({
      status: 200,
      body: fullState("g1", DEVICES, ["room-1"]),
    })
    const client = createNativeRealtime({
      wsUrl: "ws://test.invalid/mqtt",
      httpUrl: "http://test.invalid",
      credentials: async () => ({ token: "tok" }),
      topics: () => TOPICS,
      clock,
      random: () => 0.5,
      WebSocket: fakeWebSocket(broker),
      fetch: fakeFetch(rest),
      appState,
    })
    client.start()
    await clock.advance(0)
    appState.set("background")
    await clock.advance(5_000)
    broker.last.drop()
    await clock.advance(0)
    expect(client.getSnapshot().phase).toBe("released")
    expect(mayPoll(client.getSnapshot())).toBe(false)
    appState.set("active")
    await clock.advance(0)
    expect(broker.sockets).toHaveLength(2)
    expect(client.getSnapshot().phase).toBe("live")
  })

  test("R-21 2분이 되기 전 다시 보임 → 연결 유지", async () => {
    const h = browserHarness()
    h.client.start()
    await h.clock.advance(0)
    h.doc.set("hidden")
    await h.clock.advance(119_000)
    h.doc.set("visible")
    await h.clock.advance(10 * 60_000)
    expect(h.broker.sockets).toHaveLength(1)
    expect(h.broker.last.open).toBe(true)
    expect(h.client.getSnapshot().phase).toBe("live")
  })
})

describe("로컬 시뮬레이션", () => {
  test("R-24 로컬에서 만든 명령 → 서버로 가지 않음", async () => {
    const h = harness({ local: createLocalSimulator() })
    await goLive(h)
    h.broker.mode = "refuse"
    h.broker.last.drop()
    await h.clock.advance(10_000)
    expect(h.snap().mode).toEqual({ kind: "local", reason: "network" })
    const r = h.client.sendCommand("L1", { power: "on" })
    expect(r).toEqual({ ok: true, commandId: "cmd-1", local: true })
    expect(h.snap().localCommands.get("cmd-1")?.status).toBe("applied")
    expect(h.snap().commands.size).toBe(0)
    expect(power(h, "L1")).toBe("on")
    // 서버로 간 것이 없다 — 어느 연결로도 발행하지 않음
    await h.clock.advance(60_000)
    expect(h.broker.commands).toHaveLength(0)
    expect(
      h.broker.sockets
        .flatMap((s) => s.sent)
        .filter((p) => p.type === "publish")
    ).toHaveLength(0)
  })

  test("R-25 서버 연결이 끊겼을 때 진행 중이던 서버 명령 → 로컬 명령으로 바뀌지 않음 · 시간 초과를 따름", async () => {
    const h = harness({ local: createLocalSimulator() })
    await goLive(h)
    h.client.sendCommand("L1", { power: "on" })
    await h.clock.advance(0)
    h.broker.mode = "refuse"
    h.broker.last.drop()
    await h.clock.advance(10_000)
    expect(h.snap().mode.kind).toBe("local")
    const s = h.snap()
    expect(s.commands.get("cmd-1")?.status).toBe("timedOut")
    expect(s.localCommands.size).toBe(0)
    // 로컬 계산에 들어가지 않았다
    expect(power(h, "L1")).toBe("off")
    // 서버로 돌아와도 끝난 명령은 다시 보내지 않는다
    h.broker.mode = "accept"
    h.serve("g1")
    await h.clock.advance(30_000)
    expect(h.snap().mode.kind).toBe("server")
    expect(h.broker.commands).toHaveLength(1)
  })

  test("R-26 「서버 연결」 / 「로컬 시뮬레이션 — 까닭」을 늘 낸다", async () => {
    const cases: [
      (h: ReturnType<typeof harness>) => void,
      LocalReason,
      number,
    ][] = [
      // 붙지 못함(네트워크)
      [
        (h) => {
          h.broker.mode = "refuse"
          h.broker.last.drop()
        },
        "network",
        10_000,
      ],
      // PINGRESP가 오지 않음(시간 초과) — PINGREQ 10초 · 판정 10초 뒤 · 그 뒤 10초
      [
        (h) => {
          h.broker.silentPings = true
          h.broker.mode = "hang"
        },
        "timeout",
        30_000,
      ],
      // 서버가 잠시 받지 않음(CONNACK 136)
      [
        (h) => {
          h.broker.connackCode = 0x88
          h.broker.last.drop()
        },
        "serverUnavailable",
        10_000,
      ],
    ]
    for (const [cause, reason, after] of cases) {
      const h = harness({ local: createLocalSimulator() })
      await goLive(h)
      cause(h)
      await h.clock.advance(after)
      expect(h.snap().mode).toEqual({ kind: "local", reason })
      // 돌아옴 — 서버 연결
      h.broker.mode = "accept"
      h.broker.connackCode = 0
      h.broker.silentPings = false
      await h.clock.advance(30_000)
      expect(h.snap().mode).toEqual({ kind: "server" })
      expect(h.snap().phase).toBe("live")
      const all: RealtimeSnapshot[] = h.snaps
      for (const s of all) {
        expect(s.mode).toBeDefined()
        if (s.mode.kind === "local") expect(s.mode.reason).toBe(reason)
      }
      expect(all.some((s) => s.mode.kind === "local")).toBe(true)
    }
  })
})

describe("인증 실패(단위 보조 — 실제 서버의 /api/state는 403을 내지 않음)", () => {
  test("R-22 REST 403 · CONNACK 인증 거절 → 오류 상태 · 로컬로 넘어가지 않음 · 다시 붙지 않음", async () => {
    for (const [cause, error] of [
      [
        (h: ReturnType<typeof harness>) =>
          (h.rest.handler = () => ({ status: 403 })),
        { code: "forbidden", status: 403 },
      ],
      [
        (h: ReturnType<typeof harness>) => (h.broker.connackCode = 0x87),
        { code: "auth", reasonCode: 0x87 },
      ],
    ] as const) {
      const h = harness({ local: createLocalSimulator() })
      h.serve("g1")
      cause(h)
      h.client.start()
      await h.clock.advance(0)
      expect(h.snap().phase).toBe("error")
      expect(h.snap().error).toEqual(error)
      await h.clock.advance(5 * 60_000)
      expect(h.snap().mode).toEqual({ kind: "server" })
      expect(h.broker.sockets).toHaveLength(1)
    }
  })
})

describe("새 토큰으로 곧바로 다시 붙기(판정 표 11 사람이 정할 것 5번 — 키오스크 갱신)", () => {
  test("R-19 · KI-12 renewLink — 옛 연결을 닫고 기다림 없이 새 토큰으로 CONNECT · 데이터 그대로 · 기다림(waiting) 없음 · 다시 맞춤", async () => {
    let n = 0
    const h = harness({
      credentials: async () => ({ token: `tok-${++n}` }),
      local: createLocalSimulator(),
    })
    await goLive(h)
    const before = h.snap().data
    expect(before).toBeDefined()
    const first = h.broker.last
    h.snaps.length = 0
    h.client.renewLink()
    await h.clock.advance(0)
    expect(first.closedByClient).toBe(true)
    expect(h.broker.sockets).toHaveLength(2)
    const connect = h.broker.last.sent.find((p) => p.type === "connect")
    expect(connect).toMatchObject({ type: "connect", password: "tok-2" })
    expect(h.snap().phase).toBe("live")
    expect(h.snap().mode).toEqual({ kind: "server" })
    // 사이 스냅숏에 기다림 · 데이터 없음 · 로컬이 없음(끊김으로 치지 않음)
    expect(h.snaps.some((s) => s.phase === "waiting")).toBe(false)
    expect(h.snaps.every((s) => s.data !== undefined)).toBe(true)
    expect(h.snaps.some((s) => s.syncing)).toBe(true)
    expect(h.snaps.every((s) => s.mode.kind === "server")).toBe(true)
    // 옛 연결이 늦게 닫혀도(서버 끊음) 아무 일 없음
    first.drop()
    await h.clock.advance(60_000)
    expect(h.broker.sockets).toHaveLength(2)
    expect(h.snap().phase).toBe("live")
  })

  test("R-19 · KI-12 renewLink — 붙어 있지 않으면(오류) reconnect와 같음 · 멈춘 뒤에는 아무것도 하지 않음", async () => {
    const h = harness()
    h.serve("g1")
    h.broker.connackCode = 0x87
    h.client.start()
    await h.clock.advance(0)
    expect(h.snap().phase).toBe("error")
    h.broker.connackCode = 0
    h.client.renewLink()
    await h.clock.advance(0)
    expect(h.snap().phase).toBe("live")
    expect(h.snap().error).toBeUndefined()
    h.client.stop()
    h.client.renewLink()
    await h.clock.advance(0)
    expect(h.broker.sockets).toHaveLength(2)
    expect(h.snap().phase).toBe("stopped")
  })
})
