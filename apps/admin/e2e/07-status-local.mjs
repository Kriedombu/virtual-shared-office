// 판정 표 10 AD-19 · AD-28 · AD-29 · AD-30 · AD-60 — 화면 A-1 로컬 · 다시 뜸 · 인증 거절 · 토큰 만료(엔진 셋 +3폭 · AD-19 · AD-29는 크롬)
// AD-28 simulator를 멈추고 10초 넘게 답이 없으면 「로컬 시뮬레이션 중에는 서버 상태를 알 수 없습니다」만 · 세대 · 연결 수 타일 없음 · 「처음 상태로」 잠금 ·
//   다시 띄우면 로컬 값을 버리고 다시 맞춤
// AD-29 simulator를 멈췄다 다시 띄움 · 다른 문맥이 되돌림 → 다시 맞추는 중을 거쳐 새 세대 · 새 시작 시각 · 새 토큰
// AD-30 새 토큰도 받지 못하면(/api/login 401) 로컬로 넘어가지 않고 「로그인 시간이 끝났습니다…」 + 데모 로그인 단추(W1-42 꼴)
// AD-60 시계 건너뛰기 15분 → 서버 DISCONNECT 0x87 → 곧바로 닫고 새 토큰으로 다시 붙어 다시 맞춤(그 사이 「처음 상태로」 잠금)
// AD-19 시계를 03:59:50(한국 시간)으로 건너뛰기 → 04:00에 새 세대 · 「마지막 되돌림」이 바뀜(W1-40과 같은 길)
export const name = "AD-19 · AD-28 - AD-30 · AD-60 A-1 로컬 · 다시 뜸 · 토큰"

const SEOUL = 9 * 3_600_000
const SIGN_IN =
  "로그인 시간이 끝났습니다. 데모 계정으로 다시 들어갈 수 있습니다"

const mode = (page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode") ?? null
  )

/** 「처음 상태로」 잠김을 그때그때 적는다(짧은 틈 — 다시 붙는 동안) */
async function watchLock(page) {
  await page.evaluate(() => {
    const read = () => {
      const b = document.querySelector('[data-part="reset-open"]')
      return b === null
        ? null
        : b.hasAttribute("disabled") ||
            b.getAttribute("aria-disabled") === "true" ||
            b.hasAttribute("data-disabled")
    }
    window.__locks = [read()]
    new MutationObserver(() => {
      const v = read()
      if (window.__locks.at(-1) !== v) window.__locks.push(v)
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
    })
  })
}

export async function run(ctx) {
  const { page, context } = await ctx.open()
  const logins = []
  context.on("request", (r) => {
    if (r.url().endsWith("/api/login") && r.method() === "POST")
      logins.push(Date.now())
  })
  // 서버가 보낸 MQTT DISCONNECT(종류 14)의 이유 코드 — 한 패킷이 프레임 여럿으로 쪼개져 오므로 이어 붙여 자른다(flow-helpers mqttStream)
  const disconnects = []
  page.on("websocket", (ws) => {
    const feed = ctx.mqttStream()
    ws.on("framereceived", (f) => {
      for (const p of feed(f.payload))
        if (p.type === 14) disconnects.push(p.buf[p.bodyStart] ?? 0)
    })
  })
  await ctx.adminSignIn(page, ctx.base, "admin")

  // ── AD-60 시계 +15분 → DISCONNECT 0x87 → 새 토큰으로 다시 붙음 · 그 사이 잠금 ──
  {
    await watchLock(page)
    const n0 = logins.length
    await ctx.api.shift(15 * 60_000 + 5_000)
    await ctx.waitFor("AD-60 서버 DISCONNECT 0x87", () =>
      disconnects.includes(0x87)
    )
    await ctx.waitFor("AD-60 새 토큰", () => logins.length > n0, {
      timeout: 20_000,
    })
    await ctx.waitAdmin(page, 30_000)
    const locks = await page.evaluate(() => window.__locks)
    ctx.check(
      locks.includes(true),
      `AD-60 다시 붙는 동안 「처음 상태로」가 잠기지 않음 — ${locks.join(" → ")}`
    )
    ctx.check(
      !(await ctx.isLocked(ctx.resetButton(page))),
      "AD-60 다시 맞춘 뒤에도 잠김"
    )
    ctx.note(
      `AD-60 시계 +15분 5초 → DISCONNECT ${disconnects.map((c) => `0x${c.toString(16)}`).join(" · ")} → 로그인 다시 ${logins.length - n0}번 · 잠김 기록 ${locks.join(" → ")}`
    )
  }

  // ── AD-28 로컬 ──
  const gen0 = (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin")))
    .generation
  const started0 = await ctx.statusTile(page, "시작 시각")
  const stoppedAt = Date.now()
  await ctx.sim.stopSim()
  await ctx.waitFor(
    "AD-28 로컬로 넘어감",
    async () => (await mode(page)) === "local",
    { timeout: 25_000 }
  )
  const after = Date.now() - stoppedAt
  ctx.check(after >= 10_000, `AD-28 ${after}ms 만에 로컬(10초 전)`)
  const local = page.locator('[data-part="status-local"]')
  await local.waitFor()
  ctx.check(
    (await local.innerText()).includes(
      "로컬 시뮬레이션 중에는 서버 상태를 알 수 없습니다"
    ),
    "AD-28 로컬 글"
  )
  ctx.check(
    (await page.locator('[data-part="status-tiles"]').count()) === 0,
    "AD-28 로컬인데 세대 · 연결 수 타일이 보임"
  )
  ctx.check(
    !/초기화 회차 [0-9a-f]{4}…/.test(await ctx.bodyText(page)),
    "AD-28 로컬인데 세대 값이 보임"
  )
  ctx.check(
    await ctx.isLocked(ctx.resetButton(page)),
    "AD-28 「처음 상태로」가 열림"
  )
  ctx.check(
    (await ctx.bodyText(page)).includes(
      "로컬 시뮬레이션 중에는 처음 상태로 돌릴 수 없습니다"
    ),
    "AD-28 잠금 까닭 글"
  )
  await ctx.wide(ctx, page, "AD-28 로컬")

  // ── AD-29 다시 띄움 → 새 세대 · 새 시작 시각 · 새 토큰 ──
  const n1 = logins.length
  // 다시 띄운 뒤 맞추는 동안(/api/state를 붙잡음) 로컬 값을 서버 값처럼 보이지 않음 — 세대 「local」 · 로컬 시작 시각이 타일 · 머리에 남았다
  // (화면이 맞추는 동안 앞 값을 붙잡는데 그 앞 값이 로컬 값이었음 · 위반 주입 2026-12-19에 찾음)
  const back = await ctx.holdRoute(page, "**/api/state")
  await ctx.sim.startSim()
  await page.locator('[data-part="syncing"]').waitFor({ timeout: 45_000 })
  const syncingTile = await ctx.statusTile(page, "초기화 회차")
  ctx.check(
    !/초기화 회차 loca/.test(await ctx.bodyText(page)) &&
      (await page.locator('[data-part="status-tiles"]').count()) === 0,
    `AD-28 다시 띄운 뒤 맞추는 동안 로컬 값이 보임 — 타일 ${syncingTile}`
  )
  ctx.check(
    (await page.locator('[data-part="status-loading"]').count()) === 1,
    "AD-28 다시 띄운 뒤 맞추는 동안 불러오는 중이 아님"
  )
  await back.release()
  await ctx.waitAdmin(page, 45_000)
  const gen1 = (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin")))
    .generation
  ctx.check(gen1 !== gen0, "AD-29 다시 띄웠는데 세대가 그대로")
  await ctx.waitFor("AD-29 새 세대 타일", async () =>
    (await ctx.statusTile(page, "초기화 회차"))?.startsWith(
      `초기화 회차 ${gen1.slice(0, 4)}…`
    )
  )
  ctx.check(
    (await ctx.statusTile(page, "시작 시각")) !== started0,
    "AD-29 시작 시각이 그대로"
  )
  ctx.check(logins.length > n1, "AD-29 새 토큰을 받지 않음")
  await page.locator('[data-part="generation-changed"]').waitFor()
  ctx.note(
    `AD-28 simulator 멈춤 → ${(after / 1000).toFixed(1)}초 뒤 로컬 · AD-29 다시 띄움 → 새 세대 · 로그인 다시 ${logins.length - n1}번`
  )

  if (ctx.engine === "chromium") {
    // ── AD-29 다른 문맥이 되돌림(관리자 REST) → 다시 맞추는 중을 거쳐 새 세대 ──
    const hold = await ctx.holdRoute(page, "**/api/state")
    await ctx.api.adminReset(await ctx.tokenOf(ctx.api, "admin"))
    await page.locator('[data-part="syncing"]').waitFor({ timeout: 20_000 })
    await hold.release()
    await ctx.waitAdmin(page, 30_000)
    const gen2 = (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin")))
      .generation
    await ctx.waitFor("AD-29 되돌린 뒤 새 세대 타일", async () =>
      (await ctx.statusTile(page, "초기화 회차"))?.startsWith(
        `초기화 회차 ${gen2.slice(0, 4)}…`
      )
    )

    // ── AD-19 03:59:50 → 04:00 새 세대 · 마지막 되돌림 바뀜 ──
    const last0 = (
      await page.locator('[data-part="rollback"]').innerText()
    ).replace(/\s+/g, " ")
    const now = Date.parse((await ctx.api.clock()).now)
    const day = Math.floor((now + SEOUL) / 86_400_000) * 86_400_000 - SEOUL
    let target = day + 3 * 3_600_000 + 59 * 60_000 + 50_000
    if (target <= now) target += 86_400_000
    await ctx.api.shift(target - now)
    await ctx.waitAdmin(page, 30_000)
    const gen3 = (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin")))
      .generation
    ctx.check(gen3 === gen2, "AD-19 04:00 전에 세대가 바뀜")
    await ctx.api.shift(15_000)
    await ctx.waitFor(
      "AD-19 04:00 새 세대",
      async () =>
        (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin")))
          .generation !== gen2,
      { timeout: 30_000 }
    )
    const st = await ctx.api.state(await ctx.tokenOf(ctx.api, "admin"))
    await ctx.waitFor(
      "AD-19 마지막 되돌림 = 새 startedAt",
      async () =>
        (await page.locator('[data-part="rollback"]').innerText()).includes(
          ctx.hms(st.startedAt)
        ),
      { timeout: 30_000 }
    )
    ctx.check(
      ctx.hms(st.startedAt).startsWith("04:00"),
      `AD-19 새 시작 시각이 04:00이 아님 ${st.startedAt}`
    )
    ctx.note(
      `AD-19 시계 → 03:59:50 → +15초 → 04:00 되돌림 · 마지막 되돌림 ${last0.match(/마지막 되돌림 (\S+)/)?.[1]} → ${ctx.hms(st.startedAt)}`
    )
  }

  // ── AD-30 새 토큰도 401 → 인증 거절 · 로컬 없음 ──
  let refused = 0
  await page.route("**/api/login", (route) => {
    refused += 1
    return route.fulfill({
      status: 401,
      contentType: "application/problem+json",
      body: JSON.stringify({
        type: "/problems/unauthorized",
        title: "인증 필요",
        status: 401,
        code: "UNAUTHORIZED",
        detail: "시험이 넣은 401입니다",
      }),
    })
  })
  await ctx.api.shift(15 * 60_000 + 5_000)
  await ctx.waitFor(
    "AD-30 인증 거절 화면",
    async () => (await ctx.bodyText(page)).includes(SIGN_IN),
    { timeout: 30_000 }
  )
  ctx.check(refused >= 1, "AD-30 로그인을 다시 부르지 않음")
  ctx.check(
    !(await ctx.bodyText(page)).includes("로컬 시뮬레이션"),
    "AD-30 로컬로 넘어감"
  )
  await ctx.wide(ctx, page, "AD-30 인증 거절")
  await page.unroute("**/api/login")
  await page.getByRole("button", { name: "데모 로그인으로" }).click()
  await page.getByRole("button", { name: "관리자로 들어가기" }).waitFor()
  ctx.note(
    `AD-30 시계 +15분 5초 · /api/login 401(${refused}번) → 인증 거절 화면 → S-1`
  )
}
