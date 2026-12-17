// 판정 표 07 W1-32 — 전체 상태 실패(엔진 셋 +3폭)
// /api/state가 500(problem+json)일 때와 route.abort("connectionreset")일 때 둘 다 → 「관제 정보를 받지 못했습니다」 + 다시 시도 · 로컬로 넘어가지 않음 · 다시 시도로 회복
export const name = "W1-32 전체 상태 실패"

const PROBLEM = {
  type: "/problems/internal",
  title: "서버 오류",
  status: 500,
  code: "INTERNAL",
  detail: "시험이 넣은 500입니다",
}

export async function run(ctx) {
  const { page } = await ctx.open()
  for (const [how, handler] of [
    [
      "500",
      (route) =>
        route.fulfill({
          status: 500,
          contentType: "application/problem+json",
          body: JSON.stringify(PROBLEM),
        }),
    ],
    ["끊김", (route) => route.abort("connectionreset")],
  ]) {
    await page.route("**/api/state", handler)
    if (how === "500") {
      await page.goto(`${ctx.base}/`)
      await page.getByRole("button", { name: "운영자로 들어가기" }).click()
    } else {
      await page.reload()
    }
    const failed = page.locator('[data-part="state-failed"]')
    await failed.waitFor()
    ctx.check(
      (await failed.innerText()).includes("관제 정보를 받지 못했습니다"),
      `W1-32 ${how} 글`
    )
    ctx.check(
      !(await page.locator("body").innerText()).includes("로컬 시뮬레이션"),
      `W1-32 ${how} 로컬로 넘어감`
    )
    await ctx.wide(ctx, page, `W1-32 ${how}`)
    await page.unroute("**/api/state")
    await page.getByRole("button", { name: "다시 시도" }).click()
    await ctx.waitLive(page)
    ctx.note(`W1-32 /api/state ${how} → 오류 화면 → 다시 시도로 회복`)
  }
}
