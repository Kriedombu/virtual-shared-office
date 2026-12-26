// 판정 표 18 AR-30 · AR-31 · AR-33 · AR-38 — 화면 A-4 · A-5 상태 갈래(AR-33 · AR-38은 엔진 셋 +3폭 · AR-30 · AR-31은 크롬 +3폭)
// AR-30 로딩 「규칙을 불러오는 중입니다」(스켈레톤) / 빈 「자동화 규칙이 없습니다」 + 「규칙 만들기」 / 오류 「규칙을 받지 못했습니다」 + 다시 시도
//       (만드는 법: page.route 붙잡음 · 빈 목록으로 바꾼 응답 · 500)
// AR-31 REST 403 → 「자동화 규칙은 관리자와 운영자만 바꿀 수 있습니다」 · 켜고 끔 · 만들기 없음 · 로컬로 넘어가지 않음(A-4 · A-5 모두)
// AR-33 끊김: 공통 줄 · 「연결이 끊겨 마지막 실행이 멈췄습니다」 / 로컬: 켜고 끔 잠금 · 「로컬 시뮬레이션 중에는 규칙을 켜고 끌 수 없습니다」 /
//       다시 뜬 뒤(세대 바뀜): 「서버가 재시작되어 규칙이 초기 데이터로 되돌아갔습니다」 · 바꾼 규칙이 시드 값으로
// AR-24(E2E 몫) 다시 뜬 뒤 마지막 실행은 서버 실행 기록 없음 그대로 「아직 돌지 않았습니다」(멈춘 사이 지난 것을 돈 것처럼 말하지 않음)
// AR-38 A-5 로컬: 저장 잠금 「로컬 시뮬레이션 중에는 규칙을 저장할 수 없습니다」 · 로컬에서 누른 저장이 서버로 가지 않음 · 고치던 값 그대로
export const name = "AR-30 · AR-31 · AR-33 · AR-38 자동화 규칙 상태 갈래"

const mode = (page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode") ?? null
  )

const switches = (page) =>
  page
    .locator('[data-part="rules-table"] [data-part="rule-switch"]')
    .filter({ visible: true })
    .getByRole("switch")

const problem = (status, code, detail) => ({
  status,
  contentType: "application/problem+json",
  body: JSON.stringify({
    type: `/problems/${code.toLowerCase().replace(/_/g, "-")}`,
    title: detail,
    status,
    code,
    detail,
  }),
})

async function rulesOf(ctx) {
  const token = await ctx.tokenOf(ctx.api, "admin")
  const r = await ctx.adminCall(ctx.sim.simUrl, "GET", "/rules", { token })
  ctx.check(r.status === 200, `GET /rules → ${r.status}`)
  return { rules: r.body.rules, token }
}

export async function run(ctx) {
  // ── AR-30 · AR-31(크롬) ──
  if (ctx.engine === "chromium") {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "admin")
    // 로딩 — 목록 응답을 붙잡아 둠
    const held = await ctx.holdRoute(page, "**/api/rules")
    await page
      .getByRole("link", { name: "자동화 규칙", exact: true })
      .first()
      .click()
    await page.waitForURL((u) => new URL(u).pathname === "/rules")
    const loading = page.locator('[data-part="rules-loading"]')
    await loading.waitFor()
    ctx.check(
      await loading.evaluate((el) =>
        `${el.getAttribute("aria-label") ?? ""} ${el.textContent ?? ""}`.includes(
          "규칙을 불러오는 중입니다"
        )
      ),
      "AR-30 로딩 글 「규칙을 불러오는 중입니다」 없음"
    )
    await ctx.skeletonsShown(
      ctx,
      page,
      '[data-part="rules-loading"]',
      "AR-30 로딩"
    )
    await ctx.layout3(page, "AR-30 로딩")
    await held.release()
    await ctx.waitAdmin(page)

    // 빈 — 응답의 규칙을 비움
    await page.route("**/api/rules", (route) =>
      route.request().method() === "GET"
        ? ctx.rewriteJson(route, (b) => ({ ...b, rules: [] }))
        : route.fallback()
    )
    await page.reload()
    await ctx.waitAdmin(page)
    const emptyState = page.locator('[data-part="rules-empty"]')
    ctx.check(
      (await emptyState.innerText()).includes("자동화 규칙이 없습니다"),
      "AR-30 빈 글 없음"
    )
    ctx.check(
      (await emptyState
        .getByRole("link", { name: "규칙 만들기", exact: true })
        .count()) === 1,
      "AR-30 빈 상태에 「규칙 만들기」 없음"
    )
    await ctx.wide(ctx, page, "AR-30 빈")
    await page.unroute("**/api/rules")

    // 오류 — 500 → 다시 시도
    await page.route("**/api/rules", (route) =>
      route.request().method() === "GET"
        ? route.fulfill(problem(500, "INTERNAL", "서버 안 오류입니다"))
        : route.fallback()
    )
    await page.reload()
    await ctx.waitAdmin(page)
    const failed = page.locator('[data-part="rules-failed"]')
    ctx.check(
      (await failed.innerText()).includes("규칙을 받지 못했습니다"),
      "AR-30 오류 글 없음"
    )
    await ctx.wide(ctx, page, "AR-30 오류")
    await page.unroute("**/api/rules")
    await failed.getByRole("button", { name: "다시 시도" }).click()
    await page.locator('[data-part="rules-table"]').waitFor()

    // AR-31 — REST 403(화면 · 서버 층을 따로 — 서버 막음은 simulator 통합 AR-8)
    await page.route("**/api/rules", (route) =>
      route.request().method() === "GET"
        ? route.fulfill(problem(403, "FORBIDDEN", "이 일을 할 권한이 없습니다"))
        : route.fallback()
    )
    for (const path of ["/rules", "/rules/new"]) {
      await page.goto(`${ctx.base}${path}`)
      await ctx.waitAdmin(page)
      const forbidden = page.locator('[data-part="rules-forbidden"]')
      // 403 응답이 그려질 때까지 기다림 — 화면을 연 직후 count()로 한 번 읽어 CI에서 빨강(D-108)
      await ctx.waitFor(
        `AR-31 ${path} 거절 글`,
        async () =>
          (await forbidden.count()) === 1 &&
          (await forbidden.innerText()).includes(
            "자동화 규칙은 관리자와 운영자만 바꿀 수 있습니다"
          )
      )
      ctx.check(
        (await switches(page).count()) === 0 &&
          (await page.locator('[data-part="rule-form"]').count()) === 0 &&
          (await page
            .getByRole("link", { name: "규칙 만들기", exact: true })
            .count()) === 0,
        `AR-31 ${path} 거절인데 켜고 끔 · 양식 · 만들기가 보임`
      )
      ctx.check(
        (await mode(page)) === "server",
        `AR-31 ${path} 거절 뒤 연결 모드 ${await mode(page)}(로컬로 넘어가지 않아야)`
      )
      await ctx.wide(ctx, page, `AR-31 ${path} 거절`)
    }
    await page.unroute("**/api/rules")
    await page.context().close()
  }

  // ── AR-33 끊김 · 로컬 · 다시 뜬 뒤 ──
  {
    const before = await rulesOf(ctx)
    const emptyRule = before.rules.find((r) => r.id === "rule-empty")
    const off = await ctx.adminCall(
      ctx.sim.simUrl,
      "PUT",
      "/rules/rule-empty/enabled",
      {
        token: before.token,
        key: crypto.randomUUID(),
        body: { revision: emptyRule.revision, enabled: false },
      }
    )
    ctx.check(off.status === 200, `AR-33 준비 — 0명 규칙 끄기 → ${off.status}`)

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
    await ctx.adminSignIn(page, ctx.base, "operator", "/rules")
    const cut = async () => {
      blocked = true
      for (const ws of open) await ws.close()
      await ctx.waitFor(
        "AR-33 끊김",
        async () => (await mode(page)) === "offline",
        { timeout: 5_000 }
      )
    }
    await cut()
    ctx.check(
      (await ctx.bodyText(page)).includes("서버와 연결이 끊겼습니다"),
      "AR-33 공통 줄 없음"
    )
    ctx.check(
      (await page.locator('[data-part="rules-paused"]').innerText()).includes(
        "연결이 끊겨 마지막 실행이 멈췄습니다"
      ),
      "AR-33 마지막 실행 멈춤 글 없음"
    )
    await ctx.wideWhile(ctx, page, "AR-33 끊김", {
      holds: async () => (await mode(page)) === "offline",
      enter: async () => {
        blocked = false
        await ctx.waitAdmin(page, 45_000)
        await cut()
      },
    })
    blocked = false
    await ctx.waitAdmin(page, 45_000)

    // 로컬
    await ctx.sim.stopSim()
    await ctx.waitFor(
      "AR-33 로컬로 넘어감",
      async () => (await mode(page)) === "local",
      { timeout: 25_000 }
    )
    ctx.check(
      (
        await page.locator('[data-part="rules-locked-local"]').innerText()
      ).includes("오프라인 모드 중에는 규칙을 켜고 끌 수 없습니다"),
      "AR-33 로컬 잠금 글"
    )
    const all = switches(page)
    const n = await all.count()
    ctx.check(n > 0, "AR-33 로컬에서 규칙 표가 사라짐")
    for (let i = 0; i < n; i++)
      ctx.check(
        await all.nth(i).isDisabled(),
        `AR-33 로컬인데 스위치 ${i} 열림`
      )
    await ctx.wide(ctx, page, "AR-33 로컬")

    // 다시 뜬 뒤 — 세대가 바뀌어 규칙이 시드로
    await ctx.sim.startSim()
    await ctx.waitAdmin(page, 45_000)
    await ctx.waitFor("AR-33 시드로 돌아감 안내", async () =>
      (await ctx.bodyText(page)).includes(
        "서버가 재시작되어 규칙이 초기 데이터로 되돌아갔습니다"
      )
    )
    const after = await rulesOf(ctx)
    ctx.check(
      after.rules.find((r) => r.id === "rule-empty")?.enabled === true,
      "AR-33 다시 뜬 뒤 서버 0명 규칙이 시드(켜짐)가 아님"
    )
    await ctx.waitFor("AR-33 다시 뜬 뒤 스위치 = 시드", () =>
      page
        .locator(
          '[data-part="rules-table"] [data-part="rule-switch"][data-rule="rule-empty"]'
        )
        .filter({ visible: true })
        .first()
        .getByRole("switch")
        .isChecked()
    )
    // AR-24 다시 뜬 뒤 — 멈춘 사이 지난 것을 돈 것처럼 말하지 않음(서버 실행 기록 없음 = 「아직 돌지 않았습니다」)
    await ctx.waitFor(
      "AR-24 다시 뜬 뒤 마지막 실행이 「아직 돌지 않았습니다」",
      async () => {
        const { rules } = await rulesOf(ctx)
        const rows = await ctx.adminRows(page, "rules-table")
        return (
          rules.every((r) => r.lastRun === null) &&
          rows.length === rules.length &&
          rows.every((r) => r.cells?.["마지막 실행"] === "아직 돌지 않았습니다")
        )
      }
    )
    await context.close()
  }

  // ── AR-38 A-5 로컬 — 저장 잠금 · 서버로 가지 않음 · 값 그대로 ──
  {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "admin")
    await page.goto(`${ctx.base}/rules/new`)
    await ctx.waitAdmin(page)
    const sentRules = []
    page.on("request", (r) => {
      if (r.method() !== "GET" && /\/api\/rules/.test(r.url()))
        sentRules.push(`${r.method()} ${new URL(r.url()).pathname}`)
    })
    const nameInput = page.locator('[data-part="rule-name"] input')
    await nameInput.fill("로컬에서 만든 규칙")
    await ctx.sim.stopSim()
    await ctx.waitFor(
      "AR-38 로컬로 넘어감",
      async () => (await mode(page)) === "local",
      { timeout: 25_000 }
    )
    ctx.check(
      (
        await page.locator('[data-part="rule-locked-local"]').innerText()
      ).includes("오프라인 모드 중에는 규칙을 저장할 수 없습니다"),
      "AR-38 로컬 저장 잠금 글"
    )
    const save = page
      .locator('[data-part="rule-form"]')
      .getByRole("button", { name: "저장", exact: true })
    ctx.check(await ctx.isLocked(save), "AR-38 로컬인데 저장이 열림")
    await ctx.wide(ctx, page, "AR-38 로컬")
    ctx.check(
      (await nameInput.inputValue()) === "로컬에서 만든 규칙",
      "AR-38 로컬로 넘어가며 고치던 값이 지워짐"
    )
    await ctx.sim.startSim()
    await ctx.waitAdmin(page, 45_000)
    await ctx.waitFor(
      "AR-38 다시 붙은 뒤 저장 열림",
      async () => !(await ctx.isLocked(save))
    )
    ctx.check(
      sentRules.length === 0,
      `AR-38 로컬에서 규칙이 서버로 감 — ${sentRules.join(" · ")}`
    )
    ctx.check(
      !(await rulesOf(ctx)).rules.some((r) => r.name === "로컬에서 만든 규칙"),
      "AR-38 로컬에서 만든 규칙이 서버에 있음"
    )
  }
  ctx.note(
    "AR-30 page.route 붙잡음 · 빈 목록 · 500 / AR-31 page.route 403 / AR-33 routeWebSocket 끊음 → simulator 멈춤 → 다시 띄움(세대 바뀜) / AR-38 simulator 멈춤"
  )
}
