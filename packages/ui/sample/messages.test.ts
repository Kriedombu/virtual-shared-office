// 판정 표 06 U-14 — 견본 쪽 글(앱이 넘길 글의 흉내)도 레포 글 규칙을 따른다: 합니다체 · 범위는 하이픈
// 앱마다의 messages.ts도 같은 규칙이다(레포 CLAUDE.md 「디자인」)
import { expect, test } from "vitest"
import { messages } from "./messages.ts"

const texts = Object.entries(messages).map(([k, v]) => [
  k,
  typeof v === "function" ? v(8 as never) : v,
])

test("U-14 문장은 합니다체로 끝난다(「…다.」는 「…니다.」만)", () => {
  for (const [k, v] of texts) {
    for (const sentence of String(v).split(/(?<=[.。])\s+/)) {
      if (/다\.?$/.test(sentence)) expect(sentence, k).toMatch(/니다\.?$/)
    }
  }
})

test("U-14 범위는 하이픈 — 물결 · 줄표(–)를 숫자 사이에 쓰지 않는다", () => {
  for (const [k, v] of texts)
    expect(String(v), k).not.toMatch(/\d\s*[~～–]\s*\d/)
})
