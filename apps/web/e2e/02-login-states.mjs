// 판정 표 07 W1-2 · W1-3 · W1-7 — S-1 로딩 · 빈 · 성공 + 경고(크롬 +3폭)
// W1-2 데모 계정 목록 · 로그인 응답을 page.route로 붙잡아 두는 동안 스켈레톤 · 누른 단추 안 「들어가는 중입니다」 · 풀면 W-1(끝없는 로딩 없음)
// W1-3 page.route가 빈 목록 → 「들어갈 데모 계정이 없습니다…」
// W1-7 이 탭이 앞서 본 세대와 로그인 뒤 세대가 다르면(simulator가 다시 뜸) 「서버가 방금 재시작되어 데모가 처음 상태입니다」(사람이 정할 것 9번)
export const name = "W1-2 · W1-3 · W1-7 S-1 로딩 · 빈 · 성공 + 경고"
export const only = "chromium"

export async function run(ctx) {
  // ── W1-2 목록을 받는 동안 ──
  const { page } = await ctx.open()
  const list = await ctx.holdRoute(page, "**/api/demo-accounts")
  await page.goto(`${ctx.base}/`)
  await page.locator('[data-part="login-loading"]').waitFor()
  ctx.check(
    (await page.getByRole("button", { name: /로 들어가기$/ }).count()) === 0,
    "W1-2 목록을 받는 동안 단추가 보인다"
  )
  await ctx.skeletonsShown(ctx, page, '[data-part="login-loading"]', "W1-2")
  await ctx.wide(ctx, page, "W1-2 목록 받는 중")
  await list.release()
  await page.getByRole("button", { name: "운영자로 들어가기" }).waitFor()
  ctx.check(
    (await page.locator('[data-part="login-loading"]').count()) === 0,
    "W1-2 단추와 스켈레톤이 함께"
  )

  // ── W1-2 로그인 응답을 받는 동안 — 누른 단추 안 처리 중 ──
  const login = await ctx.holdRoute(page, "**/api/login")
  await page.getByRole("button", { name: "운영자로 들어가기" }).click()
  const pressed = page.locator('button[data-user="demo-operator"]')
  await ctx.waitFor(
    "W1-2 누른 단추 처리 중",
    async () => (await pressed.getAttribute("data-pending")) === "true"
  )
  ctx.check(
    (await pressed.innerText()).includes("들어가는 중입니다"),
    `W1-2 처리 중 글 — ${await pressed.innerText()}`
  )
  ctx.check(
    (await page.locator('button[data-user="demo-admin"]').isDisabled()) &&
      (await page.locator('button[data-user="demo-user"]').isDisabled()),
    "W1-2 처리 중에 다른 단추가 눌린다"
  )
  await ctx.wide(ctx, page, "W1-2 로그인 응답 기다림")
  await login.release()
  await page.waitForURL(/\/dashboard$/)
  await ctx.waitLive(page)
  ctx.note("W1-2 page.route로 /api/demo-accounts · /api/login을 붙잡았다 풂")

  // ── W1-3 빈 목록 ──
  const { page: empty } = await ctx.open()
  await empty.route("**/api/demo-accounts", (route) =>
    route.fulfill({ json: { accounts: [] } })
  )
  await empty.goto(`${ctx.base}/`)
  await empty.locator('[data-part="login-empty"]').waitFor()
  const emptyText = await empty.locator('[data-part="login-empty"]').innerText()
  ctx.check(
    emptyText.includes(
      "들어갈 데모 계정이 없습니다. 서버가 처음 상태로 돌아가는 중일 수 있습니다"
    ),
    `W1-3 빈 글 — ${emptyText}`
  )
  await ctx.wide(ctx, empty, "W1-3 빈")

  // ── W1-7 성공 + 경고 — 같은 탭에서 세대가 바뀐 뒤 다시 들어감 ──
  const { page: tab } = await ctx.open()
  await ctx.signIn(tab, ctx.base, "user")
  ctx.check(
    (await tab.locator('[data-part="restarted"]').count()) === 0,
    "W1-7 처음 로그인에 경고가 보인다"
  )
  await ctx.signOut(tab)
  // 세대가 같으면 경고 없음(빨강 기준 — 같은 탭 · 같은 세대)
  await ctx.signIn(tab, ctx.base, "user")
  ctx.check(
    (await tab.locator('[data-part="restarted"]').count()) === 0,
    "W1-7 같은 세대인데 경고가 보인다"
  )
  await ctx.signOut(tab)
  await ctx.sim.stopSim()
  await ctx.sim.startSim()
  await ctx.signIn(tab, ctx.base, "user")
  const warn = tab.locator('[data-part="restarted"]')
  await warn.waitFor()
  const warnText = await warn.innerText()
  ctx.check(
    warnText.includes("서버가 방금 재시작되어 데모가 처음 상태입니다"),
    `W1-7 경고 글 — ${warnText}`
  )
  ctx.note(
    "W1-7 simulator를 같은 포트로 멈췄다 다시 띄운 뒤 같은 탭에서 다시 로그인"
  )
}
