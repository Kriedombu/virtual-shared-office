// 판정 표 10 AD-3 · AD-58 · AD-59 — 관리자 · 운영자가 아닌 토큰 · 오래된 토큰 · 고친 토큰(엔진 셋 +3폭)
// AD-3 다른 앱에서 받은 토큰을 admin 출처 sessionStorage에 넣고 엶(사람이 정할 것 9번): web(일반 사용자)의 저장 세션 그대로 · 단말 세션(체험 단말 응답 그대로)
//   → 「관리자 웹은 관리자와 운영자만 쓸 수 있습니다」 · 화면 A-1 - A-3 어느 것도 그리지 않음 · 로컬로 넘어가지 않음 · MQTT에 붙지 않음
// AD-58 15분 넘은 토큰(시계 건너뛰기 16분)으로 엶 → MQTT 거절 → /api/login을 다시 불러 새 토큰으로 붙음 / 그것도 401이면 인증 거절 화면 · 로컬 없음
// AD-59 sessionStorage 토큰을 한 글자 바꿔 엶 → CONNACK 거절 → 인증 거절 처리(같은 계정으로 새 토큰 — 그것도 막으면 인증 거절 화면) · 로컬 없음 ·
//   토큰이 주소 · 콘솔에 찍히지 않음
export const name = "AD-3 · AD-58 · AD-59 거절 · 오래된 · 고친 토큰"

const REJECTED = "관리자 웹은 관리자와 운영자만 쓸 수 있습니다"
const SIGN_IN =
  "로그인 시간이 끝났습니다. 데모 계정으로 다시 들어갈 수 있습니다"

/** 거절 화면 — A-1 - A-3 표지 없음 · 실시간 연결 없음 · 로컬 없음 */
async function rejectedShown(ctx, page, sockets, where) {
  const alert = page.locator('[data-part="login-rejected"]')
  await alert.waitFor()
  ctx.check(
    (await alert.innerText()).includes(REJECTED),
    `AD-3 ${where} 거절 글 — ${await alert.innerText()}`
  )
  const body = await ctx.bodyText(page)
  ctx.check(!body.includes("로컬 시뮬레이션"), `AD-3 ${where} 로컬로 넘어감`)
  ctx.check(
    (await page
      .locator(
        '[data-part="status-tiles"], [data-part="users-table"], [data-part="terminals-table"], [data-part="connection"], [data-part="admin-only"]'
      )
      .count()) === 0,
    `AD-3 ${where} 화면 A-1 - A-3 표지가 있다`
  )
  ctx.check(
    sockets.length === 0,
    `AD-3 ${where} MQTT에 ${sockets.length}번 붙음`
  )
}

/** 401을 돌려주는 /api/login(새 토큰도 받지 못함 — W1-42 꼴) */
async function refuseLogin(page) {
  let n = 0
  await page.route("**/api/login", (route) => {
    n += 1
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
  return () => n
}

export async function run(ctx) {
  // ── AD-3 web(일반 사용자)의 저장 세션을 그대로 ──
  {
    const { page: web } = await ctx.open()
    await ctx.signIn(web, ctx.bases.web, "user")
    const stored = await web.evaluate(() =>
      sessionStorage.getItem("vso-web-session")
    )
    ctx.check(stored !== null, "AD-3 web 저장 세션이 없다(키가 바뀜?)")
    const { page, context } = await ctx.open()
    const sockets = []
    context.on("websocket", (ws) => sockets.push(ws.url()))
    for (const path of ["/status", "/users", "/terminals"]) {
      await ctx.openWithSession(page, ctx.base, stored, path)
      await rejectedShown(ctx, page, sockets, `일반 사용자 ${path}`)
    }
    await page.reload()
    await rejectedShown(ctx, page, sockets, "일반 사용자 새로고침")
    await ctx.wide(ctx, page, "AD-3 일반 사용자 토큰")
    // 「데모 로그인으로」 → 거절 값을 지우고 단추 둘
    await page.getByRole("button", { name: "데모 로그인으로" }).click()
    await page.getByRole("button", { name: "관리자로 들어가기" }).waitFor()
    ctx.check(
      (await page.evaluate(
        (k) => sessionStorage.getItem(k),
        ctx.ADMIN_KEYS.session
      )) === null,
      "AD-3 데모 로그인으로 뒤에도 거절 값이 남음"
    )
  }

  // ── AD-3 단말 세션(체험 단말 POST /api/terminal/trial 응답 그대로) ──
  {
    const trial = await ctx.api.kioskTrial()
    ctx.check(
      trial?.terminal?.terminalId === "kiosk-trial",
      "AD-3 체험 단말 응답"
    )
    const { page, context } = await ctx.open()
    const sockets = []
    context.on("websocket", (ws) => sockets.push(ws.url()))
    await ctx.openWithSession(page, ctx.base, JSON.stringify(trial))
    await rejectedShown(ctx, page, sockets, "키오스크 단말")
    await ctx.wide(ctx, page, "AD-3 키오스크 단말 토큰")
    ctx.note(
      "AD-3 web 저장 세션(vso-web-session 값) · 체험 단말 응답을 admin 출처 vso-admin-session에 넣고 엶"
    )
  }

  // ── AD-58 15분 넘은 토큰 → 새 토큰으로 붙음 ──
  {
    const login = await ctx.api.login("demo-admin")
    await ctx.api.shift(16 * 60_000)
    const { page, context } = await ctx.open()
    const logins = []
    context.on("request", (r) => {
      if (r.url().endsWith("/api/login") && r.method() === "POST")
        logins.push(r.url())
    })
    await ctx.openWithSession(page, ctx.base, ctx.adminSessionOf(login))
    await ctx.waitAdmin(page, 30_000)
    ctx.check(logins.length >= 1, "AD-58 새 토큰을 받지 않음")
    const fresh = JSON.parse(
      await page.evaluate(
        (k) => sessionStorage.getItem(k),
        ctx.ADMIN_KEYS.session
      )
    )
    ctx.check(fresh.token !== login.token, "AD-58 저장 토큰이 그대로")
    ctx.note(
      `AD-58 시계 +16분 → 옛 토큰으로 엶 → /api/login ${logins.length}번 · 다시 붙음`
    )

    // 그것도 401이면 인증 거절 화면 · 로컬 없음
    const { page: p2 } = await ctx.open()
    const refused = await refuseLogin(p2)
    await ctx.api.shift(16 * 60_000)
    await ctx.openWithSession(p2, ctx.base, ctx.adminSessionOf(login))
    await ctx.waitFor(
      "AD-58 인증 거절 화면",
      async () => (await ctx.bodyText(p2)).includes(SIGN_IN),
      { timeout: 30_000 }
    )
    ctx.check(refused() >= 1, "AD-58 로그인을 다시 부르지 않음")
    ctx.check(
      !(await ctx.bodyText(p2)).includes("로컬 시뮬레이션"),
      "AD-58 로컬로 넘어감"
    )
    await ctx.wide(ctx, p2, "AD-58 인증 거절")
    await p2.unroute("**/api/login")
    await p2.getByRole("button", { name: "데모 로그인으로" }).click()
    await p2.getByRole("button", { name: "관리자로 들어가기" }).waitFor()
  }

  // ── AD-59 토큰 한 글자 바꿈 → CONNACK 거절 → 인증 거절 처리 · 토큰이 주소 · 콘솔에 없음 ──
  {
    const login = await ctx.api.login("demo-admin")
    const bad = ctx.tamperToken(login.token)
    const { page } = await ctx.open()
    const logs = []
    page.on("console", (m) => logs.push(m.text()))
    const urls = []
    page.on("request", (r) => urls.push(r.url()))
    const refused = await refuseLogin(page)
    await ctx.openWithSession(
      page,
      ctx.base,
      ctx.adminSessionOf({ ...login, token: bad })
    )
    await ctx.waitFor(
      "AD-59 인증 거절 화면",
      async () => (await ctx.bodyText(page)).includes(SIGN_IN),
      { timeout: 30_000 }
    )
    const shown = page.locator('[data-part="sign-in-required"]')
    ctx.check(
      !(await ctx.bodyText(page)).includes("로컬 시뮬레이션"),
      "AD-59 로컬로 넘어감"
    )
    const leaked = [...logs, ...urls, page.url()].filter(
      (t) => t.includes(bad) || t.includes(login.token)
    )
    ctx.check(
      leaked.length === 0,
      `AD-59 토큰이 주소 · 콘솔에 찍힘 ${leaked.length}곳`
    )
    ctx.note(
      `AD-59 토큰 서명 한 글자를 바꿔 엶 → 거절(${await shown.getAttribute("data-status")}) · 새 토큰 401(${refused()}번) → 인증 거절 화면 · 콘솔 ${logs.length}줄 · 요청 ${urls.length}개에 토큰 없음`
    )
    // 막지 않으면 같은 계정으로 새 토큰을 받아 다시 붙는다(고친 토큰이 화면을 막지 않음 — 계정은 저장 칸에서)
    await page.unroute("**/api/login")
    const { page: p2 } = await ctx.open()
    await ctx.openWithSession(
      p2,
      ctx.base,
      ctx.adminSessionOf({ ...login, token: bad })
    )
    await ctx.waitAdmin(p2, 30_000)
  }
}
