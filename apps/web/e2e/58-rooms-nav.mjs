// 판정 표 09 W3-66 · W3-67 · W3-68 · W3-70 — 날짜 줄(‹ 오늘 › · 날짜 단추 달력) · 구역 필터 · 도면 탭 · 내 예약(엔진 셋 +3폭)
// 시드 예약: 회의실 A +20-+80분(일반 사용자) · B −30-+30분(운영자 · 사용 중) · C +120-+180분(일반 사용자) · D +240-+300분(관리자)
// 구역: 동쪽(회의실 A · B) · 서쪽(회의실 C · D)
import { dateText } from "kriedombu-ui"

export const name =
  "W3-66 · W3-67 · W3-68 · W3-70 날짜 줄 · 구역 필터 · 도면 탭 · 내 예약"

const MIN = 60_000
const DAY = 24 * 60 * MIN

/** 지금 화면의 날짜 · 탭 · 구역 · 주소 · 기록 수 · 「오늘」 눌림 · 날짜 단추 글 · 보이는 방 */
async function where(page) {
  return page.evaluate(() => {
    const body = document.querySelector('[data-part="rooms"]')
    const today = document.querySelector('[data-part="day-today"]')
    return {
      date: body?.getAttribute("data-date"),
      view: body?.getAttribute("data-view"),
      zone: body?.getAttribute("data-zone"),
      url: location.search,
      history: history.length,
      todayPressed: today?.getAttribute("aria-pressed"),
      pick:
        document
          .querySelector('[data-part="day-pick"]')
          ?.textContent?.replace(/\s+/g, " ")
          .trim() ?? "",
      rows: [
        ...document.querySelectorAll(
          '[data-part="grid-row"][data-room], [data-part="room-card"][data-room]'
        ),
      ]
        .filter((r) => r.getClientRects().length > 0)
        .map((r) => r.getAttribute("data-room")),
    }
  })
}

/** 내 예약 줄 — [{ id, status, revision, text, actions }] */
async function myRows(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-part="my-rsv"]')]
      .filter((r) => r.getClientRects().length > 0)
      .map((r) => ({
        id: r.getAttribute("data-id"),
        status: r.getAttribute("data-status"),
        revision: Number(r.getAttribute("data-revision")),
        text: r.textContent?.replace(/\s+/g, " ").trim() ?? "",
        actions: [...r.querySelectorAll("button")].map((b) =>
          b.textContent?.trim()
        ),
      }))
  )
}

/** 도면 칠 — { [방]: { view, tone, text, label } } */
async function plan(page) {
  return page.evaluate(() => {
    const out = {}
    for (const f of document.querySelectorAll('[data-part="plan-room-fill"]')) {
      const id = f.getAttribute("data-room")
      const text = document.querySelector(
        `[data-part="room-paint-text"][data-room="${id}"]`
      )
      const name = document.querySelector(
        `[data-part="plan-room-name"][data-room="${id}"]`
      )
      out[id] = {
        view: f.getAttribute("data-view"),
        tone: f.getAttribute("data-tone"),
        text: text?.textContent?.trim() ?? null,
        label: name?.getAttribute("aria-label") ?? null,
      }
    }
    return out
  })
}

const STATUS_TEXT = {
  scheduled: "예약됨",
  inUse: "사용 중",
  awaitingCheckIn: "체크인 전 —",
}

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "user")
  const now0 = await ctx.serverNow(ctx.api)
  const today = ctx.seoulDay(now0)
  const tomorrow = ctx.seoulDay(now0 + DAY)
  const yesterday = ctx.seoulDay(now0 - DAY)
  const token = await ctx.tokenOf(ctx.api, "user")

  // ── W3-66 날짜 줄 — ‹ · 「오늘」 · › · 주소는 바꾸기(기록을 쌓지 않음) ──
  await ctx.openRooms(page, ctx.base, { date: today })
  let w = await where(page)
  let base = w.history
  ctx.check(
    w.todayPressed === "true",
    `W3-66 오늘에서 「오늘」 눌림 — ${w.todayPressed}`
  )
  await page.locator('[data-part="day-next"]').click()
  w = await ctx.waitFor("W3-66 › 다음 날", async () => {
    const x = await where(page)
    return x.date === tomorrow ? x : false
  })
  ctx.check(
    w.url.includes(`date=${tomorrow}`) &&
      w.history === base &&
      w.todayPressed === "false" &&
      w.pick.includes(`${dateText(tomorrow, { style: "monthDay", today })}(`),
    `W3-66 › — ${JSON.stringify(w)}`
  )
  await page.locator('[data-part="day-prev"]').click()
  await page.locator('[data-part="day-prev"]').click()
  w = await ctx.waitFor("W3-66 ‹ 두 번 — 지난 날도 볼 수 있음", async () => {
    const x = await where(page)
    return x.date === yesterday && x.rows.length === 4 ? x : false
  })
  ctx.check(
    w.history === base,
    `W3-66 ‹ 기록이 쌓임 — ${w.history} · 처음 ${base}`
  )
  await page.locator('[data-part="day-today"]').click()
  w = await ctx.waitFor("W3-66 「오늘」", async () => {
    const x = await where(page)
    return x.date === today && x.todayPressed === "true" ? x : false
  })
  // 날짜 단추 → 달력(숫자 입력) — 7일 밖도 볼 수 있음(예약만 막음 — W3-63)
  const far = ctx.seoulDay(now0 + 9 * DAY)
  await page.locator('[data-part="day-pick"]').click()
  await page.locator('[data-part="rooms-date"]').waitFor()
  await ctx.typeSegments(page, "날짜", far.replaceAll("-", ""))
  w = await ctx.waitFor("W3-66 달력으로 7일 밖 날", async () => {
    const x = await where(page)
    return x.date === far ? x : false
  })
  await page.keyboard.press("Escape")
  await page.locator('[data-part="rooms-date"]').waitFor({ state: "detached" })
  ctx.check(
    w.history === base && w.rows.length === 4,
    `W3-66 달력 — 기록 ${w.history}(처음 ${base}) · 줄 ${w.rows.join(",")}`
  )
  await ctx.wide(ctx, page, "W3-66 날짜 줄(7일 밖)")

  // ── W3-67 구역 — 볼 수 있는 구역만 · 거르면 격자 · 내 예약 · 도면 칠이 그 구역만 · 주소 ?zone= ──
  await ctx.openRooms(page, ctx.base, { date: today })
  base = (await where(page)).history
  const zoneTrigger = page.locator('[data-part="rooms-zone"] button').first()
  const zoneOptions = await ctx.optionsOf(page, zoneTrigger)
  ctx.check(
    zoneOptions.map((o) => o.label).join(",") ===
      "모든 구역,동쪽 구역,서쪽 구역",
    `W3-67 구역 선택지 — ${JSON.stringify(zoneOptions)}`
  )
  await ctx.chooseOption(page, zoneTrigger, "서쪽 구역")
  w = await ctx.waitFor("W3-67 서쪽 구역", async () => {
    const x = await where(page)
    return x.zone === "z-west" ? x : false
  })
  ctx.check(
    w.url.includes("zone=z-west") &&
      w.history === base &&
      w.rows.join(",") === "room-c,room-d",
    `W3-67 서쪽 — ${JSON.stringify(w)}`
  )
  let mine = await myRows(page)
  ctx.check(
    mine.length > 0 && mine.every((r) => r.id === "rsv-seed-3"),
    `W3-67 내 예약이 그 구역 방만 — ${JSON.stringify(mine.map((r) => r.id))}`
  )
  // 도면 탭에서도 거름 — 구역 밖 방은 칠하지 않음
  await page.getByRole("tab", { name: "도면", exact: true }).click()
  await page.locator('[data-part="rooms-plan"]').waitFor()
  let p = await plan(page)
  ctx.check(
    p["room-a"]?.view === "none" &&
      p["room-b"]?.view === "none" &&
      p["room-c"]?.view !== "none" &&
      p["room-d"]?.view !== "none",
    `W3-67 도면 칠이 그 구역만 — ${JSON.stringify(p)}`
  )
  // 좁은 폭 방 카드도
  await page.setViewportSize({ width: 360, height: 800 })
  await page.getByRole("tab", { name: "시간표", exact: true }).click()
  w = await ctx.waitFor("W3-67 좁은 폭 카드", async () => {
    const x = await where(page)
    return x.view === "grid" &&
      (await page.locator('[data-part="room-cards"]').count()) > 0
      ? x
      : false
  })
  ctx.check(
    w.rows.join(",") === "room-c,room-d",
    `W3-67 카드 — ${w.rows.join(",")}`
  )
  await page.setViewportSize({ width: 1280, height: 900 })
  // 볼 수 없는 구역이 주소에 오면 「모든 구역」
  await ctx.openRooms(page, ctx.base, { date: today, zone: "z-nope" })
  w = await where(page)
  ctx.check(
    w.zone === "all" && w.rows.length === 4,
    `W3-67 주소의 없는 구역 — ${JSON.stringify(w)}`
  )

  // ── W3-68 도면 탭 — 주소 ?view=plan · 진행 중 예약 상태로 칠 · 이름 옆 상태 글 · 기기 표시 없음 · 방 누름 · 키보드 → 방 상세 ──
  await ctx.openRooms(page, ctx.base, { date: today })
  base = (await where(page)).history
  await page.getByRole("tab", { name: "도면", exact: true }).click()
  await page.locator('[data-part="rooms-plan"]').waitFor()
  w = await where(page)
  ctx.check(
    w.view === "plan" && w.url.includes("view=plan") && w.history === base,
    `W3-68 도면 탭 주소 — ${JSON.stringify(w)}`
  )
  const adminList = (
    await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin"))
  ).reservations
  const nowMs = await ctx.serverNow(ctx.api)
  p = await plan(page)
  for (const room of ["room-a", "room-b", "room-c", "room-d"]) {
    const cur = adminList.find(
      (r) =>
        r.roomId === room &&
        !r.cancelled &&
        r.status !== "released" &&
        Date.parse(r.startAt) <= nowMs &&
        nowMs < Date.parse(r.endAt)
    )
    const want = cur === undefined ? "비어 있음" : STATUS_TEXT[cur.status]
    const got = p[room]
    ctx.check(
      got !== undefined &&
        got.view === (cur === undefined ? "free" : cur.status) &&
        got.tone !== "none" &&
        want !== undefined &&
        got.text?.startsWith(want) &&
        got.label?.includes(want),
      `W3-68 ${room} 칠 · 상태 글 — ${JSON.stringify({ got, cur: cur?.status })}`
    )
  }
  ctx.check(
    p["room-b"]?.view === "inUse" &&
      p["room-a"]?.view === "free" &&
      p["room-b"]?.tone !== p["room-a"]?.tone,
    `W3-68 칠이 상태마다 다름 — ${JSON.stringify(p)}`
  )
  const devices = await page
    .locator(
      '[data-part="rooms-plan"] [data-part="plan-device"], [data-part="rooms-plan"] [data-part="device-marker"]'
    )
    .count()
  ctx.check(devices === 0, `W3-68 도면 탭에 기기 표시 ${devices}`)
  await ctx.wide(ctx, page, "W3-68 도면 탭")
  // 방 누름 → 방 상세(주소 ?room=)
  await page.locator('[data-part="plan-room-name"][data-room="room-c"]').click()
  await page.locator('[data-part="room-detail"][data-room="room-c"]').waitFor()
  ctx.check(
    page.url().includes("room=room-c"),
    `W3-68 방 누름 주소 — ${page.url()}`
  )
  await ctx.closeDialogs(page)
  // 키보드 — 도면의 첫 방 단추에서 Tab으로 마지막 방 단추(문서 차례)에 닿아 Enter
  const order = await page.evaluate(() =>
    [...document.querySelectorAll('[data-part="plan-room-name"]')].map((b) =>
      b.getAttribute("data-room")
    )
  )
  const target = order.at(-1)
  await page
    .locator(`[data-part="plan-room-name"][data-room="${order[0]}"]`)
    .focus()
  const trail = []
  for (let i = 1; i < order.length; i++) {
    await page.keyboard.press("Tab")
    trail.push(
      await page.evaluate(() => {
        const a = document.activeElement
        return `${a?.getAttribute("data-part") ?? a?.tagName}:${a?.getAttribute("data-room") ?? ""}`
      })
    )
  }
  ctx.check(
    trail.join(",") ===
      order
        .slice(1)
        .map((r) => `plan-room-name:${r}`)
        .join(","),
    `W3-68 Tab 차례 — ${trail.join(" → ")} · 도면 ${order.join(",")}`
  )
  await page.keyboard.press("Enter")
  await page
    .locator(`[data-part="room-detail"][data-room="${target}"]`)
    .waitFor()
  ctx.check(
    page.url().includes(`room=${target}`),
    `W3-68 Enter 주소 — ${page.url()}`
  )
  await ctx.closeDialogs(page)

  // ── W3-70 내 예약(오늘) — 1280은 격자 아래 · 좁은 폭은 맨 위 · 내 것만 · 시작 차례 · 단추 조건 · 수정 순번 ──
  await ctx.openRooms(page, ctx.base, { date: today })
  const seedC = await ctx.reservationNow(ctx.api, "rsv-seed-3")
  // 회의실 C 시드를 30분 늦춤(수정 순번 2 — 15분 칸 · 길이 그대로)
  const later = ctx.nextSlot(Date.parse(seedC.startAt) + 30 * MIN)
  await ctx.api.retime(token, "rsv-seed-3", {
    startAt: ctx.seoulIso(later),
    endAt: ctx.seoulIso(
      later + Date.parse(seedC.endAt) - Date.parse(seedC.startAt)
    ),
  })
  const me = (await ctx.reservationNow(ctx.api, "rsv-seed-1")).createdBy.id
  const wantIds = (await ctx.api.reservations(token)).reservations
    .filter(
      (r) =>
        r.createdBy.kind === "user" &&
        r.createdBy.id === me &&
        !r.cancelled &&
        r.status !== "released" &&
        r.status !== "ended" &&
        ctx.seoulDay(Date.parse(r.startAt)) <= today &&
        ctx.seoulDay(Date.parse(r.endAt) - 1) >= today
    )
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))
    .map((r) => r.id)
  mine = await ctx.waitFor("W3-70 내 예약 — 시드 C 수정 순번 2", async () => {
    const m = await myRows(page)
    return m.find((r) => r.id === "rsv-seed-3")?.revision === 2 ? m : false
  })
  ctx.check(
    mine.map((r) => r.id).join(",") === wantIds.join(",") &&
      wantIds.includes("rsv-seed-1"),
    `W3-70 내 예약(시작 차례 · 남의 예약 없음) — ${mine.map((r) => r.id).join(",")} · 기대 ${wantIds.join(",")}`
  )
  const rowA = mine.find((r) => r.id === "rsv-seed-1")
  const rowC = mine.find((r) => r.id === "rsv-seed-3")
  ctx.check(
    rowA.text.includes("회의실 A") &&
      rowA.text.includes(STATUS_TEXT[rowA.status] ?? "?") &&
      !rowA.text.includes("수정 순번") &&
      rowA.actions.join(",") === "시간 변경,연장,취소",
    `W3-70 시드 A 줄 — ${JSON.stringify(rowA)}`
  )
  ctx.check(
    rowC?.text.includes("수정 순번 2") && rowC.text.includes("회의실 C"),
    `W3-70 수정 순번 — ${JSON.stringify(rowC)}`
  )
  const order1280 = await page.evaluate(() => {
    const grid = document.querySelector('[data-part="rooms-tabs"]')
    const my = document.querySelector('[data-part="my-panel"]')
    return Boolean(
      grid.compareDocumentPosition(my) & Node.DOCUMENT_POSITION_FOLLOWING
    )
  })
  ctx.check(order1280, "W3-70 1280에서 내 예약이 격자 아래가 아님")
  await page.setViewportSize({ width: 360, height: 800 })
  await page.locator('[data-part="room-cards"]').waitFor()
  const order360 = await page.evaluate(() => {
    const tabs = document.querySelector('[data-part="rooms-tabs"]')
    const my = [...document.querySelectorAll('[data-part="my-panel"]')].find(
      (m) => m.getClientRects().length > 0
    )
    return Boolean(
      my && tabs.compareDocumentPosition(my) & Node.DOCUMENT_POSITION_PRECEDING
    )
  })
  ctx.check(order360, "W3-70 좁은 폭에서 내 예약이 맨 위가 아님")
  await page.setViewportSize({ width: 1280, height: 900 })
  await ctx.wide(ctx, page, "W3-70 내 예약")
  // 없으면 「오늘 내 예약이 없습니다」 — 오늘 내 예약을 모두 취소
  for (const id of wantIds) await ctx.api.cancel(token, id)
  const empty = await ctx.waitFor("W3-70 빈 글", async () => {
    const e = page.locator('[data-part="my-empty"]')
    return (await e.count()) > 0 ? (await e.textContent())?.trim() : false
  })
  ctx.check(empty === "오늘 내 예약이 없습니다", `W3-70 빈 글 — ${empty}`)
  ctx.note(`W3-66-W3-70 오늘 ${today} · 내 예약 ${wantIds.join(",")}`)
}
