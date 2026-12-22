// 판정 표 15 MB-21 · MB-56 — Live(실시간 연결 감싸기): 인증 거절이면 연결을 멈추고 로그인 화면으로(로컬로 넘어가지 않음) · 시계와 클라이언트는 주입
// 실제 소켓 없이 가짜 클라이언트로 스냅숏만 바꾼다(같은 입력 같은 결과)
import type { RealtimeClient, RealtimeSnapshot } from "@vso/realtime"
import { describe, expect, test, vi } from "vitest"
import { Live } from "./live.ts"
import { createSessionStore, type Session } from "./session.ts"
import { office, T0 } from "./testing/office.ts"

const session: Session = {
  token: "tok-test",
  generation: "g1",
  account: { userId: "demo-user", role: "user", label: "user", name: "user" },
}

const base = {
  mode: { kind: "server" },
  phase: "connecting",
  syncing: false,
  controlsLocked: true,
  connection: {},
  commands: new Map(),
  localCommands: new Map(),
  log: [],
} as unknown as RealtimeSnapshot

/** 가짜 클라이언트 — 스냅숏을 바꾸고 구독자에게 알린다 */
function fakeClient() {
  let snap = base
  const listeners = new Set<() => void>()
  const calls = { start: 0, stop: 0 }
  const client = {
    getSnapshot: () => snap,
    subscribe: (fn: () => void) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    start: () => void calls.start++,
    stop: () => void calls.stop++,
  } as unknown as RealtimeClient
  const emit = (patch: Partial<RealtimeSnapshot>) => {
    snap = { ...snap, ...patch }
    for (const l of [...listeners]) l()
  }
  return { client, emit, calls }
}

function setup() {
  const sessions = createSessionStore()
  sessions.signIn(session)
  const fake = fakeClient()
  let made = 0
  const live = new Live({
    httpUrl: "http://sim.test",
    wsUrl: "ws://sim.test/mqtt",
    sessions,
    now: () => 1_000,
    realtime: () => {
      made++
      return fake.client
    },
  })
  live.start()
  return { sessions, live, fake, made: () => made }
}

const flush = () => new Promise<void>((r) => queueMicrotask(r))

describe("Live — 인증 거절", () => {
  test("MB-21 인증 거절이면 연결을 멈추고 로그인 화면으로 · 까닭은 만료(「로그인 시간이 끝났습니다」)", async () => {
    const { sessions, fake } = setup()
    fake.emit({ phase: "error", error: { code: "auth", status: 401 } })
    await flush()
    expect(fake.calls.stop).toBe(1)
    expect(sessions.get()).toEqual({ kind: "out", reason: "expired" })
  })

  test("MB-21 맞춘 서버 세대가 로그인 때와 다르면 까닭은 「다시 뜸」", async () => {
    const { sessions, fake } = setup()
    fake.emit({
      phase: "live",
      generation: "g2",
      data: office({ generation: "g2" }),
    })
    fake.emit({ phase: "error", error: { code: "auth", status: 401 } })
    await flush()
    expect(sessions.get()).toEqual({ kind: "out", reason: "restarted" })
    // 맞춘 세대(g2)는 세션 저장소에 적혔다 — 같은 세대로 다시 들어오면 「재시작됨」을 또 띄우지 않음(MB-51)
    sessions.signIn({ ...session, token: "tok-2", generation: "g2" })
    expect(sessions.get()).toMatchObject({ kind: "in", restarted: false })
  })

  test("MB-21 권한 거절(forbidden)은 로그인 화면으로 보내지 않는다 · 오프라인 모드으로 넘어가지 않음", async () => {
    const { sessions, fake, made } = setup()
    fake.emit({ phase: "error", error: { code: "forbidden", status: 403 } })
    await flush()
    expect(sessions.get().kind).toBe("in")
    expect(fake.calls.stop).toBe(0)
    expect(made()).toBe(1)
  })
})

describe("Live — 주입", () => {
  test("MB-56 받은 때는 주입한 시계로 · 클라이언트는 주입한 만들기로 한 번", async () => {
    vi.useFakeTimers()
    try {
      const { live, fake, made } = setup()
      fake.emit({ phase: "live", generation: "g1", data: office() })
      await vi.runAllTimersAsync()
      expect(live.getState().receivedAt).toBe(1_000)
      expect(live.getState().snap.phase).toBe("live")
      expect(made()).toBe(1)
      expect(fake.calls.start).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  test("MB-51 · MB-56 세대가 바뀐 스냅숏은 한 번 읽는 안내(generationChanged)", async () => {
    vi.useFakeTimers()
    try {
      const { live, fake } = setup()
      fake.emit({ phase: "live", generation: "g1", data: office() })
      fake.emit({
        phase: "live",
        generation: "g2",
        data: office({ generation: "g2" }),
      })
      await vi.runAllTimersAsync()
      expect(live.getState().generationChanged).toBe(true)
      live.ackGeneration()
      await vi.runAllTimersAsync()
      expect(live.getState().generationChanged).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe("Live — 운영체제 알림(판정 표 20 M-4)", () => {
  test("NT-9 맞춘 뒤 새로 생긴 이상에 notify 한 번 · 이어지는 동안 다시 부르지 않음 · 처음 맞춤은 부르지 않음", async () => {
    vi.useFakeTimers()
    try {
      const sessions = createSessionStore()
      sessions.signIn(session)
      const fake = fakeClient()
      const notes: string[] = []
      const live = new Live({
        httpUrl: "http://sim.test",
        wsUrl: "ws://sim.test/mqtt",
        sessions,
        now: () => 1_000,
        realtime: () => fake.client,
        notify: (n) => void notes.push(n.title),
      })
      live.start()
      fake.emit({ phase: "live", generation: "g1", data: office() })
      const dusty = (at: number) =>
        office({
          values: {
            "room-a-env": {
              kind: "envSensor",
              temperature: 23.4,
              humidity: 45,
              pm25: 80,
            },
          },
          reportAt: Object.fromEntries(
            [
              "room-a-light-1",
              "room-a-hvac",
              "room-a-env",
              "room-a-occ",
              "room-b-light-1",
              "lounge-light-1",
              "lounge-outlet-1",
            ].map((id) => [id, at])
          ),
        })
      fake.emit({ data: dusty(T0 + 1_000) })
      fake.emit({ data: dusty(T0 + 2_000) })
      await vi.runAllTimersAsync()
      expect(notes).toEqual(["Room A 미세먼지가 기준을 넘었습니다"])
      expect(live.getState().missed).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
