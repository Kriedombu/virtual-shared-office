// 판정 표 11 KI-12 · KI-19 · KI-31 — 만료 2분 전 갱신 · 갱신 응답 전 만료(DISCONNECT 0x87) · 체험 토큰 이어 감 · 서버 세대가 바뀜(체험 단말)(엔진 셋)
// KI-12 시험 시계를 13분 30초 건너뜀 → /api/terminal/refresh 한 번 · 새 토큰 15분 · 새 토큰으로 곧 다시 붙음(사람이 정할 것 5번) · K-1로 가지 않음
//   갱신 응답을 붙잡은 채 시계를 16분 건너뜀 → 서버 DISCONNECT 0x87 → 풀면 갱신해 다시 붙음(R-19)
// KI-31 체험 단말 — 13분 30초 건너뜀 → /api/terminal/trial을 다시 불러 이어 감(갱신 자격 없음 · 사람이 정할 것 4번)
// KI-19 체험 단말 — 「처음 상태로」 · simulator 다시 띄움 → 다시 맞추는 중을 거쳐 새 세대 체험 토큰으로 K-2 · 「데모가 처음 상태로 돌아갔습니다」 한 번
export const name = "KI-12 · KI-19 · KI-31 갱신 · 체험 토큰 · 세대 바뀜"

const MIN = 60_000

async function stillDoor(ctx, page, where) {
  await ctx.waitKiosk(page, 30_000)
  ctx.check(
    (await page.locator('[data-part="start"]').count()) === 0,
    `${where} K-1로 감`
  )
}

export async function run(ctx) {
  await ctx.clearDailyReset(ctx.api, 40)

  // ── KI-12 만료 2분 전 갱신 ──
  const t = await ctx.issueTerminal(ctx, "room-c")
  const { page, context } = await ctx.kioskOpen(ctx, "door")
  const sock = await ctx.kioskSocket(context)
  const refreshes = []
  page.on("response", async (r) => {
    if (new URL(r.url()).pathname === "/api/terminal/refresh")
      refreshes.push({
        status: r.status(),
        body: await r.json().catch(() => undefined),
      })
  })
  await ctx.registerCode(page, ctx.base, t.code)
  const firstToken = sock.passwords.at(-1)
  await ctx.api.shift(13 * MIN + 30_000)
  await ctx.waitFor("KI-12 갱신 한 번", () => refreshes.length === 1, {
    timeout: 15_000,
  })
  await stillDoor(ctx, page, "KI-12")
  const r12 = refreshes[0]
  ctx.check(r12.status === 200, `KI-12 갱신 → ${r12.status}`)
  const left = Date.parse(r12.body.expiresAt) - (await ctx.serverNow(ctx.api))
  ctx.check(
    left > 14 * MIN && left <= 15 * MIN,
    `KI-12 새 토큰 ${Math.round(left / 1000)}초(기대 15분)`
  )
  await ctx.waitFor(
    "KI-12 새 토큰으로 다시 붙음",
    () => sock.passwords.at(-1) === r12.body.token
  )
  ctx.check(firstToken !== r12.body.token, "KI-12 같은 토큰으로 다시 붙음")
  ctx.check(refreshes.length === 1, `KI-12 갱신 ${refreshes.length}번(기대 1)`)

  // ── R-19 갱신 응답 전에 토큰이 끝남 → 0x87 → 갱신해 다시 붙음 ──
  const hold = await ctx.holdRoute(page, "**/api/terminal/refresh")
  await ctx.api.shift(16 * MIN)
  await ctx.waitFor(
    "KI-12 서버 DISCONNECT 0x87",
    () => sock.disconnects.includes(0x87),
    { timeout: 15_000 }
  )
  await hold.release()
  await stillDoor(ctx, page, "KI-12 0x87 뒤")
  ctx.check(
    refreshes.at(-1)?.status === 200 &&
      sock.passwords.at(-1) === refreshes.at(-1).body.token,
    "KI-12 0x87 뒤 새 토큰으로 다시 붙지 않음"
  )

  // ── KI-31 체험 토큰 15분 ──
  const trial = await ctx.kioskOpen(ctx, "door")
  const tsock = await ctx.kioskSocket(trial.context)
  const trials = []
  trial.page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/terminal/trial")
      trials.push(Date.now())
  })
  await ctx.startTrial(trial.page, ctx.base, "door")
  const trialToken = tsock.passwords.at(-1)
  await ctx.api.shift(13 * MIN + 30_000)
  await ctx.waitFor("KI-31 체험 토큰 다시 받기", () => trials.length === 2, {
    timeout: 15_000,
  })
  await stillDoor(ctx, trial.page, "KI-31")
  await ctx.waitFor(
    "KI-31 새 체험 토큰으로 다시 붙음",
    () => tsock.passwords.at(-1) !== trialToken
  )
  ctx.check(
    Object.keys((await ctx.kioskStorage(trial.page)).session).length === 0,
    "KI-31 체험 단말이 저장소에 무엇을 둠"
  )

  // ── KI-19 처음 상태로(체험 단말) ──
  const t0 = trials.length
  let synced = false
  trial.page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/state") synced = true
  })
  await ctx.api.adminReset(await ctx.adminTokenFor(ctx.api))
  await ctx.waitFor("KI-19 새 세대 체험 토큰", () => trials.length > t0, {
    timeout: 30_000,
  })
  await stillDoor(ctx, trial.page, "KI-19 처음 상태로")
  ctx.check(synced, "KI-19 다시 맞추지 않음(/api/state 다시 받기 없음)")
  const gen = trial.page.locator('[data-part="generation-changed"]')
  await gen.waitFor()
  ctx.check(
    (await gen.count()) === 1 &&
      (await gen.innerText()).includes("데모가 처음 상태로 돌아갔습니다"),
    "KI-19 세대 바뀜 안내"
  )
  ctx.check(
    (await ctx.doorView(trial.page)).room === ctx.TRIAL_ROOM.name,
    "KI-19 처음 상태로 뒤 K-2가 회의실 B가 아님"
  )

  // ── KI-19 simulator 다시 띄움 ──
  const t1 = trials.length
  await ctx.sim.stopSim()
  await ctx.sim.startSim()
  await ctx.waitFor("KI-19 다시 띄운 뒤 체험 토큰", () => trials.length > t1, {
    timeout: 45_000,
  })
  await stillDoor(ctx, trial.page, "KI-19 다시 띄움")
  ctx.check(
    (await trial.page.locator('[data-part="generation-changed"]').count()) ===
      1,
    "KI-19 다시 띄운 뒤 세대 바뀜 안내가 한 번이 아님"
  )
  ctx.note(
    `KI-12 갱신 ${refreshes.map((r) => r.status).join(",")} · DISCONNECT ${sock.disconnects.map((c) => `0x${c.toString(16)}`).join(",")} · KI-31 · KI-19 체험 토큰 요청 ${trials.length}번`
  )
}
