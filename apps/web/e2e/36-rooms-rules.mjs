// 판정 표 09 W3-4 · W3-5 · W3-8 · W3-52 · W3-78 · W3-79(크롬) — 시간 규칙을 화면에서 · 폼은 고를 수 있는 값만(R1-R4) · 서버 거절이 칸 오류로 · 브라우저 시간대가 다름 ·
// 끊김 → 다시 시도(같은 키) · 넘침(엔진 셋)
// 날짜는 서버 시계 기준 내일 · 모레 · 글피(시드 예약은 뜬 때 +300분 안 — 겹치지 않음) · 시각은 모두 15분 칸(R2)
export const name =
  "W3-4 · W3-5 · W3-8 · W3-52 · W3-78 · W3-79 시간 규칙 · 고를 수 있는 값 · 서버 거절 칸 오류 · 시간대 · 끊김 다시 시도 · 넘침"

const dialogOf = (page) => page.getByRole("dialog")
const HALF_MS = 30 * 60_000

async function book(ctx, page, form) {
  const dialog = await ctx.bookForm(page, form)
  await dialog.getByRole("button", { name: "예약", exact: true }).click()
  return dialog
}

async function booked(ctx, page, where, text) {
  await ctx.waitFor(
    where,
    async () => (await ctx.toasts(page)).some((t) => t.text.includes(text)),
    { timeout: 10_000 }
  )
  await closed(ctx, page, where)
}

/** 대화상자가 닫힐 때까지(어디서 멈췄는지 글에 남김) */
async function closed(ctx, page, where) {
  await ctx.waitFor(
    `${where} — 대화상자 닫힘`,
    async () => (await dialogOf(page).count()) === 0
  )
}

async function list(ctx) {
  return (await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin")))
    .reservations
}

/** 대화상자 안 글(거절 · 필드 오류) */
const dialogText = async (page) =>
  (await dialogOf(page).textContent())?.replace(/\s+/g, " ") ?? ""

/** 그 방 줄에 보이는 막대(격자) — [{ id, text }] */
const rowBars = async (ctx, page, room) =>
  (await ctx.bars(page)).filter((b) => b.room === room)

const trigger = (dialog, part) =>
  dialog.locator(`[data-part="${part}"] button`).first()

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "user")
  // 지금이 그 시의 앞 반(:00-:25)이 되게 시계를 옮김 — 뒤 반이면 「다음 30분 칸」과 「다음 정시」가 같아 처음 값 규칙을 가르지 못함
  const minuteNow = Math.floor(
    ((await ctx.serverNow(ctx.api)) % 3_600_000) / 60_000
  )
  if (minuteNow >= 25) {
    await ctx.clearDailyReset(ctx.api, 70)
    const n78 = await ctx.serverNow(ctx.api)
    if (Math.floor((n78 % 3_600_000) / 60_000) >= 25)
      await ctx.shiftTo(
        ctx.api,
        Math.ceil(n78 / 3_600_000) * 3_600_000 + 5 * 60_000
      )
  }
  const day1 = (await ctx.seoulAt(ctx.api, 24 * 60)).date
  const day2 = (await ctx.seoulAt(ctx.api, 2 * 24 * 60)).date
  const day3 = (await ctx.seoulAt(ctx.api, 3 * 24 * 60)).date
  const posts = []
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/api\/reservations$/.test(r.url()))
      posts.push(r.headers()["idempotency-key"])
  })

  // ── W3-78 R1-R4 — 폼은 고를 수 있는 값만 · 처음 값은 다음 30분 칸 ──
  await ctx.openRooms(page, ctx.base)
  const before78 = await ctx.serverNow(ctx.api)
  let dialog = await ctx.bookForm(page, {})
  const after78 = await ctx.serverNow(ctx.api)
  const first = await dialog.evaluate((d) => ({
    startDate: d
      .querySelector('[data-part="field-start-date"]')
      ?.textContent?.replace(/\s+/g, ""),
    start: d
      .querySelector('[data-part="field-start-time"] button')
      ?.textContent?.trim(),
    end: d
      .querySelector('[data-part="field-end-time"] button')
      ?.textContent?.trim(),
  }))
  // 다음 30분 칸(지금이 칸이면 다음 칸) — 서버 시각을 연 앞뒤로 읽어 그 사이 칸이 바뀌어도 둘 중 하나
  const half = (ms) => Math.floor(ms / HALF_MS) * HALF_MS + HALF_MS
  const wantStart = [half(before78), half(after78)]
  ctx.check(
    wantStart.some(
      (s) =>
        first.start?.includes(ctx.seoulHm(s)) &&
        first.end?.includes(ctx.seoulHm(s + HALF_MS))
    ),
    `W3-78 처음 값은 다음 30분 칸부터 30분 — ${JSON.stringify(first)} · 기대 ${wantStart.map(ctx.seoulHm).join("|")}`
  )
  const starts = await ctx.optionsOf(page, trigger(dialog, "field-start-time"))
  const nowHm = ctx.seoulHm(after78)
  const pastOnes = starts.filter((o) => o.disabled).map((o) => o.label)
  ctx.check(
    starts.length === 96 &&
      starts.every((o) => /^\d{2}:(00|15|30|45)$/.test(o.label)) &&
      starts.at(-1)?.label === "23:45",
    `W3-78 시작 시각 선택지(15분 칸 96 · 23:45까지) — ${starts.length} · ${starts
      .filter((o) => !/:(00|15|30|45)$/.test(o.label))
      .map((o) => o.label)}`
  )
  // 오늘이면 지난 칸은 고를 수 없음 — 막힌 칸은 모두 지금보다 앞 · 지금 뒤 칸은 열림(시작은 지금 칸부터 막힘)
  const sameDay = ctx.seoulDay(half(after78)) === ctx.seoulDay(after78)
  ctx.check(
    !sameDay ||
      (pastOnes.length > 0 &&
        pastOnes.every((l) => l <= nowHm) &&
        starts.filter((o) => !o.disabled).every((o) => o.label > nowHm)),
    `W3-78 지난 시각 막음 — 지금 ${nowHm} · 막힌 칸 ${pastOnes.length}(${pastOnes.at(0)}-${pastOnes.at(-1)})`
  )
  await ctx.closeDialogs(page)

  // 7일 밖 날짜 · 4시간 넘는 길이는 필드 오류 · 보내지 않음
  await ctx.openRooms(page, ctx.base, { date: day1 })
  const day8 = (await ctx.seoulAt(ctx.api, 7 * 24 * 60)).date
  const before8 = posts.length
  await book(ctx, page, {
    room: "회의실 C",
    title: "규칙 7일",
    startDate: day8,
    startTime: "10:00",
    endDate: day8,
    endTime: "11:00",
  })
  // 날짜 칸은 달력 · 입력 모두 오늘부터 7일 안(minValue · maxValue) — 밖이면 패키지 DateField가 범위 글로 알림(앱 글 「오늘부터 7일 안만…」보다 앞섬)
  await ctx
    .waitFor(
      "W3-78 7일 밖 날짜 필드 오류",
      async () =>
        (await dialogOf(page)
          .locator('[data-part="field-start-date"][data-invalid]')
          .count()) === 1 &&
        /사이의 날짜를 입력해 주십시오|오늘부터 7일 안만 예약할 수 있습니다/.test(
          await dialogText(page)
        )
    )
    .catch(async (e) => {
      throw new Error(
        `${e.message} — 대화상자 글: ${(await dialogText(page)).slice(0, 300)}`
      )
    })
  ctx.check(posts.length === before8, "W3-78 7일 밖인데 요청을 보냄")
  await ctx.closeDialogs(page)
  await book(ctx, page, {
    room: "회의실 C",
    title: "규칙 4시간",
    startDate: day1,
    startTime: "15:00",
    endDate: day1,
    endTime: "19:15",
  })
  await ctx.waitFor("W3-78 4시간 넘음 — 끝 시각 칸 오류", async () =>
    (await dialogText(page)).includes("한 번에 4시간까지 예약합니다")
  )
  const longInvalid = await dialogOf(page)
    .locator('[data-part="field-end-time"][data-invalid]')
    .count()
  ctx.check(
    posts.length === before8 && longInvalid === 1,
    `W3-78 4시간 넘음 — 보냄 ${posts.length - before8} · 끝 시각 칸 오류 ${longInvalid}`
  )
  await ctx.closeDialogs(page)

  // ── W3-4 10:00-11:00 뒤 11:00-12:00 됨 · 10:45-12:00은 충돌 거절 ──
  const base = { room: "회의실 C", startDate: day1, endDate: day1 }
  await book(ctx, page, {
    ...base,
    title: "규칙 1",
    startTime: "10:00",
    endTime: "11:00",
  })
  await booked(
    ctx,
    page,
    "W3-4 10:00-11:00",
    "10:00-11:00 회의실 C를 예약했습니다"
  )
  await book(ctx, page, {
    ...base,
    title: "규칙 2",
    startTime: "11:00",
    endTime: "12:00",
  })
  await booked(
    ctx,
    page,
    "W3-4 11:00-12:00(앞 끝 = 뒤 시작)",
    "11:00-12:00 회의실 C를 예약했습니다"
  )
  await book(ctx, page, {
    ...base,
    title: "규칙 3",
    startTime: "10:45",
    endTime: "12:00",
  })
  await ctx.waitFor("W3-4 10:45-12:00 충돌 거절", async () =>
    (await dialogText(page)).includes(
      "같은 시간에 이미 예약이 있습니다. 방금 다른 화면에서 예약했을 수 있습니다"
    )
  )
  ctx.check(
    !(await list(ctx)).some((r) => r.title === "규칙 3"),
    "W3-4 충돌인데 예약이 생김"
  )
  await ctx.closeDialogs(page)

  // 끝이 시작보다 이르면 필드 오류 · 서버로 보내지 않음
  const before = posts.length
  await book(ctx, page, {
    ...base,
    title: "규칙 4",
    startTime: "14:00",
    endTime: "13:00",
  })
  await ctx.waitFor("W3-4 거꾸로 된 시각 필드 오류", async () =>
    (await dialogText(page)).includes("끝나는 시각이 시작보다 늦어야 합니다")
  )
  ctx.check(
    posts.length === before,
    `W3-4 필드 오류인데 요청을 보냄 — ${posts.length - before}`
  )
  const invalid = await dialogOf(page)
    .locator('[data-part="field-end-time"][data-invalid]')
    .count()
  ctx.check(
    invalid === 1,
    `W3-4 끝 시각 칸이 오류로 표시되지 않음 — ${invalid}`
  )
  await ctx.closeDialogs(page)

  // 자정을 넘는 예약 — 한 예약(같은 ID)으로 두 날 격자 모두에(W3-4 · W3-52 넘침)
  await book(ctx, page, {
    ...base,
    title: "자정 넘김",
    startTime: "23:00",
    endDate: day2,
    endTime: "01:00",
  })
  await booked(
    ctx,
    page,
    "W3-4 자정 넘김",
    "23:00-다음 날 01:00 회의실 C를 예약했습니다"
  )
  const night = (await list(ctx)).find((r) => r.title === "자정 넘김")
  ctx.check(
    night?.startAt === `${day1}T23:00:00+09:00` &&
      night.endAt === `${day2}T01:00:00+09:00`,
    `W3-4 자정 넘김 서버 값 — ${night?.startAt} · ${night?.endAt}`
  )
  for (const date of [day1, day2]) {
    await ctx.openRooms(page, ctx.base, { date })
    await ctx.waitFor(`W3-4 ${date} 격자에 자정 넘김 한 막대`, async () => {
      const own = (await rowBars(ctx, page, "room-c")).filter(
        (b) => b.id === night.id
      )
      return own.length === 1 && own[0].text.includes("23:00-다음 날 01:00")
    })
  }

  // ── W3-52 넘침 — 제목 40자 받음 · 41자는 화면이 막음 · 한 시간 안 30분 둘 · 같은 방 잇단 예약 여섯 ──
  await ctx.openRooms(page, ctx.base, { date: day3 })
  const forty = "가".repeat(39) + "끝"
  await book(ctx, page, {
    room: "회의실 D",
    title: forty,
    startDate: day3,
    startTime: "08:00",
    endDate: day3,
    endTime: "08:30",
  })
  await booked(
    ctx,
    page,
    "W3-52 40자 제목",
    "08:00-08:30 회의실 D를 예약했습니다"
  )
  ctx.check(
    (await list(ctx)).some((r) => r.title === forty),
    "W3-52 40자 제목이 그대로 저장되지 않음"
  )
  const before41 = posts.length
  const dialog41 = await ctx.bookForm(page, {
    room: "회의실 D",
    startDate: day3,
    startTime: "08:30",
    endDate: day3,
    endTime: "09:00",
  })
  // 글자 수 넘침은 패키지 Field가 넘친 순간 한 번 읽어 주고(4초 뒤 치움 — 친 바로 뒤에 봄 · ctx.fillAndHear)
  // · 앱 검사가 보내기를 막음(남는 표시 — 글자 수 「41 / 40」 넘침 · 제목 칸 오류)
  await ctx.fillAndHear(
    dialog41.getByRole("textbox", { name: "제목" }),
    `${forty}더`,
    "40자를 넘었습니다"
  )
  await dialog41.getByRole("button", { name: "예약", exact: true }).click()
  await ctx.waitFor("W3-52 41자 막음", async () => {
    const title = dialogOf(page).locator(
      '[data-part="field-title"][data-invalid]'
    )
    return (
      (await title.count()) === 1 &&
      (
        await title
          .locator('[data-slot="character-count"][data-over]')
          .allTextContents()
      ).some((t) => t.includes("41 / 40"))
    )
  })
  ctx.check(posts.length === before41, "W3-52 41자인데 요청을 보냄")
  await ctx.closeDialogs(page)
  await book(ctx, page, {
    room: "회의실 D",
    title: "30분 둘째",
    startDate: day3,
    startTime: "08:30",
    endDate: day3,
    endTime: "09:00",
  })
  await booked(
    ctx,
    page,
    "W3-52 한 시간 안 둘째 30분",
    "08:30-09:00 회의실 D를 예약했습니다"
  )
  const token = await ctx.tokenOf(ctx.api, "user")
  for (let i = 0; i < 6; i++) {
    const h = String(9 + i).padStart(2, "0")
    await ctx.api.reserve(token, {
      roomId: "room-d",
      title: `잇단 예약 ${i + 1} — ${forty.slice(0, 20)}`,
      startAt: `${day3}T${h}:00:00+09:00`,
      endAt: `${day3}T${String(10 + i).padStart(2, "0")}:00:00+09:00`,
    })
  }
  // 그 줄 막대 8개(40자 · 30분 둘째 · 잇단 여섯) — 08:00-08:30 · 08:30-09:00이 따로
  await ctx.waitFor("W3-52 잇단 예약 여섯 + 30분 둘 — 막대 8", async () => {
    const row = await rowBars(ctx, page, "room-d")
    return (
      new Set(row.map((b) => b.id)).size === 8 &&
      row.some((b) => b.text.startsWith("08:00-08:30")) &&
      row.some((b) => b.text.startsWith("08:30-09:00"))
    )
  })
  // 40자 제목 — 막대는 말줄임(글이 칸보다 김) · 이름표(aria-label) · 상세 대화상자에 전체
  const fortyBar = (await rowBars(ctx, page, "room-d")).find((b) =>
    b.text.includes(forty.slice(0, 10))
  )
  ctx.check(
    fortyBar?.label.includes(forty),
    `W3-52 40자 막대 이름표에 전체 제목 — ${fortyBar?.label}`
  )
  const fortyDetail = await ctx.dayItem(page, fortyBar.id, "room-d")
  ctx.check(
    fortyDetail?.text.includes(forty),
    "W3-52 상세 대화상자에 40자 제목 전체가 없음"
  )
  await ctx.layout3(page, "W3-52 넘침(40자 · 30분 둘 · 잇단 여섯)")

  // ── W3-8 끊김 → 다시 시도 — 서버는 처리하고 응답만 끊음 → 같은 키로 다시 → 예약 하나 · 두 번째 응답 = 첫 응답 ──
  let firstRes
  let cut = 0
  await page.route(/\/api\/reservations$/, async (route) => {
    if (route.request().method() !== "POST" || cut > 0) return route.fallback()
    cut++
    const res = await route.fetch()
    firstRes = await res.json()
    await route.abort("connectionreset")
  })
  const keyAt = posts.length
  await book(ctx, page, {
    room: "회의실 D",
    title: "끊김 다시 시도",
    startDate: day3,
    startTime: "18:00",
    endDate: day3,
    endTime: "19:00",
  })
  await ctx.waitFor("W3-8 결과를 모름 + 다시 시도", async () =>
    (await dialogText(page)).includes(
      "서버에 연결할 수 없어 결과를 알 수 없습니다"
    )
  )
  const again = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" && /\/api\/reservations$/.test(r.url())
  )
  await dialogOf(page).locator('[data-part="dialog-retry"]').click()
  const second = await (await again).json()
  await booked(
    ctx,
    page,
    "W3-8 다시 시도 성공",
    "18:00-19:00 회의실 D를 예약했습니다"
  )
  const keys = posts.slice(keyAt)
  ctx.check(
    keys.length === 2 && keys[0] !== undefined && keys[0] === keys[1],
    `W3-8 같은 Idempotency-Key — ${JSON.stringify(keys)}`
  )
  ctx.check(
    JSON.stringify(second) === JSON.stringify(firstRes),
    "W3-8 두 번째 응답이 첫 응답과 다름"
  )
  const same = (await list(ctx)).filter((r) => r.title === "끊김 다시 시도")
  ctx.check(same.length === 1, `W3-8 예약 수 ${same.length}`)
  await page.unroute(/\/api\/reservations$/)
  ctx.note(`W3-8 첫 응답 예약 ${firstRes.reservation.id} · 키 ${keys[0]}`)

  // ── W3-78 연장 고르기 — 3시간 30분 예약은 30분만(연장 뒤 4시간을 넘지 않음) ──
  const long = (
    await ctx.api.reserve(token, {
      roomId: "room-b",
      title: "긴 회의",
      startAt: `${day2}T13:00:00+09:00`,
      endAt: `${day2}T16:30:00+09:00`,
    })
  ).reservation
  await ctx.openRooms(page, ctx.base, { date: day2 })
  await ctx.openDetail(page, long.id, "room-b")
  await ctx.detailAction(page, long.id, "extend")
  const extendDialog = page.locator(
    `[data-part="rsv-detail"][data-id="${long.id}"][data-mode="extend"]`
  )
  await extendDialog.waitFor()
  const minutes = await ctx.optionsOf(
    page,
    trigger(extendDialog, "field-minutes")
  )
  ctx.check(
    minutes.map((o) => o.label).join(",") === "30분",
    `W3-78 연장 고르기 — ${minutes.map((o) => o.label).join(",")}`
  )
  await ctx.closeDialogs(page)

  // ── W3-79 서버 거절이 칸 오류로(크롬) — 폼 검사를 건너뛴 요청(page.route로 본문 시각을 바꿈)의 400 R1-R4 → 그 칸 오류 · 예약 없음 ──
  if (ctx.engine === "chromium") {
    const nowMs = await ctx.serverNow(ctx.api)
    const day = (ms) => ctx.seoulDay(ms)
    const iso = (date, hm) => `${date}T${hm}:00+09:00`
    const cases = [
      {
        code: "BAD_STEP",
        startAt: iso(day1, "09:07"),
        endAt: iso(day1, "09:37"),
        part: "field-start-time",
        text: "15분 단위로 넣어 주십시오",
      },
      {
        code: "BAD_PAST",
        startAt: iso(day(nowMs - 24 * 60 * 60_000), "09:00"),
        endAt: iso(day(nowMs - 24 * 60 * 60_000), "09:30"),
        part: "field-start-time",
        text: "지난 시각은 예약할 수 없습니다",
      },
      {
        code: "BAD_RANGE",
        startAt: iso(day(nowMs + 9 * 24 * 60 * 60_000), "09:00"),
        endAt: iso(day(nowMs + 9 * 24 * 60 * 60_000), "09:30"),
        part: "field-start-date",
        text: "오늘부터 7일 안만 예약할 수 있습니다",
      },
      {
        code: "BAD_LENGTH",
        startAt: iso(day1, "09:00"),
        endAt: iso(day1, "13:30"),
        part: "field-end-time",
        text: "한 번에 4시간까지 예약합니다",
      },
    ]
    for (const c of cases) {
      const title = `서버 거절 ${c.code}`
      const answers = []
      const handler = async (route) => {
        if (route.request().method() !== "POST") return route.fallback()
        const body = JSON.parse(route.request().postData() ?? "{}")
        const r = await route.fetch({
          postData: JSON.stringify({
            ...body,
            startAt: c.startAt,
            endAt: c.endAt,
          }),
        })
        answers.push({
          status: r.status(),
          body: await r.json().catch(() => null),
        })
        await route.fulfill({ response: r })
      }
      await page.route(/\/api\/reservations$/, handler)
      await book(ctx, page, {
        room: "회의실 D",
        title,
        startDate: day1,
        startTime: "09:00",
        endDate: day1,
        endTime: "09:30",
      })
      await ctx.waitFor(`W3-79 ${c.code} 칸 오류`, async () =>
        (await dialogText(page)).includes(c.text)
      )
      await page.unroute(/\/api\/reservations$/, handler)
      const invalid = await dialogOf(page)
        .locator(`[data-part="${c.part}"][data-invalid]`)
        .count()
      const made = (await list(ctx)).some((r) => r.title === title)
      ctx.check(
        answers.length === 1 &&
          answers[0].status === 400 &&
          answers[0].body?.code === c.code &&
          invalid === 1 &&
          !made,
        `W3-79 ${c.code} — 응답 ${JSON.stringify(answers)} · ${c.part} 오류 ${invalid} · 예약 생김 ${made}`
      )
      await ctx.closeDialogs(page)
    }
    ctx.note(
      "W3-79 BAD_STEP · BAD_PAST · BAD_RANGE · BAD_LENGTH → 그 칸 오류 · 예약 없음"
    )
  }

  // ── W3-5 브라우저 시간대가 다름(America/Los_Angeles) — 입력 · 표시 · 서버 값이 Asia/Seoul 기준 ──
  const la = (await ctx.open({ timezoneId: "America/Los_Angeles" })).page
  await ctx.signIn(la, ctx.base, "user")
  // 12월 로스앤젤레스 = UTC−8(분 480) · 서울 = UTC+9(−540)
  const offset = await la.evaluate(() => new Date().getTimezoneOffset())
  ctx.check(offset === 480, `W3-5 브라우저 시간대 오프셋 ${offset}`)
  await ctx.openRooms(la, ctx.base, { date: day2 })
  const laSent = ctx.sentReservations(la)
  const meta = await la.evaluate(() =>
    document.querySelector('[data-part="rooms"]')?.getAttribute("data-date")
  )
  ctx.check(meta === day2, `W3-5 고른 날짜(주소) ${meta}`)
  await book(ctx, la, {
    room: "회의실 A",
    title: "시간대 시험",
    startDate: day2,
    startTime: "23:30",
    endDate: day3,
    endTime: "00:30",
  })
  await booked(
    ctx,
    la,
    "W3-5 시간대 예약",
    "23:30-다음 날 00:30 회의실 A를 예약했습니다"
  )
  const tz = (await list(ctx)).find((r) => r.title === "시간대 시험")
  ctx.check(
    tz?.startAt === `${day2}T23:30:00+09:00` &&
      tz.endAt === `${day3}T00:30:00+09:00`,
    `W3-5 서버 값 — ${tz?.startAt} · ${tz?.endAt}`
  )
  ctx.check(
    laSent[0]?.startAt === `${day2}T23:30:00+09:00` &&
      laSent[0]?.endAt === `${day3}T00:30:00+09:00`,
    `W3-5 LA 브라우저가 보낸 값 — ${JSON.stringify(laSent[0])}`
  )
  await ctx.waitFor("W3-5 표시가 Asia/Seoul(그날 격자 막대)", async () =>
    (await rowBars(ctx, la, "room-a")).some(
      (b) => b.id === tz.id && b.text.includes("23:30-다음 날 00:30")
    )
  )
  ctx.note(`W3-5 LA 브라우저 · ${tz.startAt}`)
}
