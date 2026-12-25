// 판정 표 10 AD-70 · AD-71 · AD-74 — 화면 A-7 오늘 회의실 사용(업계 대조 B12 · D-083)
// (AD-70 · AD-71 기본은 엔진 셋 +3폭 · 다크 axe와 AD-74 로딩 · 빈 · 오류 · 거절은 크롬 +3폭 · 운영자 · 로컬 · 재시작 뒤는 엔진 셋)
// AD-70 사이드 메뉴 일곱 — 와이어프레임 ④ 순서(서버 상태 · 오늘 회의실 사용 · 사용자 · 권한 · 단말 · 제어 기록 · 자동화 규칙 · 제안) · 메뉴로 A-7에 닿음
// AD-71 수치 카드 넷(예약 시간 합 · 재실 있음 시간 합 · 자동 해제된 예약 · 갱신 시각) · 방마다 표(방 · 오늘 예약 · 예약 시간 · 재실 있음 시간 · 자동 해제 · 예약 대비 재실)
//   = 같은 때 GET /api/usage/today · 사용자가 만든 예약(예약 분 · 재실 있음 분)과 체크인하지 않아 자동 해제된 예약이 그 방 줄에 더해짐 · 머리 「날짜 · 시작부터 지금까지」
// AD-74 로딩 「오늘 회의실 사용을 불러오는 중입니다」(스켈레톤) / 빈 「오늘 셀 회의실이 없습니다」 / 오류 + 다시 시도 / 서버 403 → 거절 카드 /
//   운영자도 표를 봄(core canViewRoomUsage) / 오프라인 모드 안내 · 마지막 값 / 재시작 뒤 셸 공통 안내 + 「집계를 처음부터 다시 셉니다」 · 새 초기화 회차 시작부터 다시 셈
export const name = "AD-70 · AD-71 · AD-74 A-7 오늘 회의실 사용"

const MIN = 60_000
const NAV = [
  "서버 상태",
  "오늘 회의실 사용",
  "사용자 · 권한",
  "단말",
  "제어 기록",
  "자동화 규칙",
  "제안",
]
const COLS = [
  "방",
  "오늘 예약",
  "지난 예약 시간",
  "재실 있음 시간",
  "자동 해제",
  "예약 대비 재실",
]

/** 앱 messages.usage.minutes와 같은 꼴 — 「n분」 · 「n시간」 · 「n시간 m분」 */
const minutes = (m) => {
  const h = Math.floor(m / 60)
  const r = m % 60
  return h === 0 ? `${r}분` : r === 0 ? `${h}시간` : `${h}시간 ${r}분`
}

const mode = (page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode") ?? null
  )

const problem = (status, code, detail) => ({
  status,
  contentType: "application/problem+json",
  body: JSON.stringify({
    type: `/problems/${code.toLowerCase().replace(/_/g, "-")}`,
    title: detail,
    status,
    code,
    detail,
  }),
})

async function serverUsage(ctx, role = "admin") {
  const r = await ctx.adminCall(ctx.sim.simUrl, "GET", "/usage/today", {
    token: await ctx.tokenOf(ctx.api, role),
  })
  ctx.check(r.status === 200, `GET /usage/today(${role}) → ${r.status}`)
  return r.body
}

/** 사이드 메뉴 이름 차례(넓은 폭 — 보이는 것만) */
const navNames = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("nav a")]
      .filter((a) => a.checkVisibility())
      .map((a) => (a.textContent ?? "").replace(/\s+/g, " ").trim())
      .filter((t) => t !== "")
  )

/** 표 줄마다 칸 · 수치 카드 = 서버(AD-71). 주기 받기(2초)가 서버를 따라오므로 같아질 때까지 */
async function tableMatch(ctx, page, where, role = "admin") {
  let last
  await ctx.waitFor(`${where} 표 · 카드 = /api/usage/today`, async () => {
    last = await serverUsage(ctx, role)
    const rows = await ctx.adminRows(page, "usage-table")
    if (rows.length !== last.rooms.length)
      throw new Error(`줄 ${rows.length} · 서버 ${last.rooms.length}`)
    for (const [i, room] of last.rooms.entries()) {
      const row = rows[i]
      if (row.id !== room.roomId)
        throw new Error(`${i}번 줄 ${row.id} · 서버 ${room.roomId}`)
      if (row.cells === null) {
        // 좁은 폭 — 방 카드(DataTable list): 글에 값이 다 들어 있음
        for (const want of [
          room.name,
          `${room.reservations}건`,
          minutes(room.reservedMinutes),
          minutes(room.presentMinutes),
        ])
          if (!row.text.includes(want))
            throw new Error(
              `${room.roomId} 카드에 「${want}」 없음 — ${row.text}`
            )
        continue
      }
      const heads = Object.keys(row.cells)
      if (JSON.stringify(heads) !== JSON.stringify(COLS))
        throw new Error(`머리 ${heads.join(" · ")}`)
      const want = {
        방: room.name,
        "오늘 예약": `${room.reservations}건`,
        "지난 예약 시간": minutes(room.reservedMinutes),
        "재실 있음 시간": minutes(room.presentMinutes),
        "자동 해제": `${room.releasedCount}건`,
      }
      for (const [k, v] of Object.entries(want))
        if (row.cells[k] !== v)
          throw new Error(
            `${room.roomId} ${k} 「${row.cells[k]}」 · 서버 「${v}」`
          )
      // 예약 대비 재실 — 막대(Meter)의 보이는 값 「n%」는 aria-hidden(낭독기는 막대의 aria-valuetext로 읽음)이라 adminRows 칸 글에 없다 → 막대를 직접 읽음
      const meter = await page
        .locator(
          `[data-part="usage-table"] tr[data-row-id="${room.roomId}"] [data-part="usage-ratio"]`
        )
        .evaluateAll((els) =>
          els.map((el) => ({
            shown: (
              el.querySelector(".kui-progress-value")?.textContent ?? ""
            ).trim(),
            text:
              el
                .querySelector('[role="meter"]')
                ?.getAttribute("aria-valuetext") ?? "",
          }))
        )
      if (room.reservedMinutes === 0) {
        if (
          row.cells["예약 대비 재실"] !== "지난 예약 시간 없음" ||
          meter.length !== 0
        )
          throw new Error(
            `${room.roomId} 예약 대비 재실 「${row.cells["예약 대비 재실"]}」 · 막대 ${meter.length}(예약 시간 0)`
          )
      } else {
        const pct = Math.round(
          (room.presentMinutes / room.reservedMinutes) * 100
        )
        if (
          meter.length !== 1 ||
          meter[0].shown !== `${pct}%` ||
          meter[0].text !== `${pct}%`
        )
          throw new Error(
            `${room.roomId} 예약 대비 재실 막대 ${JSON.stringify(meter)} · 기대 ${pct}%`
          )
      }
    }
    const sum = (k) => last.rooms.reduce((a, r) => a + r[k], 0)
    const tiles = (
      await page.locator('[data-part="usage-tiles"]').innerText()
    ).replace(/\s+/g, " ")
    for (const want of [
      `지난 예약 시간 합 ${minutes(sum("reservedMinutes"))}`,
      `재실 있음 시간 합 ${minutes(sum("presentMinutes"))}`,
      `자동 해제된 예약 ${sum("releasedCount")}`,
      "갱신 시각",
    ])
      if (!tiles.includes(want))
        throw new Error(`수치 카드에 「${want}」 없음 — ${tiles}`)
    return true
  })
  return last
}

export async function run(ctx) {
  // ── 준비 — 사용자 예약 둘(체크인하지 않음 → 시작 10분 뒤 둘 다 자동 해제 — 체크인 전 자동 해제는 사람이 있어도 걸림):
  //    회의실 C(사람 2명 — 재실 있음 시간이 쌓임) · 회의실 D(사람 0명) ──
  await ctx.clearDailyReset(ctx.api, 40)
  const user = await ctx.tokenOf(ctx.api, "user")
  const slot = ctx.nextSlot((await ctx.serverNow(ctx.api)) + MIN)
  for (const roomId of ["room-c", "room-d"])
    await ctx.api.reserve(user, {
      roomId,
      title: `집계 확인 ${roomId}`,
      startAt: ctx.seoulIso(slot),
      endAt: ctx.seoulIso(slot + 30 * MIN),
    })
  await ctx.api.setPeople("room-c", 2)
  await ctx.api.setPeople("room-d", 0)
  // 시작 + 12분 — 둘 다 풀림(NO_SHOW_RELEASE 10분 — 예약 분은 풀린 때까지 10분)
  await ctx.shiftTo(ctx.api, slot + 12 * MIN)
  await ctx.waitFor(
    "AD-71 준비 — 자동 해제 · 예약 분 · 재실 있음 분",
    async () => {
      const u = await serverUsage(ctx)
      const c = u.rooms.find((r) => r.roomId === "room-c")
      const d = u.rooms.find((r) => r.roomId === "room-d")
      return (
        c.reservedMinutes >= 10 &&
        c.presentMinutes > 0 &&
        c.releasedCount >= 1 &&
        d.releasedCount >= 1
      )
    }
  )

  // ── AD-70 메뉴 일곱 · AD-71 기본(엔진 셋 +3폭) ──
  {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "admin")
    const names = await navNames(page)
    ctx.check(
      NAV.every(
        (n, i) =>
          names.indexOf(n) >= 0 &&
          (i === 0 || names.indexOf(n) > names.indexOf(NAV[i - 1]))
      ),
      `AD-70 메뉴 차례 — ${names.join(" · ")}`
    )
    await ctx.goAdmin(page, "/usage")
    const u = await tableMatch(ctx, page, "AD-71")
    const c = u.rooms.find((r) => r.roomId === "room-c")
    const d = u.rooms.find((r) => r.roomId === "room-d")
    ctx.check(
      c.reservations >= 1 && c.reservedMinutes >= 10 && c.presentMinutes > 0,
      `AD-71 사용자가 만든 회의실 C 예약이 집계에 없음 — ${JSON.stringify(c)}`
    )
    ctx.check(
      d.releasedCount >= 1,
      `AD-71 자동 해제된 회의실 D 예약이 집계에 없음 — ${JSON.stringify(d)}`
    )
    const head = await ctx.bodyText(page)
    ctx.check(
      head.includes(`${u.date} · `) && /부터 \d\d:\d\d까지/.test(head),
      "AD-71 머리 「날짜 · 시작부터 지금까지」 없음"
    )
    ctx.check(
      (await page.locator('[data-part="usage-note"]').innerText()).includes(
        "예약 시간은 지금까지 지난 몫만 셉니다"
      ),
      "AD-71 세는 방법 안내 없음"
    )
    await ctx.wide(ctx, page, "AD-71 A-7 표")
    // 좁은 폭에서도 값이 그대로(방 카드)
    const { height } = page.viewportSize()
    await page.setViewportSize({ width: 360, height })
    await tableMatch(ctx, page, "AD-71 360")
    await page.setViewportSize({ width: 1280, height })
    if (ctx.engine === "chromium") {
      await ctx.chooseMode(page, "dark")
      await ctx.axe(ctx, page, "AD-71 A-7 다크")
      await ctx.chooseMode(page, "light")
    }
    await page.context().close()
  }

  // ── AD-74 로딩 · 빈 · 오류 · 거절(크롬) ──
  if (ctx.engine === "chromium") {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "admin")
    const held = await ctx.holdRoute(page, "**/api/usage/today")
    await page
      .getByRole("link", { name: "오늘 회의실 사용", exact: true })
      .first()
      .click()
    await page.waitForURL((u) => new URL(u).pathname === "/usage")
    const loading = page.locator('[data-part="usage-loading"]')
    await loading.waitFor()
    ctx.check(
      await loading.evaluate((el) =>
        `${el.getAttribute("aria-label") ?? ""} ${el.textContent ?? ""}`.includes(
          "오늘 회의실 사용을 불러오는 중입니다"
        )
      ),
      "AD-74 로딩 글 없음"
    )
    await ctx.skeletonsShown(
      ctx,
      page,
      '[data-part="usage-loading"]',
      "AD-74 로딩 표"
    )
    await ctx.skeletonsShown(
      ctx,
      page,
      '[data-part="usage-tiles"]',
      "AD-74 로딩 카드"
    )
    await ctx.layout3(page, "AD-74 로딩")
    await held.release()
    await ctx.waitAdmin(page)

    await page.route("**/api/usage/today", (route) =>
      ctx.rewriteJson(route, (b) => ({ ...b, rooms: [] }))
    )
    await page.reload()
    await ctx.waitAdmin(page)
    ctx.check(
      (await page.locator('[data-part="usage-empty"]').innerText()).includes(
        "오늘 셀 회의실이 없습니다"
      ),
      "AD-74 빈 글 없음"
    )
    await ctx.wide(ctx, page, "AD-74 빈")
    await page.unroute("**/api/usage/today")

    await page.route("**/api/usage/today", (route) =>
      route.fulfill(problem(500, "INTERNAL", "서버 안 오류입니다"))
    )
    await page.reload()
    await ctx.waitAdmin(page)
    const failed = page.locator('[data-part="usage-failed"]')
    ctx.check(
      (await failed.innerText()).includes("오늘 회의실 사용을 받지 못했습니다"),
      "AD-74 오류 글 없음"
    )
    await ctx.wide(ctx, page, "AD-74 오류")
    await page.unroute("**/api/usage/today")
    await failed.getByRole("button", { name: "다시 시도" }).click()
    await page.locator('[data-part="usage-table"]').waitFor()

    // 서버 거절(403) — 표 자리에 거절 카드 · 다시 시도 없음
    await page.route("**/api/usage/today", (route) =>
      route.fulfill(problem(403, "FORBIDDEN", "권한이 없습니다"))
    )
    await page.reload()
    await ctx.waitAdmin(page)
    const denied = page.locator('[data-part="usage-forbidden"]')
    ctx.check(
      (await denied.innerText()).includes(
        "오늘 회의실 사용은 관리자와 운영자만 볼 수 있습니다"
      ) &&
        (await denied.getByRole("button", { name: "다시 시도" }).count()) === 0,
      "AD-74 거절 카드 글 · 다시 시도 없음"
    )
    await ctx.wide(ctx, page, "AD-74 거절")
    await page.unroute("**/api/usage/today")
    await page.context().close()
  }

  // ── AD-74 운영자(엔진 셋) — 표를 봄 · 서버도 200 / 일반 사용자 · 토큰 없음은 서버가 거절 ──
  {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "operator", "/usage")
    await tableMatch(ctx, page, "AD-74 운영자", "operator")
    for (const [who, token, want] of [
      ["일반 사용자", await ctx.tokenOf(ctx.api, "user"), 403],
      ["토큰 없음", undefined, 401],
    ]) {
      const r = await ctx.adminCall(ctx.sim.simUrl, "GET", "/usage/today", {
        token,
      })
      ctx.check(
        r.status === want,
        `AD-74 ${who} GET /usage/today → ${r.status}`
      )
    }
    await page.context().close()
  }

  // ── AD-74 오프라인 모드 · 재시작 뒤(엔진 셋) ──
  {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "admin", "/usage")
    await page.locator('[data-part="usage-table"]').waitFor()
    await ctx.sim.stopSim()
    await ctx.waitFor(
      "AD-74 오프라인 모드로 넘어감",
      async () => (await mode(page)) === "local",
      { timeout: 25_000 }
    )
    ctx.check(
      (await page.locator('[data-part="usage-local"]').innerText()).includes(
        "오프라인 모드 중에는 서버 집계를 받지 못합니다"
      ) && (await page.locator('[data-part="usage-table"]').count()) === 1,
      "AD-74 오프라인 안내 · 마지막 값 표 없음"
    )
    await ctx.wide(ctx, page, "AD-74 오프라인")
    await ctx.sim.startSim()
    await ctx.waitAdmin(page, 45_000)
    await ctx.waitFor(
      "AD-74 재시작 뒤 안내",
      async () =>
        (await ctx.bodyText(page)).includes("데모가 초기화되었습니다") &&
        (await page.locator('[data-part="usage-reverted"]').count()) === 1
    )
    const own = await page.locator('[data-part="usage-reverted"]').innerText()
    ctx.check(
      own.includes("집계를 처음부터 다시 셉니다") &&
        !own.includes("데모가 초기화되었습니다"),
      `AD-74 이 화면 안내가 공통 안내와 겹침 — ${own.replace(/\s+/g, " ")}`
    )
    // 새 초기화 회차 — 앞서 만든 예약 · 풀림은 셈에 없음(회의실 D 자동 해제 0)
    const fresh = await tableMatch(ctx, page, "AD-74 재시작 뒤")
    ctx.check(
      fresh.rooms.find((r) => r.roomId === "room-d").releasedCount === 0 &&
        fresh.since === fresh.startedAt,
      `AD-74 재시작 뒤에도 앞 회차 셈이 남음 — ${JSON.stringify(fresh.rooms)} · since ${fresh.since} · startedAt ${fresh.startedAt}`
    )
    await page.context().close()
  }
  ctx.note(
    `AD-71 사용자 예약 회의실 C(사람 2) · 회의실 D(사람 0) — 체크인 없이 시작 + 12분(둘 다 자동 해제) / AD-74 page.route 붙잡음 · 빈 rooms · 500 · 403 / simulator 멈춤 → 다시 띄움(세대 바뀜)`
  )
}
