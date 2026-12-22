// 시험 도구 FakeClock(test/helpers.ts)의 약속 — 같은 시각에 걸린 타이머는 한 번에 돌리고, 그 시각에 서버 안 일이 생겼을 때만
// 서버를 끝까지 기다린다(조용한 시각은 이벤트 루프 한 바퀴만 양보). 하루를 감는 시험(rules AR-16 등)이 초마다 기다리면
// 기다림이 수만 번이라 다른 프로세스가 CPU를 쓸 때 시간 초과가 났다(D-068 · D-070)
import { expect, test } from "vitest"
import { FakeClock } from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

function fakeServer() {
  const s = { idles: 0, started: 0, busy: false }
  const server = {
    idle: async () => {
      s.idles += 1
    },
    activity: () => s.started,
    busy: () => s.busy,
  } as unknown as SimulatorServer
  return { s, server }
}

test("같은 시각 타이머는 차례대로 한 번에 · 일이 생긴 시각만 서버를 기다림", async () => {
  const clock = new FakeClock(0)
  const { s, server } = fakeServer()
  clock.server = server
  const ran: string[] = []
  clock.setTimeout(() => ran.push("a1"), 1000)
  clock.setTimeout(() => {
    ran.push("a2")
    s.started += 1 // 서버 안 일을 시작함(발행 등)
    // 그 자리에서 0ms로 건 타이머도 같은 시각 묶음에 든다
    clock.setTimeout(() => ran.push("a3"), 0)
  }, 1000)
  clock.setTimeout(() => ran.push("b"), 2000) // 조용한 시각
  clock.setTimeout(() => ran.push("late"), 5000)
  await clock.advance(3000)
  expect(ran).toEqual(["a1", "a2", "a3", "b"])
  // 일이 생긴 시각(1000) 한 번 + 감기 끝 한 번 — 조용한 2000은 기다리지 않음
  expect(s.idles).toBe(2)
  expect(clock.now()).toBe(3000)
})

test("조용한 초를 하루 감아도 서버 기다림은 끝 한 번", async () => {
  const clock = new FakeClock(0)
  const { s, server } = fakeServer()
  clock.server = server
  let ticks = 0
  const tick = () => {
    ticks += 1
    clock.setTimeout(tick, 1000)
  }
  clock.setTimeout(tick, 1000)
  await clock.advance(24 * 3600 * 1000)
  expect(ticks).toBe(24 * 3600)
  expect(s.idles).toBe(1)
})

test("끝나지 않은 일이 있으면(되돌리는 중 등) 조용한 시각이어도 기다림", async () => {
  const clock = new FakeClock(0)
  const { s, server } = fakeServer()
  clock.server = server
  s.busy = true
  clock.setTimeout(() => undefined, 1000)
  await clock.advance(1000)
  // 그 시각 한 번 + 감기 끝 한 번
  expect(s.idles).toBe(2)
})
