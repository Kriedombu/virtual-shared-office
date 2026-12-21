// D-065 — 공개 배포에 닿는 서버 글(오류 detail · 칸 오류 · 장애 이름 · 기록 글)에 API 칸 이름 · 형식 이름 · 개발 기록을 싣지 않는다
// 화면이 서버 글을 그대로 보이는 곳이 있어(관리자 웹 오류 요약 · 칸 오류) 서버 글도 화면 말로 쓴다.
// 검토 모드 전용 시험 약속(/api/review/* — rest.ts 「시험 약속」 절)은 공개 배포에 닿지 않아 보지 않는다 · config.ts는 서버를 띄울 때의 설정 오류(운영자 몫)
import { readdirSync, readFileSync } from "node:fs"
import { expect, test } from "vitest"

const SRC = new URL("../src/", import.meta.url)
const REVIEW_START = "// ── 시험 약속(계약 x-test-only"
const REVIEW_END = "export async function handleRest("

/** 공개 경로의 소스 — rest.ts는 시험 약속 절을 뺌 */
function publicSource(file: string): string {
  const src = readFileSync(new URL(file, SRC), "utf8")
  if (file !== "rest.ts") return src
  const a = src.indexOf(REVIEW_START)
  const b = src.indexOf(REVIEW_END)
  expect(a, "rest.ts 시험 약속 절 머리").toBeGreaterThan(0)
  expect(b, "rest.ts handleRest").toBeGreaterThan(a)
  return src.slice(0, a) + src.slice(b)
}

/** 한글이 든 글 조각(따옴표 · 템플릿 글 — 템플릿의 ${…} 식은 뺌) · 주석 줄은 뺌 */
function koreanLiterals(src: string): string[] {
  const code = src
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\/\*\*|\*)/.test(l))
    .join("\n")
  const out: string[] = []
  for (const m of code.matchAll(/"([^"\n]*)"|`([^`]*)`/g)) {
    const text = (m[1] ?? m[2] ?? "").replace(/\$\{[^}]*\}/g, "")
    if (/[가-힣]/.test(text)) out.push(text)
  }
  return out
}

const BANNED: readonly [string, RegExp][] = [
  ["Idempotency-Key", /Idempotency-Key/],
  ["errors[]", /errors\[\]/],
  ["ISO 8601", /ISO 8601/],
  ["판정 표", /판정 표/],
  ["판정 ID", /\b[A-Z]{1,2}\d?-\d+\b/],
  // 요청 칸 이름(minutes · revision · enabled · abilities · door …) — 영문 소문자로 시작하는 낱말
  ["API 칸 이름", /\b[a-z][A-Za-z]{2,}\b/],
]

test("D-065 공개 서버 글에 API 칸 이름 · 형식 이름 · 판정 표가 없다", () => {
  const files = readdirSync(SRC).filter(
    (f) => f.endsWith(".ts") && f !== "config.ts"
  )
  expect(files).toContain("rest.ts")
  expect(files).toContain("problems.ts")
  const found: string[] = []
  for (const f of files)
    for (const text of koreanLiterals(publicSource(f)))
      for (const [name, re] of BANNED)
        if (re.test(text)) found.push(`${f} ${name}: ${text}`)
  expect(found).toEqual([])
})
