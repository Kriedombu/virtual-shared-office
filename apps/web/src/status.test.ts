// 판정 표 09 W3-62(예약 상태 → tone 한 곳) · 07 W1-21(재실 없음은 알 수 없음과 다른 tone) · D-025(앱 status.ts — ui toneMap에 core 형)
import { expect, test } from "vitest"
import { automationTone, linkTone, occupancyTone, slotTone } from "./status.ts"

test("W1-21 재실 셋은 tone이 모두 다르다 — 「없음」이 「알 수 없음」과 같은 색으로 보이지 않음", () => {
  const tones = (["present", "absent", "unknown"] as const).map(occupancyTone)
  expect(new Set(tones).size).toBe(3)
  expect(occupancyTone("unknown")).toBe("neutral")
})

test("W1-24 끊김은 연결됨과 다른 tone(neutral — ui 끊김 배지와 같음)", () => {
  expect(linkTone("stale")).toBe("neutral")
  expect(linkTone("connected")).not.toBe(linkTone("stale"))
})

test("W3-62 · W3-75 예약 상태 → tone — 체크인 전은 노랑(warning) · 사용 중 · 빈 시간은 서로 다름 · 풀림 기록은 경고", () => {
  expect(slotTone("awaitingCheckIn")).toBe("warning")
  expect(slotTone("inUse")).toBe("info")
  expect(slotTone("free")).toBe("success")
  expect(slotTone("scheduled")).toBe("neutral")
  expect(slotTone("ended")).toBe("neutral")
  expect(
    new Set(
      ["awaitingCheckIn", "inUse", "free", "scheduled"].map((s) =>
        slotTone(s as "inUse")
      )
    ).size
  ).toBe(4)
  expect(automationTone("release")).toBe("warning")
})
