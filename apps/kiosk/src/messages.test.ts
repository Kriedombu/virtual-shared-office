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

test("판정 표 원문 글자 그대로 — 잠금 · 빈 · 충돌 · 연장 · 끊김 · 로컬 · 층 입구", () => {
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
  expect(messages.connection.syncing).toBe("다시 맞추는 중입니다") // KI-42
  expect(messages.connection.localTitle).toBe("로컬 시뮬레이션") // KI-43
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
  expect(messages.door.band.awaiting(7)).toBe("체크인 전 — 7분 뒤 풀림") // B6
  expect(messages.start.notRegistered).toBe("단말 등록이 없습니다") // KI-63 · KI-18
})
