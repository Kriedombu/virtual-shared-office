// 판정 표 07 W1-42 — 인증 거절(엔진 셋 +3폭)
// 토큰 15분이 끝나(시험 시계 건너뛰기) 다시 붙을 때 새 토큰도 받지 못하면(page.route로 /api/login을 401) 로컬로 넘어가지 않고
// ErrorState 「로그인 시간이 끝났습니다. 데모 계정으로 다시 들어갈 수 있습니다」 + 「데모 로그인으로」 단추 → S-1
export const name = "W1-42 인증 거절"

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "user")
  let refused = 0
  await page.route("**/api/login", (route) => {
    refused += 1
    return route.fulfill({
      status: 401,
      contentType: "application/problem+json",
      body: JSON.stringify({
        type: "/problems/unauthorized",
        title: "인증 필요",
        status: 401,
        code: "UNAUTHORIZED",
        detail: "시험이 넣은 401입니다",
      }),
    })
  })
  await ctx.api.shift(15 * 60_000 + 5_000)
  await ctx.waitFor(
    "W1-42 인증 거절 화면",
    async () =>
      (await page.locator("body").innerText()).includes(
        "로그인 시간이 끝났습니다. 데모 계정으로 다시 들어갈 수 있습니다"
      ),
    { timeout: 30_000 }
  )
  ctx.check(refused >= 1, "W1-42 로그인을 다시 부르지 않음")
  ctx.check(
    !(await page.locator("body").innerText()).includes("로컬 시뮬레이션"),
    "W1-42 로컬로 넘어감"
  )
  await ctx.wide(ctx, page, "W1-42 인증 거절")
  await page.unroute("**/api/login")
  await page.getByRole("button", { name: "데모 로그인으로" }).click()
  await page.getByRole("button", { name: "일반 사용자로 들어가기" }).waitFor()
  ctx.note(
    `W1-42 시계 +15분 5초 · /api/login 401(${refused}번) → 인증 거절 화면 → S-1`
  )
}
