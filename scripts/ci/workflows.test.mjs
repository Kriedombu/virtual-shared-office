// 워크플로의 Playwright 설치는 scripts/ci/playwright-install.sh로만 — 바깥 apt 저장소 장애에 기대지 않게(검증기록 13 §11-13)
import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { test } from "node:test"

const DIR = join(import.meta.dirname, "../../.github/workflows")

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
      `${f}: scripts/ci/playwright-install.sh로 바꿉니다`
    )
  }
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
