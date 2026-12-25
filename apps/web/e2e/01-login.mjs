// 판정 표 07 W1-1 · W1-6 · W1-9 — S-1 데모 로그인(엔진 셋 +3폭)
// W1-1 역할 단추 셋 · 비밀번호 칸 없음 · 단추마다 W-1 · top · 함께 쓰는 데모 한 줄 / W1-6 계정 메뉴에 역할 이름
// W1-9 2 새로고침에도 W-1 · 6 단추 두 번이면 로그인 요청 하나 · 7 키보드만으로 단추 셋 · 초점 고리 · 9 토큰 15분이 끝나면 새 토큰으로 다시 붙어 다시 맞춤
export const name = "W1-1 · W1-6 · W1-9 데모 로그인"

export async function run(ctx) {
  const { page } = await ctx.open()
  const loginCalls = []
  page.on("request", (r) => {
    if (r.url().endsWith("/api/login") && r.method() === "POST")
      loginCalls.push(Date.now())
  })

  // ── W1-1 기본 ──
  await page.goto(`${ctx.base}/`)
  const buttons = page.getByRole("button", { name: /로 들어가기$/ })
  await ctx.waitFor(
    "W1-1 역할 단추 셋",
    async () => (await buttons.count()) === 3
  )
  // 이름(읽는 이름)과 차례 — 단추 글에는 처리 중 글이 자리만 잡혀 있어 보이는 글 대신 역할 이름으로 찾는다
  const order = []
  // 차례는 관리자(채움) · 운영자 · 일반 사용자(D-095 ⑥ — 데모 안내 이어 보기가 관리자로 열림 · 협업 요청 C-103)
  for (const label of [
    "관리자로 들어가기",
    "운영자로 들어가기",
    "일반 사용자로 들어가기",
  ]) {
    const b = page.getByRole("button", { name: label, exact: true })
    ctx.check((await b.count()) === 1, `W1-1 단추 없음 — ${label}`)
    order.push((await b.boundingBox())?.y ?? -1)
  }
  ctx.check(
    order[0] < order[1] && order[1] < order[2],
    `W1-1 단추 차례 ${order.join(" · ")}`
  )
  ctx.check(
    (await page.locator('input[type="password"]').count()) === 0,
    "W1-1 비밀번호 칸이 있다"
  )
  const body = await page.locator("body").innerText()
  ctx.check(
    body.includes("지원자 개인 데모"),
    "W1-1 top에 「지원자 개인 데모」 없음"
  )
  ctx.check(
    body.includes("이 데모는 방문자가 함께 쓰는 한 공간입니다"),
    "W1-1 함께 쓰는 데모 한 줄 없음"
  )
  await ctx.wide(ctx, page, "W1-1 S-1 기본")

  // ── W1-9 7 키보드만으로 단추 셋 · 초점 고리 ──
  const reached = new Set()
  for (let i = 0; i < 12 && reached.size < 3; i++) {
    await page.keyboard.press("Tab")
    const f = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const s = getComputedStyle(el)
      return {
        text: el.getAttribute("data-user") ?? "",
        ring:
          (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2) ||
          s.boxShadow !== "none",
      }
    })
    if (f && /^demo-/.test(f.text)) {
      ctx.check(f.ring, `W1-9 7 초점 고리 없음 — ${f.text}`)
      reached.add(f.text)
    }
  }
  ctx.check(reached.size === 3, `W1-9 7 Tab으로 닿은 단추 ${reached.size}/3`)

  // ── W1-9 6 단추 두 번 — 로그인 요청 하나 ──
  const before = loginCalls.length
  await page.getByRole("button", { name: "관리자로 들어가기" }).dblclick()
  await page.waitForURL(/\/dashboard$/)
  await ctx.waitLive(page)
  ctx.check(
    loginCalls.length - before === 1,
    `W1-9 6 로그인 요청 ${loginCalls.length - before}번(기대 1)`
  )

  // ── W1-6 계정 메뉴에 역할 이름 ──
  const accountButton = page.getByRole("button", { name: /^사용자 메뉴/ })
  ctx.check(
    /관리자/.test(await accountButton.innerText()),
    `W1-6 계정 메뉴에 역할 이름 없음 — ${await accountButton.innerText()}`
  )

  // ── W1-9 2 새로고침에도 W-1(토큰이 남은 동안) ──
  await page.reload()
  await ctx.waitLive(page)
  ctx.check(
    page.url().endsWith("/dashboard"),
    `W1-9 2 새로고침 뒤 주소 ${page.url()}`
  )

  // ── W1-9 9 토큰 15분이 끝남 → 새 토큰을 받아 다시 붙고 다시 맞춤(시험 시계 건너뛰기 — D-021) ──
  const calls0 = loginCalls.length
  await ctx.api.shift(15 * 60_000 + 5_000)
  await ctx.waitFor(
    "W1-9 9 새 토큰(로그인 다시 부름)",
    () => loginCalls.length > calls0,
    { timeout: 20_000 }
  )
  await ctx.waitLive(page, 30_000)
  ctx.note(
    `W1-9 9 시계 +15분 5초 → 로그인 다시 ${loginCalls.length - calls0}번 · 다시 맞춤`
  )

  // ── W1-1 단추마다 W-1에 닿음(나머지 둘) ──
  for (const role of ["user", "operator"]) {
    const { page: p } = await ctx.open()
    await ctx.signIn(p, ctx.base, role)
  }
}
