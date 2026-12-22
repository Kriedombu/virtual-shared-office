// 판정 표 10 AD-50(끊김 · 로컬) · AD-51 — 화면 A-3 상태 갈래(엔진 셋 +3폭 · AD-51은 크롬 +3폭)
// AD-51 스켈레톤 「단말을 불러오는 중입니다」(page.route로 /api/admin/terminals를 붙잡음) / 코드 발급 500 → 「등록 코드를 만들지 못했습니다」 · 코드 없음
// AD-50 연결 끊김 공통 줄(+ 「연결이 끊겨 연결 수가 멈췄습니다」) / 로컬: 코드 발급 · 폐기 · 재발급 잠금 「로컬 시뮬레이션 중에는 단말을 등록하거나 폐기할 수 없습니다」
export const name = "AD-50 · AD-51 A-3 상태 갈래"

const mode = (page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode") ?? null
  )

export async function run(ctx) {
  if (ctx.engine === "chromium") {
    // ── AD-51 로딩 ──
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "admin")
    const hold = await ctx.holdRoute(page, "**/api/admin/terminals")
    await page.getByRole("link", { name: "단말", exact: true }).first().click()
    const loading = page.locator('[data-part="terminals-loading"]')
    await loading.waitFor()
    ctx.check(
      (await loading.textContent()).includes("단말을 불러오는 중입니다"),
      "AD-51 로딩 글 없음"
    )
    await ctx.skeletonsShown(
      ctx,
      page,
      '[data-part="terminals-loading"]',
      "AD-51"
    )
    await ctx.wide(ctx, page, "AD-51 로딩")
    await hold.release()
    await ctx.waitAdmin(page)

    // ── AD-51 코드 발급 500 → 실패 글 · 코드 없음 · 단말 그대로 ──
    const before = (
      await ctx.adminCall(ctx.sim.simUrl, "GET", "/admin/terminals", {
        token: await ctx.tokenOf(ctx.api, "admin"),
      })
    ).body.terminals.length
    await page.route("**/api/admin/terminals", (route) =>
      route.request().method() === "POST"
        ? route.fulfill({
            status: 500,
            contentType: "application/problem+json",
            body: JSON.stringify({
              type: "/problems/internal",
              title: "서버 오류",
              status: 500,
              code: "INTERNAL",
            }),
          })
        : route.fallback()
    )
    await page.locator('[data-part="issue-open"]').click()
    const d = page.locator('[data-part="issue-dialog"]')
    await d.waitFor()
    await d.getByRole("button", { name: "코드 만들기" }).click()
    await ctx.waitFor("AD-51 실패 글", async () =>
      (await d.innerText()).includes("등록 코드를 만들지 못했습니다")
    )
    ctx.check(
      (await page.locator('[data-part="code"]').count()) === 0,
      "AD-51 실패인데 코드가 보임"
    )
    await ctx.wide(ctx, page, "AD-51 코드 발급 실패")
    await page.unroute("**/api/admin/terminals")
    await d.getByRole("button", { name: "취소", exact: true }).click()
    await d.waitFor({ state: "detached" })
    const after = (
      await ctx.adminCall(ctx.sim.simUrl, "GET", "/admin/terminals", {
        token: await ctx.tokenOf(ctx.api, "admin"),
      })
    ).body.terminals.length
    ctx.check(
      after === before,
      `AD-51 500인데 단말이 생김 ${before} → ${after}`
    )
    ctx.note("AD-51 page.route로 /api/admin/terminals를 붙잡았다 풂 · POST 500")
  }

  // ── AD-50 끊김 ──
  const { page, context } = await ctx.open()
  let blocked = false
  const open = new Set()
  await context.routeWebSocket(/\/mqtt$/, (ws) => {
    if (blocked) {
      ws.close()
      return
    }
    open.add(ws)
    ws.onClose(() => open.delete(ws))
    ws.connectToServer()
  })
  await ctx.adminSignIn(page, ctx.base, "admin", "/terminals")
  await ctx.goAdmin(page, "/terminals", "?terminal=kiosk-room-a")
  const cut = async () => {
    blocked = true
    for (const ws of open) await ws.close()
    await ctx.waitFor(
      "AD-50 끊김",
      async () => (await mode(page)) === "offline",
      { timeout: 5_000 }
    )
  }
  await cut()
  ctx.check(
    (await ctx.bodyText(page)).includes("서버와 연결이 끊겼습니다"),
    "AD-50 공통 줄 없음"
  )
  ctx.check(
    (
      await page.locator('[data-part="connections-paused"]').innerText()
    ).includes("연결이 끊겨 연결 수가 멈췄습니다"),
    "AD-50 연결 수 멈춤 글 없음"
  )
  ctx.check(
    await ctx.isLocked(page.locator('[data-part="issue-open"]')),
    "AD-50 끊긴 동안 코드 발급가 열림"
  )
  await ctx.wideWhile(ctx, page, "AD-50 끊김", {
    holds: async () => (await mode(page)) === "offline",
    enter: async () => {
      blocked = false
      await ctx.waitAdmin(page, 45_000)
      await cut()
    },
  })
  blocked = false
  await ctx.waitAdmin(page, 45_000)

  // ── AD-50 로컬 ──
  await ctx.sim.stopSim()
  await ctx.waitFor(
    "AD-50 로컬로 넘어감",
    async () => (await mode(page)) === "local",
    { timeout: 25_000 }
  )
  const LOCAL = "오프라인 모드 중에는 단말을 등록하거나 폐기할 수 없습니다"
  // 잠금 이유는 머리 단추 아래 패키지 이유 칸(primaryAction disabledReason — 장부 K-8) · 단추가 aria-describedby로 그 글을 가리키는지까지
  const issueReason = () =>
    page.evaluate(() => {
      const b = document.querySelector('[data-part="issue-open"]')
      const id = b?.getAttribute("aria-describedby")
      const r = id ? document.getElementById(id) : null
      return r?.getAttribute("data-slot") === "page-action-reason"
        ? r.textContent
        : `(이유 칸 없음 — describedby ${id})`
    })
  await ctx.waitFor("AD-50 로컬 잠금 글", async () =>
    (await issueReason()).includes(LOCAL)
  )
  ctx.check(
    (
      await page.locator('[data-part="terminal-lock-reason"]').innerText()
    ).includes(LOCAL),
    "AD-50 상세 잠금 글"
  )
  for (const part of ["issue-open", "revoke-open", "reissue-open"])
    ctx.check(
      await ctx.isLocked(page.locator(`[data-part="${part}"]`)),
      `AD-50 로컬인데 ${part}가 열림`
    )
  await ctx.wide(ctx, page, "AD-50 로컬")
  await ctx.sim.startSim()
  await ctx.waitAdmin(page, 45_000)
  ctx.check(
    !(await ctx.isLocked(page.locator('[data-part="issue-open"]'))),
    "AD-50 다시 붙었는데 코드 발급가 잠김"
  )
  ctx.note(
    "AD-50 page.routeWebSocket 끊음 → 공통 줄 · 연결 수 멈춤 · simulator 멈춤 → 로컬 잠금 → 다시 띄움"
  )
}
