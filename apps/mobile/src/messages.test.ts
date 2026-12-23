// 판정 표 15 MB-10 · MB-11 — 화면 문구 한 파일
import { expect, test } from "vitest"
import { messages, ro } from "./messages.ts"

function strings(x: unknown): string[] {
  if (typeof x === "string") return [x]
  if (typeof x === "object" && x !== null)
    return Object.values(x).flatMap(strings)
  return []
}

test("MB-10 「지원자 개인 데모」 · 함께 쓰는 데모 한 줄", () => {
  expect(messages.demoNotice).toBe("지원자 개인 데모")
  expect(messages.sharedNotice).toContain("04:00")
  // M-0 위 한 줄 · 패널 끝 함께 쓰는 줄 — 어드민 · 웹 S-1과 같은 꼴(D-082)
  expect(messages.login.top).toContain(messages.demoNotice)
  expect(messages.login.shared).toContain("함께 쓰는")
})

test("MB-11 범위는 하이픈 — 물결표 · 반각 물결을 쓰지 않는다", () => {
  const all = strings(messages)
  expect(all.length).toBeGreaterThan(50)
  for (const s of all) expect(s).not.toMatch(/[~∼〜]/)
  expect(messages.control.setpointRange(16, 30)).toBe("16-30℃")
})

test("조사 (으)로 — 받침 없음 · ㄹ 받침은 「로」 · 그 밖의 받침은 「으로」(데모 계정 라벨 셋 · 검증기록 16 §5)", () => {
  for (const label of ["관리자", "운영자", "일반 사용자"]) {
    expect(messages.login.as(label)).toBe(`${label}로 들어가기`)
    expect(messages.login.signingIn(label)).toBe(`${label}로 들어가는 중입니다`)
    expect(messages.login.account(label)).toBe(`${label}로 들어와 있습니다`)
  }
  expect(ro("서울")).toBe("로")
  expect(ro("담당")).toBe("으로")
  expect(ro("손님")).toBe("으로")
  expect(ro("A")).toBe("로")
})

// D-055 · D-063 · D-065 — 옛 화면 말이 다시 생기지 않게. 사전은 docs/decisions.md D-055 「바꾼 말」 · D-063(시드 · 처음 상태로 · 걸립니다 · 사라짐) · D-065(풀었 — 「자동 해제」)
// 네 앱(web · admin · kiosk · mobile)의 messages.test.ts가 같은 목록을 쓴다 — 하나를 고치면 넷을 함께
const OLD_WORDS = [
  "까닭",
  "닿지 않",
  "다시 붙",
  "붙음",
  "붙은 시각",
  "응답 성공",
  "기준 넘",
  "다시 떠",
  "다시 뜨",
  "다시 뜬",
  "다시 뜰",
  "다시 맞추",
  "세대",
  "뜬 시각",
  "열린 연결",
  "손 조작",
  "자동화가 돌지",
  "풀림",
  "풀립니다",
  "뒤에 있는 동안",
  "맡은",
  "할 수 있는 일",
  "이름 붙인",
  "내주",
  "단말 자격",
  "꼴",
  "차례",
  "시드",
  "처음 상태",
  "걸립니다",
  "사라짐",
  "풀었",
] as const
/** 다른 뜻이라 남기는 글 — 키 경로마다 허락한 옛 말 */
const OLD_WORD_EXCEPT: Readonly<Record<string, readonly string[]>> = {}

/** 글 원문 전부 — 함수는 원문(템플릿 글)을 그대로 읽어 갈래마다의 글을 다 본다 */
function sources(
  v: unknown,
  at: string,
  out: [string, string][]
): [string, string][] {
  if (typeof v === "string") out.push([at, v])
  else if (typeof v === "function") out.push([at, v.toString()])
  else if (Array.isArray(v)) v.forEach((x, i) => sources(x, `${at}[${i}]`, out))
  else if (v !== null && typeof v === "object")
    for (const [k, x] of Object.entries(v)) sources(x, `${at}.${k}`, out)
  return out
}

test("D-063 옛 화면 말이 없다(D-055 사전 — 다른 뜻은 키를 이름 붙여 뺌)", () => {
  const found: string[] = []
  for (const [k, v] of sources(messages, "messages", []))
    for (const w of OLD_WORDS)
      if (v.includes(w) && !(OLD_WORD_EXCEPT[k] ?? []).includes(w))
        found.push(`${k} 「${w}」`)
  expect(found).toEqual([])
  // 예외 키가 실제로 있고 그 말을 품는다(키 이름이 바뀌어 예외가 헛돌지 않게)
  const all = new Map(sources(messages, "messages", []))
  for (const [k, ws] of Object.entries(OLD_WORD_EXCEPT))
    for (const w of ws) expect(all.get(k), k).toContain(w)
})

// D-065 — 데모 화면에 개발 기록(판정 표 · 판정 ID · 검증 말 · API 칸 이름 · 옛 모드 이름)을 싣지 않는다
// 네 앱(web · admin · kiosk · mobile)의 messages.test.ts가 같은 목록을 쓴다 — 하나를 고치면 넷을 함께
const INTERNAL_WORDS: readonly (readonly [string, RegExp])[] = [
  ["판정 표", /판정 표/],
  ["판정 ID(W1-22 꼴)", /\b[A-Z]{1,2}\d?-\d+\b/],
  ["확인할 것", /확인할 것/],
  ["다 봄", /다 봄/],
  ["Idempotency-Key", /Idempotency-Key/],
  ["errors[]", /errors\[\]/],
  ["ISO 8601", /ISO 8601/],
  ["로컬 시뮬레이션", /로컬 시뮬레이션/],
]

test("D-065 화면 글에 내부 기록이 없다(판정 표 · 판정 ID · 검증 말 · API 칸 이름 · 옛 모드 이름)", () => {
  const found: string[] = []
  for (const [k, v] of sources(messages, "messages", []))
    for (const [name, re] of INTERNAL_WORDS)
      if (re.test(v)) found.push(`${k} 「${name}」`)
  expect(found).toEqual([])
})
