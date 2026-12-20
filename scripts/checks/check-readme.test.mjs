// check-readme 시험 — 합성 README로(실제 README는 gate:fast의 `pnpm check:readme`가 봄)
import assert from "node:assert/strict"
import { test } from "node:test"

import {
  BELOW,
  FIRST_SCREEN,
  PENDING,
  checkReadme,
  pendingSections,
} from "./check-readme.mjs"

const page = (first, below, extra = "") =>
  [
    "# 이름",
    ...first.map((h) => `## ${h}\n\n글`),
    "## 사이에 낀 절\n\n글",
    ...below.map((h) => `## ${h}\n\n글`),
    extra,
  ].join("\n\n")

const all = () => true

test("차례대로면 통과 · 사이에 다른 절이 끼어도 됨 · 코드 울타리 안 제목은 셈하지 않음", () => {
  const text = page(FIRST_SCREEN, BELOW, "```\n## 울타리 안\n```")
  assert.deepEqual(checkReadme(text, all), [])
})

test("첫 화면 두 제목의 차례를 바꾸면 빨강", () => {
  const swapped = [...FIRST_SCREEN]
  ;[swapped[1], swapped[2]] = [swapped[2], swapped[1]]
  const bad = checkReadme(page(swapped, BELOW), all)
  assert.equal(bad.length, 2)
  assert.match(bad[0], /2번째 제목이 「대표 화면」가 아닙니다/)
})

test("아래 제목이 빠지거나 차례가 바뀌거나 첫 화면보다 앞이면 빨강", () => {
  assert.match(
    checkReadme(page(FIRST_SCREEN, BELOW.slice(1)), all)[0],
    /「지원 공고 항목 대조표」가 없습니다/
  )
  const moved = [...BELOW]
  ;[moved[0], moved[1]] = [moved[1], moved[0]]
  assert.match(
    checkReadme(page(FIRST_SCREEN, moved), all).join("\n"),
    /차례에서 벗어났습니다/
  )
  const early = page([BELOW[0], ...FIRST_SCREEN], BELOW.slice(1))
  assert.ok(checkReadme(early, all).length > 0)
})

test("레포 안 그림 · 링크의 파일이 없으면 빨강 · 바깥 주소와 쪽 안 링크는 보지 않음", () => {
  const extra = [
    "![관제](docs/screenshots/a.png)",
    "[결정](./docs/decisions.md#d-001)",
    "[바깥](https://example.invalid/x)",
    "[위로](#한-줄-설명)",
  ].join("\n")
  const seen = []
  const bad = checkReadme(page(FIRST_SCREEN, BELOW, extra), (p) => {
    seen.push(p)
    return p !== "docs/screenshots/a.png"
  })
  assert.deepEqual(seen.sort(), ["docs/decisions.md", "docs/screenshots/a.png"])
  assert.deepEqual(bad, ["링크한 파일이 없습니다: docs/screenshots/a.png"])
})

test("채울 자리 표시는 절마다 셈", () => {
  const text = `## 공개 주소\n\n${PENDING}\n${PENDING}\n\n## 2-3분 시연 영상\n\n${PENDING}`
  assert.deepEqual(pendingSections(text), [
    ["공개 주소", 2],
    ["2-3분 시연 영상", 1],
  ])
})
