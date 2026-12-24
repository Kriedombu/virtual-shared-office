// 배포 스크립트의 빌드 결과 검사(checkBuild) 시험 — 합성 폴더로(판정 표 13 DR-4 · DR-9)
import assert from "node:assert/strict"
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"

import { SERVER_URL } from "./targets.mjs"
import { checkBuild, moveIgnoredAssets, vercelIgnored } from "./vercel.mjs"

function dist({ html, js }) {
  const dir = mkdtempSync(join(tmpdir(), "vso-deploy-"))
  mkdirSync(join(dir, "assets"))
  writeFileSync(join(dir, "index.html"), html)
  writeFileSync(join(dir, "assets/index.js"), js)
  return dir
}

const HTML = '<script type="module" src="/assets/index.js"></script>'

test("서버 주소가 든 번들 · 인라인 스크립트 없음이면 통과", () => {
  assert.deepEqual(
    checkBuild(dist({ html: HTML, js: `const u="${SERVER_URL}"` })),
    []
  )
})

test("인라인 스크립트 · 서버 주소 없음 · 이 기계 주소가 있으면 빨강", () => {
  const bad = checkBuild(
    dist({
      html: `${HTML}<script>window.x=1</script>`,
      js: 'const u="http://127.0.0.1:8787"',
    })
  )
  assert.equal(bad.length, 3)
  assert.match(bad[0], /인라인 스크립트 1개/)
  assert.match(bad[1], /서버 주소/)
  assert.match(bad[2], /이 기계 주소.*assets[\\/]index\.js/)
})

// D-068 — 모바일 웹 내보내기의 assets/__node_modules/.pnpm/… 은 Vercel CLI가 올리지 않아 글꼴 대신 HTML이 왔다
const FONT =
  "assets/__node_modules/.pnpm/font@1.0.0/node_modules/font/static/Font-Regular.0a1b.otf"

test("Vercel 기본 무시 목록 — node_modules · .pnp* 마디 · .yarn/cache", () => {
  assert.equal(vercelIgnored(FONT), true)
  assert.equal(vercelIgnored("assets/__node_modules/x.png"), false)
  assert.equal(vercelIgnored("assets/.pnpm/x.png"), true)
  assert.equal(vercelIgnored(".yarn/cache/x.zip"), true)
  assert.equal(vercelIgnored("assets/index.js"), false)
})

function mobileDist() {
  const dir = dist({
    html: HTML,
    js: `const u="${SERVER_URL}";m.exports={uri:"/${FONT}"}`,
  })
  mkdirSync(join(dir, FONT, ".."), { recursive: true })
  writeFileSync(join(dir, FONT), "otf")
  return dir
}

test("무시되는 자산이 있으면 빨강 — 올릴 목록에서 빠짐 · 번들이 부르는 파일 없음", () => {
  const bad = checkBuild(mobileDist())
  assert.equal(bad.length, 2)
  assert.match(bad[0], /Vercel이 올리지 않을 파일 1개/)
  assert.match(bad[1], /번들이 부르는 자산 1개/)
})

test("moveIgnoredAssets — 옮기고 번들 주소를 바꾼 뒤 통과", () => {
  const dir = mobileDist()
  assert.equal(moveIgnoredAssets(dir), 1)
  const to =
    "assets/__node_modules/dot-pnpm/font@1.0.0/nm/font/static/Font-Regular.0a1b.otf"
  assert.equal(readFileSync(join(dir, to), "utf8"), "otf")
  assert.equal(existsSync(join(dir, "assets/__node_modules/.pnpm")), false)
  assert.match(
    readFileSync(join(dir, "assets/index.js"), "utf8"),
    new RegExp(to)
  )
  assert.deepEqual(checkBuild(dir), [])
})

test("go/ 네이티브 번들(Expo Go 길 2 · D-074) — 개발 서버용 /assets/ 글은 자산 검사에서 뺌 · 이 기계 주소는 그대로 빨강", () => {
  const dir = dist({ html: HTML, js: `const u="${SERVER_URL}"` })
  const native = join(dir, "go/_expo/static/js/android")
  mkdirSync(native, { recursive: true })
  writeFileSync(
    join(native, "index-a.js"),
    `const u="${SERVER_URL}";a={httpServerLocation:"/assets/__node_modules/x/assets"}`
  )
  assert.deepEqual(checkBuild(dir), [])
  writeFileSync(
    join(native, "index-a.js"),
    `const u="${SERVER_URL}";const l="http://127.0.0.1:8787"`
  )
  const bad = checkBuild(dir)
  assert.equal(bad.length, 1)
  assert.match(bad[0], /이 기계 주소/)
})
