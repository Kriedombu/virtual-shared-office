// 판정 표 11 KI-59 · KI-55 · KI-54 · KI-45(경고) — 즉시 예약의 처리 중 · 오류 · 두 번 누름 · 응답만 끊김 · 두 화면 동시 · 재실 센서 경고(크롬 +고정)
// KI-59 예약 단추 안 처리 중 「예약하는 중입니다」 · 대화상자 닫지 않음 / 서버 500 · 틀린 꼴(201인데 예약 없음 · JSON 아님) → 「예약하지 못했습니다」 · 예약 없음
// KI-55 「예약」을 빠르게 두 번 → 요청 하나(둘이면 같은 키) · 예약 하나 / 응답만 끊긴 뒤(route.fetch 뒤 abort) 다시 → 같은 Idempotency-Key · 두 번째 응답 = 처음 · 예약 하나
// KI-54 kiosk 문맥과 web 문맥(같은 방 · 겹치는 시간)이 동시에 「예약」 → 하나 201 · 하나 409 CONFLICT · 진 쪽 화면의 충돌 글 · 저장된 예약 하나
// KI-45 재실 센서가 응답하지 않을 때 예약 → 「예약했습니다. 재실 센서가 응답하지 않아 자동으로 끄지 않습니다」 + 자동화는 서버가 깨어 있을 때만
// 한 방(회의실 C)을 거듭 쓰려고 만든 예약은 관리자가 지금 끝내기로 비운다
export const name =
  "KI-59 · KI-55 · KI-54 · KI-45 처리 중 · 오류 · 두 번 · 동시 · 센서 경고"
export const only = "chromium"

const MIN = 60_000
const KIOSK_POST = (r) =>
  r.method() === "POST" &&
  new URL(r.url()).pathname === "/api/kiosk/reservations"

const roomCNow = async (ctx, admin) => {
  const list = (await ctx.api.reservations(admin)).reservations
  const now = await ctx.serverNow(ctx.api)
  return list.filter(
    (r) =>
      r.roomId === "room-c" &&
      !r.cancelled &&
      Date.parse(r.endAt) > now &&
      Date.parse(r.startAt) <= now + 30 * MIN
  )
}

export async function run(ctx) {
  const admin = await ctx.adminTokenFor(ctx.api)
  const finishAll = async () => {
    for (const r of await roomCNow(ctx, admin)) {
      const f = await ctx.kioskCall(
        ctx,
        "POST",
        `/reservations/${r.id}/finish`,
        {
          token: admin,
        }
      )
      ctx.check(f.status === 200, `관리자 지금 끝내기 ${r.id} → ${f.status}`)
    }
  }
  const { code } = await ctx.issueTerminal(ctx, "room-c")
  const { page } = await ctx.kioskOpen(ctx, "door")
  await ctx.registerCode(page, ctx.base, code)
  const dialog = ctx.kioskDialog(page)
  const openBook = async () => {
    await ctx.waitFor(
      "회의실 C 쓸 수 있음",
      async () => (await ctx.doorView(page)).band === "free",
      { timeout: 15_000 }
    )
    await page
      .locator(
        '[data-part="door-actions"] [data-part="book"][data-minutes="30"]'
      )
      .click()
    await dialog.waitFor()
  }
  const submit = () =>
    dialog.getByRole("button", { name: "예약", exact: true }).click()
  // innerText — 단추 안 숨은 처리 중 글(처리 중이 아닐 때 그리지 않음)이 textContent에는 늘 섞인다
  const dialogText = () =>
    dialog.evaluate((e) => e.innerText.replace(/\s+/g, " "))

  // ── KI-59 처리 중 → 500 ──
  await openBook()
  let open
  let gate = new Promise((r) => (open = r))
  let mode = "500"
  const fake = async (route) => {
    if (!KIOSK_POST(route.request())) return route.fallback()
    await gate
    if (mode === "500")
      return route.fulfill({
        status: 500,
        contentType: "application/problem+json",
        body: JSON.stringify({
          type: "/problems/internal",
          title: "처리하지 못한 오류",
          status: 500,
          code: "INTERNAL",
          detail: "시험이 만든 오류입니다",
        }),
      })
    if (mode === "noReservation")
      return route.fulfill({ status: 201, json: { nope: true } })
    return route.fulfill({
      status: 201,
      contentType: "text/html",
      body: "<html>시험</html>",
    })
  }
  await page.route("**/api/kiosk/reservations", fake)
  await submit()
  await ctx.waitFor("KI-59 처리 중 글", async () =>
    (await dialogText()).includes("예약하는 중입니다")
  )
  ctx.check(
    (await ctx.kioskDialog(page).count()) === 1,
    "KI-59 처리 중에 대화상자가 닫힘"
  )
  await ctx.fixedSize(ctx, page, "KI-59 처리 중", "door", { oneScreen: true })
  open()
  for (const m of ["500", "noReservation", "html"]) {
    mode = m
    if (m !== "500") {
      gate = Promise.resolve()
      await submit()
    }
    await ctx.waitFor(`KI-59 ${m} → 예약하지 못했습니다`, async () => {
      const t = await dialogText()
      return (
        t.includes("예약하지 못했습니다") && !t.includes("예약하는 중입니다")
      )
    })
    ctx.check(
      (await ctx.kioskDialog(page).count()) === 1,
      `KI-59 ${m} 뒤 대화상자가 닫힘`
    )
    ctx.check(
      (await roomCNow(ctx, admin)).length === 0,
      `KI-59 ${m} 뒤 예약이 생김`
    )
    ctx.check(
      (await page.locator('[data-part="result"]').count()) === 0,
      `KI-59 ${m} 뒤 성공 글`
    )
  }
  await ctx.fixedSize(ctx, page, "KI-59 오류", "door", { oneScreen: true })
  await page.unroute("**/api/kiosk/reservations", fake)

  // ── KI-55 응답만 끊김 → 같은 키로 다시 ──
  const sent = []
  const cut = async (route) => {
    if (!KIOSK_POST(route.request())) return route.fallback()
    const res = await route.fetch()
    sent.push({
      key: route.request().headers()["idempotency-key"],
      status: res.status(),
      body: await res.text(),
    })
    await route.abort("connectionreset")
  }
  await page.route("**/api/kiosk/reservations", cut)
  await submit()
  await ctx.waitFor("KI-55 응답이 끊겨 오류", async () =>
    (await dialogText()).includes("예약하지 못했습니다")
  )
  await page.unroute("**/api/kiosk/reservations", cut)
  const second = page.waitForResponse((r) => KIOSK_POST(r.request()))
  const secondReq = page.waitForRequest(KIOSK_POST)
  await submit()
  const [res2, req2] = await Promise.all([second, secondReq])
  const body2 = await res2.text()
  ctx.check(
    sent.length === 1 &&
      req2.headers()["idempotency-key"] === sent[0].key &&
      res2.status() === sent[0].status &&
      JSON.parse(body2).reservation.id ===
        JSON.parse(sent[0].body).reservation.id,
    `KI-55 다시 보냄이 같은 키 · 같은 응답이 아님 — ${JSON.stringify({ first: sent[0]?.key, again: req2.headers()["idempotency-key"], s1: sent[0]?.status, s2: res2.status() })}`
  )
  await ctx.waitFor(
    "KI-55 다시 보낸 뒤 대화상자 닫힘",
    async () => (await ctx.kioskDialog(page).count()) === 0
  )
  ctx.check(
    (await roomCNow(ctx, admin)).length === 1,
    `KI-55 응답만 끊긴 뒤 예약 수 ${(await roomCNow(ctx, admin)).length}`
  )
  ctx.note(
    `KI-55 응답만 끊김 → 같은 키 ${sent[0].key.slice(0, 8)}… · 예약 하나`
  )
  await finishAll()

  // ── KI-55 빠르게 두 번 ──
  const posts = []
  const onReq = (r) => {
    if (KIOSK_POST(r)) posts.push(r.headers()["idempotency-key"])
  }
  page.on("request", onReq)
  await openBook()
  await dialog.getByRole("button", { name: "예약", exact: true }).dblclick()
  await ctx.waitFor(
    "KI-55 두 번 눌러 닫힘",
    async () => (await ctx.kioskDialog(page).count()) === 0
  )
  page.off("request", onReq)
  ctx.check(
    posts.length === 1 || (posts.length === 2 && posts[0] === posts[1]),
    `KI-55 두 번 눌러 요청 ${posts.length}개 · 키 ${posts.join(",")}`
  )
  ctx.check(
    (await roomCNow(ctx, admin)).length === 1,
    `KI-55 두 번 눌러 예약 수 ${(await roomCNow(ctx, admin)).length}`
  )
  ctx.note(`KI-55 두 번 눌러 요청 ${posts.length}개`)
  await finishAll()

  // ── KI-54 kiosk · web 동시 ──
  const web = (await ctx.open()).page
  await ctx.signIn(web, ctx.bases.web, "user")
  await ctx.openRooms(web, ctx.bases.web)
  const now = await ctx.serverNow(ctx.api)
  const slot = ctx.nextSlot(now + 2 * MIN)
  const at = await ctx.seoulAt(ctx.api)
  const wd = await ctx.bookForm(web, {
    room: "회의실 C",
    title: "웹 동시",
    startDate: ctx.seoulDay(slot),
    startTime: ctx.seoulHm(slot),
    endDate: ctx.seoulDay(slot + 15 * MIN),
    endTime: ctx.seoulHm(slot + 15 * MIN),
  })
  await openBook()
  const kioskRes = page.waitForResponse((r) => KIOSK_POST(r.request()))
  const webRes = web.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname === "/api/reservations"
  )
  // 「동시에」 — 두 POST를 붙잡아 둘 다 나간 뒤 함께 풀어 준다(누름 사이 몇 백 ms에 먼저 온 이벤트로 키오스크의 사전 검사가 막아 버리지 않게)
  let releaseBoth
  const both = new Promise((r) => (releaseBoth = r))
  const arrived = new Set()
  const holdPost = (who, match) => async (route) => {
    if (!match(route.request())) return route.fallback()
    arrived.add(who)
    await both
    await route.fallback()
  }
  await page.route("**/api/kiosk/reservations", holdPost("kiosk", KIOSK_POST))
  await web.route(
    "**/api/reservations",
    holdPost("web", (r) => r.method() === "POST")
  )
  await Promise.all([
    submit(),
    wd.getByRole("button", { name: "예약", exact: true }).click(),
  ])
  await ctx.waitFor("KI-54 두 화면 모두 보냄", () => arrived.size === 2)
  releaseBoth()
  const [k, w] = await Promise.all([kioskRes, webRes])
  const statuses = [k.status(), w.status()]
  ctx.check(
    statuses.filter((s) => s === 201).length === 1 &&
      statuses.filter((s) => s === 409).length === 1,
    `KI-54 동시 예약 응답 kiosk ${statuses[0]} · web ${statuses[1]}`
  )
  const loserBody = await (k.status() === 409 ? k : w).json()
  ctx.check(
    loserBody.code === "CONFLICT",
    `KI-54 진 쪽 거절 코드 ${loserBody.code}`
  )
  if (k.status() === 409)
    await ctx.waitFor("KI-54 kiosk 충돌 글", async () =>
      (await dialogText()).includes(
        "방금 다른 화면에서 같은 시간을 예약했습니다"
      )
    )
  else
    await ctx.waitFor("KI-54 web 충돌 글", async () =>
      ((await web.getByRole("dialog").textContent()) ?? "").includes(
        "같은 시간에 이미 예약이 있습니다. 방금 다른 화면에서 예약했을 수 있습니다"
      )
    )
  ctx.check(
    (await roomCNow(ctx, admin)).length === 1,
    `KI-54 저장된 예약 수 ${(await roomCNow(ctx, admin)).length}`
  )
  if (k.status() === 409)
    await ctx.fixedSize(ctx, page, "KI-54 충돌", "door", { oneScreen: true })
  ctx.note(
    `KI-54 kiosk ${statuses[0]} · web ${statuses[1]}(${at.time}) — 진 쪽 ${k.status() === 409 ? "kiosk" : "web"}`
  )

  // ── KI-45 재실 센서가 응답하지 않을 때 ──
  const cancelSeed = await ctx.api.cancel(admin, "rsv-seed-1")
  ctx.check(
    cancelSeed?.reservation?.cancelled === true,
    "KI-45 시드 예약(회의실 A) 취소가 되지 않음"
  )
  const a = await ctx.reissueTerminal(ctx, "kiosk-room-a")
  const pa = (await ctx.kioskOpen(ctx, "door")).page
  await ctx.registerCode(pa, ctx.base, a.code)
  await ctx.api.fault(admin, "room-a-occ", "sensor-silence")
  await ctx.api.shift(31_000)
  await ctx.waitFor("KI-45 회의실 A 재실 알 수 없음", async () =>
    pa.evaluate(
      () =>
        document
          .querySelector('[data-part="room-facts"] [data-part="occupancy"]')
          ?.getAttribute("data-known") === "false"
    )
  )
  await pa
    .locator('[data-part="door-actions"] [data-part="book"][data-minutes="30"]')
    .click()
  const da = ctx.kioskDialog(pa)
  await da.waitFor()
  await da.getByRole("button", { name: "예약", exact: true }).click()
  const warn = pa.locator('[data-part="result"]')
  await warn.waitFor()
  const wt = await warn.evaluate((e) => e.textContent.replace(/\s+/g, " "))
  ctx.check(
    wt.includes(
      "예약했습니다. 재실 센서가 응답하지 않아 자동으로 끄지 않습니다"
    ) && wt.includes("자동 켜기와 끄기는 서버가 깨어 있을 때만 돕니다"),
    `KI-45 성공 + 경고 — ${wt}`
  )
  await ctx.fixedSize(ctx, pa, "KI-45 성공 + 경고", "door", { oneScreen: true })
}
