// 판정 표 10 AD-35 · AD-39 — 화면 A-2 운영자 · 끊김 · 로컬(엔진 셋 +3폭 · AD-35는 크롬 +3폭)
// AD-35 운영자 — 목록 자체를 볼 수 있는지는 사람이 정할 것 4번(승인: 운영자는 A-2 · A-3 목록을 보지 않음) → ErrorState(page) 「사용자와 단말은 관리자만 볼 수 있습니다」 ·
//   관리자 연산(목록 · 저장)을 부르지 않음(REST 몫은 AD-55)
// AD-39 연결 끊김: 공통 줄 · 「연결이 끊겨 연결 수가 멈췄습니다」 / 로컬: 「수정」 잠금 · 「로컬 시뮬레이션 중에는 권한을 바꿀 수 없습니다」(로컬에서 바꾼 권한이 되는 것처럼 보이지 않음)
export const name = "AD-35 · AD-39 A-2 운영자 · 끊김 · 로컬"

const mode = (page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode") ?? null
  )

export async function run(ctx) {
  // ── AD-35 운영자(크롬) ──
  if (ctx.engine === "chromium") {
    const { page } = await ctx.open()
    const adminCalls = []
    page.on("request", (r) => {
      if (/\/api\/admin\//.test(r.url()))
        adminCalls.push(`${r.method()} ${new URL(r.url()).pathname}`)
    })
    await ctx.adminSignIn(page, ctx.base, "operator")
    for (const path of ["/users", "/terminals"]) {
      await ctx.goAdmin(page, path)
      // goAdmin이 화면이 끝나기를 기다렸다 — 막음 화면을 다시 기다리지 않고 세어 줄 이름으로 실패하게(잠금을 푼 위반 주입이 30초 시간 초과로만 빨강이었다)
      const blocked = page.locator('[data-part="admin-only"]')
      ctx.check(
        (await blocked.count()) === 1,
        `AD-35 ${path} 운영자에게 막음 화면이 없음`
      )
      ctx.check(
        (await blocked.innerText()).includes(
          "사용자와 단말은 관리자만 볼 수 있습니다"
        ),
        `AD-35 ${path} 막음 글`
      )
      ctx.check(
        (await page
          .locator(
            '[data-part="users-table"], [data-part="terminals-table"], [data-part="role-section"], [data-part="issue-open"]'
          )
          .count()) === 0,
        `AD-35 ${path} 운영자에게 목록 · 바꾸는 단추가 보임`
      )
      await ctx.wide(ctx, page, `AD-35 운영자 ${path}`)
    }
    ctx.check(
      adminCalls.length === 0,
      `AD-35 운영자 화면이 관리자 연산을 부름 — ${adminCalls.join(" · ")}`
    )
  }

  // ── AD-39 끊김 ──
  const { page, context } = await ctx.open()
  let blocked = false
  const open = new Set()
  await context.routeWebSocket(/\/mqtt$/, (ws) => {
    if (blocked) {
      ws.close()
      return
    }
    open.add(ws)
    ws.onClose(() => open.delete(ws))
    ws.connectToServer()
  })
  await ctx.adminSignIn(page, ctx.base, "admin")
  await ctx.goAdmin(page, "/users", "?user=demo-operator")
  const cut = async () => {
    blocked = true
    for (const ws of open) await ws.close()
    await ctx.waitFor(
      "AD-39 끊김",
      async () => (await mode(page)) === "offline",
      { timeout: 5_000 }
    )
  }
  await cut()
  const text = await ctx.bodyText(page)
  ctx.check(text.includes("서버와 연결이 끊겼습니다"), "AD-39 공통 줄 없음")
  ctx.check(
    (
      await page.locator('[data-part="connections-paused"]').innerText()
    ).includes("연결이 끊겨 연결 수가 멈췄습니다"),
    "AD-39 연결 수 멈춤 글 없음"
  )
  ctx.check(
    (await page.locator('[data-part="role-section"]').count()) === 0 &&
      (await page.locator('[data-part="role-locked"]').count()) === 1,
    "AD-39 끊긴 동안 「수정」이 열림"
  )
  await ctx.wideWhile(ctx, page, "AD-39 끊김", {
    holds: async () => (await mode(page)) === "offline",
    enter: async () => {
      blocked = false
      await ctx.waitAdmin(page, 45_000)
      await cut()
    },
  })
  blocked = false
  await ctx.waitAdmin(page, 45_000)

  // ── AD-39 로컬 ──
  await ctx.sim.stopSim()
  await ctx.waitFor(
    "AD-39 로컬로 넘어감",
    async () => (await mode(page)) === "local",
    { timeout: 25_000 }
  )
  const locked = page.locator('[data-part="role-locked"]')
  await locked.waitFor()
  ctx.check(
    (await page.locator('[data-part="role-lock-reason"]').innerText()).includes(
      "로컬 시뮬레이션 중에는 권한을 바꿀 수 없습니다"
    ),
    "AD-39 로컬 잠금 글"
  )
  ctx.check(
    await locked.getByRole("button", { name: "수정" }).isDisabled(),
    "AD-39 로컬인데 「수정」이 눌림"
  )
  await ctx.wide(ctx, page, "AD-39 로컬")
  await ctx.sim.startSim()
  await ctx.waitAdmin(page, 45_000)
  await page.locator('[data-part="role-section"]').waitFor()
  ctx.note(
    "AD-39 page.routeWebSocket 끊음 → 공통 줄 · 연결 수 멈춤 · simulator 멈춤 → 로컬 잠금 → 다시 띄움"
  )
}
