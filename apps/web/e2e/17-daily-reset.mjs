// 판정 표 07 W1-40 — 세대가 바뀜: 매일 04:00(Asia/Seoul)(크롬)
// 시험 시계를 다음 03:59:50(한국 시간)으로 건너뛴 뒤 +15초 → 04:00 되돌림이 시험 시계를 따라 돎(D-021) → W1-39와 같은 안내 · 새 세대
export const name = "W1-40 매일 04:00 되돌림"
export const only = "chromium"

const SEOUL = 9 * 3_600_000

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "operator")
  const token0 = await ctx.tokenOf(ctx.api, "operator")
  const gen0 = (await ctx.api.state(token0)).generation
  const clock = await ctx.api.clock()
  const now = Date.parse(clock.now)
  // 다음 03:59:50(한국 시간)
  const day = Math.floor((now + SEOUL) / 86_400_000) * 86_400_000 - SEOUL
  let target = day + 3 * 3_600_000 + 59 * 60_000 + 50_000
  if (target <= now) target += 86_400_000
  await ctx.api.shift(target - now)
  await ctx.waitLive(page, 30_000)
  ctx.check(
    (await page.locator('[data-part="generation-changed"]').count()) === 0,
    "W1-40 04:00 전에 세대가 바뀜"
  )
  await ctx.api.shift(15_000)
  const notice = page.locator('[data-part="generation-changed"]')
  await notice.waitFor({ timeout: 30_000 })
  ctx.check(
    (await notice.innerText()).includes("데모가 처음 상태로 돌아갔습니다"),
    "W1-40 안내 글"
  )
  await ctx.waitLive(page, 30_000)
  const gen1 = (await ctx.api.state(await ctx.tokenOf(ctx.api, "operator")))
    .generation
  ctx.check(gen1 !== gen0, "W1-40 세대가 그대로")
  ctx.note(
    `W1-40 시험 시계 → ${(await ctx.api.clock()).now} · 04:00 되돌림 · 새 세대`
  )
}
