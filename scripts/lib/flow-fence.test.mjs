// 흐름 실행기 울타리 시험 — 시간 초과 뒤 모듈의 부름이 멈추는가(flow-fence.mjs)
import assert from "node:assert/strict"
import { test } from "node:test"
import { fence, settlesWithin } from "./flow-fence.mjs"

const makeCtx = () => {
  const calls = []
  const raw = {
    name: "값",
    api: {
      reset: async () => calls.push("reset"),
    },
    waitFor(label) {
      calls.push(`waitFor ${label}`)
      return this === raw
    },
    Thing: class {
      constructor(n) {
        this.n = n
      }
    },
  }
  return { raw, calls }
}

test("끊기 전에는 그대로 — 부름 · this · 값 · new", async () => {
  const { raw, calls } = makeCtx()
  const ac = new AbortController()
  const ctx = fence(raw, ac.signal, "시험")
  assert.equal(ctx.name, "값")
  assert.equal(ctx.waitFor("a"), true)
  await ctx.api.reset()
  assert.equal(new ctx.Thing(3).n, 3)
  assert.deepEqual(calls, ["waitFor a", "reset"])
  assert.equal(ctx.waitFor, ctx.waitFor)
})

test("끊은 뒤에는 ctx 도우미 · ctx.api 부름이 곧바로 던진다", async () => {
  const { raw, calls } = makeCtx()
  const ac = new AbortController()
  const ctx = fence(raw, ac.signal, "시험")
  ac.abort()
  assert.throws(() => ctx.waitFor("b"), /모듈 시간 초과 뒤 부름/)
  assert.throws(() => ctx.api.reset(), /모듈 시간 초과 뒤 부름/)
  assert.deepEqual(calls, [])
})

test("미리 꺼내 둔 함수도 끊은 뒤에는 던진다", () => {
  const { raw } = makeCtx()
  const ac = new AbortController()
  const ctx = fence(raw, ac.signal, "시험")
  const { api } = ctx
  const wait = ctx.waitFor
  ac.abort()
  assert.throws(() => api.reset(), /모듈 시간 초과 뒤 부름/)
  assert.throws(() => wait.call(ctx, "c"), /모듈 시간 초과 뒤 부름/)
})

test("settlesWithin — 끝나면 true · 실패로 끝나도 true · 안 끝나면 false", async () => {
  assert.equal(await settlesWithin(Promise.resolve(1), 50), true)
  assert.equal(await settlesWithin(Promise.reject(new Error("x")), 50), true)
  assert.equal(await settlesWithin(new Promise(() => {}), 50), false)
})
