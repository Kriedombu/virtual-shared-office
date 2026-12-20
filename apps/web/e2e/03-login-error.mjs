// 판정 표 07 W1-4 · W1-10(로그인 덧) — S-1 오류 · 로그아웃(엔진 셋 +3폭)
// W1-4 서버에 닿지 않음 — route.abort("connectionreset") · simulator를 멈춘 채 다시 시도 → notice Alert(danger) + 다시 시도 · 로컬로 들어가는 길 없음 · 띄운 뒤 다시 시도로 들어감
// W1-10 로그아웃 뒤 뒤로 가기로 W-1이 보이지 않음 · 다른 탭에서 로그아웃하면 이 탭도 S-1(BroadcastChannel — 사람이 정할 것 7번)
export const name = "W1-4 · W1-10 S-1 오류 · 로그아웃"

const UNREACHABLE =
  "서버에 연결할 수 없습니다. 무료 서버가 깨어나는 데 1분쯤 걸릴 수 있습니다"

async function alertShown(ctx, page, what) {
  const alert = page.locator('[data-part="login-unreachable"]')
  await alert.waitFor()
  const text = await alert.innerText()
  ctx.check(text.includes(UNREACHABLE), `${what} 글 — ${text}`)
  ctx.check(
    !(await page.locator("body").innerText()).includes("로컬 시뮬레이션"),
    `${what} 로컬로 가는 길이 보인다`
  )
}

export async function run(ctx) {
  const { page, context } = await ctx.open()
  // ── 요청 하나 끊기 ──
  await page.route("**/api/demo-accounts", (route) =>
    route.abort("connectionreset")
  )
  await page.goto(`${ctx.base}/`)
  await alertShown(ctx, page, "W1-4 끊긴 응답")
  await ctx.wide(ctx, page, "W1-4 오류")
  await page.unroute("**/api/demo-accounts")

  // ── simulator가 떠 있지 않음 → 다시 시도해도 오류 ──
  await ctx.sim.stopSim()
  const failedOnce = page.waitForResponse((r) =>
    r.url().endsWith("/api/demo-accounts")
  )
  await page.getByRole("button", { name: "다시 시도" }).click()
  const r = await failedOnce
  ctx.check(r.status() >= 500, `W1-4 서버가 없는데 목록 응답 ${r.status()}`)
  await alertShown(ctx, page, "W1-4 서버 없음")
  ctx.note(`W1-4 simulator를 멈춘 채 다시 시도 → 프록시 응답 ${r.status()}`)

  // ── 띄운 뒤 다시 시도로 들어감 ──
  await ctx.sim.startSim()
  await page.getByRole("button", { name: "다시 시도" }).click()
  await page.getByRole("button", { name: "관리자로 들어가기" }).click()
  await page.waitForURL(/\/dashboard$/)
  await ctx.waitLive(page)

  // ── W1-10 다른 탭에서 로그아웃 → 이 탭도 S-1 ──
  const other = await context.newPage()
  await ctx.signIn(other, ctx.base, "operator")
  await ctx.signOut(other)
  await ctx.waitFor(
    "W1-10 다른 탭 로그아웃 뒤 이 탭도 S-1",
    async () => new URL(page.url()).pathname === "/"
  )
  await page.getByRole("button", { name: "관리자로 들어가기" }).waitFor()

  // ── W1-10 로그아웃 뒤 뒤로 가기 ──
  // 메뉴로 옮겨 다녀 기록을 쌓은 뒤(도면 제어 → 관제 대시보드) 로그아웃 → 뒤로 가기는 앞 주소(도면 제어 · 로그인이 필요)로
  await ctx.signIn(page, ctx.base, "user")
  await page
    .getByRole("link", { name: "도면 제어", exact: true })
    .first()
    .click()
  await page.waitForURL(/\/control$/)
  await page
    .getByRole("link", { name: "관제 대시보드", exact: true })
    .first()
    .click()
  await page.waitForURL(/\/dashboard$/)
  await ctx.signOut(page)
  await page.goBack()
  await ctx.waitFor(
    "W1-10 뒤로 가기 뒤 S-1",
    async () =>
      new URL(page.url()).pathname === "/" &&
      (await page
        .getByRole("button", { name: "일반 사용자로 들어가기" })
        .count()) === 1
  )
  ctx.check(
    (await page
      .locator('[data-part="connection"], [data-part="pending-screen"]')
      .count()) === 0,
    "W1-10 뒤로 가기로 로그인이 필요한 화면이 보인다"
  )
}
