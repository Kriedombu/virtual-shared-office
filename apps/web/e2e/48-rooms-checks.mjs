// 판정 표 09 W3-51 — 점검 1 · 2 · 3 · 7 · 9 · 11(엔진 셋)
// 1 뒤로 · 앞으로 · 2 새로고침 뒤 고른 날짜 · 방(방 상세) · 탭 · 구역이 주소에 남음 · 3 뒤로 왔을 때 격자 스크롤 위치(가로 · 세로) · 좁은 폭 방 카드 목록 ·
// 7 키보드만으로(격자 화살표 · 빈 칸 Enter → 예약 대화상자 · 막대 Enter → 상세 · Esc · 초점 가둠 · 닫으면 연 칸으로) ·
// 9 15분 토큰이 끝나는 동안 예약 · 체크인 · 지금 끝내기(새 토큰 뒤 같은 키로 다시 — 시험 시계를 옮김) · 11 진짜 오프라인(context.setOffline) → 다시 시도
export const name = "W3-51 점검 1 · 2 · 3 · 7 · 9 · 11"

const MIN = 60_000
const search = (page) => new URL(page.url()).searchParams

async function shownDay(page) {
  const s = await page.evaluate(() => {
    const rooms = document.querySelector('[data-part="rooms"]')
    return {
      date: rooms?.getAttribute("data-date"),
      view: rooms?.getAttribute("data-view"),
      zone: rooms?.getAttribute("data-zone"),
      room:
        document
          .querySelector('[data-part="room-detail"]')
          ?.getAttribute("data-room") ?? null,
    }
  })
  // 기다림이 끝나지 않으면 마지막 모습이 오류에 남게(waitFor는 마지막 값을 적음)
  shownDay.last = { ...s, url: page.url().replace(/^.*\/rooms/, "/rooms") }
  return s
}

async function waitToast(ctx, page, where, text) {
  return ctx.waitFor(where, async () =>
    (await ctx.toasts(page)).find((t) => t.text.includes(text))
  )
}

/** 앱 안 이동(메뉴 링크와 같은 router navigate) — 좁은 폭에서는 메뉴가 접혀 있어 주소 이동을 직접 부름 */
async function goScreen(page, path) {
  await page.evaluate((p) => {
    history.pushState(null, "", p)
    dispatchEvent(new Event("vso:navigate"))
  }, path)
}

/**
 * 토큰이 끝난 뒤 그 요청이 서버에 닿게 — 누른 요청(POST)을 붙잡아 둔 채 시계를 옮기고(expire) 풂(점검 9).
 * 누른 뒤 시계를 옮기면 실시간 연결이 다시 붙으며 토큰을 먼저 새로 받아 401이 나지 않는 경우가 있어, 요청 머리의 옛 토큰을 그대로 보낸다
 */
async function sendAfterExpiry(page, pattern, press, expire) {
  let held = true
  let arrived
  const seen = new Promise((r) => (arrived = r))
  let go
  const gate = new Promise((r) => (go = r))
  const handler = async (route) => {
    if (route.request().method() === "POST" && held) {
      held = false
      arrived()
      await gate
    }
    await route.fallback().catch(() => {})
  }
  await page.route(pattern, handler)
  await press()
  await seen
  await expire()
  go()
  return () => page.unroute(pattern, handler)
}

export async function run(ctx) {
  const { page, context } = await ctx.open()
  await ctx.signIn(page, ctx.base, "operator")
  const d1 = (await ctx.seoulAt(ctx.api, 24 * 60)).date
  const d2 = (await ctx.seoulAt(ctx.api, 48 * 60)).date

  // ── 1 · 2 뒤로 · 앞으로 · 새로고침 — 날짜 · 구역 · 탭은 기록을 바꿔 쓰고(replace) 방 상세만 쌓음(push) ──
  await ctx.openRooms(page, ctx.base, { date: d1 })
  const h0 = await page.evaluate(() => history.length)
  await page.locator('[data-part="day-pick"]').click()
  await ctx.typeSegments(page, "날짜", d2.replaceAll("-", ""))
  await ctx.waitFor(
    "점검 1 날짜를 바꿈",
    async () => (await shownDay(page)).date === d2
  )
  await page.keyboard.press("Escape")
  await ctx.chooseOption(
    page,
    page.locator('[data-part="rooms-zone"] button').first(),
    "서쪽 구역"
  )
  await page.getByRole("tab", { name: "도면", exact: true }).click()
  await page.locator('[data-part="rooms-plan"]').waitFor()
  const h1 = await page.evaluate(() => history.length)
  ctx.check(h1 === h0, `점검 1 날짜 · 구역 · 탭이 기록을 쌓음 — ${h0} → ${h1}`)
  await page.locator('[data-part="plan-room-name"][data-room="room-c"]').click()
  await page.locator('[data-part="room-detail"][data-room="room-c"]').waitFor()
  const picked = { date: d2, view: "plan", zone: "z-west" }
  await ctx.waitFor("점검 1 날짜 · 구역 · 탭 · 방", async () => {
    const s = await shownDay(page)
    return (
      s.date === d2 &&
      s.view === "plan" &&
      s.zone === "z-west" &&
      s.room === "room-c"
    )
  })
  // 뒤로 한 번이면 방 상세를 열기 전(날짜 · 구역 · 탭은 그대로 — 바꿔 쓴 기록)
  await page.goBack()
  await ctx.waitFor("점검 1 뒤로 → 방 상세를 열기 전", async () => {
    const s = await shownDay(page)
    if (!(
      s.date === picked.date &&
      s.view === picked.view &&
      s.zone === picked.zone &&
      s.room === null &&
      search(page).get("room") === null
    ))
      throw new Error(JSON.stringify(shownDay.last))
    return true
  })
  await page.goForward()
  await ctx.waitFor(
    "점검 1 앞으로 → 방 상세",
    async () => (await shownDay(page)).room === "room-c"
  )
  await page.reload()
  await ctx.waitRooms(page)
  await ctx.waitFor(
    "점검 2 새로고침 뒤 날짜 · 구역 · 탭 · 방이 그대로",
    async () => {
      const s = await shownDay(page)
      return (
        s.date === d2 &&
        s.view === "plan" &&
        s.zone === "z-west" &&
        s.room === "room-c" &&
        search(page).get("date") === d2 &&
        search(page).get("view") === "plan" &&
        search(page).get("zone") === "z-west" &&
        search(page).get("room") === "room-c"
      )
    }
  )
  await ctx.closeDialogs(page)

  // ── 3 뒤로 왔을 때 스크롤 위치 — 넓은 폭 격자(가로 시각) · 좁은 폭 방 카드 목록(세로) ──
  await ctx.openRooms(page, ctx.base, { date: d1 })
  const scroller = page.locator('[data-part="rooms-grid-scroll"]')
  const left = await scroller.evaluate((el) => {
    el.scrollLeft = Math.min(
      el.scrollWidth - el.clientWidth,
      el.scrollLeft + 700
    )
    el.dispatchEvent(new Event("scroll"))
    return el.scrollLeft
  })
  await goScreen(page, "/dashboard")
  await ctx.waitLive(page)
  await page.goBack()
  await ctx.waitRooms(page)
  await ctx.waitFor("점검 3 다른 화면에서 뒤로 → 격자 가로 위치", async () => {
    const x = await scroller.evaluate((el) => el.scrollLeft)
    return Math.abs(x - left) <= 2
  })

  await page.setViewportSize({ width: 360, height: 640 })
  await ctx.openRooms(page, ctx.base, { date: d1 })
  await page.locator('[data-part="room-cards"]').waitFor()
  // 회의실 D 카드까지 내려 둔 위치가 기억할 값(누르기가 스크롤을 옮기지 않게 먼저 보이게 함)
  const openD = page.locator(
    '[data-part="room-card"][data-room="room-d"] [data-part="room-open"]'
  )
  await openD.scrollIntoViewIfNeeded()
  const target = await page.evaluate(() => window.scrollY)
  ctx.check(target > 0, `점검 3 스크롤할 길이가 없음(${target})`)
  await openD.click()
  ctx.check(
    (await page.evaluate(() => window.scrollY)) === target,
    "점검 3 방 열기 단추를 누르자 스크롤이 옮겨짐"
  )
  await page.locator('[data-part="room-detail"][data-room="room-d"]').waitFor()
  await page.goBack()
  await ctx.waitFor("점검 3 방 상세에서 뒤로 → 카드 목록 위치", async () => {
    const y = await page.evaluate(() => window.scrollY)
    return Math.abs(y - target) <= 2 && search(page).get("room") === null
  })
  await goScreen(page, "/dashboard")
  await ctx.waitLive(page)
  await page.goBack()
  await ctx.waitRooms(page)
  await ctx.waitFor("점검 3 다른 화면에서 뒤로 → 카드 목록 위치", async () => {
    const y = await page.evaluate(() => window.scrollY)
    return Math.abs(y - target) <= 2
  })
  await page.setViewportSize({ width: 1280, height: 800 })

  // ── 7 키보드만으로 — 「예약하기」 → 대화상자 안에서만 돎 → Esc로 닫고 단추로 초점이 돌아옴 ──
  await ctx.openRooms(page, ctx.base, { date: d1 })
  await page.locator('[data-part="book"]:visible').first().focus()
  await page.keyboard.press("Enter")
  const dialog = page.locator('[data-part="book-dialog"]')
  await dialog.waitFor()
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab")
    const inside = await page.evaluate(
      () =>
        document
          .querySelector('[role="dialog"]')
          ?.contains(document.activeElement) ?? false
    )
    ctx.check(inside, `점검 7 Tab ${i + 1}번에 초점이 대화상자 밖으로`)
  }
  await page.keyboard.press("Escape")
  await dialog.waitFor({ state: "detached" })
  await ctx.waitFor("점검 7 초점이 「예약하기」로 돌아옴", () =>
    page.evaluate(
      () =>
        (document.activeElement?.closest('[data-part="book"]') ?? null) !== null
    )
  )
  // 키보드만으로 예약까지(방 고르기 · 제목 · 시각 · 예약)
  await page.keyboard.press("Enter")
  await dialog.waitFor()
  await ctx.chooseOption(
    page,
    dialog.locator('[data-part="field-room"] button').first(),
    "회의실 A"
  )
  await dialog.getByRole("textbox", { name: "제목" }).focus()
  await page.keyboard.type("키보드 예약")
  await ctx.fillTimes(dialog, {
    startDate: d1,
    startTime: "16:00",
    endDate: d1,
    endTime: "17:00",
  })
  await dialog.getByRole("button", { name: "예약", exact: true }).focus()
  await page.keyboard.press("Enter")
  await waitToast(
    ctx,
    page,
    "점검 7 키보드 예약",
    "16:00-17:00 회의실 A를 예약했습니다"
  )
  await dialog.waitFor({ state: "detached" })

  // 격자 — 칸에서 화살표로 옮기고 빈 칸 Enter → 그 칸 시각으로 예약 대화상자 · Esc → 연 칸으로 초점
  const cellAt = (at) =>
    page.locator(`[data-part="grid-cell"][data-room="room-a"][data-at="${at}"]`)
  await cellAt("15:30").focus()
  await ctx.pressToMove(
    page,
    "ArrowRight",
    "점검 7 화살표 → 다음 칸(15:45)",
    () => cellAt("15:45").evaluate((el) => el === document.activeElement)
  )
  await page.keyboard.press("Enter")
  await dialog.waitFor()
  const fromCell = await dialog.evaluate((d) =>
    d
      .querySelector('[data-part="field-start-time"] button')
      ?.textContent?.trim()
  )
  ctx.check(
    fromCell?.includes("15:45"),
    `점검 7 빈 칸 Enter — 시작 시각 ${fromCell}`
  )
  await page.keyboard.press("Escape")
  await dialog.waitFor({ state: "detached" })
  await ctx.waitFor("점검 7 닫으면 연 칸으로 초점", () =>
    cellAt("15:45").evaluate((el) => el === document.activeElement)
  )
  // 막대 — 칸에서 오른쪽 화살표로 「키보드 예약」 막대(16:00)로 → Enter → 상세 → Esc → 막대로 초점
  const kbBar = page.locator('[data-part="rsv-bar"][data-room="room-a"]:focus')
  await ctx.pressToMove(
    page,
    "ArrowRight",
    "점검 7 화살표 → 「키보드 예약」 막대",
    async () => (await kbBar.count()) === 1
  )
  const kbId = await kbBar.getAttribute("data-id")
  await page.keyboard.press("Enter")
  await page.locator(`[data-part="rsv-detail"][data-id="${kbId}"]`).waitFor()
  // 연 대화상자로 초점이 옮겨진 뒤 Esc(키보드 사용자도 그 뒤에 누름)
  const focusedIn = await ctx
    .waitFor(
      "점검 7 상세를 열면 초점이 대화상자 안으로",
      () =>
        page.evaluate(
          () =>
            document
              .querySelector('[role="dialog"]')
              ?.contains(document.activeElement) ?? false
        ),
      { timeout: 3_000 }
    )
    .then(() => "")
    .catch(() =>
      page.evaluate(() => {
        const a = document.activeElement
        return `${a?.tagName}[${a?.getAttribute("data-part")}]`
      })
    )
  ctx.check(
    focusedIn === "",
    `점검 7 상세를 열어도 초점이 대화상자 밖 — ${focusedIn}`
  )
  await page.keyboard.press("Escape")
  await page
    .locator(`[data-part="rsv-detail"][data-id="${kbId}"]`)
    .waitFor({ state: "detached" })
  await ctx.waitFor("점검 7 상세를 닫으면 막대로 초점", () =>
    page
      .locator(`[data-part="rsv-bar"][data-id="${kbId}"]`)
      .evaluate((el) => el === document.activeElement)
  )

  // ── 9 15분 토큰이 끝나는 동안 예약 → 401 → 새 토큰 → 같은 요청을 다시(같은 키) ──
  const posts = []
  const logins = []
  page.on("response", (r) => {
    if (r.request().method() === "POST" && /\/api\/reservations/.test(r.url()))
      posts.push({
        url: r.url().replace(/^.*\/api/, ""),
        status: r.status(),
        key: r.request().headers()["idempotency-key"],
      })
    if (r.url().endsWith("/api/login")) logins.push(r.status())
  })
  const form = await ctx.bookForm(page, {
    room: "회의실 A",
    title: "토큰 끝",
    startDate: d1,
    startTime: "18:00",
    endDate: d1,
    endTime: "19:00",
  })
  const unhold = await sendAfterExpiry(
    page,
    /\/api\/reservations$/,
    () => form.getByRole("button", { name: "예약", exact: true }).click(),
    () => ctx.api.shift(16 * MIN)
  )
  await waitToast(
    ctx,
    page,
    "점검 9 토큰이 끝난 뒤 예약",
    "18:00-19:00 회의실 A를 예약했습니다"
  )
  const tokenEnd = (
    await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin"))
  ).reservations.filter((r) => r.title === "토큰 끝")
  const bookPosts = posts.filter((p) => p.url === "/reservations")
  ctx.check(
    tokenEnd.length === 1 &&
      bookPosts.some((p) => p.status === 401) &&
      bookPosts.at(-1).status === 201 &&
      new Set(bookPosts.map((p) => p.key)).size === 1 &&
      logins.includes(200),
    `점검 9 요청 ${JSON.stringify(bookPosts)} · 로그인 ${JSON.stringify(logins)} · 예약 ${tokenEnd.length}`
  )
  await unhold()

  // 체크인 · 지금 끝내기 — 체크인 전 예약(회의실 C · 인원 0)을 시작 10분 앞에 들어간 새 탭(토큰 끝 = 시작 + 5분)에서
  await ctx.api.setPeople("room-c", 0)
  const S = ctx.nextSlot((await ctx.serverNow(ctx.api)) + 11 * MIN)
  const op = await ctx.tokenOf(ctx.api, "operator")
  const late = (
    await ctx.api.reserve(op, {
      roomId: "room-c",
      title: "토큰 끝 체크인",
      startAt: ctx.seoulIso(S),
      endAt: ctx.seoulIso(S + 30 * MIN),
    })
  ).reservation
  await ctx.shiftTo(ctx.api, S - 10 * MIN)
  const p2 = (await ctx.open()).page
  const p2Posts = []
  const p2Logins = []
  p2.on("response", (r) => {
    if (
      r.request().method() === "POST" &&
      /\/api\/reservations\//.test(r.url())
    )
      p2Posts.push({
        url: r.url().replace(/^.*\/api/, ""),
        status: r.status(),
        key: r.request().headers()["idempotency-key"],
      })
    if (r.url().endsWith("/api/login")) p2Logins.push(r.status())
  })
  await ctx.signIn(p2, ctx.base, "operator")
  await ctx.shiftTo(ctx.api, S + 1000)
  await ctx.waitRecords(ctx.api, late.id, 1)
  await ctx.openRooms(p2, ctx.base, { date: ctx.seoulDay(S) })
  await ctx.openDetail(p2, late.id, "room-c")
  const lateDetail = p2.locator(
    `[data-part="rsv-detail"][data-id="${late.id}"]`
  )
  await lateDetail
    .locator('[data-part="check-in"]')
    .waitFor({ timeout: 10_000 })
  // 토큰 끝(시작 + 5분)을 지나 — 풀림(시작 + 10분) 앞
  let unhold2 = await sendAfterExpiry(
    p2,
    /\/check-in$/,
    () => lateDetail.locator('[data-part="check-in"]').click(),
    async () =>
      ctx.api.shift(S + 5 * MIN + 10_000 - (await ctx.serverNow(ctx.api)))
  )
  await waitToast(ctx, p2, "점검 9 토큰이 끝난 뒤 체크인", "체크인했습니다")
  const ins = p2Posts.filter((p) => p.url.endsWith("/check-in"))
  ctx.check(
    (await ctx.reservationNow(ctx.api, late.id)).checkIn !== null &&
      ins.some((p) => p.status === 401) &&
      ins.at(-1).status === 200 &&
      new Set(ins.map((p) => p.key)).size === 1 &&
      p2Logins.filter((s) => s === 200).length >= 2,
    `점검 9 체크인 요청 ${JSON.stringify(ins)} · 로그인 ${JSON.stringify(p2Logins)}`
  )
  await unhold2()
  // 새 토큰도 15분 — 16분 옮긴 뒤 지금 끝내기
  await ctx.waitFor(
    "점검 9 상세에 지금 끝내기",
    async () => (await lateDetail.locator('[data-part="finish"]').count()) === 1
  )
  await ctx.detailAction(p2, late.id, "finish")
  await p2
    .locator(
      `[data-part="rsv-detail"][data-id="${late.id}"][data-mode="finish"]`
    )
    .waitFor()
  unhold2 = await sendAfterExpiry(
    p2,
    /\/finish$/,
    () =>
      lateDetail
        .getByRole("button", { name: "지금 끝내기", exact: true })
        .click(),
    () => ctx.api.shift(16 * MIN)
  )
  await waitToast(ctx, p2, "점검 9 토큰이 끝난 뒤 지금 끝내기", "끝냈습니다")
  const fins = p2Posts.filter((p) => p.url.endsWith("/finish"))
  ctx.check(
    (await ctx.reservationNow(ctx.api, late.id)).status === "ended" &&
      fins.some((p) => p.status === 401) &&
      fins.at(-1).status === 200 &&
      new Set(fins.map((p) => p.key)).size === 1,
    `점검 9 지금 끝내기 요청 ${JSON.stringify(fins)}`
  )
  await unhold2()
  await ctx.closeDialogs(p2)
  await ctx.api.setPeople("room-c", null)

  // ── 11 진짜 오프라인 → 오류 + 다시 시도 → 같은 키로 한 번만 ──
  await ctx.openRooms(page, ctx.base, { date: d1 })
  const off = await ctx.bookForm(page, {
    room: "회의실 A",
    title: "오프라인",
    startDate: d1,
    startTime: "20:00",
    endDate: d1,
    endTime: "21:00",
  })
  await context.setOffline(true)
  await off.getByRole("button", { name: "예약", exact: true }).click()
  await ctx.waitFor("점검 11 오프라인 오류", async () => {
    const text =
      (await off.count()) > 0
        ? ((await off.textContent()) ?? "")
        : "(대화상자 없음)"
    if (!text.includes("서버에 연결할 수 없어 결과를 알 수 없습니다"))
      throw new Error(text.replace(/\s+/g, " ").slice(0, 200))
    return true
  })

  await context.setOffline(false)
  await off.locator('[data-part="dialog-retry"]').click()
  await waitToast(
    ctx,
    page,
    "점검 11 다시 시도 성공",
    "20:00-21:00 회의실 A를 예약했습니다"
  )
  const offline = (
    await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin"))
  ).reservations.filter((r) => r.title === "오프라인")
  ctx.check(offline.length === 1, `점검 11 예약 수 ${offline.length}`)
  ctx.note(
    `점검 3 가로 ${left}px · 세로 ${target}px 되돌림 · 점검 9 예약 ${bookPosts.map((p) => p.status).join("→")} · 체크인 ${ins.map((p) => p.status).join("→")} · 끝내기 ${fins.map((p) => p.status).join("→")} · 점검 11 오프라인 → 다시 시도 1건`
  )
}
