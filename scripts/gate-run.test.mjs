// gate-run — 게이트 사슬을 펼친 단계가 `pnpm gate`와 같은 차례 · 같은 수인지(단계를 빠뜨리거나 두 번 돌리지 않게)
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"

import { expandGate, tail } from "./gate-run.mjs"

const scripts = JSON.parse(
  readFileSync(join(import.meta.dirname, "..", "package.json"), "utf8")
).scripts

test("gate:run 단계 = gate:fast · gate:checks · gate 사슬을 차례대로 펼친 것", () => {
  const steps = expandGate(scripts)
  const fast = scripts["gate:fast"].split(" && ")
  assert.deepEqual(steps.slice(0, fast.length), fast)
  assert.ok(!steps.some((s) => /^pnpm gate(:fast|:checks)?$/.test(s)))
  assert.equal(new Set(steps).size, steps.length)
  assert.equal(steps.at(-1), scripts.gate.split(" && ").at(-1))
})

test("사슬이 아닌 gate 이름은 펼치지 않음 · 색 부호를 걷은 끝 줄", () => {
  const all = {
    gate: "pnpm gate:fast && pnpm x",
    "gate:fast": "pnpm a && pnpm b",
  }
  assert.deepEqual(expandGate(all), ["pnpm a", "pnpm b", "pnpm x"])
  assert.equal(tail("a\n\u001b[31mb\u001b[0m\nc\n", 2), "b\nc")
})
