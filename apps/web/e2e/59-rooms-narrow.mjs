// 판정 표 09 W3-69 — 좁은 폭(본문 768 아래) 방 카드 + 가용 시간 막대(엔진 셋 · 360 · 320)
// 카드 넷(이름 · 재실 + 마지막 정상 보고 · 자동 제어 상태 · 예약 줄 지금 · 다음(상태 글) · 가용 시간 막대(상태 색 조각 — 조각 안 글 없음 · 읽는 이름 ·
//   툴팁에 상태 글 · D-037) · 지금 표시) · 「이 방 예약」) ·
// 맨 위 내 예약 · 아래 고정 「예약하기」(폭 꽉 참 · 목록 끝이 단추에 가리지 않음) · 가로 넘침 없음
// 시드 예약: 회의실 A +20-+80분(일반 사용자) · B −30-+30분(운영자 · 사용 중) · C +120-+180분 · D +240-+300분
export const name =
  "W3-69 좁은 폭 — 방 카드 · 가용 시간 막대 · 아래 고정 예약하기"

const STATUS_TEXT = {
  scheduled: "예약됨",
  awaitingCheckIn: "체크인 전 —",
  inUse: "사용 중",
  ended: "끝남",
}

/** 카드 넷 읽기 */
async function cards(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-part="room-card"]')]
      .filter((c) => c.getClientRects().length > 0)
      .map((c) => {
        const q = (part) => c.querySelector(`[data-part="${part}"]`)
        const text = (part) =>
          q(part)?.textContent?.replace(/\s+/g, " ").trim() ?? null
        return {
          room: c.getAttribute("data-room"),
          name: text("room-open"),
          occupancy: text("room-occupancy"),
          auto: text("room-auto"),
          next: text("room-next"),
          current: text("room-current"),
          nextId: q("room-next")?.getAttribute("data-id") ?? null,
          currentId: q("room-current")?.getAttribute("data-id") ?? null,
          avail: q("room-avail") !== null,
          now:
            c.querySelector(
              '[data-part="room-avail"] [data-part="now-line"]'
            ) !== null,
          book: text("book-room"),
          pieces: [...c.querySelectorAll('[data-part="rsv-bar"]')].map((b) => ({
            id: b.getAttribute("data-id"),
            status: b.getAttribute("data-status"),
            text: b.textContent?.trim() ?? "",
            label: b.getAttribute("aria-label") ?? "",
            title: b.getAttribute("title") ?? "",
            width: b.getBoundingClientRect().width,
          })),
        }
      })
  )
}

/** 아래 고정 예약하기 · 마지막 카드 · 가로 넘침 — 맨 아래로 스크롤한 뒤 */
async function bottom(page) {
  return page.evaluate(async () => {
    const se = document.scrollingElement
    const frame = () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    // 맨 위에서도 단추가 창 아래에 붙어 보임(고정)
    se.scrollTop = 0
    await frame()
    const topBar = document
      .querySelector('[data-part="book-bar"]')
      ?.getBoundingClientRect()
    se.scrollTop = se.scrollHeight
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r))
    )
    const bar = document.querySelector('[data-part="book-bar"]')
    const btn = bar?.querySelector('[data-part="book"]')
    const cards = [...document.querySelectorAll('[data-part="room-card"]')]
    const last = cards.at(-1)?.getBoundingClientRect()
    const barBox = bar?.getBoundingClientRect()
    const btnBox = btn?.getBoundingClientRect()
    const barStyle = bar ? getComputedStyle(bar).position : null
    // 마지막 카드 다음 요소들 — 「이 방 예약」 단추까지 보여야 함
    const lastBook = cards
      .at(-1)
      ?.querySelector('[data-part="book-room"]')
      ?.getBoundingClientRect()
    return {
      overflow: se.scrollWidth - se.clientWidth,
      width: innerWidth,
      barPos: barStyle,
      barTop: barBox?.top ?? null,
      barBottom: barBox?.bottom ?? null,
      btnWidth: btnBox?.width ?? 0,
      barWidth: barBox?.width ?? 0,
      lastBottom: last?.bottom ?? null,
      lastBookBottom: lastBook?.bottom ?? null,
      viewport: innerHeight,
      atTop:
        topBar === undefined
          ? null
          : { top: topBar.top, bottom: topBar.bottom },
      longer: se.scrollHeight > se.clientHeight,
    }
  })
}

export async function run(ctx) {
  const { page } = await ctx.open({ viewport: { width: 360, height: 800 } })
  await ctx.signIn(page, ctx.base, "user")
  const today = (await ctx.seoulAt(ctx.api)).date
  const list = (await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin")))
    .reservations

  for (const width of [360, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await ctx.openRooms(page, ctx.base, { date: today })
    await page.locator('[data-part="room-cards"]').waitFor()
    const cs = await cards(page)
    ctx.check(
      cs.map((c) => c.room).join(",") === "room-a,room-b,room-c,room-d",
      `W3-69 ${width} 카드 넷 — ${cs.map((c) => c.room).join(",")}`
    )
    ctx.check(
      (await page.locator('[data-part="rooms-grid"]').count()) === 0,
      `W3-69 ${width} 격자가 남음`
    )
    for (const c of cs)
      ctx.check(
        c.name?.startsWith("회의실") &&
          c.occupancy !== null &&
          c.occupancy.length > 0 &&
          c.auto !== null &&
          c.next?.startsWith("다음 예약") &&
          c.current?.startsWith("지금 예약") &&
          c.avail &&
          c.now &&
          c.book === "이 방 예약",
        `W3-69 ${width} 카드 칸 — ${JSON.stringify(c)}`
      )
    // 조각 — 상태 색만(조각 안 글 없음 — 좁아 「예…」로 잘림 · D-037) · 서버 status 글은 읽는 이름 · 툴팁에 · 너비가 있음
    const pieces = cs.flatMap((c) => c.pieces)
    ctx.note(
      `W3-69 ${width} 조각 ${cs.map((c) => `${c.room}:${c.pieces.map((p) => p.id).join("+")}`).join(" ")}`
    )
    ctx.check(pieces.length >= 3, `W3-69 ${width} 조각 수 ${pieces.length}`)
    for (const p of pieces) {
      const server = list.find((r) => r.id === p.id)
      const want = STATUS_TEXT[server?.status]
      ctx.check(
        want !== undefined &&
          p.status === server.status &&
          p.label.includes(want) &&
          p.title.includes(want) &&
          p.width > 0,
        `W3-69 ${width} 조각 읽는 이름 · 툴팁 상태 글 — ${JSON.stringify({ p, server: server?.status })}`
      )
      ctx.check(
        p.text === "",
        `W3-69 조각 안 글 — ${width} ${p.id} 「${p.text}」`
      )
    }
    // 같은 상태 글이 카드의 예약 줄(지금 · 다음)에 — 색만으로 가르지 않음
    for (const c of cs)
      for (const [line, id] of [
        [c.current, c.currentId],
        [c.next, c.nextId],
      ]) {
        if (id === null) continue
        const want = STATUS_TEXT[list.find((r) => r.id === id)?.status]
        ctx.check(
          want !== undefined && line?.includes(want),
          `W3-69 ${width} ${c.room} 예약 줄에 상태 글 없음 — ${line} · 기대 ${want}`
        )
      }
    ctx.check(
      cs.some((c) => c.currentId !== null) && cs.some((c) => c.nextId !== null),
      `W3-69 ${width} 지금 · 다음 예약 줄이 비었다 — ${JSON.stringify(cs.map((c) => [c.room, c.currentId, c.nextId]))}`
    )
    // 맨 위 내 예약(탭보다 앞)
    const myFirst = await page.evaluate(() => {
      const my = [...document.querySelectorAll('[data-part="my-panel"]')].find(
        (m) => m.getClientRects().length > 0
      )
      const tabs = document.querySelector('[data-part="rooms-tabs"]')
      return Boolean(
        my &&
        tabs.compareDocumentPosition(my) & Node.DOCUMENT_POSITION_PRECEDING
      )
    })
    ctx.check(myFirst, `W3-69 ${width} 내 예약이 맨 위가 아님`)
    // 아래 고정 예약하기 — 폭 꽉 참 · 목록 끝이 가리지 않음 · 가로 넘침 0
    const b = await bottom(page)
    ctx.check(
      b.barPos === "sticky" &&
        b.longer &&
        b.atTop !== null &&
        b.atTop.bottom <= b.viewport &&
        b.atTop.top >= b.viewport - 120 &&
        b.btnWidth >= b.barWidth - 64 &&
        b.lastBookBottom !== null &&
        b.lastBookBottom <= b.barTop &&
        b.overflow <= 0,
      `W3-69 ${width} 아래 고정 · 마지막 카드 · 넘침 — ${JSON.stringify(b)}`
    )
    // layout3는 끝에 1280으로 되돌림 — axe는 그 폭으로 다시 맞춘 뒤
    await ctx.layout3(page, `W3-69 ${width}`, [width])
    await page.setViewportSize({ width, height: 800 })
    await page.locator('[data-part="room-cards"]').waitFor()
    await ctx.axe(ctx, page, `W3-69 ${width}`)
  }

  // 조각을 누르면 예약 상세(시드 B — 사용 중) — 320에서
  await page.locator('[data-part="room-cards"]').waitFor()
  const piece = page.locator(
    '[data-part="room-card"][data-room="room-b"] [data-part="rsv-bar"][data-id="rsv-seed-2"]'
  )
  const hit = await piece.evaluate(async (el) => {
    el.scrollIntoView({ block: "center" })
    await new Promise((r) =>
      requestAnimationFrame(() => requestAnimationFrame(r))
    )
    const r = el.getBoundingClientRect()
    const top = document.elementFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2
    )
    return {
      rect: [r.left, r.top, r.width, r.height],
      top:
        top === null
          ? null
          : `${top.tagName}.${top.className}[${top.getAttribute("data-part")}]`,
      same: top === el || el.contains(top),
    }
  })
  ctx.check(
    hit.same,
    `W3-69 조각 자리를 다른 요소가 덮음 — ${JSON.stringify(hit)}`
  )
  await piece.click()
  const d = await ctx.readDetail(page, "rsv-seed-2")
  ctx.check(
    d.status === "inUse" && d.text.includes("사용 중"),
    `W3-69 조각 → 예약 상세 — ${JSON.stringify({ status: d.status, text: d.text.slice(0, 120) })}`
  )
  await ctx.closeDialogs(page)
  // 「이 방 예약」 → 예약 대화상자(방 채움)
  await page.locator('[data-part="book-room"][data-room="room-c"]').click()
  const dialog = page.locator('[data-part="book-dialog"]')
  await dialog.waitFor()
  const room = await dialog
    .locator('[data-part="field-room"] button')
    .first()
    .textContent()
  ctx.check(
    room?.includes("회의실 C"),
    `W3-69 「이 방 예약」 방 채움 — ${room}`
  )
  await ctx.layout3(page, "W3-69 320 예약 대화상자", [320])
  await ctx.closeDialogs(page)
  ctx.note(
    `W3-69 360 · 320 카드 넷 · 조각 상태 색(글 없음) · 읽는 이름 · 툴팁 · 예약 줄 상태 글`
  )
}
