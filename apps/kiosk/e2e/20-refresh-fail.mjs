// 판정 표 11 KI-13 — 갱신이 연결 장애로 실패(크롬)
// `/api/terminal/refresh`를 끊음(route.abort("connectionreset")) → 다시 붙기 간격(1 · 2 · 4 · 8 · 16 · 30초 · ±20%)대로 다시 시도 ·
// 그동안 K-2는 연결 끊김 줄(K-1로 가지 않음 · 갱신 자격을 지우지 않음) · 401이 오면 그때 K-1
// 갱신은 시험 시계를 13분 30초 옮겨 「만료 2분 전」을 만들어 일으킨다(06-refresh KI-12와 같은 길)
export const name = "KI-13 갱신이 연결 장애로 실패"
export const only = "chromium"

export async function run(ctx) {
  const { code } = await ctx.issueTerminal(ctx, "room-c")
  const { page } = await ctx.kioskOpen(ctx, "door")
  await ctx.registerCode(page, ctx.base, code)
  const stored = async () =>
    (await ctx.kioskStorage(page)).session[ctx.KIOSK_REFRESH_KEY]
  ctx.check((await stored()) !== undefined, "KI-13 등록 뒤 갱신 자격이 없음")

  // ── 갱신 요청을 끊음 ──
  let answer = "reset"
  const tries = []
  await page.route("**/api/terminal/refresh", (route) => {
    tries.push(Date.now())
    if (answer === "reset") return route.abort("connectionreset")
    return route.fulfill({
      status: 401,
      contentType: "application/problem+json",
      body: JSON.stringify({
        type: "/problems/unauthorized",
        title: "인증이 필요합니다",
        status: 401,
        code: "UNAUTHORIZED",
        detail: "단말 자격이 맞지 않습니다",
      }),
    })
  })
  await ctx.api.shift(13 * 60_000 + 30_000)
  await ctx.waitFor("KI-13 갱신 시도 넷", async () => tries.length >= 4, {
    timeout: 30_000,
  })
  const gaps = tries.slice(1, 4).map((t, i) => t - tries[i])
  // 간격 1 · 2 · 4초(±20%) — 앞 간격보다 늘어남(정확한 값은 아래 층 R-1이 봄 · 여기는 화면 길에서 늘어나는지)
  ctx.check(
    gaps[0] >= 700 && gaps[1] > gaps[0] * 1.3 && gaps[2] > gaps[1] * 1.3,
    `KI-13 다시 시도 간격이 늘지 않음 — ${gaps.join(" · ")}ms`
  )
  const during = await page.evaluate(() => ({
    start: document.querySelector('[data-part="start"]') !== null,
    door: document.querySelector('[data-part="door"]') !== null,
    mode: document
      .querySelector('[data-part="connection"]')
      ?.getAttribute("data-mode"),
    text: (
      document.querySelector('[data-part="connection"]')?.textContent ?? ""
    )
      .replace(/\s+/g, " ")
      .trim(),
  }))
  ctx.check(
    !during.start && during.door && during.mode !== "server",
    `KI-13 갱신이 끊긴 동안 K-2 연결 끊김 줄이 아님 — ${JSON.stringify(during)}`
  )
  ctx.check(
    (await stored()) !== undefined,
    "KI-13 연결 장애인데 갱신 자격을 지움(인증 거절처럼 다룸)"
  )
  const lock = await ctx.doorView(page)
  ctx.check(
    lock.actions.every((a) => a.locked),
    `KI-13 갱신이 끊긴 동안 단추가 잠기지 않음 — ${JSON.stringify(lock.actions)}`
  )

  // ── 401 → K-1 ──
  answer = "401"
  await ctx.waitStart(page, 40_000)
  ctx.check((await stored()) === undefined, "KI-13 401 뒤 갱신 자격이 남음")
  ctx.note(
    `KI-13 갱신 끊김 간격 ${gaps.join(" · ")}ms · 그동안 모드 ${during.mode} 「${during.text}」 · 401 뒤 K-1(시도 ${tries.length}번)`
  )
}
