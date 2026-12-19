// 판정 표 07 W1-14 · W1-52 · W1-53 — 화면 문구는 이 앱의 messages.ts 한 파일 · 합니다체 · 범위는 하이픈(레포 CLAUDE.md 「디자인」 · U-14 꼴)
// 「한 파일」은 린트(appParts — messages.ts 밖 한글 글 · JSX 글 금지)가 본다
import { expect, test } from "vitest"
import { messages } from "./messages.ts"
import { SCENARIOS } from "./shell/guide.ts"

// 공개 레포의 판정 표 — 안내의 링크가 가리키는 파일 · 줄 ID가 실제로 있는지 본다(W1-52)
const JUDGEMENT = import.meta.glob<string>("../../../docs/judgement/*.md", {
  query: "?raw",
  import: "default",
  eager: true,
})
const judgement = (file: string): string | undefined =>
  JUDGEMENT[`../../../docs/judgement/${file}`]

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

test("W1-52 시나리오 셋 · 시나리오마다 해 볼 것 3-5줄 · 줄마다 글과 「확인할 것」", () => {
  const g = messages.shell.guide
  expect(SCENARIOS.map((sc) => sc.id)).toEqual(["live", "command", "flow"])
  for (const sc of SCENARIOS) {
    expect(g.scenarios[sc.id], sc.id).toBeTruthy()
    expect(sc.steps.length, sc.id).toBeGreaterThanOrEqual(3)
    expect(sc.steps.length, sc.id).toBeLessThanOrEqual(5)
    for (const step of sc.steps) {
      expect(g.steps[step.id].text.length, step.id).toBeGreaterThan(0)
      expect(g.steps[step.id].check.length, step.id).toBeGreaterThan(0)
      expect(step.refs.length, step.id).toBeGreaterThan(0)
    }
  }
  expect(g.reset).toContain("04:00")
})

test("W1-52 판정 표 링크 — 파일이 레포에 있고 그 줄 ID가 그 파일의 표 줄에 있다", () => {
  expect(Object.keys(JUDGEMENT).length).toBeGreaterThan(0)
  for (const sc of SCENARIOS)
    for (const step of sc.steps)
      for (const ref of step.refs) {
        const text = judgement(ref.file)
        expect(text, `${step.id} ${ref.file}`).toBeDefined()
        // 표 줄의 첫 칸(칸 폭을 맞춘 빈칸이 뒤에 붙을 수 있음)
        expect(text!, `${step.id} ${ref.id}`).toMatch(
          new RegExp(`^\\| ${ref.id} +\\|`, "m")
        )
      }
})

test("W1-53 제목 아래 설명 한 줄 — 기기 수 같은 숫자를 박지 않는다(「1초마다」의 갱신 주기는 뺌)", () => {
  const d = messages.dashboard.description
  expect(d.length).toBeGreaterThan(0)
  expect(d.replace("1초마다", "")).not.toMatch(/\d/)
})
