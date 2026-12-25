// check-tokens 시험(판정 표 14) — 견본은 원본(tokens.json · theme.css)에서 읽고 숫자를 손으로 적지 않는다(TK-11)
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { test } from "node:test"

import {
  buildValues,
  diffValues,
  formatValues,
  renderValues,
  staticFindings,
} from "./check-tokens.mjs"

const root = new URL("../../", import.meta.url)
const app = new URL("apps/web/package.json", root)
const tokens = JSON.parse(
  readFileSync(createRequire(app).resolve("kriedombu-ui/tokens.json"), "utf8")
)
const values = await import(new URL("packages/tokens/src/values.ts", root))
const script = readFileSync(
  new URL("check-tokens.mjs", import.meta.url),
  "utf8"
)
const theme = {
  light: { ...values.color.light },
  dark: { ...values.color.dark },
}
const input = { tokens, theme, version: "v0", seed: values.source.seed }

test("공개 진입점 둘만 · 시드를 손으로 적지 않음(TK-1 · TK-4)", () => {
  assert.deepEqual(staticFindings(script), [])
  const inner = 'readFileSync("kriedombu-ui/dist/theme/darren-values.json")'
  assert.match(staticFindings(inner).join(), /공개 진입점 밖/)
  assert.match(staticFindings('const seed = "#123abc"').join(), /손으로 적음/)
})

test("React를 막는 훅을 걸고 검사가 0 · 훅은 React를 막음(TK-2)", () => {
  const hook = ["--import", "./scripts/lib/block-react.mjs"]
  const cwd = new URL(".", root)
  execFileSync("node", [...hook, "scripts/checks/check-tokens.mjs"], { cwd })
  const blocked = spawnSync(
    "node",
    [
      ...hook.map((a) => (a.startsWith("./") ? `../../${a.slice(2)}` : a)),
      "--input-type=module",
      "-e",
      'await import("react")',
    ],
    { cwd: new URL(".", app), encoding: "utf8" }
  )
  assert.notEqual(blocked.status, 0)
  assert.match(blocked.stderr, /React를 불러왔습니다/)
})

test("견본 값이 원본과 같음(TK-11)", () => {
  const v = (t) => t.$value.value
  assert.equal(values.space["space-1"], v(tokens.space["space-1"]))
  assert.equal(values.density.compact["c-h"], v(tokens.density.compact["c-h"]))
  assert.equal(
    values.motion["motion-fast-01"],
    v(tokens.motion["motion-fast-01"])
  )
  assert.equal(
    values.fixed["sheet-handle-w"],
    v(tokens.fixed["sheet-handle-w"])
  )
  assert.equal(values.fixed["focus-max"], v(tokens.fixed["focus-max"]))
  assert.equal(values.fixed["panel-w"], v(tokens.fixed["panel-w"]))
  assert.equal(values.fixed["sheet-wide"], v(tokens.fixed["sheet-wide"]))
  // fixed는 고른 것만(z 순서 · 그 밖의 웹 최대 폭은 내지 않음 — D-050 · 가운데 한 장 폭은 D-082 · 둘러보기 카드 · 시트 최대 폭은 D-103)
  assert.deepEqual(Object.keys(values.fixed), [
    "sheet-handle-w",
    "sheet-handle-h",
    "focus-max",
    "panel-w",
    "sheet-wide",
  ])
  const css = readFileSync(new URL("packages/config/theme.css", root), "utf8")
  const accent = (mode) =>
    css.match(new RegExp(`color-scheme: ${mode};[^}]*?--accent: (#\\w+);`))[1]
  assert.equal(values.color.light.accent, accent("light"))
  assert.equal(values.color.dark.accent, accent("dark"))
})

test("단위가 px · ms 밖이면 멈춤(TK-8)", () => {
  const rem = structuredClone(tokens)
  rem.space["space-1"].$value = { value: 0.25, unit: "rem" }
  assert.throws(() => buildValues({ ...input, tokens: rem }), /space\.space-1/)
  const gone = structuredClone(tokens)
  delete gone.fixed["sheet-handle-h"]
  assert.throws(
    () => buildValues({ ...input, tokens: gone }),
    /fixed\.sheet-handle-h/
  )
})

test("입력이 바뀌면 다른 값을 이름으로 알림(TK-15 · TK-13)", () => {
  const before = buildValues(input)
  const moved = structuredClone(tokens)
  moved.density.regular["c-h"].$value.value += 1
  assert.deepEqual(
    diffValues(before, buildValues({ ...input, tokens: moved })),
    ["density.regular.c-h"]
  )
  const recolored = { ...theme, dark: { ...theme.dark, accent: "#000000" } }
  assert.deepEqual(
    diffValues(before, buildValues({ ...input, theme: recolored })),
    ["color.dark.accent"]
  )
})

test("같은 입력 두 번 → 같은 바이트(TK-16)", async () => {
  const once = await formatValues(renderValues(buildValues(input)))
  const twice = await formatValues(renderValues(buildValues(input)))
  assert.equal(once, twice)
})
