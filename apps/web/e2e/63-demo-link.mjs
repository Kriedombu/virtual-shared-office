// 업계 대조 H2 · 화면 정리 H-1 「바뀌는 다른 화면」 — 주소 `?demo=<역할>`(허브 역할 단추)로 S-1의 같은 데모 로그인을 바로(엔진 셋)
// 1 `/?demo=operator` → W-1 운영자 · 로그인 요청 하나 · 주소에 demo 없음 / 2 같은 탭 운영자 세션 + `/?demo=admin` → 관리자로 다시 들어감
// 3 같은 역할 세션 + `/dashboard?demo=admin` → 로그인 요청 없음 · 주소에서만 지움 / 4 받지 않는 값 `?demo=kiosk` → 평소 S-1 · 요청 없음
// 5 들어가기 실패(/api/login 500) → 단추를 누른 때와 같은 얼럿 · 다시 부르지 않음 → 단추로 들어감
export const name = "H2 주소 역할로 바로 데모 로그인"

const roleOf = (page) =>
  page.evaluate(
    () =>
      JSON.parse(sessionStorage.getItem("vso-web-session") ?? "null")?.account
        ?.role ?? null
  )

export async function run(ctx) {
  const { page } = await ctx.open()
  const logins = []
  page.on("request", (r) => {
    if (r.url().endsWith("/api/login") && r.method() === "POST")
      logins.push(r.postData())
  })

  // ── 1 운영자 ──
  await page.goto(`${ctx.base}/?demo=operator`)
  await page.waitForURL(/\/dashboard$/)
  await ctx.waitLive(page)
  ctx.check(
    (await roleOf(page)) === "operator",
    `H2 1 역할 ${await roleOf(page)}(기대 operator)`
  )
  ctx.check(logins.length === 1, `H2 1 로그인 요청 ${logins.length}번(기대 1)`)
  ctx.check(
    !page.url().includes("demo="),
    `H2 1 주소에 demo가 남음 — ${page.url()}`
  )

  // ── 2 다른 역할 세션이 있는 같은 탭 ──
  await page.goto(`${ctx.base}/?demo=admin`)
  await ctx.waitFor(
    "H2 2 관리자로 다시 들어감",
    async () => (await roleOf(page)) === "admin"
  )
  await page.waitForURL(/\/dashboard$/)
  await ctx.waitLive(page)
  ctx.check(
    logins.length === 2,
    `H2 2 로그인 요청 누적 ${logins.length}번(기대 2)`
  )
  ctx.check(
    (await page.locator("body").innerText()).includes("관리자"),
    "H2 2 계정 메뉴에 관리자 없음"
  )

  // ── 3 같은 역할 — 요청 없이 주소에서만 지움 ──
  await page.goto(`${ctx.base}/dashboard?demo=admin`)
  await ctx.waitLive(page)
  await ctx.waitFor(
    "H2 3 주소에서 demo 지움",
    async () => new URL(page.url()).search === ""
  )
  ctx.check(
    logins.length === 2,
    `H2 3 같은 역할인데 로그인 요청 ${logins.length - 2}번`
  )
  ctx.check(
    new URL(page.url()).pathname === "/dashboard",
    `H2 3 주소 ${page.url()}`
  )

  // ── 4 받지 않는 값 ──
  const fresh = await ctx.open()
  const freshLogins = []
  fresh.page.on("request", (r) => {
    if (r.url().endsWith("/api/login") && r.method() === "POST")
      freshLogins.push(1)
  })
  await fresh.page.goto(`${ctx.base}/?demo=kiosk`)
  const buttons = fresh.page.getByRole("button", { name: /로 들어가기$/ })
  await ctx.waitFor(
    "H2 4 평소 S-1 역할 단추 셋",
    async () => (await buttons.count()) === 3
  )
  await ctx.waitFor(
    "H2 4 주소에서 demo 지움",
    async () => new URL(fresh.page.url()).search === ""
  )
  ctx.check(
    freshLogins.length === 0,
    `H2 4 받지 않는 값인데 로그인 요청 ${freshLogins.length}번`
  )

  // ── 5 들어가기 실패 ──
  const failed = await ctx.open()
  let refused = 0
  await failed.page.route("**/api/login", (route) => {
    refused += 1
    return route.fulfill({
      status: 500,
      contentType: "application/problem+json",
      body: JSON.stringify({
        type: "/problems/internal",
        title: "시험",
        status: 500,
        code: "INTERNAL",
        detail: "시험이 넣은 500입니다",
      }),
    })
  })
  await failed.page.goto(`${ctx.base}/?demo=user`)
  await failed.page.locator('[data-part="login-unreachable"]').waitFor()
  ctx.check(
    new URL(failed.page.url()).search === "",
    `H2 5 주소에 demo가 남음 — ${failed.page.url()}`
  )
  await ctx.wide(ctx, failed.page, "H2 5 주소 역할 들어가기 실패")
  ctx.check(
    refused === 1,
    `H2 5 실패 뒤 로그인 요청 ${refused}번(기대 1 — 저절로 다시 부르지 않음)`
  )
  await failed.page.unroute("**/api/login")
  await failed.page
    .getByRole("button", { name: "일반 사용자로 들어가기" })
    .click()
  await failed.page.waitForURL(/\/dashboard$/)
  await ctx.waitLive(failed.page)
  ctx.note(
    `H2 운영자 · 관리자로 바꿈 · 같은 역할 · 받지 않는 값 · 실패(${refused}번) 뒤 단추`
  )
}
