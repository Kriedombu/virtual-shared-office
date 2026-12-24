// 운영체제마다 갈리는 꼴 둘을 레포 전체에서 막는다(docs/desktop-os/windows.md §4 — Windows에서 gate:fast가 빨강이던 원인 꼴)
// 1 package.json 스크립트의 `KEY=값 명령`(POSIX 셸 문법 — cmd · PowerShell에서 멈춤) → `node <루트>/scripts/lib/with-env.mjs KEY=값 -- 명령`
// 2 `import(<require>.resolve(…))`처럼 절대 경로를 file URL로 바꾸지 않고 import — Windows는 `c:`를 URL 스킴으로 읽어 ERR_UNSUPPORTED_ESM_URL_SCHEME
//   → `import(pathToFileURL(…).href)`
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { test } from "node:test"

const ROOT = fileURLToPath(new URL("../..", import.meta.url))
const tracked = (...globs) =>
  execFileSync("git", ["ls-files", "--", ...globs], {
    cwd: ROOT,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean)

/** 스크립트 글에서 `KEY=값 명령` 꼴 — 명령 줄마다(&& · || · ;로 나눔) 맨 앞 */
export function envPrefixed(scripts) {
  return Object.entries(scripts).filter(([, v]) =>
    v.split(/&&|\|\||;/).some((part) => /^\s*[A-Z][A-Z0-9_]*=/.test(part))
  )
}

/** 소스에서 file URL로 바꾸지 않은 `import(… .resolve(…))` — 줄 번호 목록 */
export function rawResolveImports(src) {
  const found = []
  const re = /\bimport\(/g
  for (let m; (m = re.exec(src));) {
    // 주석 속 예시(이 파일 머리 같은)는 코드가 아니다 — 줄 앞이 // · /* · * 이면 건너뜀
    const head = src.slice(src.lastIndexOf("\n", m.index) + 1, m.index)
    if (/\/\/|^\s*\/?\*/.test(head)) continue
    // 괄호 짝을 세어 import( … ) 인자만
    let depth = 1
    let i = m.index + m[0].length
    for (; i < src.length && depth > 0; i++) {
      if (src[i] === "(") depth++
      else if (src[i] === ")") depth--
    }
    const arg = src.slice(m.index + m[0].length, i - 1)
    if (/\.resolve\(/.test(arg) && !/pathToFileURL\(/.test(arg))
      found.push(src.slice(0, m.index).split("\n").length)
  }
  return found
}

test("package.json 스크립트에 `KEY=값 명령` 꼴 없음 — with-env로", () => {
  const found = []
  for (const f of tracked("package.json", "*/package.json")) {
    const { scripts = {} } = JSON.parse(readFileSync(`${ROOT}/${f}`, "utf8"))
    for (const [k, v] of envPrefixed(scripts)) found.push(`${f} ${k}: ${v}`)
  }
  assert.deepEqual(found, [])
  // 위반 주입(합성) — 잡아야 하는 꼴과 잡지 않는 꼴
  assert.equal(envPrefixed({ a: "TZ=UTC vitest run" }).length, 1)
  assert.equal(envPrefixed({ a: "x && ENGINES=webkit node y" }).length, 1)
  assert.equal(
    envPrefixed({ a: "node scripts/lib/with-env.mjs TZ=UTC -- vitest" }).length,
    0
  )
})

test("절대 경로를 file URL 없이 import하지 않음 — pathToFileURL(…).href로", () => {
  const found = []
  for (const f of tracked("*.mjs", "*.js", "*.ts", "*.tsx")) {
    if (f.endsWith(".d.ts")) continue
    for (const line of rawResolveImports(readFileSync(`${ROOT}/${f}`, "utf8")))
      found.push(`${f}:${line}`)
  }
  assert.deepEqual(found, [])
  const wrap = (s) => `const a = 1\nawait import(${s})`
  assert.deepEqual(rawResolveImports(wrap('need.resolve("x/theme")')), [2])
  assert.deepEqual(
    rawResolveImports(wrap('createRequire(u).resolve("x")')),
    [2]
  )
  // 주석 속 예시는 잡지 않음(이 파일 머리 주석을 잡던 오탐 — CI 51478305485)
  // (예시 글은 이어 붙여 만든다 — 그대로 적으면 이 파일을 훑을 때 코드로 잡힘)
  const call = ["im", 'port(need.resolve("x"))'].join("")
  assert.deepEqual(rawResolveImports(`// ${call}`), [])
  assert.deepEqual(rawResolveImports(` *   ${call}`), [])
  assert.deepEqual(rawResolveImports(`/* ${call} */`), [])
  assert.deepEqual(rawResolveImports(`const a = 1\nawait ${call}`), [2])
  assert.deepEqual(
    rawResolveImports(wrap('pathToFileURL(require.resolve("x")).href')),
    []
  )
  assert.deepEqual(rawResolveImports(wrap('"react"')), [])
})

test("with-env — 값을 얹고 끝 코드를 그대로 · 꼴이 틀리면 2", () => {
  const run = (...a) =>
    spawnSync(process.execPath, ["scripts/lib/with-env.mjs", ...a], {
      cwd: ROOT,
      encoding: "utf8",
    })
  const ok = run(
    "VSO_WITH_ENV_A=하나",
    "--",
    `"${process.execPath}"`,
    "-e",
    "\"process.exit(process.env.VSO_WITH_ENV_A === '하나' ? 3 : 4)\""
  )
  assert.equal(ok.status, 3, ok.stderr)
  assert.equal(run("--").status, 2)
  assert.equal(run("소문자=1", "--", "node", "-v").status, 2)
  assert.equal(run("A=1", "node", "-v").status, 2)
})
