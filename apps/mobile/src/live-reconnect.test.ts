// 판정 표 15 MB-53 · W1-32 꼴 · D-114 — 실제 실시간 클라이언트(native 어댑터) + Live를 가짜 브로커 · 가짜 REST 위에 띄운다
// 비행기 모드 20초 → 끔(오프라인 모드 → 다시 붙음) 뒤 3단계 전체 상태가 ① 한 번 망 오류 ② 끝나지 않음(React Native Android fetch는 시간 제한이 없음)이어도
// 「동기화하는 중」에 멈추지 않고 서버 모드로 돌아온다. 처음 맞추기의 실패만 「기기 정보를 받지 못했습니다」 + 다시 시도로 멈춘다
import { PAINT_MIN_GAP_MS } from "@vso/core"
import { createNativeRealtime } from "@vso/realtime/native"
import { describe, expect, test } from "vitest"
import {
  FakeAppState,
  FakeBroker,
  FakeClock,
  FakeRest,
  fakeFetch,
  fakeWebSocket,
  fullState,
} from "../../../packages/realtime/src/testing/fakes.ts"
import { Live } from "./live.ts"
import { createSessionStore } from "./session.ts"

const DEVICES = [{ id: "L1" }, { id: "L2" }]
/** Live는 화면 알림을 그림 간격(PAINT_MIN_GAP_MS) 뒤 그림 차례(Node에서는 타이머 0)에 낸다 — 그만큼 실제 시간을 기다림 */
const painted = () => new Promise((r) => setTimeout(r, PAINT_MIN_GAP_MS * 2))

function rig() {
  const clock = new FakeClock()
  const broker = new FakeBroker()
  const rest = new FakeRest()
  const appState = new FakeAppState()
  broker.generation = "g1"
  const ok = () => ({
    status: 200,
    body: fullState("g1", DEVICES, ["room-1"]),
  })
  rest.handler = ok
  // hang이 참이면 다음 요청 하나는 끝나지 않는다(답도 오류도 없음 — 기기에서 본 꼴)
  const ctl = { hang: false }
  const base = fakeFetch(rest)
  const fetch = (url: string, init: Parameters<typeof base>[1]) => {
    if (ctl.hang) {
      ctl.hang = false
      rest.calls.push({ url, headers: { ...init.headers }, cache: init.cache })
      return new Promise<never>(() => {})
    }
    return base(url, init)
  }
  const sessions = createSessionStore()
  sessions.signIn({
    token: "tok",
    generation: "g1",
    account: {
      userId: "demo-admin",
      role: "admin",
      label: "관리자",
      name: "관리자",
    },
  })
  const live = new Live({
    httpUrl: "http://test.invalid",
    wsUrl: "ws://test.invalid/mqtt",
    sessions,
    fetch: fetch as never,
    realtime: (o) =>
      createNativeRealtime({
        ...o,
        clock,
        random: () => 0.5,
        WebSocket: fakeWebSocket(broker),
        appState,
      }),
  })
  return { clock, broker, rest, appState, live, ok, ctl }
}

/** 붙어 맞춘 뒤 비행기 모드 20초 — 오프라인 모드까지 */
async function offline(r: ReturnType<typeof rig>) {
  r.live.start()
  await r.clock.advance(0)
  await painted()
  expect(r.live.getState().snap.phase).toBe("live")
  r.broker.mode = "refuse"
  r.rest.handler = () => "network"
  r.broker.last.drop()
  await r.clock.advance(20_000)
  await painted()
  expect(r.live.getState().snap.mode.kind).toBe("local")
}

describe("다시 붙은 뒤 전체 상태(MB-53 · D-114)", () => {
  test("다시 붙은 뒤 첫 전체 상태가 망 오류여도 멈추지 않고 서버 모드로 — 오류 줄 없음", async () => {
    const r = rig()
    await offline(r)
    r.broker.mode = "accept"
    let n = 0
    r.rest.handler = () => (n++ === 0 ? "network" : r.ok())
    await r.clock.advance(31_000)
    await painted()
    const s = r.live.getState()
    expect(s.stateFailed).toBe(false)
    expect(s.snap.phase).toBe("live")
    expect(s.snap.mode.kind).toBe("server")
    expect(s.snap.data).toBeDefined()
  })

  test("다시 붙은 뒤 전체 상태가 끝나지 않으면 한도 뒤 다시 받아 서버 모드로(「동기화하는 중」에 멈추지 않음)", async () => {
    const r = rig()
    await offline(r)
    r.broker.mode = "accept"
    r.rest.handler = r.ok
    r.ctl.hang = true
    const before = r.rest.calls.length
    for (let i = 0; i < 400 && r.ctl.hang; i++) await r.clock.advance(100)
    expect(r.rest.calls.length).toBe(before + 1)
    await painted()
    expect(r.live.getState().snap.phase).toBe("fetching")
    await r.clock.advance(12_000)
    await painted()
    const s = r.live.getState()
    expect(s.stateFailed).toBe(false)
    expect(s.snap.phase).toBe("live")
    expect(s.snap.mode.kind).toBe("server")
  })

  test("처음 맞추기의 전체 상태가 망 오류면 「기기 정보를 받지 못했습니다」로 멈춤 — 다시 붙지 않음 · 오프라인 모드로 넘어가지 않음", async () => {
    const r = rig()
    r.rest.handler = () => "network"
    r.live.start()
    await r.clock.advance(0)
    await painted()
    await r.clock.advance(60_000)
    await painted()
    const s = r.live.getState()
    expect(s.stateFailed).toBe(true)
    expect(s.snap.phase).toBe("stopped")
    expect(s.snap.mode.kind).toBe("server")
    expect(r.broker.sockets).toHaveLength(1)
    expect(r.rest.calls).toHaveLength(1)
  })
})
