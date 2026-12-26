// 판정 표 09 W3-60 · W3-61 · W3-62 · W3-63 — 시간표 격자(엔진 셋 +3폭)
// 축(0-24시 서울 · 15분 칸 96 · 처음 위치 · 지금 시각 세로선 · 붙는 행 머리 · 다른 시간대 브라우저) ·
// 막대(실제 분대로 · 한 시간 안 30분 둘 · 걸친 예약 하나 · 취소는 빠짐) · 상태 글(색만으로 가르지 않음) ·
// 빈 칸에서 예약(Enter · Shift+→ · Shift+← · 끌기 · 4시간에서 멈춤 · 다른 예약에서 멈춤 · 고를 수 없는 칸)
// 시드 예약: 회의실 A +20-+80분(일반 사용자 · 분이 15분 칸과 어긋남 — B-5) · B −30-+30분(사용 중)
export const name =
  "W3-60 · W3-61 · W3-62 · W3-63 시간표 격자 — 축 · 막대 · 상태 글 · 빈 칸에서 예약"

const MIN = 60_000
const HOUR = 60 * MIN

/** 그날 0시(Asia/Seoul) ms */
const dayStart = (date) => Date.parse(`${date}T00:00:00+09:00`)

/** 서버 상태 → 막대 글(앱 messages.rooms.status와 같은 글 — 판정 표 W3-62) */
const STATUS_TEXT = {
  scheduled: "예약됨",
  awaitingCheckIn: "체크인 전 —",
  inUse: "사용 중",
  ended: "끝남",
}

const cell = (page, room, at) =>
  page.locator(`[data-part="grid-cell"][data-room="${room}"][data-at="${at}"]`)

/** 격자 축 읽기 — 정시 머리 · 줄마다 칸 수(빈 칸 1 + 예약 묶음 colspan) · 스크롤 · 지금 시각 세로선 */
async function axis(page) {
  return page.evaluate(() => {
    const box = document.querySelector('[data-part="rooms-grid-scroll"]')
    const hours = [...document.querySelectorAll('[data-part="grid-hour"]')]
    const rows = [...document.querySelectorAll('[data-part="grid-row"]')].map(
      (r) => ({
        room: r.getAttribute("data-room"),
        slots: [...r.querySelectorAll('[role="gridcell"]')].reduce(
          (n, c) => n + Number(c.getAttribute("aria-colspan") ?? 1),
          0
        ),
      })
    )
    const line = document.querySelector('[data-part="now-line"]')
    const h0 = hours[0]?.getBoundingClientRect()
    return {
      hours: hours.map((h) => h.textContent?.trim()),
      hourW: hours[0]?.offsetWidth ?? 0,
      h0Left: h0?.left ?? 0,
      rows,
      scrollLeft: box?.scrollLeft ?? 0,
      boxLeft: box?.getBoundingClientRect().left ?? 0,
      boxRight: box?.getBoundingClientRect().right ?? 0,
      headRight:
        document
          .querySelector('[data-part="row-head"]')
          ?.getBoundingClientRect().right ?? 0,
      line:
        line === null
          ? null
          : {
              time: line.getAttribute("data-time"),
              text: line.textContent?.trim(),
              left: line.getBoundingClientRect().left,
            },
    }
  })
}

/** 그 방 줄에서 slot을 덮는 칸(빈 칸 · 예약 묶음)의 화면 가로 자리 */
async function slotRect(page, room, slot) {
  return page.evaluate(
    ({ room, slot }) => {
      const row = document.querySelector(
        `[data-part="grid-row"][data-room="${room}"]`
      )
      const c = [...(row?.querySelectorAll("[data-from][data-to]") ?? [])].find(
        (e) =>
          (e.getAttribute("data-part") === "grid-cell" ||
            e.getAttribute("data-part") === "grid-busy") &&
          Number(e.getAttribute("data-from")) <= slot &&
          slot < Number(e.getAttribute("data-to"))
      )
      const r = c?.getBoundingClientRect()
      return r ? { left: r.left, right: r.right } : null
    },
    { room, slot }
  )
}

/** 열린 예약 대화상자의 방 · 시작 · 끝(고르기 단추 글) */
async function formValues(page) {
  const dialog = page.locator('[data-part="book-dialog"]')
  await dialog.waitFor()
  return dialog.evaluate((d) => {
    const t = (part) =>
      d
        .querySelector(`[data-part="${part}"] button`)
        ?.textContent?.replace(/\s+/g, " ")
        .trim() ?? ""
    return {
      room: t("field-room"),
      start: t("field-start-time"),
      end: t("field-end-time"),
    }
  })
}

/** 예약 대화상자를 Esc로 닫고 초점이 연 칸으로 돌아왔는지 */
async function closeForm(ctx, page, where, room, at) {
  await page.keyboard.press("Escape")
  await page.locator('[data-part="book-dialog"]').waitFor({ state: "detached" })
  await ctx.waitFor(`${where} 닫은 뒤 초점이 연 칸으로`, () =>
    page.evaluate(
      ({ room, at }) => {
        const a = document.activeElement
        return (
          a?.getAttribute("data-room") === room &&
          a?.getAttribute("data-at") === at
        )
      },
      { room, at }
    )
  )
}

/** 고른 칸(aria-selected) 범위 「14:00-14:45」 — 없으면 "" */
async function selected(page, room) {
  return page.evaluate((room) => {
    const sel = [
      ...document.querySelectorAll(
        `[data-part="grid-cell"][data-room="${room}"][aria-selected="true"]`
      ),
    ]
    return sel.map((c) => c.getAttribute("data-at")).join(",")
  }, room)
}

/** 마우스로 칸 a에서 b(칸 시각 또는 locator)까지 끌기 — 두 곳이 화면에 보이게 a를 행 머리 바로 오른쪽으로 옮긴 뒤 */
async function drag(ctx, page, room, from, to) {
  const a = cell(page, room, from)
  const b = typeof to === "string" ? cell(page, room, to) : to
  await a.evaluate((el) => {
    const box = el.closest('[data-part="rooms-grid-scroll"]')
    const head = box.querySelector('[data-part="row-head"]')
    box.scrollLeft = el.offsetLeft - head.offsetWidth - 8
  })
  const ra = await a.boundingBox()
  const rb = await b.boundingBox()
  const view = page.viewportSize()
  ctx.check(
    ra !== null && rb !== null && rb.x + rb.width < view.width,
    `W3-63 끌 곳 ${from}-이 화면에 다 보이지 않음 — ${JSON.stringify({ ra, rb, view })}`
  )
  await page.mouse.move(ra.x + ra.width / 2, ra.y + ra.height / 2)
  await page.mouse.down()
  // 막대 안으로 끌 때는 막대 오른쪽 끝 가까이(다른 예약을 넘어가려 함)
  const bx = typeof to === "string" ? rb.x + rb.width / 2 : rb.x + rb.width - 2
  await page.mouse.move(bx, rb.y + rb.height / 2, { steps: 12 })
  await page.mouse.up()
}

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "user")
  const now0 = await ctx.serverNow(ctx.api)
  const today = ctx.seoulDay(now0)
  const tomorrow = ctx.seoulDay(now0 + 24 * HOUR)
  const yesterday = ctx.seoulDay(now0 - 24 * HOUR)
  const far = ctx.seoulDay(now0 + 8 * 24 * HOUR)
  const token = await ctx.tokenOf(ctx.api, "user")

  // ── W3-60 축 — 오늘 ──
  await ctx.openRooms(page, ctx.base, { date: today })
  let ax = await axis(page)
  const hourNames = Array.from(
    { length: 24 },
    (_, h) => `${String(h).padStart(2, "0")}:00`
  )
  ctx.check(
    ax.hours.join(",") === hourNames.join(","),
    `W3-60 정시 머리 — ${ax.hours.join(",")}`
  )
  ctx.check(
    ax.rows.length === 4 && ax.rows.every((r) => r.slots === 96),
    `W3-60 줄마다 15분 칸 96 — ${JSON.stringify(ax.rows)}`
  )
  // 처음 위치 — 서버 지금 칸이 행 머리 오른쪽 보이는 곳에
  const nowSlot = Math.floor((now0 - dayStart(today)) / (15 * MIN))
  const nowCell = await slotRect(page, "room-a", nowSlot)
  ctx.check(
    nowCell !== null &&
      nowCell.right > ax.headRight &&
      nowCell.left < ax.boxRight,
    `W3-60 오늘 처음 위치에 지금 칸(${nowSlot})이 보이지 않음 — ${JSON.stringify({ nowCell, ax: { ...ax, rows: undefined } })}`
  )
  // 지금 시각 세로선 — 이름표 「지금 hh:mm」(서버 시각 · 서울) · 자리 = 0시 머리 + 분/60 × 시간 폭
  const lineAt = async (where) => {
    const serverMs = await ctx.serverNow(ctx.api)
    return ctx.waitFor(
      where,
      async () => {
        const a = await axis(page)
        const want = ctx.seoulHm(await ctx.serverNow(ctx.api))
        if (a.line === null || a.line.time !== want) return false
        const mins = (serverMs - dayStart(today)) / MIN
        return { a, want, mins }
      },
      { timeout: 70_000 }
    )
  }
  let seen = await lineAt("W3-60 지금 시각 세로선")
  ctx.check(
    seen.a.line.text === `지금 ${seen.want}`,
    `W3-60 지금 시각 이름표 — ${seen.a.line.text}`
  )
  const lineX = (a) =>
    a.h0Left +
    (Number(a.line.time.slice(0, 2)) + Number(a.line.time.slice(3)) / 60) *
      a.hourW
  ctx.check(
    Math.abs(seen.a.line.left - lineX(seen.a)) <= lineSlack(seen.a.hourW),
    `W3-60 지금 시각 세로선 자리 — ${seen.a.line.left} · 기대 ${lineX(seen.a)}`
  )
  // 1분마다 옮김 — 시계를 3분 옮기면 이름표와 자리가 따라감
  const before = seen.a.line.time
  await ctx.api.shift(3 * MIN)
  seen = await lineAt("W3-60 시계를 옮긴 뒤 지금 시각 세로선")
  ctx.check(
    seen.a.line.time !== before &&
      Math.abs(seen.a.line.left - lineX(seen.a)) <= lineSlack(seen.a.hourW),
    `W3-60 세로선이 옮겨지지 않음 — ${before} → ${seen.a.line.time}`
  )
  // 행 머리는 가로 스크롤해도 붙어 있음
  const headBefore = await page
    .locator('[data-part="row-head"][data-room="room-a"]')
    .boundingBox()
  await page
    .locator('[data-part="rooms-grid-scroll"]')
    .evaluate((b) => (b.scrollLeft = b.scrollWidth))
  await ctx.waitFor("W3-60 끝까지 가로 스크롤", () =>
    page
      .locator('[data-part="rooms-grid-scroll"]')
      .evaluate(
        (b) =>
          b.scrollLeft > 0 && b.scrollLeft >= b.scrollWidth - b.clientWidth - 1
      )
  )
  const headAfter = await page
    .locator('[data-part="row-head"][data-room="room-a"]')
    .boundingBox()
  ctx.check(
    headBefore !== null &&
      headAfter !== null &&
      Math.abs(headBefore.x - headAfter.x) <= 1,
    `W3-60 행 머리가 가로 스크롤에 붙어 있지 않음 — ${headBefore?.x} → ${headAfter?.x}`
  )

  // ── W3-60 다른 날 — 처음 위치 08:00 · 세로선 없음 ──
  await page.locator('[data-part="day-next"]').click()
  await ctx.waitFor("W3-60 다음 날 격자", () =>
    page.evaluate(
      (d) =>
        document
          .querySelector('[data-part="rooms-grid"]')
          ?.getAttribute("data-date") === d,
      tomorrow
    )
  )
  ax = await ctx.waitFor("W3-60 다른 날 처음 위치 08:00", async () => {
    const a = await axis(page)
    return Math.abs(a.scrollLeft - a.hourW * 8) <= 2 ? a : false
  })
  ctx.check(
    ax.line === null,
    `W3-60 다른 날에 지금 시각 세로선 — ${JSON.stringify(ax.line)}`
  )

  // ── W3-60 브라우저 시간대가 달라도 축이 같음(America/Los_Angeles) ──
  const la = (await ctx.open({ timezoneId: "America/Los_Angeles" })).page
  await ctx.signIn(la, ctx.base, "user")
  await ctx.openRooms(la, ctx.base, { date: tomorrow })
  const laAx = await ctx.waitFor("W3-60 LA 다른 날 처음 위치", async () => {
    const a = await axis(la)
    return Math.abs(a.scrollLeft - a.hourW * 8) <= 2 ? a : false
  })
  ctx.check(
    laAx.hours.join(",") === hourNames.join(",") &&
      laAx.rows.every((r) => r.slots === 96),
    `W3-60 LA 축 — ${laAx.hours.join(",")} · ${JSON.stringify(laAx.rows)}`
  )
  await ctx.openRooms(la, ctx.base, { date: today })
  const laLine = await ctx.waitFor(
    "W3-60 LA 지금 시각 세로선(서울 시각)",
    async () => {
      const a = await axis(la)
      const want = ctx.seoulHm(await ctx.serverNow(ctx.api))
      return a.line?.time === want ? a.line : false
    },
    { timeout: 70_000 }
  )
  // LA 브라우저에서도 칸 시각 · 세로선 자리가 서울 기준(첫 칸 00:00 · 세로선 = 0시 머리 + 서울 분)
  const laFirst = await la
    .locator('[data-part="grid-cell"][data-room="room-c"]')
    .first()
    .getAttribute("data-at")
  const laNow = await axis(la)
  ctx.check(
    laFirst === "00:00" &&
      laNow.line !== null &&
      Math.abs(laNow.line.left - lineX(laNow)) <= lineSlack(laNow.hourW),
    `W3-60 LA 칸 · 세로선 — 첫 칸 ${laFirst} · 세로선 ${laNow.line?.left} · 기대 ${laNow.line ? lineX(laNow) : "-"}`
  )
  ctx.note(`W3-60 LA 세로선 ${laLine.time}`)

  // ── W3-61 막대 — 시드 A는 실제 분대로(15분 칸과 어긋남) ──
  await ctx.openRooms(page, ctx.base, { date: today })
  const seedA = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  const seedAx = await axis(page)
  const bar = page.locator('[data-part="rsv-bar"][data-id="rsv-seed-1"]')
  await bar.scrollIntoViewIfNeeded()
  const seedBox = await bar.boundingBox()
  const ax2 = await axis(page)
  const minsOf = (iso) => (Date.parse(iso) - dayStart(today)) / MIN
  const wantLeft = ax2.h0Left + (minsOf(seedA.startAt) / 60) * ax2.hourW
  const wantW =
    ((Date.parse(seedA.endAt) - Date.parse(seedA.startAt)) / HOUR) * ax2.hourW
  ctx.check(
    seedBox !== null &&
      Math.abs(seedBox.x - wantLeft) <= 2 &&
      Math.abs(seedBox.width - wantW) <= 3,
    `W3-61 시드 막대가 실제 분대로가 아님 — ${seedA.startAt}-${seedA.endAt} · 막대 ${seedBox?.x}/${seedBox?.width} · 기대 ${wantLeft}/${wantW}`
  )
  ctx.note(
    `W3-61 시드 A ${seedA.startAt.slice(11, 16)} 막대 x ${Math.round(seedBox.x)} · 기대 ${Math.round(wantLeft)} (칸 폭 ${seedAx.hourW / 4}px)`
  )

  // 내일 회의실 A — 한 시간 안 30분 둘 · 걸친 예약 하나 · 취소는 빠짐
  const at = (hm) => `${tomorrow}T${hm}:00+09:00`
  const made = []
  for (const [s, e, title] of [
    ["10:00", "10:30", "앞 반 시간"],
    ["10:30", "11:00", "뒤 반 시간"],
    ["11:15", "11:45", "취소할 회의"],
  ])
    made.push(
      (
        await ctx.api.reserve(token, {
          roomId: "room-a",
          title,
          startAt: at(s),
          endAt: at(e),
        })
      ).reservation
    )
  await ctx.openRooms(page, ctx.base, { date: tomorrow })
  const rowBarsA = async () =>
    (await ctx.bars(page)).filter((b) => b.room === "room-a")
  const tm = await ctx.waitFor("W3-61 내일 회의실 A 막대 셋", async () => {
    const b = await rowBarsA()
    return made.every((m) => b.some((x) => x.id === m.id)) ? b : false
  })
  ctx.check(
    made.every((m) => tm.filter((x) => x.id === m.id).length === 1),
    `W3-61 예약마다 막대 하나(한 시간 안 30분 둘은 막대 둘 · 두 칸에 걸쳐도 하나) — ${JSON.stringify(tm.map((b) => b.id))}`
  )
  const titles = await page
    .locator('[data-part="grid-row"][data-room="room-a"] .vso-w3-bar-title')
    .allTextContents()
  ctx.check(
    titles.filter((x) => x === "앞 반 시간").length === 1 &&
      titles.filter((x) => x === "뒤 반 시간").length === 1,
    `W3-61 제목 반복 — ${titles.join(",")}`
  )
  await ctx.api.cancel(token, made[2].id)
  await ctx.waitFor("W3-61 취소한 예약이 격자에서 빠짐", async () =>
    (await rowBarsA()).every((b) => b.id !== made[2].id)
  )
  const freed = await cell(page, "room-a", "11:15").getAttribute("data-state")
  ctx.check(freed === "free", `W3-61 취소한 시간이 빈 칸이 아님 — ${freed}`)

  // ── W3-62 상태 글 — 막대 글과 이름표에 서버 status 글(색만으로 가르지 않음) ──
  await ctx.openRooms(page, ctx.base, { date: today })
  const list = (await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin")))
    .reservations
  const shown = await ctx.waitFor("W3-62 오늘 막대", async () => {
    const b = await ctx.bars(page)
    return b.length >= 2 ? b : false
  })
  for (const b of shown) {
    const server = list.find((r) => r.id === b.id)
    const want = STATUS_TEXT[server?.status]
    ctx.check(
      server !== undefined &&
        b.status === server.status &&
        want !== undefined &&
        b.text.includes(want) &&
        b.label.includes(want) &&
        b.tone !== null,
      `W3-62 막대 상태 글 — ${JSON.stringify({ b, server: server?.status })}`
    )
  }
  ctx.check(
    new Set(shown.map((b) => b.status)).size >= 2,
    `W3-62 서로 다른 상태 둘 이상 — ${shown.map((b) => b.status).join(",")}`
  )
  const freeLabel = await page
    .locator('[data-part="grid-cell"][data-state="free"]')
    .first()
    .getAttribute("aria-label")
  ctx.check(freeLabel?.endsWith("빈 시간"), `W3-62 빈 칸 이름표 — ${freeLabel}`)
  await ctx.wide(ctx, page, "W3-60 · W3-62 격자")

  // ── W3-63 빈 칸에서 예약 — 키보드(Enter · Shift+→ · Shift+←) ──
  await ctx.openRooms(page, ctx.base, { date: tomorrow })
  const c14 = cell(page, "room-c", "14:00")
  await c14.scrollIntoViewIfNeeded()
  await c14.focus()
  await page.keyboard.press("Enter")
  let v = await formValues(page)
  ctx.check(
    v.room.includes("회의실 C") &&
      v.start.includes("14:00") &&
      v.end.includes("14:30"),
    `W3-63 Enter로 연 처음 값 — ${JSON.stringify(v)}`
  )
  await closeForm(ctx, page, "W3-63 Enter", "room-c", "14:00")
  // 키마다 고른 칸이 바뀐 것을 본 뒤 다음 키(ctx.pressToMove — 페이지에 닿지 않은 키는 다시 누름 · 검증기록 09 §7-10)
  const shiftStep = async (key, what) => {
    const from = await selected(page, "room-c")
    const r = await ctx.pressToMove(
      page,
      key,
      `${what}(${from || "고름 없음"})`,
      async () => {
        const s = await selected(page, "room-c")
        return s !== from ? { s } : false
      }
    )
    return r.s
  }
  let sel = ""
  for (let i = 1; i <= 3; i++)
    sel = await shiftStep("Shift+ArrowRight", `W3-63 Shift+→ ${i}번째`)
  ctx.check(sel === "14:00,14:15,14:30,14:45", `W3-63 Shift+→ 고른 칸 — ${sel}`)
  sel = await shiftStep("Shift+ArrowLeft", "W3-63 Shift+← 한 번")
  ctx.check(sel === "14:00,14:15,14:30", `W3-63 Shift+← 줄인 칸 — ${sel}`)
  await page.keyboard.press("Enter")
  v = await formValues(page)
  ctx.check(
    v.start.includes("14:00") && v.end.includes("14:45"),
    `W3-63 Shift+화살표로 고른 처음 값 — ${JSON.stringify(v)}`
  )
  // Shift+←로 옮긴 14:30 칸에서 Enter로 열었다 — 초점이 그 칸에 돌아온 뒤 Esc(다이얼로그가 빠진 뒤 rAF · setTimeout 0에 돌아옴 — 그 틈의 Esc는 본문으로 가 CI에서 빨강)
  await closeForm(ctx, page, "W3-63 Shift+화살표", "room-c", "14:30")
  // 고름은 Esc로 풂
  await page.keyboard.press("Escape")
  await ctx.waitFor(
    "W3-63 Esc로 고름 풂",
    async () => (await selected(page, "room-c")) === ""
  )

  // ── W3-63 끌기 — 넓은 창(4시간 넘게 보이게) ──
  const big = (await ctx.open({ viewport: { width: 2560, height: 900 } })).page
  await ctx.signIn(big, ctx.base, "user")
  await ctx.openRooms(big, ctx.base, { date: tomorrow })
  await drag(ctx, big, "room-c", "15:00", "15:45")
  v = await formValues(big)
  ctx.check(
    v.room.includes("회의실 C") &&
      v.start.includes("15:00") &&
      v.end.includes("16:00"),
    `W3-63 끈 칸 → 끝 = 끈 마지막 칸 끝 — ${JSON.stringify(v)}`
  )
  await closeForm(ctx, big, "W3-63 끌기", "room-c", "15:00")
  // 4시간을 넘게 끌면 4시간에서 멈춤(16:00에서 21:00 칸까지 → 16:00-20:00)
  await drag(ctx, big, "room-c", "16:00", "21:00")
  v = await formValues(big)
  ctx.check(
    v.start.includes("16:00") && v.end.includes("20:00"),
    `W3-63 4시간에서 멈춤 — ${JSON.stringify(v)}`
  )
  await closeForm(ctx, big, "W3-63 4시간", "room-c", "16:00")
  // 다른 예약에서 멈춤(회의실 A 09:00에서 10:00 「앞 반 시간」 막대 안까지 → 09:00-10:00)
  await drag(
    ctx,
    big,
    "room-a",
    "09:00",
    big.locator(`[data-part="rsv-bar"][data-id="${made[0].id}"]`)
  )
  v = await formValues(big)
  ctx.check(
    v.start.includes("09:00") && v.end.includes("10:00"),
    `W3-63 다른 예약에서 멈춤 — ${JSON.stringify(v)}`
  )
  await closeForm(ctx, big, "W3-63 다른 예약", "room-a", "09:00")

  // ── W3-63 고를 수 없는 칸 — 지난 날 · 7일 밖: 눌러도 · Enter에도 열리지 않고 이름표에 까닭 ──
  for (const [date, why] of [
    [yesterday, "지난 시각입니다"],
    [far, "오늘부터 7일 안만 예약할 수 있습니다"],
  ]) {
    await ctx.openRooms(page, ctx.base, { date })
    const c = cell(page, "room-b", "10:00")
    await c.scrollIntoViewIfNeeded()
    const label = await c.getAttribute("aria-label")
    const disabled = await c.getAttribute("aria-disabled")
    ctx.check(
      label?.includes(why) && disabled === "true",
      `W3-63 고를 수 없는 칸 ${date} — ${label} · ${disabled}`
    )
    // aria-disabled 칸은 Playwright가 눌러 주지 않음 — 사람처럼 그 자리를 누름(force)
    await c.click({ force: true })
    await c.focus()
    await page.keyboard.press("Enter")
    await page.keyboard.press("Shift+ArrowRight") // 옮김 기다림 아님: 막힌 칸이라 고름이 생기지 않아야 함
    // 열리는 데 한 프레임 — 두 프레임 뒤에도 없어야 함
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r))
        )
    )
    ctx.check(
      (await page.locator('[data-part="book-dialog"]').count()) === 0 &&
        (await selected(page, "room-b")) === "",
      `W3-63 고를 수 없는 칸에서 대화상자 · 고름 — ${date}`
    )
  }
  ctx.note(`W3-60-W3-63 칸 폭 ${ax.hourW / 4}px · 오늘 ${today}`)
}

/** 세로선 자리 허용 오차 — 칸 폭의 절반(분 단위 반올림 · 1px 경계) */
function lineSlack(hourW) {
  return Math.max(2, hourW / 8)
}
