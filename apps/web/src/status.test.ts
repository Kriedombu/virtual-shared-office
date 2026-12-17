// 판정 표 07 W1-21(재실 없음은 알 수 없음과 다른 tone) · D-025(앱 status.ts — ui toneMap에 core 형)
import { expect, test } from "vitest"
import { linkTone, occupancyTone } from "./status.ts"

test("W1-21 재실 셋은 tone이 모두 다르다 — 「없음」이 「알 수 없음」과 같은 색으로 보이지 않음", () => {
  const tones = (["present", "absent", "unknown"] as const).map(occupancyTone)
  expect(new Set(tones).size).toBe(3)
  expect(occupancyTone("unknown")).toBe("neutral")
})

test("W1-24 끊김은 연결됨과 다른 tone(neutral — ui 끊김 배지와 같음)", () => {
  expect(linkTone("stale")).toBe("neutral")
  expect(linkTone("connected")).not.toBe(linkTone("stale"))
})
