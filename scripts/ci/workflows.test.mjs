// 워크플로의 Playwright 설치는 동작 .github/actions/playwright-install로만(그 동작이 scripts/ci/playwright-install.sh를 부름) —
// 바깥 apt 저장소 장애(검증기록 13 §11-13) · 느린 미러(§11-16 — apt 꾸러미 캐시)에 기대지 않게
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"

const DIR = join(import.meta.dirname, "../../.github/workflows")
const ACTION = join(
  import.meta.dirname,
  "../../.github/actions/playwright-install/action.yml"
)

/** 워크플로 글에서 설치 스크립트를 동작 없이 바로 부르는 줄(캐시를 건너뜀) */
export function scriptCalls(text) {
  return text
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .filter((l) => /scripts\/ci\/playwright-install\.sh/.test(l))
}

/** 워크플로 글에서 Playwright를 시스템 의존성과 함께 바로 까는 줄 */
export function directInstalls(text) {
  return text
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .filter((l) => /playwright\s+install(?:-deps|\s+[^\n]*--with-deps)/.test(l))
}

test("워크플로는 Playwright를 시스템 의존성과 함께 바로 깔지 않는다", () => {
  for (const f of readdirSync(DIR).filter((n) => /\.ya?ml$/.test(n))) {
    const bad = directInstalls(readFileSync(join(DIR, f), "utf8"))
    assert.deepEqual(
      bad,
      [],
      `${f}: 동작 ./.github/actions/playwright-install로 바꿉니다`
    )
    assert.deepEqual(
      scriptCalls(readFileSync(join(DIR, f), "utf8")),
      [],
      `${f}: 설치 스크립트를 바로 부름 — 동작 ./.github/actions/playwright-install로 바꿉니다(apt 캐시)`
    )
  }
})

test("설치 동작은 캐시를 되살리고 스크립트를 부른 바로 뒤 저장한다", () => {
  const a = readFileSync(ACTION, "utf8")
  const restore = a.indexOf("actions/cache/restore@")
  const run = a.indexOf("bash scripts/ci/playwright-install.sh")
  const save = a.indexOf("actions/cache/save@")
  assert.ok(restore >= 0 && run > restore && save > run, a)
  assert.equal(scriptCalls(a).length, 1)
  assert.deepEqual(directInstalls(a), [])
})

test("바로 까는 꼴을 잡고 스크립트 부름은 잡지 않는다", () => {
  assert.equal(
    directInstalls(
      "        run: pnpm --filter @vso/web exec playwright install --with-deps chromium"
    ).length,
    1
  )
  assert.equal(
    directInstalls("        run: npx playwright install-deps").length,
    1
  )
  assert.equal(
    directInstalls(
      "        run: bash scripts/ci/playwright-install.sh chromium"
    ).length,
    0
  )
  assert.equal(
    directInstalls(
      "      - run: pnpm --filter @vso/web exec playwright install chromium firefox"
    ).length,
    0
  )
})
