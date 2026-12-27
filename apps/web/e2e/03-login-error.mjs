// 판정 표 07 W1-4 · W1-10(로그인 덧) — S-1 오류 · 로그아웃(엔진 셋 +3폭)
// R-5 목록 요청이 끊기면 「서버를 깨우는 중입니다」(스켈레톤 그대로) · 10초 뒤 저절로 다시 → 붙으면 역할 단추(D-123 · page.clock으로 간격을 건넘)
// W1-4 서버에 닿지 않음 — route.abort("connectionreset")가 이어지면 다시 묻기 6번을 다 쓴 뒤 · simulator를 멈춘 채 다시 시도(5xx — 다시 묻지 않음) → notice Alert(danger) + 다시 시도 · 로컬로 들어가는 길 없음 · 띄운 뒤 다시 시도로 들어감
// W1-10 로그아웃 뒤 뒤로 가기로 W-1이 보이지 않음 · 다른 탭에서 로그아웃하면 이 탭도 S-1(BroadcastChannel — 사람이 정할 것 7번)
export const name = "R-5 · W1-4 · W1-10 S-1 깨우는 중 · 오류 · 로그아웃"

const UNREACHABLE =
  "서버에 연결할 수 없습니다. 무료 서버가 깨어나는 데 1분쯤 걸릴 수 있습니다"

const WAKING = "서버를 깨우는 중입니다"

/**
 * 깨우는 동안 다시 묻는 간격(끊김 뒤 10초)을 페이지 시계로 건넌다 — 실제로 1분을 기다리지 않음(page.clock · kiosk 15-idle 꼴).
 * 요청이 `target`번 나갈 때까지 한 간격씩: 옮긴 뒤 다음 요청이 실제로 나갈 때까지 실제 시간으로 기다린다.
 * 한 번에 몰아 옮기면 나가 있는 요청이 클라이언트 한도(10초)를 넘은 것으로 끝나 성공할 요청까지 실패로 바뀐다
 */
async function passWake(ctx, page, calls, target, what) {
  while (calls() < target) {
    const before = calls()
    await page.clock.runFor(10_000)
    await ctx.waitFor(
      `${what} 다음 요청(${before + 1}번째)`,
      async () => calls() > before
    )
  }
}

async function alertShown(ctx, page, what) {
  const alert = page.locator('[data-part="login-unreachable"]')
  await alert.waitFor()
  const text = await alert.innerText()
  ctx.check(text.includes(UNREACHABLE), `${what} 글 — ${text}`)
  ctx.check(
    !(await page.locator("body").innerText()).includes("오프라인 모드"),
    `${what} 로컬로 가는 길이 보인다`
  )
}

export async function run(ctx) {
  const { page, context } = await ctx.open()
  // ── R-5 끊기면 「서버를 깨우는 중」 → 저절로 다시 묻다가 붙으면 역할 단추(D-123) ──
  await page.clock.install()
  let calls = 0
  await page.route("**/api/demo-accounts", (route) =>
    ++calls <= 2 ? route.abort("connectionreset") : route.continue()
  )
  await page.goto(`${ctx.base}/`)
  const waking = page.locator('[data-part="login-waking"]')
  await waking.waitFor()
  const wakingText = await waking.innerText()
  ctx.check(wakingText.includes(WAKING), `R-5 깨우는 중 글 — ${wakingText}`)
  ctx.check(
    (await page.locator('[data-part="login-loading"]').count()) === 1,
    "R-5 깨우는 동안 스켈레톤이 없다"
  )
  await ctx.wide(ctx, page, "R-5 깨우는 중")
  const enter = page.getByRole("button", { name: "관리자로 들어가기" })
  await passWake(ctx, page, () => calls, 3, "R-5")
  await enter.waitFor()
  ctx.check(calls === 3, `R-5 목록 요청 ${calls}번(기대 3 — 끊김 둘 뒤 성공)`)
  ctx.check((await waking.count()) === 0, "R-5 붙은 뒤에도 깨우는 중 글")
  await page.unroute("**/api/demo-accounts")

  // ── W1-4 끊김이 이어지면 다시 묻기를 다 쓴 뒤 오류 + 다시 시도 ──
  calls = 0
  await page.route("**/api/demo-accounts", (route) => {
    calls += 1
    return route.abort("connectionreset")
  })
  await page.reload()
  await waking.waitFor()
  await passWake(ctx, page, () => calls, 7, "W1-4")
  await alertShown(ctx, page, "W1-4 끊긴 응답")
  ctx.check(
    calls === 7,
    `W1-4 끊김 — 목록 요청 ${calls}번(기대 7 — 처음 하나 + 다시 6 · WAKE.retries)`
  )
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
