// 판정 표 10 AD-9 · AD-13 · AD-14 — 화면 문구는 이 앱의 messages.ts 한 파일 · 합니다체 · 범위는 하이픈 · 문구 둘은 플랜 452행 글자 그대로
// 「한 파일」은 린트(appParts — messages.ts 밖 한글 글 · JSX 글 금지)가 본다
import { expect, test } from "vitest"
import { messages } from "./messages.ts"
import { REVERTS, revertText } from "./model.ts"

// 공개 레포의 판정 표 · README — 문구 둘(AD-13) · 다시 뜰 때의 표(AD-14)를 그 글과 맞춰 본다
const DOCS = import.meta.glob<string>(
  ["../../../docs/judgement/10-admin.md", "../../../README.md"],
  { query: "?raw", import: "default", eager: true }
)
const judgement = DOCS["../../../docs/judgement/10-admin.md"] ?? ""
const readme = DOCS["../../../README.md"] ?? ""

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

test("AD-1 · AD-7 지원자 개인 데모 표시 · 함께 쓰는 데모 안내(04:00 · 처음 상태로 단추)", () => {
  expect(messages.demoNotice).toBe("지원자 개인 데모")
  expect(messages.login.top).toContain("지원자 개인 데모")
  expect(messages.login.shared).toContain(
    "이 데모는 방문자가 함께 쓰는 한 공간입니다"
  )
  expect(messages.sharedDemo.text).toContain(
    "지원자 개인 데모 · 이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다"
  )
  expect(messages.sharedDemo.text).toContain("04:00(한국 시간)")
  expect(messages.sharedDemo.text).toContain("처음 상태로")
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
    "서버가 다시 뜨면 여기서 바꾼 권한과 등록한 단말이 시드로 돌아갑니다"
  )
  expect(messages.status.sharedApplies).toBe(
    "여기서 바꾼 권한은 다른 방문자에게도 걸립니다"
  )
})

test("AD-14 「재시작되면 돌아가는 것」 줄이 README 표(플랜 3장 3번)와 같다", () => {
  // README 「서버가 잠들거나 다시 뜰 때 처음으로 돌아가는 것」 표의 줄 → 이 패널의 줄 · 그 줄이 시드로 돌아감인지 사라짐인지
  // (제목은 판정 표 13 DR-43 · 루트 `pnpm check:readme`가 지킨다 — 제목을 바꾸면 그 검사가 먼저 빨강)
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
    automation: rowOf("예약 자동화"),
    tokens: rowOf("사용자 토큰"),
    faults: rowOf("켜 둔 장애 주입"),
  }
  for (const r of REVERTS) {
    const line = source[r.id]
    expect(line, r.id).not.toBe("")
    // 시드로 돌아감 = 표가 「시드」를 말함 · 사라짐 = 「사라짐」 · 「무효」 · 「꺼짐」만
    if (r.kind === "seed") expect(line, r.id).toMatch(/시드/)
    else expect(line, r.id).toMatch(/사라짐|무효|꺼짐/)
    expect(line, r.id).toBeTruthy()
  }
  expect(REVERTS.map((r) => revertText(r.kind))).toEqual([
    "시드로 돌아감",
    "시드로 돌아감",
    "시드로 돌아감",
    "시드로 돌아감",
    "시드로 돌아감",
    "사라짐",
    "사라짐",
    "사라짐",
    "사라짐",
  ])
})
