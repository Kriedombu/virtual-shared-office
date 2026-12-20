// 판정 표 10 AD-23 · AD-24(/api/state) · AD-26 · AD-27 · AD-31 — 화면 A-1 로딩 · 오류 · 끊김 · 다시 맞추는 중 · 점검(엔진 셋 +3폭 · AD-23은 크롬)
// AD-23 /api/state 응답을 page.route로 붙잡는 동안 스켈레톤 「서버 상태를 불러오는 중입니다」(07 W1-30 꼴)
// AD-24 /api/state 500 · 끊김 → 오류 글 + 다시 시도 · 로컬로 넘어가지 않음 · 다시 시도로 회복
// AD-26 MQTT 끊음(page.routeWebSocket — 07 사람이 정할 것 10) → 모드 표시 경고 · 다음 시도까지 남은 초 · 세대 칸은 마지막 값 + 「확인 못 함」 · 「처음 상태로」 잠금
// AD-27 다시 붙은 직후 /api/state를 붙잡는 동안 「동기화하는 중입니다」 · 「처음 상태로」 잠금 · 타일이 반쯤 바뀐 모습 없음(끊긴 때 그대로)
// AD-31 1 다른 화면 갔다 뒤로 · 앞으로 · 2 새로고침에 처음부터 다시 맞춤 · 7 키보드만으로 확인 대화상자(초점 가둠 · 닫으면 여는 단추로) ·
//   11 진짜 오프라인(context.setOffline)과 요청 하나만 끊기 · 12 320 폭 · 확대 200%(1280의 반 640) · 15 엔진 셋
export const name = "AD-23 · AD-24 · AD-26 · AD-27 · AD-31 A-1 상태 갈래"

const PROBLEM = {
  type: "/problems/internal",
  title: "서버 오류",
  status: 500,
  code: "INTERNAL",
  detail: "시험이 넣은 500입니다",
}

const mode = (page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode") ?? null
  )

export async function run(ctx) {
  // ── AD-23 로딩(크롬) ──
  if (ctx.engine === "chromium") {
    const { page } = await ctx.open()
    await page.goto(`${ctx.base}/`)
    const hold = await ctx.holdRoute(page, "**/api/state")
    await page.getByRole("button", { name: "관리자로 들어가기" }).click()
    await page.waitForURL(/\/status$/)
    const loading = page.locator('[data-part="status-loading"]')
    await loading.waitFor()
    ctx.check(
      (await ctx.bodyText(page)).includes("서버 상태를 불러오는 중입니다"),
      "AD-23 로딩 글 없음"
    )
    await ctx.skeletonsShown(ctx, page, "main", "AD-23")
    await ctx.wide(ctx, page, "AD-23 로딩")
    await hold.release()
    await ctx.waitAdmin(page)
    ctx.note("AD-23 page.route로 /api/state를 붙잡았다 풂")
  }

  // ── AD-24 /api/state 500 · 끊김 ──
  {
    const { page } = await ctx.open()
    for (const [how, handler] of [
      [
        "500",
        (route) =>
          route.fulfill({
            status: 500,
            contentType: "application/problem+json",
            body: JSON.stringify(PROBLEM),
          }),
      ],
      ["끊김", (route) => route.abort("connectionreset")],
    ]) {
      await page.route("**/api/state", handler)
      if (how === "500") {
        await page.goto(`${ctx.base}/`)
        await page.getByRole("button", { name: "관리자로 들어가기" }).click()
      } else await page.reload()
      const failed = page.locator('[data-part="state-failed"]')
      await failed.waitFor({ timeout: 20_000 })
      ctx.check(
        (await failed.innerText()).includes("서버 상태를 받지 못했습니다"),
        `AD-24 ${how} 글`
      )
      ctx.check(
        !(await ctx.bodyText(page)).includes("로컬 시뮬레이션"),
        `AD-24 ${how} 로컬로 넘어감`
      )
      await ctx.wide(ctx, page, `AD-24 ${how}`)
      await page.unroute("**/api/state")
      await page.getByRole("button", { name: "다시 시도" }).click()
      await ctx.waitAdmin(page)
      ctx.note(`AD-24 /api/state ${how} → 오류 화면 → 다시 시도로 회복`)
    }
  }

  // ── AD-26 끊김 · AD-27 다시 맞추는 중 ──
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
  await ctx.adminSignIn(page, ctx.base, "admin")
  const genTile = await ctx.statusTile(page, "초기화 회차")
  const startedTile = await ctx.statusTile(page, "시작 시각")
  const cut = async () => {
    blocked = true
    for (const ws of open) await ws.close()
    await ctx.waitFor(
      "AD-26 모드 경고(offline)",
      async () => (await mode(page)) === "offline",
      { timeout: 5_000 }
    )
  }
  await cut()
  const off = await ctx.bodyText(page)
  ctx.check(off.includes("서버와 연결이 끊겼습니다"), "AD-26 끊김 제목")
  ctx.check(
    /\d+초 뒤 다시 연결합니다|지금 다시 연결합니다/.test(off),
    "AD-26 남은 초 없음"
  )
  const g = await ctx.statusTile(page, "초기화 회차")
  ctx.check(
    g?.startsWith(genTile) && g.includes("확인 못 함"),
    `AD-26 세대 칸 마지막 값 + 확인 못 함 — ${g}`
  )
  ctx.check(
    (await ctx.statusTile(page, "시작 시각"))?.startsWith(startedTile),
    "AD-26 시작 시각 칸이 마지막 값이 아님"
  )
  ctx.check(
    (await ctx.statusTile(page, "활성 연결"))?.includes(
      "연결이 끊겨 연결 수가 멈췄습니다"
    ),
    "AD-26 활성 연결 멈춤 글 없음"
  )
  ctx.check(
    await ctx.isLocked(ctx.resetButton(page)),
    "AD-26 「처음 상태로」가 열림"
  )
  ctx.check(
    off.includes(
      "동기화하는 동안 · 연결이 끊긴 동안은 처음 상태로 돌릴 수 없습니다"
    ),
    "AD-26 잠금 까닭 글 없음"
  )
  const recut26 = await ctx.wideWhile(ctx, page, "AD-26 끊김", {
    holds: async () => (await mode(page)) === "offline",
    enter: async () => {
      blocked = false
      await ctx.waitAdmin(page, 45_000)
      await cut()
    },
  })
  blocked = false
  await ctx.waitAdmin(page, 45_000)
  const gaps = attempts.slice(1).map((t, i) => t - attempts[i])

  // AD-27 — 새로 끊고 곧바로 풀어 다시 붙은 직후 /api/state를 붙잡음(끊긴 때부터 10초 안)
  let hold
  const enter27 = async () => {
    if (hold) {
      await hold.release()
      await ctx.waitAdmin(page, 45_000)
    }
    hold = await ctx.holdRoute(page, "**/api/state")
    await cut()
    blocked = false
    await page.locator('[data-part="syncing"]').waitFor({ timeout: 20_000 })
  }
  const syncing = async () =>
    (await page.locator('[data-part="syncing"]').count()) === 1
  await enter27()
  ctx.check(
    (await page.locator('[data-part="syncing"]').innerText()).includes(
      "동기화하는 중입니다"
    ),
    "AD-27 진행 글"
  )
  ctx.check(
    await ctx.isLocked(ctx.resetButton(page)),
    "AD-27 「처음 상태로」가 열림"
  )
  const heldGen = await ctx.statusTile(page, "초기화 회차")
  ctx.check(
    heldGen?.startsWith(genTile) && (await syncing()),
    `AD-27 맞추는 동안 세대 칸이 바뀜 — ${heldGen} · 화면 ${heldGen === null ? (await ctx.bodyText(page)).slice(0, 400) : ""}`
  )
  const recut27 = await ctx.wideWhile(ctx, page, "AD-27 다시 맞추는 중", {
    holds: syncing,
    enter: enter27,
  })
  await hold.release()
  await ctx.waitAdmin(page)
  ctx.note(
    `AD-26 WebSocket 닫음 → 연결 시도 ${attempts.length}번(간격 ${gaps.join(" · ")}ms) · AD-27 새로 끊고 곧바로 풀며 /api/state를 붙잡았다 풂 · 상태를 다시 만든 수 AD-26 ${recut26} · AD-27 ${recut27}`
  )

  // ── AD-31 1 뒤로 · 앞으로 ──
  await ctx.goAdmin(page, "/users")
  await ctx.goAdmin(page, "/status")
  await page.goBack()
  await page.waitForURL(/\/users$/)
  await ctx.waitAdmin(page)
  await page.goForward()
  await page.waitForURL(/\/status$/)
  await ctx.waitAdmin(page)

  // ── AD-31 2 새로고침 → 처음부터 다시 맞춤(/api/state를 다시 받음) ──
  {
    let states = 0
    const count = (r) => {
      if (/\/api\/state$/.test(new URL(r.url()).pathname)) states += 1
    }
    page.on("request", count)
    await page.reload()
    await ctx.waitAdmin(page)
    page.off("request", count)
    ctx.check(states >= 1, "AD-31 2 새로고침에 /api/state를 다시 받지 않음")
  }

  // ── AD-31 7 키보드만으로 확인 대화상자 ──
  {
    let reached = false
    for (let i = 0; i < 40 && !reached; i++) {
      await page.keyboard.press("Tab")
      reached = await page.evaluate(
        () => document.activeElement?.getAttribute("data-part") === "reset-open"
      )
    }
    ctx.check(reached, "AD-31 7 Tab으로 「처음 상태로」에 닿지 않음")
    await page.keyboard.press("Enter")
    const dialog = page.locator('[data-part="reset-dialog"]')
    await dialog.waitFor()
    const inside = () =>
      page.evaluate(
        () =>
          document
            .querySelector('[data-part="reset-dialog"]')
            ?.contains(document.activeElement) ?? false
      )
    await ctx.waitFor("AD-31 7 열면 초점이 대화상자 안", inside)
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab")
      ctx.check(await inside(), `AD-31 7 Tab ${i + 1}번에 초점이 대화상자 밖`)
    }
    await page.keyboard.press("Shift+Tab")
    ctx.check(await inside(), "AD-31 7 Shift+Tab에 초점이 대화상자 밖")
    // 확인 대화상자는 버튼으로만 닫힌다(kriedombu-ui ConfirmDialog — Esc · 바깥 막음) → Esc 뒤에도 열린 채인지 적고 「닫기」로
    await page.keyboard.press("Escape")
    const afterEsc = await dialog.count()
    let onClose = false
    for (let i = 0; i < 6 && !onClose; i++) {
      onClose = await page.evaluate(
        () => document.activeElement?.textContent?.trim() === "닫기"
      )
      if (!onClose) await page.keyboard.press("Tab")
    }
    ctx.check(onClose, "AD-31 7 Tab으로 「닫기」에 닿지 않음")
    await page.keyboard.press("Enter")
    await dialog.waitFor({ state: "detached" })
    await ctx.waitFor("AD-31 7 닫으면 초점이 여는 단추로", () =>
      page.evaluate(
        () => document.activeElement?.getAttribute("data-part") === "reset-open"
      )
    )
    ctx.note(
      `AD-31 7 Tab → 「처음 상태로」 Enter → 초점 가둠(Tab 6 · Shift+Tab) · Esc 뒤 대화상자 ${afterEsc ? "그대로(패키지 — 버튼으로만 닫힘)" : "닫힘"} · 「닫기」 Enter → 초점 돌아옴`
    )
  }

  // ── AD-31 11 요청 하나만 끊기 — 장애 기록 · 활성 연결을 다시 받는 요청 하나를 끊어도 값 그대로 ──
  {
    // 끊기 전 값은 서버와 같아진 뒤에 읽는다 — 앞 단계(새로 연 페이지)의 다시 받기가 아직 오는 중이면 그 응답이 값을 바꿔 끊김 탓처럼 보였다(파이어폭스 부하 10번 중 2번 · 2026-12-19)
    const token = await ctx.tokenOf(ctx.api, "admin")
    await ctx.waitFor(
      "AD-31 11 끊기 전 활성 연결 = 서버",
      async () =>
        (await ctx.statusTile(page, "활성 연결")) ===
        `활성 연결 ${(await ctx.adminStatus(ctx.sim.simUrl, token)).connections}개`
    )
    const before = await ctx.statusTile(page, "활성 연결")
    // 끊긴 뒤 다음 다시 받기는 응답 전에 붙잡아 둔 채 읽는다 — 풀어 두면 다음 응답이 먼저 와 칸을 되살려, 끊김에 칸을 비우는 꼴을
    // 넣어도 초록이었다(위반 주입 2026-12-19)
    let cutOnce = 0
    let release
    const held = new Promise((r) => (release = r))
    await page.route("**/api/admin/status", async (route) => {
      cutOnce += 1
      if (cutOnce === 1) return route.abort("connectionreset")
      if (cutOnce === 2) await held
      return route.fallback()
    })
    await ctx.waitFor("AD-31 11 끊긴 요청 뒤 다음 요청", () => cutOnce >= 2, {
      timeout: 10_000,
    })
    const after = await ctx.statusTile(page, "활성 연결")
    release()
    ctx.check(
      after === before,
      `AD-31 11 요청 하나가 끊기자 활성 연결 칸이 바뀜 — ${before} → ${after}`
    )
    await page.unroute("**/api/admin/status")
  }

  // ── AD-31 11 진짜 오프라인 → 끊김 · 돌아오면 다시 맞춤 ──
  await context.setOffline(true)
  for (const ws of open) await ws.close()
  await ctx.waitFor(
    "AD-31 11 오프라인 → 끊김",
    async () => ["offline", "local"].includes(await mode(page)),
    { timeout: 10_000 }
  )
  await context.setOffline(false)
  await ctx.waitAdmin(page, 45_000)

  // ── AD-31 12 320 폭 · 확대 200%(640) ──
  await ctx.layout3(page, "AD-31 12 320 · 640", [320, 640])
}
