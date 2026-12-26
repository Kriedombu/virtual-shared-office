// 판정 표 10 AD-9 · AD-13 · AD-14 — 화면 문구는 이 앱의 messages.ts 한 파일 · 합니다체 · 범위는 하이픈 · 문구 둘은 플랜 452행 글자 그대로
// 「한 파일」은 린트(appParts — messages.ts 밖 한글 글 · JSX 글 금지)가 본다
import { expect, test } from "vitest"
import { messages } from "./messages.ts"
import { REVERTS, revertText } from "./model.ts"

// 공개 레포의 판정 표 · 운영 문서(docs/운영.md — README에서 옮김) — 문구 둘(AD-13) · 다시 뜰 때의 표(AD-14)를 그 글과 맞춰 본다
const DOCS = import.meta.glob<string>(
  ["../../../docs/judgement/10-admin.md", "../../../docs/운영.md"],
  { query: "?raw", import: "default", eager: true }
)
const judgement = DOCS["../../../docs/judgement/10-admin.md"] ?? ""
const readme = DOCS["../../../docs/운영.md"] ?? ""

/** 모든 글 — 함수는 흉내 값으로 불러 글을 얻는다(세대 글은 slice를 부르므로 흉내 값은 글로) */
function texts(
  v: unknown,
  at: string,
  out: [string, string][]
): [string, string][] {
  if (typeof v === "string") out.push([at, v])
  else if (typeof v === "function")
    texts((v as (...a: unknown[]) => unknown)("8", "3", "14:03:12"), at, out)
  else if (Array.isArray(v)) v.forEach((x, i) => texts(x, `${at}[${i}]`, out))
  else if (v !== null && typeof v === "object")
    for (const [k, x] of Object.entries(v)) texts(x, `${at}.${k}`, out)
  return out
}
const all = texts(messages, "messages", [])

test("AD-9 글이 있다(빈 표 아님)", () => {
  expect(all.length).toBeGreaterThan(150)
})

test("AD-9 문장은 합니다체로 끝난다(「…다.」는 「…니다.」만)", () => {
  for (const [k, v] of all)
    for (const sentence of v.split(/(?<=[.。])\s+/))
      if (/다\.?$/.test(sentence)) expect(sentence, k).toMatch(/니다\.?$/)
})

test("AD-9 범위는 하이픈 — 물결 · 줄표(–)를 숫자 사이에 쓰지 않는다", () => {
  for (const [k, v] of all) expect(v, k).not.toMatch(/\d\s*[~～–]\s*\d/)
})

test("AD-1 · AD-7 지원자 개인 데모 표시 · 함께 쓰는 데모 안내(04:00 · 초기화 단추)", () => {
  expect(messages.demoNotice).toBe("지원자 개인 데모")
  expect(messages.login.top).toContain("지원자 개인 데모")
  expect(messages.login.shared).toContain(
    "이 데모는 방문자가 함께 쓰는 한 공간입니다"
  )
  expect(messages.sharedDemo.text).toContain(
    "지원자 개인 데모 · 이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다"
  )
  expect(messages.sharedDemo.text).toContain("04:00(한국 시간)")
  expect(messages.sharedDemo.text).toContain("초기화 단추")
  // 좁은 폭은 짧은 글 — 넓은 글보다 짧고 지원자 개인 데모 · 04:00을 품는다
  expect(messages.sharedDemo.short.length).toBeLessThan(
    messages.sharedDemo.text.length / 2
  )
  expect(messages.sharedDemo.short).toContain("지원자 개인 데모")
  expect(messages.sharedDemo.short).toContain("04:00(한국 시간)")
})

test("AD-13 문구 둘이 판정 표(플랜 452행)의 글자 그대로", () => {
  const row = judgement.split("\n").find((l) => l.startsWith("| AD-13 "))
  expect(row).toBeTruthy()
  expect(row).toContain(`「${messages.status.restartReverts}」`)
  expect(row).toContain(`「${messages.status.sharedApplies}」`)
  expect(messages.status.restartReverts).toBe(
    "서버가 재시작되면 여기서 바꾼 권한과 등록한 단말이 초기 데이터로 되돌아갑니다"
  )
  expect(messages.status.sharedApplies).toBe(
    "여기서 바꾼 권한은 다른 방문자에게도 적용됩니다"
  )
})

test("AD-14 「재시작되면 돌아가는 것」 줄이 docs/운영.md 표(플랜 3장 3번)와 같다", () => {
  // docs/운영.md 「서버가 잠들거나 다시 뜰 때 처음으로 돌아가는 것」(README에서 옮김 · 제목은 플랜 487행 글 그대로) 표의 줄 → 이 패널의 줄 · 그 줄이 초기 데이터로 복구인지 삭제됨인지
  // (제목은 판정 표 13 DR-43 · 루트 `pnpm check:readme`가 docs/운영.md에서 지킨다 — 제목을 바꾸면 그 검사가 먼저 빨강)
  const table = readme
    .split("## 서버가 잠들거나 다시 뜰 때 처음으로 돌아가는 것")[1]
    ?.split("\n\n")[2]
  expect(table).toBeTruthy()
  const rowOf = (head: string) =>
    table!.split("\n").find((l) => l.startsWith(`| ${head}`)) ?? ""
  const source: Record<(typeof REVERTS)[number]["id"], string> = {
    permissions: rowOf("관리자 웹에서 바꾼 권한"),
    terminals: rowOf("단말 등록"),
    reservations: rowOf("예약     "),
    rules: rowOf("자동화 규칙 "),
    suggestions: rowOf("승인형 제안 "),
    commands: rowOf("명령 기록"),
    controlLog: rowOf("제어 기록"),
    usage: rowOf("오늘 회의실 사용"),
    automation: rowOf("예약 자동화"),
    tokens: rowOf("사용자 토큰"),
    faults: rowOf("켜 둔 장애 주입"),
  }
  for (const r of REVERTS) {
    const line = source[r.id]
    expect(line, r.id).not.toBe("")
    // 초기 데이터로 복구 = 표가 「초기 데이터」를 말함 · 삭제됨 = 「삭제됨」 · 「무효」 · 「꺼짐」만
    if (r.kind === "seed") expect(line, r.id).toMatch(/초기 데이터/)
    else expect(line, r.id).toMatch(/삭제됨|무효|꺼짐/)
    expect(line, r.id).toBeTruthy()
  }
  expect(REVERTS.map((r) => revertText(r.kind))).toEqual([
    "초기 데이터로 복구",
    "초기 데이터로 복구",
    "초기 데이터로 복구",
    "초기 데이터로 복구",
    "초기 데이터로 복구",
    "삭제됨",
    "삭제됨",
    "삭제됨",
    "삭제됨",
    "삭제됨",
    "삭제됨",
  ])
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
  "messages.status.faultRandom": ["시드"],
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

// 판정 표 10 AD-78 — 둘러보기 「제어 기록」 · 「자동화 규칙」 단계 글이 규칙 이름을 어디서 보는지(제어 기록 상세의 「이유」 칸)를 적는다
// (사용자 2026-12-26 「자동화 규칙에서 이유라는게 어디있는지 모르겠어」 · D-099)
test("AD-78 제어 기록 · 자동화 규칙 단계 글 — 규칙 이름은 제어 기록 상세의 「이유」 칸", () => {
  const steps = messages.guide.steps
  expect(steps["control-log"].check).toContain("상세의 「이유」 칸")
  expect(messages.controlLog.detail.cause).toBe("이유")
  expect(steps["control-rules"].check).toContain("제어 기록 상세")
})
