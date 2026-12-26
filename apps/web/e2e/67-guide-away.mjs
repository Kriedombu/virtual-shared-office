// 판정 표 10 AD-78(입주자 웹 몫) — 둘러보기 단계의 화면에서 다른 경로로 가면 밝힌 칸을 곧바로 거둠(D-099 ③ · D-104)
// 관리자 웹은 밝힌 표 안 링크(규칙 이름 → 규칙 수정)로 본다(apps/admin/e2e/22-demo-guide.mjs). 입주자 웹은 밝힌 곳 안에 다른 경로로 가는
//   링크가 없어(도면 제어의 기기 링크는 같은 /control) 브라우저 뒤로 가기로 경로를 바꾼다 — 셈은 같다(경로가 단계 주소와 다르면 기다리지 않음).
// 앞 판은 찾지 못함 판정 시간(MISSING_AFTER_MS)만큼 앞 칸이 새 화면 위에 남았다. 단언: ① 1초 안에 칸 0 ② 카드 「그 화면으로 돌아가기」(away)
//   ③ 누르면 단계 화면으로 돌아가 다시 밝힘
export const name = "AD-78 입주자 웹 — 다른 경로로 가면 밝힌 칸을 곧바로 거둠"

const card = (page) => page.locator('[data-part="tour-card"]')
const stepOf = (page) =>
  page.locator('[data-part="tour"]').getAttribute("data-tour-step")
const holes = (page) => page.locator('[data-part="tour-hole"]').count()

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.waitLive(page)
  await ctx.openDemoGuide(page)
  // ③ 흐름 — 첫 단계 「회의실 예약」(/rooms) · 앞 기록은 들어온 화면(/dashboard)
  await page
    .locator('[data-part="tour-scenario"]', { hasText: "③ 입주자 웹" })
    .first()
    .click()
  await ctx.waitFor(
    "AD-78 flow-book 단계",
    async () => (await stepOf(page)) === "flow-book"
  )
  await page.waitForURL(/\/rooms$/)
  await page
    .locator('[data-part="tour"][data-still="true"]')
    .waitFor({ state: "attached" })
  await ctx.waitFor(
    "AD-78 flow-book 밝힌 칸",
    async () => (await holes(page)) === 1
  )

  await page.goBack()
  await page.waitForURL((u) => u.pathname !== "/rooms")
  const movedAt = Date.now()
  await ctx.waitFor(
    "AD-78 다른 경로로 가면 앞 칸을 곧바로 거둠",
    async () => (await holes(page)) === 0,
    { timeout: 1_000 }
  )
  ctx.note(`AD-78 뒤로 가기 뒤 칸 거둠 ${Date.now() - movedAt}ms`)
  await ctx.waitFor(
    "AD-78 다른 화면에서는 「그 화면으로 돌아가기」 안내",
    async () =>
      (await card(page)
        .locator('[data-part="tour-missing"][data-why="away"]')
        .count()) === 1 &&
      (await card(page)
        .getByRole("button", { name: "그 화면으로 돌아가기" })
        .count()) === 1,
    { timeout: 6_000 }
  )
  await card(page).getByRole("button", { name: "그 화면으로 돌아가기" }).click()
  await page.waitForURL(/\/rooms$/)
  await ctx.waitFor(
    "AD-78 돌아가면 다시 밝힘",
    async () => (await holes(page)) === 1
  )
  await ctx.closeDemoGuide(page)
}
