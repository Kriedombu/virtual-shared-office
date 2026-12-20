// 판정 표 09 W3-40 · W3-42 — 멈춘 뒤 다시 붙음 · 돌지 않은 자동화가 어느 화면에도 돈 것처럼 보이지 않음(엔진 셋 +3폭)
// W3-40 simulator를 멈춤 → 연결 끊김 → 10초 넘으면 로컬 시뮬레이션(까닭과 함께) → 다시 띄우면 붙어 로컬 상태를 버리고 다시 맞춤(맞추는 동안 로컬 값이 보이지 않음) · 새 세대 · 새 토큰 ·
//   「데모가 처음 상태로 돌아갔습니다…」. 끝나지 않은 내 명령의 「알 수 없음」은 W-2 쪽 판정 표 08 W2-33(31-control-connection)이 같은 멈춤으로 본다
// W3-42 시작 자동화가 돈 뒤 멈췄다 다시 띄움 → W-1 · W-2 · W-3 어디에도 「자동으로 켰습니다/껐습니다」 없음 · 회의실 B 시드에 「자동화가 실행되지 않았습니다」
export const name = "W3-40 · W3-42 멈춘 뒤 다시 붙음 · 돌지 않은 자동화"

const AUTO_TEXT = /자동으로 (켰|껐)습니다/

/**
 * 다시 맞추는 동안(/api/state를 붙잡음) 로컬 값이 서버 값처럼 보이지 않음 — 서버로 돌아온 뒤 화면은 불러오는 중(U-6 · 판정 표 10 AD-28에서 찾은 같은 결함 2026-12-19).
 * back: 서버로 돌아가게 하는 일(simulator 다시 띄움 · 막기 풂) · loading: 그 화면의 불러오는 중 표지
 */
async function noLocalWhileSyncing(ctx, page, where, back, loading) {
  const hold = await ctx.holdRoute(page, "**/api/state")
  try {
    const asked = page.waitForRequest(
      (r) => new URL(r.url()).pathname === "/api/state",
      { timeout: 45_000 }
    )
    await back()
    await asked
    await ctx.waitFor(
      `${where} 서버로 돌아옴(맞추는 중)`,
      async () => (await ctx.modeOf(page)) === "server"
    )
    ctx.check(
      (await page.locator(`[data-part="${loading}"]`).count()) === 1,
      `${where} 다시 맞추는 동안 로컬 값이 보임(불러오는 중이 아님)`
    )
  } finally {
    await hold.release()
  }
}

export async function run(ctx) {
  const page = (await ctx.open()).page
  const logins = []
  page.on("request", (r) => {
    if (r.url().endsWith("/api/login")) logins.push(Date.now())
  })
  await ctx.signIn(page, ctx.base, "operator")
  const gen0 = (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin")))
    .generation

  // 시작 자동화가 돈 상태를 만든다(회의실 A 시드 시작까지 건너뛰기)
  const seedA = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  await ctx.shiftTo(ctx.api, Date.parse(seedA.startAt) + 1000)
  await ctx.waitRecords(ctx.api, "rsv-seed-1", 1)
  await ctx.showDayOf(page, ctx.base, seedA)
  await ctx.waitFor("W3-42 멈추기 전 「자동으로 켰습니다」", async () => {
    const r = await ctx.dayItem(page, "rsv-seed-1", "room-a")
    return r?.lines[0]?.kind === "on"
  })

  // ── W3-40 멈춤 → 끊김 → 10초 넘으면 로컬 ──
  const stoppedAt = Date.now()
  await ctx.sim.stopSim()
  await ctx.waitFor(
    "W3-40 로컬로 넘어감",
    async () => (await ctx.modeOf(page)) === "local",
    { timeout: 25_000 }
  )
  const localAfter = Date.now() - stoppedAt
  const body = await page.locator("body").innerText()
  const reason = /원인: (?:서버가 )?10초 넘게 [^.]+\./.exec(body)?.[0]
  ctx.check(
    body.includes("로컬 시뮬레이션") && reason !== undefined,
    "W3-40 로컬 제목 · 까닭 글 없음"
  )
  ctx.check(localAfter >= 10_000, `W3-40 ${localAfter}ms 만에 로컬(10초 전)`)
  await page.locator('[data-part="rooms-local"]').waitFor()
  await ctx.wide(ctx, page, "W3-40 로컬 시뮬레이션")

  // ── 다시 띄움 → 붙어 다시 맞춤 · 새 세대 · 새 토큰 · 처음 상태 안내 ──
  const n0 = logins.length
  await noLocalWhileSyncing(
    ctx,
    page,
    "W3-40",
    () => ctx.sim.startSim(),
    "rooms-loading"
  )
  await ctx.waitRooms(page, 45_000)
  await page
    .locator('[data-part="generation-changed"]')
    .waitFor({ timeout: 20_000 })
  const notice = await page
    .locator('[data-part="generation-changed"]')
    .innerText()
  ctx.check(
    notice.includes("데모가 처음 상태로 돌아갔습니다"),
    `W3-40 안내 글 — ${notice}`
  )
  const gen1 = (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin")))
    .generation
  ctx.check(gen1 !== gen0, "W3-40 세대가 그대로")
  ctx.check(logins.length > n0, "W3-40 새 토큰을 받지 않음")
  ctx.check(
    (await page.locator('[data-part="rooms-local"]').count()) === 0,
    "W3-40 돌아온 뒤 로컬 안내가 남음"
  )
  await ctx.wide(ctx, page, "W3-40 다시 붙음")

  // ── W3-42 어느 화면에도 돌지 않은 자동화가 없음 ──
  const seedA1 = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  await ctx.showDayOf(page, ctx.base, seedA1)
  await ctx.waitFor("W3-42 W-3 회의실 A 기록 없음", async () => {
    const r = await ctx.dayItem(page, "rsv-seed-1", "room-a")
    return r !== undefined && r.lines.length === 0
  })
  const w3 = await page.locator("body").innerText()
  ctx.check(!AUTO_TEXT.test(w3), "W3-42 W-3에 「자동으로 켰습니다/껐습니다」")
  const seedB = await ctx.reservationNow(ctx.api, "rsv-seed-2")
  await ctx.showDayOf(page, ctx.base, seedB)
  await ctx.waitFor(
    "W3-42 회의실 B 「자동화가 실행되지 않았습니다」",
    async () => {
      const r = await ctx.dayItem(page, "rsv-seed-2", "room-b")
      return r?.missed?.includes("자동화가 실행되지 않았습니다") === true
    }
  )
  await ctx.wide(ctx, page, "W3-42 회의실 B 돌지 않음")
  await page.goto(`${ctx.base}/dashboard`)
  await ctx.waitLive(page)
  ctx.check(
    !AUTO_TEXT.test(await page.locator("body").innerText()),
    "W3-42 W-1에 「자동으로 켰습니다/껐습니다」"
  )
  await ctx.openControl(page, ctx.base, "room-a-light-1")
  ctx.check(
    !AUTO_TEXT.test(await page.locator("body").innerText()),
    "W3-42 W-2에 「자동으로 켰습니다/껐습니다」"
  )
  ctx.note(
    `W3-40 멈춤 → ${(localAfter / 1000).toFixed(1)}초 뒤 로컬 · ${reason} · 새 세대 · 로그인 다시 ${logins.length - n0}번`
  )
}
