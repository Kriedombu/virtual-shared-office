// 판정 표 11 KI-47 넘침 — 긴 예약 제목(40자 — 두 줄 넘음) · 긴 방 이름 · 하루 예약 열 · 브라우저 시간대 America/Los_Angeles · 확대 200%(엔진 셋 +고정)
// 회의실 D에 오늘 예약 열(제목 40자 — 서버가 자르는 길이 끝까지)을 이어 만들고 첫째가 진행 중이 되게 시험 시계를 옮긴다.
// 방 이름은 계약에 바꾸는 길이 없어 /api/state 응답의 회의실 D 이름만 시험이 길게 바꿔 넣는다(화면이 받은 값 그대로 그리는지 — 다른 칸은 그대로)
// K-2 오늘 일정 칸은 끝나지 않은 첫 예약부터 넷 + 「그 뒤 오늘 예약 n건이 더 있습니다」(열 줄이면 1280×800 세로 1348 — 한 장에 들지 않음)
// K-2(문 앞 1280×800) · K-4(층 입구 1920×1080): 글이 잘리지 않음(제목 · 방 이름 끝 글자까지 보임) · 고정 크기 판정(가로 · 세로 스크롤 0 · 200% · axe)
// 점검 2 · 6 · 8 · 9는 02 · 01 · 12 · 06 모듈, 10은 이 모듈과 16, 11은 01 · 02(KI-33 · KI-34), 13은 사람 눈
export const name =
  "KI-47 넘침 — 긴 제목 · 긴 방 이름 · 하루 예약 열 · 로스앤젤레스"

const MIN = 60_000
const SEOUL = 9 * 3_600_000
const ROOM = "room-d"
const LONG_ROOM =
  "회의실 D 동쪽 창가 대형 세미나실 프로젝터 화상회의 장비 함께 쓰는 곳"
/** 40자 제목 — 줄마다 끝 두 자로 다름을 표시 */
const titleOf = (i) => {
  const base =
    "분기 실적 점검과 다음 분기 영업 전략 수립을 위한 전체 회의 안건 정리"
  const tail = `${String(i + 1).padStart(2, "0")}`
  return (base.repeat(2).slice(0, 38) + tail).slice(0, 40)
}

export async function run(ctx) {
  // 오늘 안에 열 칸(150분) + 여유가 들지 않으면 다음 날 04:00:30으로(되돌림을 지나 세대가 바뀜 — 페이지를 열기 전)
  {
    const now = await ctx.serverNow(ctx.api)
    const dayEnd =
      Math.floor((now + SEOUL) / 86_400_000) * 86_400_000 - SEOUL + 86_400_000
    if (now + 200 * MIN >= dayEnd)
      await ctx.clearDailyReset(ctx.api, Math.ceil((dayEnd - now) / MIN) + 300)
  }

  // ── 하루 예약 열 — 비어 있는 칸부터 이어 만듦(토큰은 시계를 옮긴 뒤에 받음 — 04:00을 지나면 세대가 바뀌어 앞 토큰은 401) ──
  const user = await ctx.tokenOf(ctx.api, "user")
  const made = []
  let slot = ctx.nextSlot((await ctx.serverNow(ctx.api)) + 1)
  for (let tries = 0; made.length < 10 && tries < 30; tries++) {
    const title = titleOf(made.length)
    const r = await ctx.api
      .reserve(user, {
        roomId: ROOM,
        title,
        startAt: ctx.seoulIso(slot),
        endAt: ctx.seoulIso(slot + 15 * MIN),
      })
      .then(
        (j) => j.reservation,
        (e) => {
          if (!String(e.message).includes("409")) throw e
          return undefined
        }
      )
    if (r !== undefined) {
      ctx.check(
        r.title === title && title.length === 40,
        `KI-47 40자 제목이 그대로 저장되지 않음 — ${r.title}`
      )
      made.push(r)
    }
    slot += 15 * MIN
  }
  ctx.check(
    made.length === 10,
    `KI-47 오늘 예약 열을 만들지 못함 — ${made.length}`
  )
  await ctx.shiftTo(ctx.api, Date.parse(made[0].startAt) + 1_000)

  // ── 문 앞 K-2 · 긴 방 이름 · 로스앤젤레스 ──
  const longName = async (page) =>
    page.route("**/api/state", async (route) => {
      const res = await route.fetch()
      const body = await res.json()
      for (const room of body.rooms ?? [])
        if (room.id === ROOM) room.name = LONG_ROOM
      await route.fulfill({ response: res, json: body })
    })
  const { code } = await ctx.issueTerminal(ctx, ROOM)
  const { page } = await ctx.kioskOpen(ctx, "door", {
    timezoneId: "America/Los_Angeles",
  })
  await longName(page)
  await ctx.registerCode(page, ctx.base, code)
  // 일정 칸은 한 장에 들게 끝나지 않은 첫 예약부터 넷 + 「그 뒤 오늘 예약 n건」(apps/kiosk/src/values.ts SCHEDULE_ROWS)
  const ROWS = 4
  await ctx.waitFor("KI-47 K-2 오늘 일정 첫 넷", async () => {
    const v = await ctx.doorView(page)
    return made
      .slice(0, ROWS)
      .every((m) => v.schedule.some((s) => s.id === m.id))
  })
  const v = await ctx.doorView(page)
  const now = await ctx.serverNow(ctx.api)
  const dayOf = (ms) => Math.floor((ms + SEOUL) / 86_400_000)
  const admin = await ctx.adminTokenFor(ctx.api)
  const left = (await ctx.api.reservations(admin)).reservations.filter(
    (r) =>
      r.roomId === ROOM &&
      r.status !== "cancelled" &&
      r.status !== "released" &&
      Date.parse(r.endAt) > now &&
      dayOf(Date.parse(r.startAt)) === dayOf(now)
  )
  ctx.check(
    v.schedule.length === ROWS &&
      v.schedule.map((s) => s.id).join() ===
        made
          .slice(0, ROWS)
          .map((m) => m.id)
          .join() &&
      v.schedule[0].current,
    `KI-47 K-2 일정 칸 — 지금부터 ${ROWS}줄이 아님 ${JSON.stringify(v.schedule.map((s) => s.id))}`
  )
  const more = await page
    .locator('[data-part="schedule-more"]')
    .evaluate((e) => e.innerText.trim())
  ctx.check(
    more === `그 뒤 오늘 예약 ${left.length - ROWS}건이 더 있습니다`,
    `KI-47 K-2 남은 수 줄 — ${more} · 남은 예약 ${left.length}`
  )
  ctx.check(v.room === LONG_ROOM, `KI-47 K-2 긴 방 이름 — ${v.room}`)
  ctx.check(
    v.band === "busy" && v.now.includes(made[0].title),
    `KI-47 K-2 지금 예약 40자 제목 — ${v.band} ${v.now}`
  )
  ctx.check(
    v.next.includes(made[1].title),
    `KI-47 K-2 다음 예약 40자 제목 — ${v.next}`
  )
  for (const m of made.slice(0, ROWS)) {
    const row = v.schedule.find((s) => s.id === m.id)
    const want = `${ctx.seoulHm(Date.parse(m.startAt))}-${ctx.seoulHm(Date.parse(m.endAt))}`
    ctx.check(
      row.text.includes(want) && row.text.includes(m.title),
      `KI-47 K-2 일정 줄 한국 시간 · 제목 — ${row.text} / 기대 ${want}`
    )
  }
  // 제목 · 방 이름이 줄임표 · 잘림 없이 끝 글자까지 보임(보이는 글 = 받은 값)
  const shown = await page.evaluate(() => {
    const vis = (el) => (el?.innerText ?? "").replace(/\s+/g, " ").trim()
    return {
      room: vis(document.querySelector('[data-part="room-head"] h2')),
      head: vis(document.querySelector('[data-part="room-head"]')),
      schedule: [
        ...document.querySelectorAll('[data-part="schedule-item"]'),
      ].map(vis),
    }
  })
  ctx.check(
    shown.room === LONG_ROOM && shown.head.includes(made[0].title),
    `KI-47 K-2 보이는 글이 받은 값과 다름 — ${JSON.stringify(shown).slice(0, 300)}`
  )
  await ctx.fixedSize(
    ctx,
    page,
    "KI-47 K-2 긴 제목 · 긴 방 이름 · 하루 열",
    "door",
    {
      oneScreen: true,
    }
  )

  // ── 층 입구 K-4 · 같은 방 ──
  const floor = (
    await ctx.kioskOpen(ctx, "floor", { timezoneId: "America/Los_Angeles" })
  ).page
  await longName(floor)
  await floor.goto(`${ctx.base}/`)
  await ctx.waitStart(floor)
  await floor.getByRole("button", { name: ctx.TRIAL_BUTTON.floor }).click()
  await ctx.waitKiosk(floor)
  const fv = await ctx.floorView(floor)
  const row = fv.rows.find((r) => r.room === ROOM)
  ctx.check(
    row?.band === "busy" &&
      row.text.includes(LONG_ROOM) &&
      row.text.includes(made[0].title),
    `KI-47 K-4 회의실 D 줄 — ${JSON.stringify(row)}`
  )
  const planName = await floor
    .locator(`[data-part="plan-room-name"]`)
    .evaluateAll((els) => els.map((e) => e.textContent.trim()))
  ctx.check(
    planName.includes(LONG_ROOM),
    `KI-47 K-4 도면 방 이름 — ${planName.join(" / ")}`
  )
  await ctx.fixedSize(ctx, floor, "KI-47 K-4 긴 제목 · 긴 방 이름", "floor", {
    oneScreen: true,
  })
  ctx.note(
    `KI-47 회의실 D 예약 ${made.length}개(${ctx.seoulHm(Date.parse(made[0].startAt))}-${ctx.seoulHm(Date.parse(made.at(-1).endAt))} · 제목 40자) · 방 이름 ${LONG_ROOM.length}자 · 로스앤젤레스`
  )
}
