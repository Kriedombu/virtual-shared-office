// 판정 표 07 W1-14 — 화면 문구는 이 앱의 messages.ts 한 파일 · 합니다체 · 범위는 하이픈(레포 CLAUDE.md 「디자인」 · U-14 꼴)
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

test("W1-1 · W1-11 화면에 지원자 개인 데모 표시가 있다", () => {
  expect(messages.demoNotice).toBe("지원자 개인 데모")
  expect(messages.shell.sharedDemo.text).toContain("지원자 개인 데모")
  expect(messages.shell.footer.join(" ")).toContain("지원자 개인 데모")
})
