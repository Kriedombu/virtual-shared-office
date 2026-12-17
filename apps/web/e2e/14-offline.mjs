// 판정 표 07 W1-36 · W1-38 — 연결 끊김 · 다시 맞추는 중(엔진 셋 +3폭)
// 끊는 법(사람이 정할 것 10번): page.routeWebSocket으로 서버와 이어 둔 WebSocket을 닫고, 막는 동안 새 연결도 곧바로 닫는다
// W1-36 모드 표시가 경고(offline) · 다음 시도까지 남은 초 · 값 옆 「마지막 수신 hh:mm:ss」 · 「갱신 멈춤」 · 다시 붙으면 다시 맞춤
//   10초 넘게 닿지 않으면 로컬로 넘어가므로(W1-37) 끊긴 화면은 그 안에서 본다
// W1-38 다시 붙은 직후 /api/state를 붙잡아 두는 동안 「다시 맞추는 중입니다」 · 값이 끊겼을 때 그대로(반쯤 바뀐 모습 없음) → 풀면 한 번에
export const name = "W1-36 · W1-38 연결 끊김 · 다시 맞추는 중"

export async function run(ctx) {
  const { page, context } = await ctx.open()
  let blocked = false
  const open = new Set()
  const attempts = []
  await context.routeWebSocket(/\/mqtt$/, (ws) => {
    attempts.push(Date.now())
    if (blocked) {
      ws.close()
      return
    }
    open.add(ws)
    ws.onClose(() => open.delete(ws))
    ws.connectToServer()
  })
  await ctx.signIn(page, ctx.base, "operator")

  // ── W1-36 끊음 ──
  // 모드 바뀜을 모두 적는다 — 끊긴 동안 다시 붙어 보는 짧은 때에 「서버 연결」로 깜박이지 않는지(검증기록 9)
  await page.evaluate(() => {
    const mode = () =>
      document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode") ?? null
    window.__modes = [mode()]
    new MutationObserver(() => {
      const m = mode()
      if (window.__modes.at(-1) !== m) window.__modes.push(m)
    }).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-mode"],
    })
  })
  blocked = true
  const attemptsAtCut = attempts.length
  for (const ws of open) await ws.close()
  await ctx.waitFor(
    "W1-36 모드 경고(offline)",
    async () => (await ctx.modeOf(page)) === "offline",
    { timeout: 5_000 }
  )
  const notice = await page.locator('[data-part="connection"]').innerText()
  ctx.check(
    /서버와 연결이 끊겼습니다/.test(await page.locator("body").innerText()),
    "W1-36 끊김 제목"
  )
  ctx.check(
    /\d+초 뒤 다시 연결합니다|지금 다시 연결합니다/.test(
      await page.locator("body").innerText()
    ),
    `W1-36 남은 초 — ${notice}`
  )
  const header = await ctx.headerLine(page)
  ctx.check(header?.startsWith("갱신 멈춤"), `W1-36 갱신 멈춤 — ${header}`)
  const tilesOff = await ctx.tiles(page)
  ctx.check(
    /마지막 수신 \d{2}:\d{2}:\d{2}/.test(tilesOff.power.text),
    `W1-36 타일 마지막 수신 — ${tilesOff.power.text}`
  )
  ctx.check(
    /마지막 수신 \d{2}:\d{2}:\d{2}/.test(
      (await ctx.roomText(page, "room-a")) ?? ""
    ),
    "W1-36 방 패널 마지막 수신"
  )
  await ctx.waitFor(
    "W1-36 끊긴 뒤 다시 붙어 보기 한 번",
    () => attempts.length > attemptsAtCut,
    { timeout: 10_000 }
  )
  await ctx.waitFor(
    "W1-36 다시 붙어 보기가 끝나 끊김으로",
    async () => (await ctx.modeOf(page)) === "offline"
  )
  const modes = await page.evaluate(() => window.__modes)
  const afterCut = modes.slice(modes.indexOf("offline"))
  ctx.check(
    !afterCut.includes("server"),
    `W1-36 끊긴 동안 모드가 서버 연결로 바뀜 — ${modes.join(" → ")}`
  )
  // 폭 셋 · axe — 걸음마다 끝난 뒤에도 끊김(offline)인지 상태로 본다. 10초가 넘어 로컬로 넘어갔으면 다시 붙였다 새로 끊고 남은 걸음만(wideWhile)
  const recut36 = await ctx.wideWhile(ctx, page, "W1-36 끊김", {
    holds: async () => (await ctx.modeOf(page)) === "offline",
    enter: async () => {
      blocked = false
      await ctx.waitLive(page, 45_000) // 로컬에서 다시 붙기는 간격이 길어질 수 있음(최대 30초)
      blocked = true
      for (const ws of open) await ws.close()
      await ctx.waitFor(
        "W1-36 다시 끊김",
        async () => (await ctx.modeOf(page)) === "offline",
        { timeout: 5_000 }
      )
    },
  })

  // W1-36 끝 — 다시 붙으면 다시 맞춘 뒤 1초 갱신으로
  blocked = false
  await ctx.waitLive(page)
  ctx.check(
    (await ctx.headerLine(page))?.startsWith("1초마다 갱신"),
    "W1-36 다시 붙은 뒤 갱신이 돌아오지 않음"
  )
  const gaps = attempts.slice(1).map((t, i) => t - attempts[i])

  // ── W1-38 새로 한 번 끊고 곧바로 풀어 다시 붙은 직후 /api/state를 붙잡음 ──
  // 끊긴 때부터 10초 넘게 답이 없으면 로컬로 넘어가므로(W1-37) W1-36과 따로 끊어 W1-38만의 10초 안에서 본다(검증기록 9)
  let hold
  let tilesCut
  const enter38 = async () => {
    if (hold) {
      await hold.release()
      await ctx.waitLive(page, 45_000)
    }
    hold = await ctx.holdRoute(page, "**/api/state")
    blocked = true
    for (const ws of open) await ws.close()
    await ctx.waitFor(
      "W1-38 끊김",
      async () => (await ctx.modeOf(page)) === "offline",
      { timeout: 5_000 }
    )
    tilesCut = await ctx.tiles(page)
    blocked = false
    await page.locator('[data-part="syncing"]').waitFor({ timeout: 20_000 })
  }
  const syncing = async () =>
    (await page.locator('[data-part="syncing"]').count()) === 1
  await enter38()
  ctx.check(
    (await page.locator('[data-part="syncing"]').innerText()).includes(
      "다시 맞추는 중입니다"
    ),
    "W1-38 진행 글"
  )
  const held = await ctx.tiles(page)
  ctx.check(await syncing(), "W1-38 값을 읽는 동안 다시 맞추는 중이 끝남")
  ctx.check(
    held.power.value === tilesCut.power.value &&
      held.temperature.value === tilesCut.temperature.value,
    `W1-38 맞추는 동안 값이 바뀜 — 끊김 ${tilesCut.power.text} · 맞추는 중 ${held.power.text}`
  )
  const recut38 = await ctx.wideWhile(ctx, page, "W1-38 다시 맞추는 중", {
    holds: syncing,
    enter: enter38,
  })
  await hold.release()
  await ctx.waitLive(page)
  ctx.check(
    (await ctx.headerLine(page))?.startsWith("1초마다 갱신"),
    "W1-38 맞춘 뒤 갱신이 돌아오지 않음"
  )
  ctx.note(
    `W1-36 WebSocket 닫음 → 연결 시도 ${attempts.length}번(간격 ${gaps.join(" · ")}ms) · W1-38 새로 끊고 곧바로 풀며 /api/state를 붙잡았다 풂 · 상태를 다시 만든 수 W1-36 ${recut36} · W1-38 ${recut38}`
  )
}
