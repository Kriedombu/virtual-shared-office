// 판정 표 19 SG-11 · SG-13 · SG-14 · SG-15 · SG-18 · SG-21 · SG-22 · SG-24 · SG-27 — 화면 A-6 상태 갈래
// (SG-22 · SG-24는 엔진 셋 +3폭 · 나머지는 크롬 +3폭)
// SG-21 로딩 「제안을 불러오는 중입니다」(스켈레톤) / 빈 「새 제안이 없습니다」 / 목록 오류 + 다시 시도(page.route 붙잡음 · 빈 응답 · 500)
// SG-11 · SG-21 승인 응답 500 → 대화상자 「규칙을 적용하지 못했습니다」 · 서버 규칙 · 제안 그대로
// SG-14 응답이 끊긴 승인(서버는 적용) → 다시 누르면 같은 Idempotency-Key · 수정 순번 한 번만 오름 · 성공 글
// SG-15 다른 관리자가 먼저 승인 → 「다른 관리자가 이미 처리했습니다」 · 서버 상태(적용됨)로 다시 그림 · 규칙이 두 번 바뀌지 않음
// SG-22 · SG-13 운영자: 목록 · 서랍은 보임 · 「제안은 관리자만 승인할 수 있습니다」 · 승인 · 거절 잠김 / 화면 잠금을 건너 REST로 보내면 403(SG-27 — 층마다 따로)
// SG-24 로컬: 승인 · 거절 잠김 · 「로컬 시뮬레이션 중에는 승인할 수 없습니다」 · 로컬에서 승인이 서버로 가지 않음
// SG-18 다시 뜬 뒤(세대 바뀜): 셸 공통 「데모가 처음 상태로 돌아갔습니다」 + 이 화면 「서버가 다시 떠 제안이 시드로 돌아갔습니다」(한 번씩) · 제안이 시드 셋(모두 제안됨)으로
export const name =
  "SG-11 · SG-13 · SG-14 · SG-15 · SG-18 · SG-21 · SG-22 · SG-24 · SG-27 A-6 상태 갈래"
export const openingRule = true

const mode = (page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode") ?? null
  )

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

const drawer = (page) => page.locator('[data-part="suggestion-drawer"]')
const approveBtn = (page) =>
  drawer(page).getByRole("button", { name: "승인", exact: true })
const rejectBtn = (page) =>
  drawer(page).getByRole("button", { name: "거절", exact: true })

async function serverOf(ctx) {
  const token = await ctx.tokenOf(ctx.api, "admin")
  const s = await ctx.adminCall(ctx.sim.simUrl, "GET", "/suggestions", {
    token,
  })
  const r = await ctx.adminCall(ctx.sim.simUrl, "GET", "/rules", { token })
  ctx.check(
    s.status === 200 && r.status === 200,
    `GET /suggestions → ${s.status} · /rules → ${r.status}`
  )
  return { suggestions: s.body.suggestions, rules: r.body.rules, token }
}

/** 고른 제안 주소로 바로 열기 — 서랍까지 */
async function openAt(ctx, page, id) {
  await page.goto(`${ctx.base}/suggestions?suggestion=${id}`)
  await ctx.waitAdmin(page)
  await drawer(page).waitFor()
}

export async function run(ctx) {
  // ── SG-21 로딩 · 빈 · 오류(크롬) ──
  if (ctx.engine === "chromium") {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "admin")
    const held = await ctx.holdRoute(page, "**/api/suggestions")
    await page.getByRole("link", { name: "제안", exact: true }).first().click()
    await page.waitForURL((u) => new URL(u).pathname === "/suggestions")
    const loading = page.locator('[data-part="suggestions-loading"]')
    await loading.waitFor()
    ctx.check(
      await loading.evaluate((el) =>
        `${el.getAttribute("aria-label") ?? ""} ${el.textContent ?? ""}`.includes(
          "제안을 불러오는 중입니다"
        )
      ),
      "SG-21 로딩 글 「제안을 불러오는 중입니다」 없음"
    )
    await ctx.skeletonsShown(
      ctx,
      page,
      '[data-part="suggestions-loading"]',
      "SG-21 로딩"
    )
    await ctx.layout3(page, "SG-21 로딩")
    await held.release()
    await ctx.waitAdmin(page)

    // 빈 — 응답의 제안을 비움
    await page.route("**/api/suggestions", (route) =>
      route.request().method() === "GET"
        ? ctx.rewriteJson(route, (b) => ({ ...b, suggestions: [] }))
        : route.fallback()
    )
    await page.reload()
    await ctx.waitAdmin(page)
    ctx.check(
      (
        await page.locator('[data-part="suggestions-empty"]').innerText()
      ).includes("새 제안이 없습니다"),
      "SG-21 빈 글 없음"
    )
    await ctx.wide(ctx, page, "SG-21 빈")
    await ctx.layout3(page, "SG-21 빈")
    await page.unroute("**/api/suggestions")

    // 목록 오류 — 500 → 다시 시도
    await page.route("**/api/suggestions", (route) =>
      route.request().method() === "GET"
        ? route.fulfill(problem(500, "INTERNAL", "서버 안 오류입니다"))
        : route.fallback()
    )
    await page.reload()
    await ctx.waitAdmin(page)
    const failed = page.locator('[data-part="suggestions-failed"]')
    ctx.check(
      (await failed.innerText()).includes("제안을 받지 못했습니다"),
      "SG-21 목록 오류 글 없음"
    )
    await ctx.wide(ctx, page, "SG-21 목록 오류")
    await page.unroute("**/api/suggestions")
    await failed.getByRole("button", { name: "다시 시도" }).click()
    await page.locator('[data-part="suggestions-table"]').waitFor()

    // ── SG-11 · SG-21 승인 응답 500 — 대화상자 「규칙을 적용하지 못했습니다」 · 서버 그대로 ──
    const before = await serverOf(ctx)
    await openAt(ctx, page, "sg-empty-minutes")
    await page.route("**/api/suggestions/sg-empty-minutes/approve", (route) =>
      route.fulfill(problem(500, "INTERNAL", "서버 안 오류입니다"))
    )
    await approveBtn(page).click()
    const dialog = page.locator('[data-part="approve-dialog"]')
    await dialog.waitFor()
    await dialog
      .getByRole("button", { name: "승인하고 적용", exact: true })
      .click()
    await ctx.waitFor("SG-11 적용 실패 글", async () =>
      (await dialog.innerText()).includes("규칙을 적용하지 못했습니다")
    )
    await ctx.wide(ctx, page, "SG-21 승인 오류")
    await page.unroute("**/api/suggestions/sg-empty-minutes/approve")
    {
      const now = await serverOf(ctx)
      ctx.check(
        JSON.stringify(now.rules) === JSON.stringify(before.rules) &&
          now.suggestions.find((x) => x.id === "sg-empty-minutes")?.status ===
            "proposed",
        "SG-11 적용 실패 뒤 서버 규칙 · 제안이 바뀜"
      )
    }
    await dialog.getByRole("button", { name: "취소", exact: true }).click()
    await dialog.waitFor({ state: "detached" })

    // ── SG-14 응답이 끊긴 승인 → 다시 누르면 같은 키 · 한 번만 적용 ──
    const keys = []
    let cut = true
    await page.route(
      "**/api/suggestions/sg-empty-minutes/approve",
      async (route) => {
        keys.push((await route.request().allHeaders())["idempotency-key"])
        if (!cut) return route.fallback()
        cut = false
        await route.fetch() // 서버는 받아 적용 — 응답만 브라우저에 닿지 않음
        await route.abort("failed")
      }
    )
    await approveBtn(page).click()
    await dialog.waitFor()
    const action = dialog.getByRole("button", {
      name: "승인하고 적용",
      exact: true,
    })
    await action.click()
    await ctx.waitFor("SG-14 끊긴 응답 실패 글", async () =>
      (await dialog.innerText()).includes("규칙을 적용하지 못했습니다")
    )
    {
      const mid = await serverOf(ctx)
      ctx.check(
        mid.rules.find((r) => r.id === "rule-empty").revision === 2,
        "SG-14 준비 — 끊긴 첫 승인이 서버에 닿지 않음"
      )
    }
    await action.click()
    await dialog.waitFor({ state: "detached", timeout: 15_000 })
    await page.locator('[data-part="suggestion-applied"]').waitFor()
    await page.unroute("**/api/suggestions/sg-empty-minutes/approve")
    ctx.check(
      keys.length === 2 && keys[0] !== undefined && keys[0] === keys[1],
      `SG-14 두 승인의 Idempotency-Key가 다름 — ${keys.join(" · ")}`
    )
    {
      const after = await serverOf(ctx)
      ctx.check(
        after.rules.find((r) => r.id === "rule-empty").revision === 2,
        "SG-14 같은 키로 다시 보냈는데 수정 순번이 두 번 오름"
      )
    }

    // ── SG-15 다른 관리자가 먼저 승인 ──
    await openAt(ctx, page, "sg-opening-time")
    const other = await ctx.adminCall(
      ctx.sim.simUrl,
      "POST",
      "/suggestions/sg-opening-time/approve",
      { token: (await serverOf(ctx)).token, key: crypto.randomUUID() }
    )
    ctx.check(
      other.status === 200,
      `SG-15 준비 — 다른 관리자 승인 → ${other.status}`
    )
    // 2초 주기 받기가 서랍을 「적용됨」으로 바꾸기 전에 누른다(바뀌었으면 단추가 없어 이 갈래를 볼 수 없음)
    if ((await approveBtn(page).count()) === 1) {
      await approveBtn(page).click()
      await confirmIfOpen(page)
      const finished = page.locator('[data-part="suggestion-finished"]')
      await finished.waitFor({ timeout: 15_000 })
      ctx.check(
        (await finished.innerText()).includes(
          "다른 관리자가 이미 처리했습니다"
        ),
        "SG-15 먼저 처리됨 글 없음"
      )
    } else
      ctx.note("SG-15 주기 받기가 먼저 서랍을 적용됨으로 바꿈 — 단추 없음 확인")
    await ctx.waitFor(
      "SG-15 서랍이 서버 상태(적용됨)로",
      async () =>
        (await page.locator('[data-part="suggestion-done"]').count()) === 1
    )
    {
      const after = await serverOf(ctx)
      ctx.check(
        after.rules.find((r) => r.id === "rule-opening").revision === 2,
        "SG-15 규칙이 두 번 바뀜"
      )
    }
    await ctx.wide(ctx, page, "SG-15 먼저 처리됨")
    await page.context().close()
  }

  // ── SG-22 · SG-13 · SG-27 운영자(엔진 셋) ──
  {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "operator", "/suggestions")
    const s = await serverOf(ctx)
    const open = s.suggestions.find((x) => x.status === "proposed")
    ctx.check(open !== undefined, "SG-22 준비 — 제안됨이 없음")
    ctx.check(
      (
        await page.locator('[data-part="suggestions-admin-only"]').innerText()
      ).includes("제안은 관리자만 승인할 수 있습니다"),
      "SG-22 운영자 안내 없음"
    )
    ctx.check(
      (await page.locator('[data-part="suggestions-table"]').count()) === 1,
      "SG-22 운영자에게 목록이 안 보임"
    )
    await openAt(ctx, page, open.id)
    ctx.check(
      (await ctx.isLocked(approveBtn(page))) &&
        (await ctx.isLocked(rejectBtn(page))),
      "SG-22 운영자인데 승인 · 거절이 열림"
    )
    ctx.check(
      (
        await page.locator('[data-part="suggestion-lock-reason"]').innerText()
      ).includes("제안은 관리자만 승인할 수 있습니다"),
      "SG-22 서랍 잠금 이유 없음"
    )
    await ctx.wide(ctx, page, "SG-22 운영자 서랍")
    await ctx.layout3(page, "SG-22 운영자 서랍")
    // SG-27 — 화면 잠금을 건너 운영자 토큰으로 REST를 부르면 서버가 403(화면 막음과 따로)
    const direct = await ctx.adminCall(
      ctx.sim.simUrl,
      "POST",
      `/suggestions/${open.id}/approve`,
      {
        token: await ctx.tokenOf(ctx.api, "operator"),
        key: crypto.randomUUID(),
      }
    )
    ctx.check(
      direct.status === 403,
      `SG-13 · SG-27 운영자 REST 승인 → ${direct.status}`
    )
    const after = await serverOf(ctx)
    ctx.check(
      after.suggestions.find((x) => x.id === open.id)?.status === "proposed",
      "SG-13 운영자 요청 뒤 제안이 바뀜"
    )
    await page.context().close()
  }

  // ── SG-24 로컬 · SG-18 다시 뜬 뒤(엔진 셋) ──
  {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "admin", "/suggestions")
    const s = await serverOf(ctx)
    const open = s.suggestions.find((x) => x.status === "proposed")
    await openAt(ctx, page, open.id)
    const sent = []
    page.on("request", (r) => {
      if (r.method() === "POST" && /\/api\/suggestions\//.test(r.url()))
        sent.push(new URL(r.url()).pathname)
    })
    await ctx.sim.stopSim()
    await ctx.waitFor(
      "SG-24 로컬로 넘어감",
      async () => (await mode(page)) === "local",
      { timeout: 25_000 }
    )
    ctx.check(
      (
        await page.locator('[data-part="suggestion-lock-reason"]').innerText()
      ).includes("로컬 시뮬레이션 중에는 승인할 수 없습니다"),
      "SG-24 로컬 잠금 이유 없음"
    )
    ctx.check(
      (await ctx.isLocked(approveBtn(page))) &&
        (await ctx.isLocked(rejectBtn(page))),
      "SG-24 로컬인데 승인 · 거절이 열림"
    )
    await ctx.wide(ctx, page, "SG-24 로컬 서랍")
    await ctx.sim.startSim()
    await ctx.waitAdmin(page, 45_000)
    await page.keyboard.press("Escape")
    await drawer(page).waitFor({ state: "detached" })
    await ctx.waitFor(
      "SG-18 처음 상태로 안내",
      async () =>
        (await ctx.bodyText(page)).includes(
          "데모가 처음 상태로 돌아갔습니다"
        ) &&
        (await page.locator('[data-part="suggestions-reverted"]').count()) === 1
    )
    {
      // 이 화면 안내는 하나이고 셸 공통 안내의 글을 되풀이하지 않는다(같은 제목 둘이 겹치던 것)
      const own = await page
        .locator('[data-part="suggestions-reverted"]')
        .innerText()
      ctx.check(
        own.includes("서버가 다시 떠 제안이 시드로 돌아갔습니다") &&
          !own.includes("데모가 처음 상태로 돌아갔습니다"),
        `SG-18 이 화면 안내가 공통 안내와 겹침 — ${own.replace(/\s+/g, " ")}`
      )
    }
    const fresh = await serverOf(ctx)
    ctx.check(
      fresh.suggestions.length === 3 &&
        fresh.suggestions.every(
          (x) => x.status === "proposed" && x.history.length === 1
        ),
      "SG-18 다시 뜬 뒤 제안이 시드 셋이 아님"
    )
    await ctx.waitFor("SG-18 목록이 시드 셋", async () => {
      const rows = await ctx.adminRows(page, "suggestions-table")
      return rows.length === 3
    })
    ctx.check(
      sent.length === 0,
      `SG-24 로컬에서 승인이 서버로 감 — ${sent.join(" · ")}`
    )
    await page.context().close()
  }
  ctx.note(
    "SG-21 page.route 붙잡음 · 빈 목록 · 500 / SG-11 승인 응답 500 / SG-14 route.fetch 뒤 끊음 / SG-15 다른 관리자 REST 승인 / SG-24 simulator 멈춤 → 다시 띄움(세대 바뀜)"
  )
}

/** 확인 대화상자가 열려 있으면 실행 */
async function confirmIfOpen(page) {
  const dialog = page.locator('[data-part="approve-dialog"]')
  await dialog.waitFor()
  await dialog
    .getByRole("button", { name: "승인하고 적용", exact: true })
    .click()
}
