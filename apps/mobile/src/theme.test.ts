// 판정 표 15 MB-17 — 칩 누르는 자리 40이 실기기에서도 되도록(React Native는 부모 뷰 경계 밖의 누름을 받지 않음 · 검증기록 15 §7)
import { color } from "@vso/tokens"
// 웹 내보내기가 색을 읽는 함수 그대로(react-native-web — 읽지 못한 색은 undefined · 그 배경은 버려짐) · 형 파일이 없는 패키지
// @ts-expect-error -- react-native-web은 형 파일을 싣지 않는다(cjs 깊은 경로 — node가 바로 읽는 꼴)
import processColorModule from "react-native-web/dist/cjs/exports/processColor"
import { describe, expect, test } from "vitest"
import { CHIP_TOUCH, commaColor, gap, ink } from "./theme.ts"

const processColorWeb = ((processColorModule as { default?: unknown })
  .default ?? processColorModule) as (c: string) => number | null | undefined
const readOnWeb = (c: string) => processColorWeb(c) != null

describe("D-081 색이 웹 내보내기에서 버려지지 않음", () => {
  test("ink의 색 역할(그림자 글 뺌)은 모두 react-native-web 읽개가 읽음 — 읽지 못하면 배경이 사라짐", () => {
    const unread = Object.entries(ink)
      .filter(([k]) => !k.endsWith("-shadow"))
      .filter(([, v]) => !readOnWeb(v))
    expect(unread).toEqual([])
  })
  test("옮겨 적어도 값은 같음 — 막은 tokens 값의 쉼표 꼴", () => {
    expect(readOnWeb(ink.backdrop)).toBe(true)
    expect(readOnWeb(color.light.backdrop)).toBe(false)
    expect(ink.backdrop).toBe(commaColor(color.light.backdrop))
    // 숫자는 그대로 · 차례 그대로(꼴만 바뀜)
    const nums = (c: string) => c.match(/[\d.]+/g)
    expect(nums(ink.backdrop)).toEqual(nums(color.light.backdrop))
    expect(ink.backdrop).not.toBe(color.light.backdrop)
    expect(commaColor(color.light["overlay-shadow"])).toBe(
      color.light["overlay-shadow"]
    )
  })
})

describe("MB-17 칩 누르는 자리", () => {
  test("칩 줄 안쪽 위아래 여백이 칩 hitSlop 이상 — 넓힌 자리가 줄 안에 듦", () => {
    expect(CHIP_TOUCH.rowPad).toBeGreaterThanOrEqual(CHIP_TOUCH.slop)
  })
  test("보이는 높이 24 + 위아래 hitSlop = 누르는 자리 40", () => {
    expect(gap["space-5"] + 2 * CHIP_TOUCH.slop).toBe(40)
  })
  test("바깥 음수 여백으로 줄의 화면 차지는 예전(안쪽 space-1)과 같음", () => {
    expect(CHIP_TOUCH.rowPad + CHIP_TOUCH.pull).toBe(gap["space-1"])
  })
})
