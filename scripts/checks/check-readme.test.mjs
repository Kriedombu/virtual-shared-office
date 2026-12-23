// check-readme 시험 — 합성 README로(실제 README는 gate:fast의 `pnpm check:readme`가 봄)
import assert from "node:assert/strict"
import { test } from "node:test"

import {
  OPEN,
  PENDING,
  SECTIONS,
  SUBTOPICS,
  VIEW_MUST,
  checkReadme,
  pendingSections,
  visibleLines,
} from "./check-readme.mjs"

const fold = (name) =>
  `<details>\n<summary>${name}</summary>\n\n| 칸 | 값 |\n| --- | --- |\n| 가 | 나 |\n\n</details>`

const page = (sections = SECTIONS, subtopics = SUBTOPICS, extra = "") =>
  [
    "# 이름",
    ...sections.map((h, i) => {
      const body = i < OPEN ? "펼친 글" : ""
      const view =
        h === SECTIONS[1]
          ? `| 앱 | 주소 |\n| --- | --- |\n${VIEW_MUST.map((v) => `| 줄 | ${v} |`).join("\n")}`
          : ""
      return [`## ${h}`, body, view, ...(subtopics[h] ?? []).map(fold)]
        .filter(Boolean)
        .join("\n\n")
    }),
    extra,
  ].join("\n\n")

const all = () => true

test("차례대로면 통과 · 코드 울타리 안 제목 · summary는 셈하지 않음", () => {
  const text = page(SECTIONS, SUBTOPICS, "```\n## 울타리 안\n<details>\n```")
  assert.deepEqual(checkReadme(text, all), [])
})

test("대주제 두 제목의 차례를 바꾸면 빨강 · 대주제가 늘면 빨강", () => {
  const swapped = [...SECTIONS]
  ;[swapped[4], swapped[5]] = [swapped[5], swapped[4]]
  const bad = checkReadme(page(swapped), all)
  assert.match(bad[0], /5번째 대주제가 「설계」가 아닙니다/)
  assert.match(
    checkReadme(page([...SECTIONS, "덧붙인 절"]), all).join("\n"),
    /많습니다: 「덧붙인 절」/
  )
})

test("소주제가 빠지거나 차례가 바뀌거나 다른 대주제로 가면 빨강", () => {
  const missing = { ...SUBTOPICS, 검증: SUBTOPICS.검증.slice(1) }
  assert.match(
    checkReadme(page(SECTIONS, missing), all).join("\n"),
    /「검증」에 소주제 「AI 결과물 검증 사례」가 없습니다/
  )
  const moved = { ...SUBTOPICS, 설계: [...SUBTOPICS.설계].reverse() }
  assert.match(
    checkReadme(page(SECTIONS, moved), all).join("\n"),
    /차례에서 벗어났습니다/
  )
})

test("「보는 곳」 펼친 부분에 모바일 · 데스크톱이 없거나 접혀 있으면 빨강", () => {
  const text = page().replace("| 줄 | pnpm desktop:kiosk |", "")
  assert.match(
    checkReadme(text, all).join("\n"),
    /펼친 부분에 「pnpm desktop:kiosk」가 없습니다/
  )
})

test("접기 꼴 — details 짝이 안 맞거나 summary 뒤가 빈 줄이 아니면 빨강", () => {
  const broken = page().replace(
    "<summary>게이트</summary>\n\n",
    "<summary>게이트</summary>\n"
  )
  assert.match(checkReadme(broken, all).join("\n"), /빈 줄이 아닙니다/)
  assert.match(
    checkReadme(page() + "\n\n<details>", all).join("\n"),
    /맞지 않습니다/
  )
})

test("펼쳐 보이는 줄 — 접은 몸글은 빼고 summary는 한 줄", () => {
  const text = `## 가\n\n글\n\n${fold("나")}`
  assert.deepEqual(visibleLines(text), [
    "## 가",
    "",
    "글",
    "",
    "<summary>나</summary>",
  ])
})

test("레포 안 그림 · 링크 · img의 파일이 없으면 빨강 · 바깥 주소와 쪽 안 링크는 보지 않음", () => {
  const extra = [
    "![관제](docs/screenshots/a.png)",
    '<img src="docs/screenshots/b.png" width="120">',
    "[결정](./docs/decisions.md#d-001)",
    "[바깥](https://example.invalid/x)",
    "[위로](#설계)",
  ].join("\n")
  const seen = []
  const bad = checkReadme(page(SECTIONS, SUBTOPICS, extra), (p) => {
    seen.push(p)
    return p !== "docs/screenshots/a.png"
  })
  assert.deepEqual(
    seen.sort(),
    [
      "docs/decisions.md",
      "docs/screenshots/a.png",
      "docs/screenshots/b.png",
    ].sort()
  )
  assert.deepEqual(bad, ["링크한 파일이 없습니다: docs/screenshots/a.png"])
})

test("채울 자리 표시는 절마다 셈", () => {
  const text = `## 3분 보는 길\n\n${PENDING}\n${PENDING}\n\n## 핵심 시나리오 3개\n\n${PENDING}`
  assert.deepEqual(pendingSections(text), [
    ["3분 보는 길", 2],
    ["핵심 시나리오 3개", 1],
  ])
})
