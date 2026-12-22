// 시험 도구 FakeClock(test/helpers.ts)의 약속 — 같은 시각에 걸린 타이머는 한 번에 돌리고 서버는 그 시각마다 한 번만 기다린다.
// 타이머마다 기다리면 하루를 감는 시험(rules AR-16 등)이 기다림 15만 번으로 부하에 약해 시간 초과가 났다(D-068)
import { expect, test } from "vitest"
import { FakeClock } from "./helpers.ts"
import type { SimulatorServer } from "../src/server.ts"

test("같은 시각 타이머는 차례대로 한 번에 · 서버 기다림은 시각마다 한 번", async () => {
  const clock = new FakeClock(0)
  let idles = 0
  clock.server = {
    idle: async () => {
      idles += 1
    },
  } as unknown as SimulatorServer
  const ran: string[] = []
  clock.setTimeout(() => ran.push("a1"), 1000)
  clock.setTimeout(() => {
    ran.push("a2")
    // 그 자리에서 0ms로 건 타이머도 같은 시각 묶음에 든다
    clock.setTimeout(() => ran.push("a3"), 0)
  }, 1000)
  clock.setTimeout(() => ran.push("b"), 2000)
  clock.setTimeout(() => ran.push("late"), 5000)
  await clock.advance(3000)
  expect(ran).toEqual(["a1", "a2", "a3", "b"])
  // 시각 둘(1000 · 2000) + 감기 끝 한 번
  expect(idles).toBe(3)
  expect(clock.now()).toBe(3000)
})
