// 판정 표 07 W1-14 · W1-52 · W1-53 — 화면 문구는 이 앱의 messages.ts 한 파일 · 합니다체 · 범위는 하이픈(레포 CLAUDE.md 「디자인」 · U-14 꼴)
// 「한 파일」은 린트(appParts — messages.ts 밖 한글 글 · JSX 글 금지)가 본다
import { expect, test } from "vitest"
import { messages } from "./messages.ts"
import { SCENARIOS } from "./shell/guide.ts"

/** 모든 글 — 함수는 흉내 값으로 불러 글을 얻는다 */
function texts(
  v: unknown,
  at: string,
  out: [string, string][]
): [string, string][] {
  if (typeof v === "string") out.push([at, v])
  else if (typeof v === "function")
    texts((v as (...a: unknown[]) => unknown)(8, 3, "14:03:12"), at, out)
  else if (Array.isArray(v)) v.forEach((x, i) => texts(x, `${at}[${i}]`, out))
  else if (v !== null && typeof v === "object")
    for (const [k, x] of Object.entries(v)) texts(x, `${at}.${k}`, out)
  return out
}
const all = texts(messages, "messages", [])

test("W1-14 글이 있다(빈 표 아님)", () => {
  expect(all.length).toBeGreaterThan(80)
})

test("W1-14 문장은 합니다체로 끝난다(「…다.」는 「…니다.」만)", () => {
  for (const [k, v] of all)
    for (const sentence of v.split(/(?<=[.。])\s+/))
      if (/다\.?$/.test(sentence)) expect(sentence, k).toMatch(/니다\.?$/)
})

test("W1-14 범위는 하이픈 — 물결 · 줄표(–)를 숫자 사이에 쓰지 않는다", () => {
  for (const [k, v] of all) expect(v, k).not.toMatch(/\d\s*[~～–]\s*\d/)
})

test("W1-1 · W1-11 화면에 지원자 개인 데모 표시가 있다 · 머리 배지 「함께 쓰는 데모」 · 단추 「데모 안내」", () => {
  expect(messages.demoNotice).toBe("지원자 개인 데모")
  expect(messages.shell.sharedDemo.text).toContain("지원자 개인 데모")
  expect(messages.shell.sharedDemo.badge).toBe("함께 쓰는 데모")
  expect(messages.shell.sharedDemo.open).toBe("데모 안내")
})

test("W1-52 시나리오 셋 · 시나리오마다 해 볼 것 3-5줄 · 줄마다 글과 설명 한 줄(D-065)", () => {
  const g = messages.shell.guide
  expect(SCENARIOS.map((sc) => sc.id)).toEqual(["live", "command", "flow"])
  for (const sc of SCENARIOS) {
    expect(g.scenarios[sc.id], sc.id).toBeTruthy()
    // 흐름 시나리오는 웹 몫(예약) 뒤 관리자 웹으로 이어 본다 — 앱 사이 이어 보기(D-095)라 웹 안 줄이 짧음
    expect(sc.steps.length, sc.id).toBeGreaterThanOrEqual(
      sc.id === "flow" ? 2 : 3
    )
    expect(sc.steps.length, sc.id).toBeLessThanOrEqual(5)
    for (const step of sc.steps) {
      expect(g.steps[step.id].text.length, step.id).toBeGreaterThan(0)
      expect(g.steps[step.id].check.length, step.id).toBeGreaterThan(0)
    }
  }
  expect(g.reset).toContain("04:00")
})

test("W1-53 제목 아래 설명 한 줄 — 기기 수 같은 숫자를 박지 않는다(「1초마다」의 갱신 주기는 뺌)", () => {
  const d = messages.dashboard.description
  expect(d.length).toBeGreaterThan(0)
  expect(d.replace("1초마다", "")).not.toMatch(/\d/)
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
const OLD_WORD_EXCEPT: Readonly<Record<string, readonly string[]>> = {
  // 장애 주입의 무작위 시드(난수 시드 — 다른 뜻 · D-055 「바꾸지 않은 것」)
  "messages.control.fault.randomLabel": ["시드"],
}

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
