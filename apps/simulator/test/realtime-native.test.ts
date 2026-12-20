// 판정 표 15 MB-5 · MB-8 · MB-45 · MB-48 · MB-49 — realtime React Native 어댑터(./native)를 실제 서버(포트 0)에 붙인다
// 전송은 Node 26 전역 WebSocket · fetch(React Native 전역과 같은 표준 API — 폴리필 없음). AppState는 가짜(앱이 넘기는 꼴 그대로),
// 시계는 가짜(앞으로 감기) · 네트워크 사건은 고정 시간이 아니라 상태를 기다린다(pump)
import { BACKGROUND_APP_RELEASE_MS } from "@vso/core"
import {
  createNativeRealtime,
  type AppStateLike,
  type NativeRealtimeOptions,
} from "@vso/realtime/native"
import { describe, expect, test } from "vitest"
import { FakeClock, generationOf, login, start, T0 } from "./helpers.ts"
import { adminTopics, isLive, pump, type Rt } from "./realtime-helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

const DEMO_LIGHT = "room-a-light-1"

/** react-native AppState 꼴 — 시험이 상태를 바꾼다 */
class FakeAppState implements AppStateLike {
  currentState: string | null | undefined = "active"
  private readonly listeners = new Set<(s: string) => void>()
  addEventListener(_type: "change", listener: (s: string) => void) {
    this.listeners.add(listener)
    return { remove: () => void this.listeners.delete(listener) }
  }
  set(s: string) {
    this.currentState = s
    for (const l of [...this.listeners]) l(s)
  }
}

function nativeRt(server: SimulatorServer) {
  const clock = new FakeClock(T0)
  const appState = new FakeAppState()
  let opened = 0
  let stateFetches = 0
  const Native = globalThis.WebSocket
  const Counting = class extends Native {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols)
      opened += 1
    }
  }
  let n = 0
  const client = createNativeRealtime({
    wsUrl: server.wsUrl,
    httpUrl: server.httpUrl,
    credentials: async () => ({ token: await login(server, "demo-admin") }),
    topics: adminTopics,
    clock,
    random: () => 0.5,
    newCommandId: () => `native-${++n}`,
    appState,
    WebSocket: Counting as unknown as NativeRealtimeOptions["WebSocket"],
    fetch: (url, init) => {
      if (/\/api\/state(?:\?|$)/.test(url)) stateFetches += 1
      return globalThis.fetch(url, init)
    },
  })
  const rt: Rt = {
    client,
    clock,
    snap: () => client.getSnapshot(),
    snaps: [],
    sockets: () => opened,
  }
  client.subscribe(() => rt.snaps.push(client.getSnapshot()))
  return { rt, appState, stateFetches: () => stateFetches }
}

/**
 * 가짜 시계를 0.5초씩 감으며 걸음마다 실제로 조금 쉰다 — 한 번에 감으면 실제 서버의 PINGRESP가 오기 전에 keepalive 시간이 지나
 * 클라이언트가 연결을 끊는다(시험이 만든 가짜 끊김)
 */
async function advanceWithServer(rt: Rt, ms: number): Promise<void> {
  const STEP_MS = 500
  for (let left = ms; left > 0; left -= STEP_MS) {
    await rt.clock.advance(Math.min(STEP_MS, left))
    await new Promise((r) => setTimeout(r, 10))
  }
}

describe("realtime ./native × simulator", () => {
  test("MB-5 · MB-8 React Native 어댑터가 실제 서버에 붙어 전체 상태 · 구독 · 명령(접수 → 반영 확인)까지 — 폴리필 없음", async () => {
    const { server } = await start()
    const { rt } = nativeRt(server)
    try {
      rt.client.start()
      await pump(rt, isLive(rt), "서버에 맞춤")
      expect(rt.snap().mode.kind).toBe("server")
      expect(rt.snap().generation).toBe(generationOf(server))
      expect(rt.snap().data?.devices.has(DEMO_LIGHT)).toBe(true)
      const r = rt.client.sendCommand(DEMO_LIGHT, { power: "on" })
      expect(r.ok).toBe(true)
      const id = r.ok ? r.commandId : ""
      await pump(
        rt,
        () => rt.snap().commands.get(id)?.status === "applied",
        "반영 확인",
        { timeoutMs: 15_000 }
      )
      const v = rt.snap().data?.devices.get(DEMO_LIGHT)?.state?.values
      expect(v !== undefined && v !== null && "power" in v && v.power).toBe(
        "on"
      )
    } finally {
      rt.client.stop()
    }
  })

  test("MB-45 · MB-48 · MB-49 뒤로 30초 안이면 그대로 · 30초면 놓음 · 돌아오면 새 연결로 1단계(전체 상태 다시 받음)부터", async () => {
    const { server } = await start()
    const { rt, appState, stateFetches } = nativeRt(server)
    try {
      rt.client.start()
      await pump(rt, isLive(rt), "서버에 맞춤")
      expect(rt.sockets()).toBe(1)
      const fetchesLive = stateFetches()

      // 30초 안에 돌아옴 — 소켓 그대로 · 다시 받지 않음 · 잠금 없음
      appState.set("background")
      await advanceWithServer(rt, BACKGROUND_APP_RELEASE_MS - 1)
      appState.set("active")
      await rt.clock.advance(0)
      expect(rt.snap().phase).toBe("live")
      expect(rt.snap().controlsLocked).toBe(false)
      expect(rt.sockets()).toBe(1)
      expect(stateFetches()).toBe(fetchesLive)

      // 30초 — 놓음
      appState.set("background")
      await advanceWithServer(rt, BACKGROUND_APP_RELEASE_MS)
      await pump(rt, () => rt.snap().phase === "released", "놓음")

      // 돌아옴 — 새 소켓 · 맞추는 동안 잠금 · 전체 상태를 다시 받아 live
      appState.set("active")
      await pump(rt, () => rt.snap().phase !== "released", "다시 붙기 시작")
      expect(rt.snap().controlsLocked).toBe(true)
      await pump(rt, isLive(rt), "다시 맞춤")
      expect(rt.sockets()).toBe(2)
      expect(stateFetches()).toBeGreaterThan(fetchesLive)
      expect(rt.snap().controlsLocked).toBe(false)
    } finally {
      rt.client.stop()
    }
  })
})
