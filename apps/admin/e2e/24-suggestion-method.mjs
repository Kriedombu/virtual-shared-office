// 판정 표 19 SG-32 — 제안 상세의 계산 방식 칸(D-097 · 크롬 +3폭)
// 기대는 판정 표 줄 그대로: 근거 수치 아래 「이렇게 계산합니다 · 실제 운영 데이터가 있을 때 · 이 데모는 계산하지 않습니다」 ·
//   칸 넷(쓰는 데이터 · 계산 · 제안하는 기준 · 제안 값) + 공통 조건(지난 7일 · 최소 기록 · 열린 제안 중복 없음 · 승인 뒤 효과 다시 재기) ·
//   「AI」 낱말 0(SG-2) · 시드 제안 셋 모두
export const name = "SG-32 제안 계산 방식 칸"
export const openingRule = true

const HEAD =
  "이렇게 계산합니다 · 실제 운영 데이터가 있을 때 · 이 데모는 계산하지 않습니다"
const ROWS = ["쓰는 데이터", "계산", "제안하는 기준", "제안 값", "공통 조건"]
const COMMON = ["지난 7일", "3일 이상", "열린 제안", "효과"]
const IDS = ["sg-empty-minutes", "sg-opening-time", "sg-empty-outlet"]

export async function run(ctx) {
  if (ctx.engine !== "chromium") return
  const { page } = await ctx.open()
  await ctx.adminSignIn(page, ctx.base, "admin")
  for (const id of IDS) {
    await ctx.goAdmin(page, "/suggestions", `?suggestion=${id}`)
    const drawer = page.locator(
      `[data-part="suggestion-drawer"][data-suggestion="${id}"]`
    )
    await drawer.waitFor()
    const method = drawer.locator('[data-part="suggestion-method"]')
    await method.waitFor()
    const text = await method.innerText()
    ctx.check(text.includes(HEAD), `SG-32 ${id} 머리 「${HEAD}」 없음`)
    const labels = await method
      .locator("dt")
      .evaluateAll((ds) => ds.map((d) => d.textContent.trim()))
    ctx.check(
      JSON.stringify(labels) === JSON.stringify(ROWS),
      `SG-32 ${id} 칸 ${JSON.stringify(labels)}`
    )
    const values = await method
      .locator("dd")
      .evaluateAll((ds) => ds.map((d) => d.textContent.trim()))
    ctx.check(
      values.length === ROWS.length && values.every((v) => v.length > 0),
      `SG-32 ${id} 빈 칸 ${JSON.stringify(values)}`
    )
    const missing = COMMON.filter((w) => !values.at(-1).includes(w))
    ctx.check(missing.length === 0, `SG-32 ${id} 공통 조건에 ${missing}`)
    ctx.check(
      !/\bAI\b/.test(await drawer.innerText()),
      `SG-32 ${id} 서랍에 「AI」가 있음`
    )
    // 근거 수치 아래 · 바뀔 규칙 위
    ctx.check(
      await drawer.evaluate((d) => {
        const [e, m, c] = [
          "suggestion-evidence",
          "suggestion-method",
          "suggestion-compare",
        ].map((p) => d.querySelector(`[data-part="${p}"]`))
        return (
          e !== null &&
          m !== null &&
          c !== null &&
          (e.compareDocumentPosition(m) & 4) !== 0 &&
          (m.compareDocumentPosition(c) & 4) !== 0
        )
      }),
      `SG-32 ${id} 자리가 근거 수치 아래 · 바뀔 규칙 위가 아님`
    )
  }
  await ctx.wide(ctx, page, "SG-32 계산 방식 칸")
  await ctx.layout3(page, "SG-32 계산 방식 칸")
}
