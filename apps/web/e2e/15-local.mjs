// 판정 표 07 W1-37 · W1-41 — 로컬 시뮬레이션 넘어감과 돌아옴 · simulator를 멈췄다 다시 띄움(엔진 셋 +3폭)
// W1-37 simulator를 멈추고 10초 넘게 답이 없으면 「로컬 시뮬레이션 — 까닭: …」 · 「다른 화면과 맞춰지지 않습니다」 · 서버 다시 붙기는 뒤에서 계속
//   다시 띄우면 로컬 값을 모두 버리고 다시 맞춤(타일 = 그때의 /api/state) · 맞추는 동안(/api/state를 붙잡음) 로컬 값이 보이지 않음(불러오는 중)
// W1-41 다시 붙으면 새 세대 · 시드 값 · 새 토큰(같은 데모 계정으로 /api/login — 사람이 정할 것 8번) · 세대 바뀜 안내
export const name = "W1-37 · W1-41 로컬 시뮬레이션 · 다시 띄움"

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
  const { page } = await ctx.open()
  const logins = []
  page.on("request", (r) => {
    if (r.url().endsWith("/api/login")) logins.push(Date.now())
  })
  await ctx.signIn(page, ctx.base, "admin")
  const gen0 = (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin")))
    .generation

  const stoppedAt = Date.now()
  await ctx.sim.stopSim()
  await ctx.waitFor(
    "W1-37 로컬로 넘어감",
    async () => (await ctx.modeOf(page)) === "local",
    { timeout: 25_000 }
  )
  const localAfter = Date.now() - stoppedAt
  const body = await page.locator("body").innerText()
  ctx.check(body.includes("로컬 시뮬레이션"), "W1-37 로컬 제목")
  const reason = /까닭: 서버(?:가|에) 10초 넘게 [^.]+\./.exec(body)?.[0]
  ctx.check(reason !== undefined, "W1-37 까닭 글 없음")
  ctx.check(
    body.includes("다른 화면과 맞춰지지 않습니다"),
    "W1-37 맞춰지지 않음 글"
  )
  ctx.check(localAfter >= 10_000, `W1-37 ${localAfter}ms 만에 로컬(10초 전)`)
  await ctx.waitFor(
    "W1-37 로컬 값이 1초마다 바뀜",
    async () => (await ctx.headerLine(page))?.startsWith("1초마다 갱신"),
    { timeout: 5_000 }
  )
  await ctx.wide(ctx, page, "W1-37 로컬")
  ctx.note(
    `W1-37 simulator 멈춤 → ${(localAfter / 1000).toFixed(1)}초 뒤 로컬 · ${reason}`
  )

  // ── 다시 띄움 → 서버로 돌아와 다시 맞춤(로컬 값을 버림) ──
  const n0 = logins.length
  const startedAt = Date.now()
  await noLocalWhileSyncing(
    ctx,
    page,
    "W1-37",
    () => ctx.sim.startSim(),
    "dashboard-loading"
  )
  await ctx.waitLive(page, 45_000)
  const back = Date.now() - startedAt
  const token = await ctx.tokenOf(ctx.api, "admin")
  await ctx.api.freeze()
  try {
    await ctx.waitFor("W1-37 돌아온 뒤 타일 = /api/state", async () => {
      const diff = ctx.tileDiff(
        await ctx.tiles(page),
        ctx.expectBoard(await ctx.api.state(token))
      )
      if (diff.length) throw new Error(diff.join(" · "))
      return true
    })
  } finally {
    await ctx.api.resume()
  }
  const gen1 = (await ctx.api.state(token)).generation
  ctx.check(gen1 !== gen0, "W1-41 세대가 그대로")
  ctx.check(logins.length > n0, "W1-41 새 토큰을 받지 않음")
  await page.locator('[data-part="generation-changed"]').waitFor()
  ctx.check(
    !(await page.locator("body").innerText()).includes("로컬 시뮬레이션"),
    "W1-37 돌아온 뒤 로컬 글이 남음"
  )
  ctx.note(
    `W1-41 다시 띄운 뒤 ${(back / 1000).toFixed(1)}초에 서버 연결 · 새 세대 · 로그인 다시 ${logins.length - n0}번`
  )
}
