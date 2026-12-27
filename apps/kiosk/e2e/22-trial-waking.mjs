// R-5(D-123) — 체험 시작이 연결 장애로 실패하면 무료 서버가 깨어나기를 기다려 저절로 다시(엔진 셋 · page.clock으로 간격을 건넘)
// 1 `/api/terminal/trial` 끊김 둘 → 패널 위 「서버를 깨우는 중입니다」 · 누른 단추는 처리 중 그대로 · 다른 단추 잠김 → 셋째에 K-2 「체험 단말로 시작했습니다」(요청 셋)
// 2 끊김이 이어지면 다시 묻기 6번을 다 쓴 뒤 「서버에 연결할 수 없습니다」(요청 일곱 — WAKE.retries + 1)
// 3 서버가 답한 오류(502)는 다시 묻지 않고 곧바로 같은 글(요청 하나)
export const name = "R-5 체험 시작 — 서버를 깨우는 동안 다시"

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

export async function run(ctx) {
  const { page } = await ctx.kioskOpen(ctx, "door")
  await page.clock.install()
  let calls = 0
  await page.route("**/api/terminal/trial", (route) =>
    ++calls <= 2 ? route.abort("connectionreset") : route.continue()
  )

  // ── 1 끊김 둘 → 깨우는 중 → K-2 ──
  await page.goto(`${ctx.base}/`)
  await ctx.waitStart(page)
  const door = page.locator('[data-part="trial-door"]')
  await door.click()
  const waking = page.locator('[data-part="start-waking"]')
  await waking.waitFor()
  const text = await waking.innerText()
  ctx.check(text.includes(WAKING), `R-5 1 깨우는 중 글 — ${text}`)
  ctx.check(
    (await door.innerText()).includes("단말을 등록하는 중입니다"),
    "R-5 1 깨우는 동안 누른 단추가 처리 중이 아님"
  )
  ctx.check(
    await ctx.isLocked(page.locator('[data-part="trial-floor"]')),
    "R-5 1 깨우는 동안 다른 단추가 잠기지 않음"
  )
  await ctx.fixedSize(ctx, page, "R-5 K-1 깨우는 중", "door")
  await passWake(ctx, page, () => calls, 3, "R-5 1")
  await ctx.waitKiosk(page)
  ctx.check(calls === 3, `R-5 1 체험 요청 ${calls}번(기대 3 — 끊김 둘 뒤 성공)`)

  // ── 2 끊김이 이어짐 → 다시 묻기를 다 쓴 뒤 연결할 수 없음 ──
  const { page: p2 } = await ctx.kioskOpen(ctx, "door")
  await p2.clock.install()
  let calls2 = 0
  await p2.route("**/api/terminal/trial", (route) => {
    calls2 += 1
    return route.abort("connectionreset")
  })
  await p2.goto(`${ctx.base}/`)
  await ctx.waitStart(p2)
  await p2.locator('[data-part="trial-door"]').click()
  await p2.locator('[data-part="start-waking"]').waitFor()
  const rejection = p2.locator('[data-part="start-rejection"]')
  await passWake(ctx, p2, () => calls2, 7, "R-5 2")
  await rejection.waitFor()
  ctx.check(
    (await rejection.getAttribute("data-rejection")) === "unreachable",
    `R-5 2 거절 꼴 ${await rejection.getAttribute("data-rejection")}`
  )
  ctx.check(
    (await rejection.innerText()).includes("서버에 연결할 수 없습니다"),
    `R-5 2 글 — ${await rejection.innerText()}`
  )
  ctx.check(
    calls2 === 7,
    `R-5 2 체험 요청 ${calls2}번(기대 7 — 처음 하나 + 다시 6 · WAKE.retries)`
  )

  // ── 3 502 → 다시 묻지 않음 ──
  const { page: p3 } = await ctx.kioskOpen(ctx, "door")
  let calls3 = 0
  await p3.route("**/api/terminal/trial", (route) => {
    calls3 += 1
    return route.fulfill({
      status: 502,
      contentType: "text/plain",
      body: "bad gateway",
    })
  })
  await p3.goto(`${ctx.base}/`)
  await ctx.waitStart(p3)
  await p3.locator('[data-part="trial-door"]').click()
  const r3 = p3.locator('[data-part="start-rejection"]')
  await r3.waitFor()
  ctx.check(
    (await p3.locator('[data-part="start-waking"]').count()) === 0,
    "R-5 3 502인데 깨우는 중"
  )
  ctx.check(calls3 === 1, `R-5 3 체험 요청 ${calls3}번(기대 1)`)
}
