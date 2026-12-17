// 판정 표 07 W1-26 — 권한 바뀜(크롬 +3폭)
// 관리자 REST(PATCH /api/admin/accounts/{userId})로 일반 사용자를 운영자로 → 서버가 그 사용자의 열린 연결을 DISCONNECT 0x98로 끊고(S-7)
// 화면은 새 토큰(같은 데모 계정으로 /api/login)으로 다시 붙어 다시 맞춤 · 「권한이 바뀌어 연결을 다시 맺었습니다」 · 범위가 새 권한대로(60대)
// 검토 모드라 데모 잠금이 꺼져 있다(DEMO_LOCKED 없음 — D-021)
export const name = "W1-26 권한 바뀜"
export const only = "chromium"

export async function run(ctx) {
  const { page } = await ctx.open()
  const logins = []
  page.on("request", (r) => {
    if (r.url().endsWith("/api/login")) logins.push(r)
  })
  await ctx.signIn(page, ctx.base, "user")
  const user = await ctx.tokenOf(ctx.api, "user")
  const before = (await ctx.api.state(user)).devices.length
  ctx.check(
    (await ctx.tiles(page)).connected.of === before,
    "W1-26 바꾸기 전 범위"
  )
  const admin = await ctx.tokenOf(ctx.api, "admin")
  const n0 = logins.length
  await ctx.api.updateAccount(admin, "demo-user", {
    role: "operator",
    zoneIds: ["z-east"],
  })
  const notice = page.locator('[data-part="permission-changed"]')
  await notice.waitFor({ timeout: 20_000 })
  ctx.check(
    (await notice.innerText()).includes("권한이 바뀌어 연결을 다시 맺었습니다"),
    "W1-26 권한 바뀜 글"
  )
  await ctx.waitLive(page)
  await ctx.waitFor(
    "W1-26 새 권한 범위 60대",
    async () => (await ctx.tiles(page)).connected?.of === 60
  )
  ctx.check(logins.length > n0, "W1-26 새 토큰을 받지 않았다")
  ctx.check(
    (
      await page.getByRole("button", { name: /^사용자 메뉴/ }).innerText()
    ).includes("운영자"),
    "W1-26 계정 메뉴 역할이 바뀌지 않음"
  )
  await ctx.wide(ctx, page, "W1-26 권한 바뀜")
  ctx.note(
    `W1-26 일반 사용자(${before}대) → 운영자(동쪽 구역) · 로그인 다시 ${logins.length - n0}번 · 60대`
  )
}
