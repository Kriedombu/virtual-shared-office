// 운영체제 표 한 곳 검사 — 운영체제를 가리는 글은 apps/desktop/platform.mjs 밖에 쓰지 않는다(사용자 2026-12-24 「운영체제 관계 없이 띄워야지」)
// 묶기 설정 · 메인 · 시험 · 사람 실행기가 운영체제 이름 · 맥 앱 꼴 · 서명 도구를 직접 쓰면 다른 운영체제 칸을 채워도 그 줄이 맥으로만 돈다
// 주석은 보지 않는다(설명에는 운영체제 이름이 나올 수 있다) — 코드 · 문자열만
import { readdirSync, readFileSync } from "node:fs"
import { dirname, join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

import { HOST, PLATFORMS, platformSpec, ZIP_PLATFORMS } from "../platform.mjs"

const here = dirname(fileURLToPath(import.meta.url))
const pkg = join(here, "..")
const root = join(pkg, "..", "..")

/** 운영체제를 가리는 글 — 이름 · 맥 앱 묶음 꼴 · Windows 실행 파일 꼴 · 서명 도구 · 운영체제 분기 */
const OS_TEXT =
  /\b(?:darwin|win32|linux)\b|\w\.app(?=["'`/\\])|Contents\/MacOS|\bcodesign\b|\w\.exe(?=["'`])|process\.platform/g

/**
 * 주석을 지운 코드에서 운영체제 글을 찾는다
 * @param {string} src
 * @returns {string[]}
 */
export function findOsText(src) {
  const code = src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1")
  return [...code.matchAll(OS_TEXT)].map((m) => m[0])
}

/**
 * @param {string} dir
 * @returns {string[]}
 */
function sources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    if (e.isDirectory()) return sources(p)
    return /\.(?:c|m)?js$/.test(e.name) ? [p] : []
  })
}

const SCANNED = [
  ...sources(join(pkg, "src")),
  ...sources(join(pkg, "test")),
  join(pkg, "forge.config.js"),
  join(pkg, "pack.mjs"),
  join(pkg, "eslint.config.js"),
  join(root, "scripts", "desktop-kiosk.mjs"),
].filter((p) => p !== fileURLToPath(import.meta.url))

describe("운영체제 글 찾기(위반 꼴)", () => {
  it.each([
    ['if (process.platform !== "x") exit()', "process.platform"],
    ['const p = "darwin"', "darwin"],
    ["runs(`win32`)", "win32"],
    ['join(out, "Kiosk.app")', "k.app"],
    ['join(app, "Contents/MacOS", name)', "Contents/MacOS"],
    ['execFileSync("codesign", [])', "codesign"],
    ['join(out, "Kiosk.exe")', "k.exe"],
  ])("%s → 빨강", (src, hit) => {
    expect(findOsText(src)).toContain(hit)
  })
  it.each([
    "// macOS(darwin)에서는 키체인",
    "/* linux · win32 칸 */ const a = 1",
    "await a.app.evaluate(() => 1)",
    'const u = "https://kiosk.vso.test" // linux',
  ])("%s → 초록(주석 · 이름이 닮은 코드)", (src) => {
    expect(findOsText(src)).toEqual([])
  })
})

describe("운영체제 표 한 곳", () => {
  it.each(SCANNED.map((p) => [relative(root, p), p]))(
    "%s — 운영체제 글 없음",
    (_name, p) => {
      expect(findOsText(readFileSync(p, "utf8"))).toEqual([])
    }
  )
  it("훑은 파일이 있음(경로가 틀려 빈 목록으로 통과하지 않게)", () => {
    expect(SCANNED.length).toBeGreaterThan(10)
  })
})

describe("운영체제 표", () => {
  it("묶기는 운영체제 셋 모두 zip", () => {
    expect(ZIP_PLATFORMS).toEqual(["darwin", "win32", "linux"])
  })
  it("표는 운영체제 셋의 칸을 가짐", () => {
    expect(Object.keys(PLATFORMS).sort()).toEqual(["darwin", "linux", "win32"])
  })
  it("채운 칸은 모든 값을 가짐", () => {
    for (const spec of Object.values(PLATFORMS)) {
      if (!spec) continue
      for (const key of [
        "bundle",
        "exe",
        "asar",
        "afterPackage",
        "checkSigned",
        "open",
      ])
        expect(typeof spec[/** @type {keyof typeof spec} */ (key)]).toBe(
          "function"
        )
      expect(spec.label).not.toBe("")
      expect(spec.forceQuit).not.toBe("")
      expect(spec.secureStore).not.toBe("")
    }
  })
  it("빈 칸은 무엇을 채울지 알리며 던짐", () => {
    const empty = Object.entries(PLATFORMS).find(([, s]) => !s)?.[0]
    if (!empty) return
    expect(() => platformSpec(empty)).toThrow(
      new RegExp(`PLATFORMS\\.${empty}을 채웁니다`)
    )
  })
  it("지금 운영체제 이름을 앎", () => {
    expect(Object.keys(PLATFORMS)).toContain(HOST)
  })
})
