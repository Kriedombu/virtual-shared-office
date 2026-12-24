// check-readme 시험 — 합성 README · 주제 파일로(실제 파일은 gate:fast의 `pnpm check:readme`가 봄)
import assert from "node:assert/strict"
import { test } from "node:test"

import {
  BUILD_LINKS_FILE,
  PENDING,
  README,
  README_HEADINGS,
  TOPICS,
  anchors,
  checkReadme,
  pendingSections,
  slug,
} from "./check-readme.mjs"

const topicFiles = Object.keys(TOPICS)
const name = (p) => p.replace(/^docs\//, "")

const readmeText = (hs = README_HEADINGS, extra = "") =>
  [
    "# 이름",
    topicFiles.map((p) => `[${name(p)}](${p})`).join(" · "),
    ...hs.map((h) => `## ${h}\n\n글`),
    extra,
  ].join("\n\n")

const topicText = (file, hs = TOPICS[file], extra = "") =>
  [
    "# 주제",
    [
      "[README로](../README.md)",
      ...topicFiles.map((p) => `[${name(p)}](./${name(p)})`),
    ].join(" · "),
    hs[0] ? `## ${hs[0]}\n\n글` : "",
    "## 사이에 낀 절\n\n글",
    ...hs.slice(1).map((h) => `## ${h}\n\n글`),
    extra,
  ].join("\n\n")

/** 합성 파일 묶음 — 바꿀 파일만 덮어씀 */
const files = (over = {}) => {
  const all = { [README]: readmeText() }
  for (const f of topicFiles) all[f] = topicText(f)
  return { ...all, ...over }
}
const run = (fs, exists = (p) => p in fs || p.startsWith("docs/judgement/")) =>
  checkReadme((p) => fs[p], exists)

test("차례대로면 통과 · 주제 파일은 사이에 다른 절이 끼어도 됨 · 코드 울타리 안 제목은 셈하지 않음", () => {
  const fs = files({
    [README]: readmeText(README_HEADINGS, "```\n## 울타리 안\n```"),
  })
  assert.deepEqual(run(fs), [])
})

test("README 두 제목의 차례를 바꾸면 빨강 · 정하지 않은 제목을 더해도 빨강", () => {
  const swapped = [...README_HEADINGS]
  ;[swapped[1], swapped[2]] = [swapped[2], swapped[1]]
  const bad = run(files({ [README]: readmeText(swapped) }))
  assert.equal(bad.length, 2)
  assert.match(bad[0], /README 2번째 제목이 「보는 곳 — 웹 · 앱」가 아닙니다/)
  const more = run(
    files({ [README]: readmeText([...README_HEADINGS, "재현 환경"]) })
  )
  assert.deepEqual(more, [
    "README에 정하지 않은 제목이 있습니다: 「재현 환경」(주제 파일로 옮김)",
  ])
})

test("주제 파일의 제목이 빠지거나 차례가 바뀌거나 파일이 없으면 빨강", () => {
  const file = "docs/운영.md"
  const hs = TOPICS[file]
  const missing = hs.filter(
    (h) => h !== "서버가 잠들거나 다시 뜰 때 처음으로 돌아가는 것"
  )
  assert.deepEqual(run(files({ [file]: topicText(file, missing) })), [
    "docs/운영.md: 제목 「서버가 잠들거나 다시 뜰 때 처음으로 돌아가는 것」가 없습니다",
  ])
  const moved = [...hs]
  ;[moved[0], moved[1]] = [moved[1], moved[0]]
  assert.match(
    run(files({ [file]: topicText(file, moved) })).join("\n"),
    /docs\/운영\.md: 제목 .+ 차례에서 벗어났습니다/
  )
  const gone = files()
  delete gone["docs/데스크톱.md"]
  assert.ok(run(gone).includes("주제 파일이 없습니다: docs/데스크톱.md"))
})

test("링크 줄에 파일이 빠지면 빨강 — README는 주제 여섯 · 주제 파일은 README까지", () => {
  const readme = readmeText().replace("[모바일.md](docs/모바일.md)", "모바일")
  assert.deepEqual(run(files({ [README]: readme })), [
    "README 맨 위 링크 줄에 docs/모바일.md가 없습니다",
  ])
  const file = "docs/설계.md"
  const topic = topicText(file).replace("[README로](../README.md) · ", "")
  assert.deepEqual(run(files({ [file]: topic })), [
    "docs/설계.md: 맨 위 링크 줄에 README.md가 없습니다",
  ])
})

test("레포 안 그림 · 링크의 파일이 없거나 앵커 제목이 없으면 빨강 · 바깥 주소는 보지 않음", () => {
  const extra = [
    "![관제](docs/screenshots/a.png)",
    '<img src="docs/screenshots/qr.png" width="110">',
    "[운영 표](docs/운영.md#서버가-잠들거나-다시-뜰-때-처음으로-돌아가는-것)",
    "[없는 절](docs/운영.md#없는-절)",
    "[바깥](https://example.invalid/x)",
    "[위로](#무엇을-만들었나)",
    "[아래](#없는-앵커)",
  ].join("\n")
  const fs = files({ [README]: readmeText(README_HEADINGS, extra) })
  const bad = run(fs, (p) => p in fs)
  assert.deepEqual(bad.sort(), [
    "README.md: README.md에 앵커 #없는-앵커 제목이 없습니다",
    "README.md: docs/운영.md에 앵커 #없는-절 제목이 없습니다",
    "README.md: 링크한 파일이 없습니다: docs/screenshots/a.png",
    "README.md: 링크한 파일이 없습니다: docs/screenshots/qr.png",
  ])
})

test("주제 파일의 `./` · `../` 링크는 그 파일 자리에서 풂", () => {
  const file = "docs/검증.md"
  const fs = files({
    [file]: topicText(
      file,
      TOPICS[file],
      "[표](./judgement/07.md) · [위](../README.md#더-보기) · [규칙](../CLAUDE.md)"
    ),
  })
  assert.deepEqual(
    run(fs, (p) => p in fs || p === "docs/judgement/07.md"),
    ["docs/검증.md: 링크한 파일이 없습니다: CLAUDE.md"]
  )
})

test("README의 EAS 빌드 주소가 모바일 파일에 없으면 빨강(design-mobile이 그 파일에서 읽음)", () => {
  const apk = "https://expo.dev/artifacts/eas/AbC-12_x.apk"
  const fs = files({ [README]: readmeText(README_HEADINGS, `[apk](${apk})`) })
  assert.deepEqual(run(fs), [
    `README의 빌드 주소가 ${BUILD_LINKS_FILE}에 없습니다: ${apk}`,
  ])
  fs[BUILD_LINKS_FILE] += `\n\n- 설치 파일: ${apk}`
  assert.deepEqual(run(fs), [])
})

test("앵커는 GitHub 꼴 — 문장 부호를 빼고 공백은 `-` · 같은 제목은 `-1`", () => {
  assert.equal(slug("보는 곳 — 웹 · 앱"), "보는-곳--웹--앱")
  assert.equal(slug("성능 기록(기기 1,000대)"), "성능-기록기기-1000대")
  assert.equal(slug("길 2 — Expo Go로 열기"), "길-2--expo-go로-열기")
  assert.deepEqual(
    [...anchors("# 가\n\n## 나\n\n```\n## 울타리\n```\n\n### 나")],
    ["가", "나", "나-1"]
  )
})

test("채울 자리 표시는 절마다 셈", () => {
  const text = `## 보는 곳\n\n${PENDING}\n${PENDING}\n\n## 3분 보는 길\n\n${PENDING}`
  assert.deepEqual(pendingSections(text), [
    ["보는 곳", 2],
    ["3분 보는 길", 1],
  ])
})
