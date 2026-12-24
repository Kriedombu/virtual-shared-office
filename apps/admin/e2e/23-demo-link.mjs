// 업계 대조 H2 · 화면 정리 H-1 「바뀌는 다른 화면」 — 주소 `?demo=<역할>`(허브 역할 단추)로 S-1의 같은 데모 로그인을 바로(엔진 셋)
// 1 `/?demo=operator` → A-1 운영자 · 로그인 요청 하나 · 주소에 demo 없음 / 2 같은 탭 + `/?demo=admin` → 관리자로 다시 들어감
// 3 admin이 받지 않는 역할 `?demo=user` → 평소 S-1 단추 둘 · 요청 없음
export const name = "H2 주소 역할로 바로 데모 로그인(admin)"

export async function run(ctx) {
  const roleOf = (page) =>
    page.evaluate(
      (key) =>
        JSON.parse(sessionStorage.getItem(key) ?? "null")?.account?.role ??
        null,
      ctx.ADMIN_KEYS.session
    )
  const { page } = await ctx.open()
  const logins = []
  page.on("request", (r) => {
    if (r.url().endsWith("/api/login") && r.method() === "POST") logins.push(1)
  })

  await page.goto(`${ctx.base}/?demo=operator`)
  await page.waitForURL(/\/status$/)
  await ctx.waitAdmin(page)
  ctx.check(
    (await roleOf(page)) === "operator",
    `H2 1 역할 ${await roleOf(page)}(기대 operator)`
  )
  ctx.check(logins.length === 1, `H2 1 로그인 요청 ${logins.length}번(기대 1)`)
  ctx.check(
    !page.url().includes("demo="),
    `H2 1 주소에 demo가 남음 — ${page.url()}`
  )

  await page.goto(`${ctx.base}/?demo=admin`)
  await ctx.waitFor(
    "H2 2 관리자로 다시 들어감",
    async () => (await roleOf(page)) === "admin"
  )
  await page.waitForURL(/\/status$/)
  await ctx.waitAdmin(page)
  ctx.check(
    logins.length === 2,
    `H2 2 로그인 요청 누적 ${logins.length}번(기대 2)`
  )

  const fresh = await ctx.open()
  const freshLogins = []
  fresh.page.on("request", (r) => {
    if (r.url().endsWith("/api/login") && r.method() === "POST")
      freshLogins.push(1)
  })
  await fresh.page.goto(`${ctx.base}/?demo=user`)
  const buttons = fresh.page.getByRole("button", { name: /로 들어가기$/ })
  await ctx.waitFor(
    "H2 3 평소 S-1 역할 단추 둘",
    async () => (await buttons.count()) === 2
  )
  await ctx.waitFor(
    "H2 3 주소에서 demo 지움",
    async () => new URL(fresh.page.url()).search === ""
  )
  ctx.check(
    freshLogins.length === 0,
    `H2 3 받지 않는 역할인데 로그인 요청 ${freshLogins.length}번`
  )
  ctx.note("H2 admin 운영자 → 관리자로 바꿈 · 받지 않는 역할은 평소 S-1")
}
