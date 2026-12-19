// 판정 표 11 KI-62 · KI-63 · KI-66 — 층 입구 K-4(엔진 셋 +고정 1920×1080)
// KI-62 한 장(스크롤 · 넘김 없음) · 맨 위 줄 「3층 · 날짜」 / 모드 / 지금 시각 · 도면 칠하기(방마다 상태 색 + 글) + 옆 방 목록(방 넷 — C-7 권고안):
//       방 이름 · 상태 · 지금 예약(제목 · 주최는 성만) · 「hh:mm까지 비어 있음」 · 재실 · 방향(구역) · 맨 아래 줄 · 터치 없음(읽기 전용 — 단추 · 링크 · 입력 0)
// KI-63 카드 스켈레톤 넷 「층 현황을 불러오는 중입니다」 / 그날 예약 0건이면 줄마다 「오늘 예약 없음」 / 받기 실패 「층 현황을 받지 못했습니다」 /
//       폐기 → K-1 「단말 등록이 없습니다」
// KI-66 2 새로고침 → K-1(체험 단말은 저장하지 않음 — KI-23) · 9 15분 자격(13분 30초 뒤 새 체험 토큰 · 화면 그대로) ·
//       10 브라우저 시간대가 로스앤젤레스여도 날짜 · 시각이 한국 시간 · 12 확대 200%(fixedSize)
export const name = "KI-62 · KI-63 · KI-66 층 입구"

const minutesOf = (hm) => {
  const [h, m] = hm.split(":").map(Number)
  return h * 60 + m
}

export async function run(ctx) {
  // 시험 시계를 옮긴 뒤에는 토큰을 다시 받는다(KI-66 9에서 13분 30초 옮김 — 사용자 토큰 15분)
  let admin = await ctx.adminTokenFor(ctx.api)

  // ── KI-63 로딩 — /api/state를 붙잡은 채 체험 시작 · KI-66 10 로스앤젤레스 ──
  const { page } = await ctx.kioskOpen(ctx, "floor", {
    timezoneId: "America/Los_Angeles",
  })
  await page.goto(`${ctx.base}/`)
  await ctx.waitStart(page)
  const hold = await ctx.holdRoute(page, "**/api/state")
  await page.getByRole("button", { name: ctx.TRIAL_BUTTON.floor }).click()
  const loading = page.locator('[data-part="floor-loading"]')
  await loading.waitFor()
  const label = await loading.evaluate(
    (e) => e.getAttribute("aria-label") ?? e.textContent
  )
  ctx.check(
    label.includes("층 현황을 불러오는 중입니다"),
    `KI-63 로딩 글 — ${label}`
  )
  const cards = await page
    .locator('[data-part="floor-loading"] .kui-skeleton')
    .count()
  ctx.check(cards >= 5, `KI-63 스켈레톤(도면 하나 + 카드 넷) — ${cards}개`)
  await ctx.skeletonsShown(
    ctx,
    page,
    '[data-part="floor-loading"]',
    "KI-63 로딩"
  )
  await ctx.fixedSize(ctx, page, "KI-63 K-4 로딩", "floor", { oneScreen: true })
  await hold.release()
  await ctx.waitKiosk(page)

  // ── KI-62 기본 배치 ──
  const fv = await ctx.floorView(page)
  const now = await ctx.serverNow(ctx.api)
  const sp = ctx.seoulClock(now)
  // 맨 위 줄의 「M월 D일」을 읽어 숫자로 견줌(글을 손으로 만들지 않음 — kui/no-hand-date)
  const md = /(\d+)월 (\d+)일/.exec(fv.lead)
  ctx.check(
    fv.lead.startsWith("3층 · ") &&
      md !== null &&
      md[1] === sp.month &&
      md[2] === sp.day,
    `KI-62 · KI-66 10 맨 위 줄 날짜(한국 시간) — ${fv.lead} · 한국 ${sp.month}/${sp.day}`
  )
  const clock = await page
    .locator('[data-part="clock"]')
    .evaluate((e) => e.textContent.trim())
  const diff = Math.abs(minutesOf(clock) - minutesOf(sp.hm))
  ctx.check(
    diff <= 1 || diff >= 24 * 60 - 1,
    `KI-66 10 지금 시각이 한국 시간이 아님 — ${clock} · 한국 ${sp.hm}`
  )
  ctx.check(
    (await ctx.kioskMode(page)) === "server",
    "KI-62 모드 표시가 서버 연결이 아님"
  )
  ctx.check(
    [...fv.rows.map((r) => r.room)].sort().join(",") ===
      "room-a,room-b,room-c,room-d",
    `KI-62 방 넷 — ${fv.rows.map((r) => r.room).join(",")}`
  )
  for (const r of fv.rows) {
    const fill = fv.fills.find((f) => f.room === r.room)
    ctx.check(
      fill !== undefined &&
        fill.band === r.band &&
        fill.tone !== "none" &&
        r.band !== "none",
      `KI-62 ${r.room} 도면 칠하기와 목록 상태가 다름 — ${JSON.stringify({ r, fill })}`
    )
    ctx.check(
      /방향 (동|서)쪽 구역/.test(r.text),
      `KI-62 ${r.room} 방향 글 — ${r.text}`
    )
  }
  const b = fv.rows.find((r) => r.room === "room-b")
  ctx.check(
    b.band === "busy" && b.text.includes("입주 상담") && /.○○/.test(b.text),
    `KI-62 회의실 B 지금 예약(제목 · 주최 성만) — ${b.text}`
  )
  const a = fv.rows.find((r) => r.room === "room-a")
  ctx.check(
    /\d{2}:\d{2}까지 비어 있음/.test(a.text),
    `KI-62 회의실 A 「hh:mm까지 비어 있음」 — ${a.text}`
  )
  const heads = await page
    .locator('[data-part="plan-room-head"]')
    .evaluateAll((els) => els.map((e) => e.textContent.replace(/\s+/g, " ")))
  ctx.check(
    heads.length === 4 && heads.every((h) => /회의실 [A-D]/.test(h)),
    `KI-62 도면 위 방 이름 · 상태 글 — ${heads.join(" / ")}`
  )
  const controls = await page
    .locator(
      '[data-part="floor-split"] :is(button, a[href], input, select, textarea, [tabindex="0"])'
    )
    .count()
  ctx.check(controls === 0, `KI-62 층 입구 본문에 누를 것 ${controls}개`)
  ctx.check(
    (await page.locator('[data-part="bottom-line"]').count()) === 1,
    "KI-62 맨 아래 줄 없음"
  )
  await ctx.fixedSize(ctx, page, "KI-62 K-4 기본", "floor", { oneScreen: true })

  // ── KI-66 9 15분 자격 — 13분 30초 뒤 새 체험 토큰 · 화면 그대로 ──
  const trials = []
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/terminal/trial")
      trials.push(Date.now())
  })
  await ctx.clearDailyReset(ctx.api, 15)
  await ctx.api.shift(13 * 60_000 + 30_000)
  admin = await ctx.adminTokenFor(ctx.api)
  await ctx.waitFor("KI-66 9 새 체험 토큰", () => trials.length === 1, {
    timeout: 15_000,
  })
  await ctx.waitKiosk(page)
  ctx.check(
    (await page.locator('[data-part="floor-list"]').count()) === 1,
    "KI-66 9 새 토큰 뒤 층 입구가 아님"
  )

  // ── KI-63 받기 실패 ──
  await page.route("**/api/reservations", (r) =>
    r.fulfill({
      status: 500,
      contentType: "application/problem+json",
      body: "{}",
    })
  )
  const failed = page.locator('[data-part="poll-failed"]')
  await failed.waitFor({ timeout: 10_000 })
  ctx.check(
    (await failed.innerText()).endsWith("층 현황을 받지 못했습니다"),
    `KI-63 받기 실패 글 — ${await failed.innerText()}`
  )
  await ctx.fixedSize(ctx, page, "KI-63 K-4 받기 실패", "floor", {
    oneScreen: true,
  })
  await page.unroute("**/api/reservations")
  await failed.waitFor({ state: "detached", timeout: 20_000 })

  // ── KI-63 그날 예약 0건 ──
  const list = (await ctx.api.reservations(admin)).reservations
  for (const r of list.filter((x) => !x.cancelled)) {
    const c = await ctx.api.cancel(admin, r.id)
    ctx.check(c?.reservation?.cancelled === true, `관리자 취소 ${r.id}`)
  }
  await ctx.waitFor("KI-63 줄마다 오늘 예약 없음", async () =>
    (await ctx.floorView(page)).rows.every(
      (r) => r.text.includes("오늘 예약 없음") && r.band === "free"
    )
  )
  await ctx.fixedSize(ctx, page, "KI-63 K-4 예약 0건", "floor", {
    oneScreen: true,
  })

  // ── KI-66 2 새로고침 → K-1 ──
  await page.reload()
  await ctx.waitStart(page)
  ctx.check(
    (await page.locator('[data-part="floor"]').count()) === 0,
    "KI-66 2 새로고침 뒤에도 층 입구(체험 단말은 저장하지 않아 K-1이어야 함)"
  )

  // ── KI-63 폐기 → K-1 「단말 등록이 없습니다」 ──
  await ctx.startTrial(page, ctx.base, "floor")
  await ctx.revokeTerminal(ctx, "kiosk-trial-floor")
  const rejection = page.locator('[data-part="start-rejection"]')
  await rejection.waitFor({ timeout: 20_000 })
  const rt = await rejection.innerText()
  ctx.check(rt.includes("단말 등록이 없습니다"), `KI-63 폐기 → K-1 — ${rt}`)
  await ctx.fixedSize(ctx, page, "KI-63 폐기 K-1(층 입구 크기)", "floor")
  ctx.note(
    `KI-62 ${fv.lead} · ${clock}(브라우저 로스앤젤레스) · KI-66 9 체험 토큰 ${trials.length}번 · KI-63 폐기 → ${rt.replace(/\s+/g, " ")}`
  )
}
