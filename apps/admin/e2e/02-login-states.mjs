// 판정 표 10 AD-2 — admin S-1 로딩 · 빈 · 오류(로딩 · 빈은 크롬 +3폭 · 오류는 엔진 셋 +3폭)
// 로딩: page.route로 /api/demo-accounts · /api/login을 붙잡아 두는 동안 스켈레톤 · 누른 단추 안 「들어가는 중입니다」 · 풀면 A-1
// 빈: page.route가 빈 목록 → 「들어갈 데모 계정이 없습니다…」
// 깨우는 중(R-5 · D-123): 목록 요청 끊김 둘 → 「서버를 깨우는 중입니다」 · 저절로 다시 → 역할 단추(page.clock으로 간격을 건넘)
// 오류: route.abort("connectionreset")가 이어져 다시 묻기 6번을 다 씀 · simulator를 멈춘 채 다시 시도(5xx — 다시 묻지 않음) → 「서버에 연결할 수 없습니다. 무료 서버가 깨어나는 데 1분쯤 걸릴 수 있습니다」 + 다시 시도 ·
//   로컬 시뮬레이션으로 들어가는 길 없음 · 띄운 뒤 다시 시도로 들어감
export const name = "AD-2 admin S-1 로딩 · 빈 · 오류"

const UNREACHABLE =
  "서버에 연결할 수 없습니다. 무료 서버가 깨어나는 데 1분쯤 걸릴 수 있습니다"

const WAKING = "서버를 깨우는 중입니다"

/**
 * 깨우는 동안 다시 묻는 간격(끊김 뒤 10초)을 페이지 시계로 건넌다 — 실제로 1분을 기다리지 않음(page.clock · kiosk 15-idle 꼴).
 * 요청이 `target`번 나갈 때까지 한 간격씩: 옮긴 뒤 다음 요청이 실제로 나갈 때까지 실제 시간으로 기다린다.
 * 한 번에 몰아 옮기면 나가 있는 요청이 클라이언트 한도(10초)를 넘은 것으로 끝나 성공할 요청까지 실패로 바뀐다
 */
async function passWake(ctx, page, calls, target, what) {
  while (calls() < target) {
    const before = calls()
    await page.clock.runFor(10_000)
    await ctx.waitFor(
      `${what} 다음 요청(${before + 1}번째)`,
      async () => calls() > before
    )
  }
}

async function unreachable(ctx, page, what) {
  const alert = page.locator('[data-part="login-unreachable"]')
  await alert.waitFor()
  const text = await alert.innerText()
  ctx.check(text.includes(UNREACHABLE), `${what} 글 — ${text}`)
  ctx.check(
    !(await ctx.bodyText(page)).includes("오프라인 모드"),
    `${what} 로컬로 가는 길이 보인다`
  )
}

export async function run(ctx) {
  if (ctx.engine === "chromium") {
    // ── 로딩 — 목록을 받는 동안 ──
    const { page } = await ctx.open()
    const list = await ctx.holdRoute(page, "**/api/demo-accounts")
    await page.goto(`${ctx.base}/`)
    await page.locator('[data-part="login-loading"]').waitFor()
    ctx.check(
      (await page.getByRole("button", { name: /로 들어가기$/ }).count()) === 0,
      "AD-2 목록을 받는 동안 단추가 보인다"
    )
    await ctx.skeletonsShown(ctx, page, '[data-part="login-loading"]', "AD-2")
    await ctx.wide(ctx, page, "AD-2 목록 받는 중")
    await list.release()
    await page.getByRole("button", { name: "운영자로 들어가기" }).waitFor()
    ctx.check(
      (await page.locator('[data-part="login-loading"]').count()) === 0,
      "AD-2 단추와 스켈레톤이 함께"
    )

    // ── 로딩 — 로그인 응답을 받는 동안(누른 단추 안 처리 중 · 다른 단추 잠김) ──
    const login = await ctx.holdRoute(page, "**/api/login")
    await page.getByRole("button", { name: "운영자로 들어가기" }).click()
    const pressed = page.locator('button[data-user="demo-operator"]')
    await ctx.waitFor(
      "AD-2 누른 단추 처리 중",
      async () => (await pressed.getAttribute("data-pending")) === "true"
    )
    ctx.check(
      (await pressed.innerText()).includes("들어가는 중입니다"),
      `AD-2 처리 중 글 — ${await pressed.innerText()}`
    )
    ctx.check(
      await page.locator('button[data-user="demo-admin"]').isDisabled(),
      "AD-2 처리 중에 다른 단추가 눌린다"
    )
    await ctx.wide(ctx, page, "AD-2 로그인 응답 기다림")
    await login.release()
    await page.waitForURL(/\/status$/)
    await ctx.waitAdmin(page)
    ctx.note("AD-2 page.route로 /api/demo-accounts · /api/login을 붙잡았다 풂")

    // ── 빈 목록 ──
    const { page: empty } = await ctx.open()
    await empty.route("**/api/demo-accounts", (route) =>
      route.fulfill({ json: { accounts: [] } })
    )
    await empty.goto(`${ctx.base}/`)
    const e = empty.locator('[data-part="login-empty"]')
    await e.waitFor()
    ctx.check(
      (await e.innerText()).includes(
        "들어갈 데모 계정이 없습니다. 서버가 초기화되는 중일 수 있습니다"
      ),
      `AD-2 빈 글 — ${await e.innerText()}`
    )
    await ctx.wide(ctx, empty, "AD-2 빈")
  }

  // ── 깨우는 중 · 오류 — 요청 끊기(엔진 셋) ──
  const { page } = await ctx.open()
  // ── R-5 끊기면 「서버를 깨우는 중」 → 저절로 다시 묻다가 붙으면 역할 단추(D-123) ──
  await page.clock.install()
  let calls = 0
  await page.route("**/api/demo-accounts", (route) =>
    ++calls <= 2 ? route.abort("connectionreset") : route.continue()
  )
  await page.goto(`${ctx.base}/`)
  const waking = page.locator('[data-part="login-waking"]')
  await waking.waitFor()
  const wakingText = await waking.innerText()
  ctx.check(wakingText.includes(WAKING), `R-5 깨우는 중 글 — ${wakingText}`)
  ctx.check(
    (await page.locator('[data-part="login-loading"]').count()) === 1,
    "R-5 깨우는 동안 스켈레톤이 없다"
  )
  await ctx.wide(ctx, page, "R-5 깨우는 중")
  const enter = page.getByRole("button", { name: "관리자로 들어가기" })
  await passWake(ctx, page, () => calls, 3, "R-5")
  await enter.waitFor()
  ctx.check(calls === 3, `R-5 목록 요청 ${calls}번(기대 3 — 끊김 둘 뒤 성공)`)
  ctx.check((await waking.count()) === 0, "R-5 붙은 뒤에도 깨우는 중 글")
  await page.unroute("**/api/demo-accounts")

  // ── AD-2 끊김이 이어지면 다시 묻기를 다 쓴 뒤 오류 + 다시 시도 ──
  calls = 0
  await page.route("**/api/demo-accounts", (route) => {
    calls += 1
    return route.abort("connectionreset")
  })
  await page.reload()
  await waking.waitFor()
  await passWake(ctx, page, () => calls, 7, "AD-2")
  await unreachable(ctx, page, "AD-2 끊긴 응답")
  ctx.check(
    calls === 7,
    `AD-2 끊김 — 목록 요청 ${calls}번(기대 7 — 처음 하나 + 다시 6 · WAKE.retries)`
  )
  await ctx.wide(ctx, page, "AD-2 오류")
  await page.unroute("**/api/demo-accounts")

  // ── simulator가 떠 있지 않음 → 다시 시도해도 오류 ──
  await ctx.sim.stopSim()
  const failed = page.waitForResponse((r) =>
    r.url().endsWith("/api/demo-accounts")
  )
  await page.getByRole("button", { name: "다시 시도" }).click()
  const r = await failed
  ctx.check(r.status() >= 500, `AD-2 서버가 없는데 목록 응답 ${r.status()}`)
  await unreachable(ctx, page, "AD-2 서버 없음")
  ctx.note(`AD-2 simulator를 멈춘 채 다시 시도 → 프록시 응답 ${r.status()}`)

  // ── 띄운 뒤 다시 시도로 들어감 ──
  await ctx.sim.startSim()
  await page.getByRole("button", { name: "다시 시도" }).click()
  await page.getByRole("button", { name: "관리자로 들어가기" }).click()
  await page.waitForURL(/\/status$/)
  await ctx.waitAdmin(page)
}
