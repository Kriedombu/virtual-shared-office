// 판정 표 07 W1-46 — 점검 1 · 2 · 10 · 11(엔진 셋)
// 1 다른 화면 갔다 뒤로 · 앞으로: 엉뚱한 스켈레톤 없이(연결은 세션 하나에 하나 — 화면을 옮겨도 다시 붙지 않음) · 2 새로고침: 다시 맞춤을 처음부터
// 10 브라우저 시간대 America/Los_Angeles(timezoneId)에서도 「마지막 수신」이 한국 시간(/api/state lastReportAt 글의 시각)
// 11 진짜 오프라인(context.setOffline) → 끊김 또는 로컬 줄대로 → 돌아오면 서버 연결(요청 하나만 끊기는 W1-4 · W1-32)
//   Firefox · WebKit의 setOffline은 이미 열린 WebSocket을 끊지 않는다(잰 값: 40초 넘게 서버 연결 그대로 · Playwright 안내는 닫힘을 정하려면 routeWebSocket).
//   그래서 WebSocket은 page.routeWebSocket으로 서버와 이어 두고, 오프라인으로 바꿀 때 열린 것을 닫고 그동안 새 연결도 닫는다 — 엔진 셋이 같은 조건
export const name = "W1-46 점검 1 · 2 · 10 · 11"

export async function run(ctx) {
  // ── 10 시간대 ──
  const { page, context } = await ctx.open({
    timezoneId: "America/Los_Angeles",
  })
  let offline = false
  const open = new Set()
  const sockets = []
  await context.routeWebSocket(/\/mqtt$/, (ws) => {
    sockets.push(Date.now())
    if (offline) return void ws.close()
    open.add(ws)
    ws.onClose(() => open.delete(ws))
    ws.connectToServer()
  })
  // 브라우저 시간대는 시차로 본다(LA 표준 480 · 일광 절약 420 — 서울 -540 · UTC 0과 갈림). Intl 시각 글은 린트가 막는다(kui/no-runtime-date-format)
  ctx.check(
    [420, 480].includes(
      await page.evaluate(() => new Date().getTimezoneOffset())
    ),
    "W1-46 10 브라우저 시간대가 바뀌지 않음"
  )
  await ctx.signIn(page, ctx.base, "admin")
  const token = await ctx.tokenOf(ctx.api, "admin")
  await ctx.api.freeze()
  try {
    await ctx.waitFor("W1-46 10 마지막 수신 = 서버 한국 시간", async () => {
      const st = await ctx.api.state(token)
      const want = ctx.hms(
        st.devices.find((d) => d.id === "room-a-light-1").state.lastReportAt
      )
      const got = (await ctx.deviceRows(page)).find(
        (r) => r.name === "회의실 A 조명 1"
      )?.last
      if (got !== `마지막 수신 ${want}`)
        throw new Error(`화면 ${got} · 기대 ${want}`)
      return true
    })
  } finally {
    await ctx.api.resume()
  }

  // ── 1 다른 화면 갔다 뒤로 · 앞으로 ──
  const before = sockets.length
  // 본 것은 페이지 안 표시로 적고 끝에 읽는다(바인딩 호출은 늦게 닿을 수 있음 — 같은 꼴을 16에서 고침 · 검증기록 10)
  await page.evaluate(() => {
    window.__skeleton = false
    new MutationObserver(() => {
      if (document.querySelector('[data-part="dashboard-loading"]'))
        window.__skeleton = true
    }).observe(document.body, { subtree: true, childList: true })
  })
  await page
    .getByRole("link", { name: "회의실 예약", exact: true })
    .first()
    .click()
  await page.locator('[data-part="pending-screen"]').waitFor()
  await page.goBack()
  await ctx.waitLive(page)
  await page.goForward()
  await page.locator('[data-part="pending-screen"]').waitFor()
  await page.goBack()
  await ctx.waitLive(page)
  ctx.check(
    !(await page.evaluate(() => window.__skeleton)),
    "W1-46 1 뒤로 · 앞으로에 스켈레톤이 보임"
  )
  ctx.check(
    sockets.length === before,
    `W1-46 1 화면을 옮기며 다시 붙음 ${sockets.length - before}번`
  )

  // ── 2 새로고침 — 다시 맞춤을 처음부터 ──
  await page.reload()
  await ctx.waitLive(page)
  ctx.check(
    sockets.length === before + 1,
    `W1-46 2 새로고침 뒤 연결 ${sockets.length - before}번`
  )

  // ── 11 진짜 오프라인 ──
  await context.setOffline(true)
  offline = true
  for (const ws of open) await ws.close()
  const offAt = Date.now()
  await ctx.waitFor(
    "W1-46 11 오프라인 → 끊김 또는 로컬",
    async () => ["offline", "local"].includes(await ctx.modeOf(page)),
    { timeout: 40_000 }
  )
  const mode = await ctx.modeOf(page)
  const took = Date.now() - offAt
  await context.setOffline(false)
  offline = false
  await ctx.waitLive(page, 45_000)
  ctx.note(
    `W1-46 11 setOffline → ${(took / 1000).toFixed(1)}초에 ${mode} → 돌아와 서버 연결`
  )
}
