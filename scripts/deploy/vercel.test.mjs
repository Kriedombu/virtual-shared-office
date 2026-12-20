// 배포 스크립트의 빌드 결과 검사(checkBuild) 시험 — 합성 폴더로(판정 표 13 DR-4 · DR-9)
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"

import { SERVER_URL } from "./targets.mjs"
import { checkBuild } from "./vercel.mjs"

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
  assert.match(bad[2], /이 기계 주소.*assets\/index\.js/)
})
