// 판정 표 11 KI-2 · KI-1 · KI-30 — 화면 문구는 이 앱의 messages.ts 한 파일 · 합니다체 · 시각 범위는 하이픈(「14:05-14:35」)
// 「한 파일」은 린트(appParts — messages.ts 밖 한글 글 · JSX 글 금지)가 본다
import { expect, test } from "vitest"
import { messages } from "./messages.ts"

/** 모든 글 — 함수는 흉내 값으로 불러 글을 얻는다 */
function texts(
  v: unknown,
  at: string,
  out: [string, string][]
): [string, string][] {
  if (typeof v === "string") out.push([at, v])
  else if (typeof v === "function")
    texts(
      (v as (...a: unknown[]) => unknown)("14:05-14:35", "3", "14:03:12"),
      at,
      out
    )
  else if (Array.isArray(v)) v.forEach((x, i) => texts(x, `${at}[${i}]`, out))
  else if (v !== null && typeof v === "object")
    for (const [k, x] of Object.entries(v)) texts(x, `${at}.${k}`, out)
  return out
}
const all = texts(messages, "messages", [])

test("KI-2 글이 있다(빈 표 아님)", () => {
  expect(all.length).toBeGreaterThan(100)
})

test("KI-2 문장은 합니다체로 끝난다(「…다.」는 「…니다.」만)", () => {
  for (const [k, v] of all)
    for (const sentence of v.split(/(?<=[.。])\s+/))
      if (/다\.?$/.test(sentence)) expect(sentence, k).toMatch(/니다\.?$/)
})

test("KI-2 범위는 하이픈 — 물결 · 줄표(–)를 숫자 사이에 쓰지 않는다", () => {
  for (const [k, v] of all) expect(v, k).not.toMatch(/\d\s*[~～–]\s*\d/)
  expect(messages.dialog.length(30, "14:05-14:35")).toBe("30분 · 14:05-14:35")
  expect(messages.dialog.booked("14:05-14:35")).toBe("14:05-14:35 예약했습니다")
})

test("KI-1 · KI-30 지원자 개인 데모 · 함께 쓰는 데모 · 체험 단말 글", () => {
  expect(messages.demoNotice).toBe("지원자 개인 데모")
  expect(messages.shared.text).toContain(
    "이 데모는 방문자가 함께 쓰는 한 공간입니다"
  )
  expect(messages.shared.text).toContain("04:00(한국 시간)")
  expect(messages.shared.shortText.length).toBeLessThan(
    messages.shared.text.length
  )
  expect(messages.shared.trial).toBe("체험 단말은 데모용 입구입니다")
})

test("판정 표 원문 글자 그대로 — 잠금 · 빈 · 충돌 · 연장 · 끊김 · 오프라인 · 층 입구", () => {
  expect(messages.door.lockedOffline).toBe("연결이 끊겨 예약할 수 없습니다") // KI-58
  expect(messages.dialog.empty("14:15")).toBe(
    "다음 예약이 14:15에 시작해 지금 예약할 수 없습니다"
  ) // KI-50
  expect(messages.dialog.conflict).toBe(
    "방금 다른 화면에서 같은 시간을 예약했습니다"
  ) // KI-54
  expect(messages.dialog.extendLimit).toBe(
    "이 예약은 더 연장할 수 없습니다(2번까지)"
  ) // KI-51
  expect(messages.dialog.extendedWarn("14:15")).toBe(
    "연장했습니다. 14:15에 다음 예약이 있습니다"
  ) // KI-53
  expect(messages.dialog.bookedNoSensor).toBe(
    "예약했습니다. 재실 센서가 응답하지 않아 자동으로 끄지 않습니다"
  ) // KI-45
  expect(messages.dialog.pending).toBe("예약하는 중입니다") // KI-59
  expect(messages.dialog.failed).toBe("예약하지 못했습니다") // KI-59
  expect(messages.connection.offlineTitle).toBe("네트워크가 끊겼습니다") // KI-41
  expect(messages.connection.retryIn(8)).toBe("다시 연결하는 중입니다(8초 뒤)")
  expect(messages.connection.syncing).toBe("동기화하는 중입니다") // KI-42
  expect(messages.connection.localTitle).toBe("오프라인 모드") // KI-43 · D-065
  expect(messages.connection.localNote).toBe(
    "이 화면의 예약 정보는 실제와 다를 수 있습니다"
  )
  expect(messages.door.loading).toBe("현황을 불러오는 중입니다") // KI-44
  expect(messages.door.scheduleEmpty).toBe("오늘 예약이 없습니다")
  expect(messages.door.pollFailed(5)).toBe(
    "예약 정보를 받지 못했습니다. 5초 뒤 다시 받습니다"
  )
  expect(messages.floor.loading).toBe("층 현황을 불러오는 중입니다") // KI-63
  expect(messages.floor.noReservations).toBe("오늘 예약 없음")
  expect(messages.floor.failed).toBe("층 현황을 받지 못했습니다")
  expect(messages.floor.offlineAsOf("14:03")).toBe(
    "네트워크가 끊겼습니다 · 14:03 기준 현황입니다"
  ) // KI-65
  expect(messages.floor.localUnknown).toBe(
    "서버가 답하지 않아 현황을 확인할 수 없습니다"
  )
  expect(messages.door.band.awaiting(7)).toBe("체크인 전 — 7분 뒤 자동 해제") // B6
  expect(messages.start.notRegistered).toBe("단말 등록이 없습니다") // KI-63 · KI-18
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
