// 판정 표 09 W3-1 · W3-2 · W3-3 · W3-45 · W3-47 · W3-64 · W3-65 · W3-71 — 기본 배치 · 빈 칸에서 예약(토스트 · 격자 갱신 · +09:00 · 다른 탭 실시간) ·
// 예약 상세 대화상자에서 바꾸기 · 연장 · 취소 · 방 상세 · 빈 날(엔진 셋 +3폭)
// 시드 예약: 회의실 A +20-+80분(일반 사용자) · B −30-+30분(운영자) · C +120-+180분(일반 사용자) · D +240-+300분(관리자) — 새 예약은 내일 14:00(시드와 겹치지 않음)
import { dateText } from "kriedombu-ui"

export const name =
  "W3-1 · W3-2 · W3-3 · W3-45 · W3-47 · W3-64 · W3-65 · W3-71 기본 배치 · 만들기 · 상세 · 바꾸기 · 연장 · 취소 · 빈"

const TITLE = "W3 시험 회의"

async function submit(dialog, label) {
  await dialog.getByRole("button", { name: label, exact: true }).click()
}

async function waitToast(ctx, page, where, text) {
  return ctx.waitFor(
    where,
    async () => {
      const t = (await ctx.toasts(page)).find((x) => x.text.includes(text))
      return t ?? false
    },
    { timeout: 10_000 }
  )
}

async function mine(ctx, title) {
  const list = await ctx.api.reservations(await ctx.tokenOf(ctx.api, "user"))
  return list.reservations.find((r) => r.title === title && !r.cancelled)
}

/** 격자에서 그 방 · 그 시각(「14:00」) 빈 칸 */
const cell = (page, room, at) =>
  page.locator(`[data-part="grid-cell"][data-room="${room}"][data-at="${at}"]`)

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "user")
  const today = (await ctx.seoulAt(ctx.api)).date
  const tomorrow = (await ctx.seoulAt(ctx.api, 24 * 60)).date
  /** 화면과 같은 날짜 글 「12월 20일」(kriedombu-ui — 다른 해이면 연도) */
  const dayText = (date) => dateText(date, { style: "monthDay", today })
  const other = (await ctx.open()).page
  await ctx.signIn(other, ctx.base, "user")
  // 다른 탭은 만들 날짜(내일)를 봄 — 그 날 격자에 막대가 실시간으로 나타나는지(W3-2)
  await ctx.openRooms(other, ctx.base, { date: tomorrow })

  // ── W3-1 · W3-71 기본 배치 — 메뉴로 옮겨 옴 ──
  await page
    .getByRole("link", { name: "회의실 예약", exact: true })
    .first()
    .click()
  await ctx.waitScreen(page, "/rooms")
  await ctx.waitRooms(page)
  const order = await page.evaluate(() => {
    const parts = [
      "book",
      "connection",
      "rooms-sleep",
      "rooms-date-row",
      "rooms-tabs",
      "rooms-grid",
      "my-panel",
    ]
    const els = parts.map((p) => document.querySelector(`[data-part="${p}"]`))
    const grid = document.querySelector('[data-part="rooms-grid"]')
    const heads = [...grid.querySelectorAll('[data-part="row-head"]')].map(
      (h) => ({
        room: h.getAttribute("data-room"),
        name: h.querySelector('[data-part="room-open"]')?.textContent?.trim(),
        occupancy: h.querySelector('[data-part="room-occupancy"]') !== null,
        auto: h.querySelector('[data-part="room-auto"]') !== null,
      })
    )
    const hours = [...grid.querySelectorAll('[data-part="grid-hour"]')].map(
      (h) => h.textContent?.trim()
    )
    return {
      missing: parts.filter((_, i) => !els[i]),
      ordered: els.every(
        (el, i) =>
          i === 0 ||
          (el &&
            els[i - 1] &&
            els[i - 1].compareDocumentPosition(el) &
              Node.DOCUMENT_POSITION_FOLLOWING)
      ),
      heads,
      hours,
      cells: grid.querySelectorAll('[data-part="grid-cell"]').length,
      title: document.querySelector("h1")?.textContent?.trim(),
      lead: document.body.textContent?.includes(
        "방 × 시간 격자에서 빈 칸을 눌러 예약합니다"
      ),
      sleep: document
        .querySelector('[data-part="rooms-sleep"]')
        ?.textContent?.includes(
          "서버가 잠들면 예약 자동화가 실행되지 않을 수 있습니다"
        ),
    }
  })
  ctx.check(
    order.missing.length === 0 && order.ordered,
    `W3-1 영역 차례(머리 예약하기 → notice → 날짜 줄 → 탭 → 격자 → 내 예약) — 없음 ${order.missing.join(",")} · 차례 ${order.ordered}`
  )
  ctx.check(
    order.heads.map((h) => h.name).join(",") ===
      "회의실 A,회의실 B,회의실 C,회의실 D" &&
      order.heads.every((h) => h.occupancy && h.auto),
    `W3-1 행 머리 넷(이름 · 재실 · 자동 제어 상태) — ${JSON.stringify(order.heads)}`
  )
  ctx.check(
    order.hours.length === 24 &&
      order.hours[0] === "00:00" &&
      order.hours[23] === "23:00",
    `W3-1 · W3-60 시각 머리 — ${order.hours.join(",")}`
  )
  ctx.check(order.title === "회의실 예약", `W3-1 제목 — ${order.title}`)
  ctx.check(order.lead === true, "W3-71 제목 아래 한 줄 없음")
  ctx.check(order.sleep, "W3-1 「서버가 잠들면…」 안내 없음")
  // 방을 고르지 않았으면 방 상세가 닫혀 있음(W3-45)
  ctx.check(
    (await page.locator('[data-part="room-detail"]').count()) === 0,
    "W3-45 방을 고르지 않았는데 방 상세가 열림"
  )
  await ctx.wide(ctx, page, "W3-1 기본 배치")

  // ── W3-64 예약 상세 — 시드 회의실 A(내 예약) 막대 → 시각 · 제목 · 주최 · 상태 · 수정 순번 · 실행 기록 칸 · 단추 ──
  const seedBar = page.locator(
    '[data-part="rsv-bar"][data-id="rsv-seed-1"]:visible'
  )
  await seedBar.click()
  let detail = page.locator('[data-part="rsv-detail"][data-id="rsv-seed-1"]')
  await detail.waitFor()
  const seed = await ctx.readDetail(page, "rsv-seed-1")
  ctx.check(
    /주간 회의/.test(seed.text) &&
      /주최/.test(seed.text) &&
      /버전 1/.test(seed.text) &&
      /상태/.test(seed.text) &&
      seed.statusText === "예약됨",
    `W3-64 상세 내용 — ${seed.text.slice(0, 300)}`
  )
  ctx.check(
    (await detail.locator('[data-part="automation"]').count()) === 1,
    "W3-64 자동화 실행 기록 칸 없음"
  )
  ctx.check(
    seed.actions.join(",") === "시간 변경,연장,취소",
    `W3-3 · W3-64 내 예약(시작 전)의 단추 — ${seed.actions.join(",")}`
  )
  // 닫은 뒤 초점은 연 막대로 — 폭 셋 검사(360은 격자 대신 카드라 막대가 새로 그려짐)보다 먼저 본다
  await page.keyboard.press("Escape")
  await detail.waitFor({ state: "detached" })
  // 초점 돌려주기는 대화상자가 빠진 다음 틱(kriedombu-ui useOverlay — setTimeout 0)
  const back = await ctx
    .waitFor(
      "W3-64 닫은 뒤 초점이 연 막대로",
      () => seedBar.evaluate((el) => el === document.activeElement),
      { timeout: 3_000 }
    )
    .then(() => "")
    .catch(() =>
      page.evaluate(() => {
        const a = document.activeElement
        return `${a?.tagName}[data-part=${a?.getAttribute("data-part")}][data-id=${a?.getAttribute("data-id")}]`
      })
    )
  ctx.check(
    back === "",
    `W3-64 닫은 뒤 초점이 연 막대로 돌아가지 않음 — ${back}`
  )
  // 돌아온 초점이 그대로 머묾(뒤늦게 다른 곳으로 빠지지 않음 — 0.3초 동안 매 프레임)
  const stays = await seedBar.evaluate(
    (el) =>
      new Promise((done) => {
        const end = performance.now() + 300
        const look = () => {
          if (document.activeElement !== el) return done(false)
          if (performance.now() > end) return done(true)
          requestAnimationFrame(look)
        }
        look()
      })
  )
  ctx.check(stays, "W3-64 막대로 돌아온 초점이 다른 곳으로 빠짐")
  await seedBar.click()
  await detail.waitFor()
  await ctx.wide(ctx, page, "W3-64 예약 상세")
  await ctx.closeDialogs(page)

  // ── W3-65 방 상세 — 행 머리 방 이름 → 주소 ?room= · 재실 센서 · 인원 · 다음 예약 · 그날 예약 ──
  await page
    .locator('[data-part="room-open"][data-room="room-a"]:visible')
    .click()
  await page.waitForURL(/room=room-a/)
  const roomDetail = page.locator(
    '[data-part="room-detail"][data-room="room-a"]'
  )
  await roomDetail.waitFor()
  const rd = await roomDetail.evaluate((d) => ({
    sensor: d.querySelector('[data-part="room-sensor"]') !== null,
    next: d.querySelector('[data-part="room-next"]')?.getAttribute("data-id"),
    items: [...d.querySelectorAll('[data-part="room-rsv"]')].map((r) =>
      r.getAttribute("data-id")
    ),
    text: d.textContent?.replace(/\s+/g, " ") ?? "",
  }))
  ctx.check(
    rd.sensor &&
      rd.next === "rsv-seed-1" &&
      rd.items.includes("rsv-seed-1") &&
      rd.text.includes("인원"),
    `W3-65 방 상세 — ${JSON.stringify({ ...rd, text: rd.text.slice(0, 200) })}`
  )
  await ctx.wide(ctx, page, "W3-65 방 상세")
  // 그날 예약을 누르면 예약 상세가 겹쳐 열림 · 닫으면 방 상세로
  await roomDetail
    .locator('[data-part="room-rsv"][data-id="rsv-seed-1"] button')
    .click()
  await detail.waitFor()
  await page.keyboard.press("Escape")
  await detail.waitFor({ state: "detached" })
  ctx.check(
    (await roomDetail.count()) === 1,
    "W3-65 예약 상세를 닫자 방 상세도 닫힘"
  )
  // 초점이 방 상세의 그 예약 줄로 돌아온 뒤(다음 틱) Esc — 돌아오기 전 Esc는 대화상자 밖에서 눌림
  await ctx.waitFor(
    "W3-65 예약 상세를 닫은 뒤 초점이 방 상세 목록으로",
    () =>
      roomDetail.evaluate((d) =>
        Boolean(
          document.activeElement?.closest('[data-part="room-rsv"]') &&
          d.contains(document.activeElement)
        )
      ),
    { timeout: 3_000 }
  )
  await page.keyboard.press("Escape")
  await roomDetail.waitFor({ state: "detached" })
  ctx.check(
    !new URL(page.url()).searchParams.has("room"),
    `W3-65 방 상세를 닫았는데 주소에 room — ${page.url()}`
  )
  // 주소의 방이 없으면 「이 방을 찾을 수 없습니다」 + 닫기(「방 표로」) → 주소에서 room이 빠짐
  await ctx.openRooms(page, ctx.base, { room: "room-x" })
  const missing = page.locator('[data-part="room-detail"][data-room="room-x"]')
  const missingText = await missing
    .locator('[data-part="room-not-found"]')
    .evaluate((el) => el.textContent?.replace(/\s+/g, " ").trim() ?? "")
  ctx.check(
    missingText.includes("이 방을 찾을 수 없습니다"),
    `W3-65 주소의 방이 없음 — ${missingText}`
  )
  await missing.getByRole("button", { name: "방 표로", exact: true }).click()
  await missing.waitFor({ state: "detached" })
  ctx.check(
    !new URL(page.url()).searchParams.has("room"),
    `W3-65 없는 방 상세를 닫았는데 주소에 room — ${page.url()}`
  )

  // ── W3-45 빈 — 시드가 없는 날(사흘 뒤)을 날짜 단추 달력(숫자 입력)으로 ──
  const later = await ctx.seoulAt(ctx.api, 3 * 24 * 60)
  await page.locator('[data-part="day-pick"]').click()
  const pickPanel = page.locator('[data-part="rooms-date"]')
  await pickPanel.waitFor()
  await ctx.typeSegments(page, "날짜", later.date.replaceAll("-", ""))
  await page.waitForURL(new RegExp(`date=${later.date}`))
  await page.keyboard.press("Escape")
  const empty = page.locator('[data-part="grid-empty"]')
  await empty.waitFor()
  const emptyText = (await empty.textContent())?.trim() ?? ""
  ctx.check(
    emptyText === `${dayText(later.date)}에는 예약이 없습니다`,
    `W3-45 빈 날 글 — ${emptyText} (고른 날 ${later.date})`
  )
  const emptyRoom = (await ctx.dayItems(page, "room-a")).length
  ctx.check(emptyRoom === 0, `W3-45 빈 날 방 상세 예약 ${emptyRoom}`)
  await page
    .locator('[data-part="room-open"][data-room="room-a"]:visible')
    .click()
  const dayEmpty = page.locator('[data-part="day-empty"]')
  await dayEmpty.waitFor()
  const dayEmptyText = (await dayEmpty.textContent())?.trim() ?? ""
  ctx.check(
    dayEmptyText === `${dayText(later.date)} 회의실 A에는 예약이 없습니다`,
    `W3-45 방 상세 빈 글 — ${dayEmptyText}`
  )
  await page.keyboard.press("Escape")
  await dayEmpty.waitFor({ state: "detached" })
  await ctx.wide(ctx, page, "W3-45 빈")

  // ── W3-2 예약 만들기 — 내일 회의실 B 14:00 빈 칸 → 방 · 시작 = 그 칸 · 끝 = 30분 뒤 → 15:00으로 바꿔 예약 ──
  await ctx.openRooms(page, ctx.base, { date: tomorrow })
  const sent = ctx.sentReservations(page)
  await cell(page, "room-b", "14:00").scrollIntoViewIfNeeded()
  await cell(page, "room-b", "14:00").click()
  let dialog = page.locator('[data-part="book-dialog"]')
  await dialog.waitFor()
  const first = await dialog.evaluate((d) => ({
    room: d
      .querySelector('[data-part="field-room"] button')
      ?.textContent?.trim(),
    start: d
      .querySelector('[data-part="field-start-time"] button')
      ?.textContent?.trim(),
    end: d
      .querySelector('[data-part="field-end-time"] button')
      ?.textContent?.trim(),
  }))
  ctx.check(
    first.room?.includes("회의실 B") &&
      first.start?.includes("14:00") &&
      first.end?.includes("14:30"),
    `W3-2 · W3-63 빈 칸에서 연 처음 값 — ${JSON.stringify(first)}`
  )
  await dialog.getByRole("textbox", { name: "제목" }).fill(TITLE)
  await ctx.fillTimes(dialog, { endTime: "15:00" })
  await submit(dialog, "예약")
  const toast = await waitToast(
    ctx,
    page,
    "W3-2 성공 토스트",
    "14:00-15:00 회의실 B를 예약했습니다"
  )
  // W3-47 성공 + 경고 — 같은 토스트에 「서버가 잠들어 있으면…」
  ctx.check(
    toast.kind === "success" &&
      toast.text.includes(
        "예약했습니다. 서버가 잠들어 있으면 시작 시각에 자동으로 켜지지 않을 수 있습니다"
      ),
    `W3-47 성공 + 경고 — ${JSON.stringify(toast)}`
  )
  await dialog.waitFor({ state: "detached" })
  // W3-47 +3폭 — 뜬 토스트를 곧바로 붙잡는다(초점을 두면 닫히는 시계가 멈춤 — React Aria 토스트). 아래 서버 · 격자 확인은 초점을 옮기지 않는다(holdToast)
  await ctx.holdToast(
    page,
    "W3-47 성공 + 경고",
    "14:00-15:00 회의실 B를 예약했습니다"
  )
  const created = await mine(ctx, TITLE)
  ctx.check(
    created?.startAt === `${tomorrow}T14:00:00+09:00` &&
      created.endAt === `${tomorrow}T15:00:00+09:00`,
    `W3-2 서버에 간 값(+09:00) — ${created?.startAt} · ${created?.endAt}`
  )
  // 화면이 보낸 값 자체가 +09:00 ISO 8601(서버가 바꿔 적기 전)
  ctx.check(
    sent[0]?.startAt === `${tomorrow}T14:00:00+09:00` &&
      sent[0]?.endAt === `${tomorrow}T15:00:00+09:00`,
    `W3-2 화면이 보낸 값 — ${JSON.stringify(sent[0])}`
  )
  ctx.note(`W3-2 만든 예약 ${created.id} ${created.startAt}`)
  // 격자 갱신(조회 키 무효) — 이 탭 · 다른 탭(같은 날짜) 격자에 막대
  const barOf = (p) =>
    p.locator(`[data-part="rsv-bar"][data-id="${created.id}"]`)
  await ctx.waitFor(
    "W3-2 격자 갱신",
    async () => (await barOf(page).count()) === 1
  )
  await ctx.waitFor(
    "W3-2 다른 탭 격자에 실시간으로",
    async () => (await barOf(other).count()) === 1,
    { timeout: 10_000 }
  )
  // W3-47 +3폭 — 붙잡아 둔 토스트가 그대로 떠 있는 동안 폭 셋 + axe(끝에 아직 떠 있는지 다시 봄)
  await ctx.wide(ctx, page, "W3-47 성공 + 경고", { toasts: "paused" })
  ctx.check(
    (await ctx.toasts(page)).some((x) =>
      x.text.includes("서버가 잠들어 있으면")
    ),
    "W3-47 폭 셋 + axe 동안 토스트가 사라짐"
  )
  await page.keyboard.press("Escape")

  // W3-65 다른 날 다음 예약 — 회의실 B의 다음 예약(내일 만든 예약)은 날짜를 붙임
  await page
    .locator('[data-part="room-open"][data-room="room-b"]:visible')
    .first()
    .click()
  const nextB = (
    (await page
      .locator(
        '[data-part="room-detail"][data-room="room-b"] [data-part="room-next"]'
      )
      .textContent()) ?? ""
  ).replace(/\s+/g, " ")
  ctx.check(
    nextB.includes(`${dayText(tomorrow)} 14:00-15:00 ${TITLE}`),
    `W3-65 다른 날 다음 예약 — ${nextB}`
  )
  await ctx.closeDialogs(page)

  // ── W3-3 바꾸기 · 연장 · 취소 — 막대 → 상세 대화상자 안에서 양식으로 · 바꿀 때마다 revision이 오름 ──
  detail = page.locator(`[data-part="rsv-detail"][data-id="${created.id}"]`)
  await barOf(page).click()
  await detail.waitFor()
  await ctx.detailAction(page, created.id, "retime")
  await page
    .locator(
      `[data-part="rsv-detail"][data-id="${created.id}"][data-mode="retime"]`
    )
    .waitFor()
  await ctx.wide(ctx, page, "W3-3 바꾸기 양식")
  await ctx.fillTimes(detail, { startTime: "15:00", endTime: "16:00" })
  await submit(detail, "변경")
  await waitToast(
    ctx,
    page,
    "W3-3 바꾸기 토스트",
    "회의실 B 예약을 15:00-16:00으로 바꿨습니다"
  )
  let now = await ctx.reservationNow(ctx.api, created.id)
  ctx.check(
    now.revision === 2 && now.startAt === `${tomorrow}T15:00:00+09:00`,
    `W3-3 바꾸기 — revision ${now.revision} · ${now.startAt}`
  )
  // 보낸 뒤 상세로 돌아옴(같은 대화상자) — 수정 순번 2가 보임
  await ctx.waitFor(
    "W3-3 바꾼 뒤 상세에 버전 2",
    async () =>
      (await detail.getAttribute("data-mode")) === "detail" &&
      (await detail.getAttribute("data-revision")) === "2"
  )
  await ctx.detailAction(page, created.id, "extend")
  await page
    .locator(
      `[data-part="rsv-detail"][data-id="${created.id}"][data-mode="extend"]`
    )
    .waitFor()
  await submit(detail, "연장")
  await waitToast(
    ctx,
    page,
    "W3-3 연장 토스트",
    "회의실 B 예약을 15:00-16:30으로 늘렸습니다"
  )
  now = await ctx.reservationNow(ctx.api, created.id)
  ctx.check(
    now.revision === 3 && now.endAt === `${tomorrow}T16:30:00+09:00`,
    `W3-3 연장 — revision ${now.revision} · ${now.endAt}`
  )
  await ctx.waitFor(
    "W3-3 연장 뒤 상세",
    async () => (await detail.getAttribute("data-mode")) === "detail"
  )
  await ctx.detailAction(page, created.id, "cancel")
  await page
    .locator(
      `[data-part="rsv-detail"][data-id="${created.id}"][data-mode="cancel"]`
    )
    .waitFor()
  ctx.check(
    ((await detail.textContent()) ?? "").includes("예약을 취소합니까"),
    "W3-3 취소 확인 글 없음"
  )
  await submit(detail, "예약 취소")
  await waitToast(
    ctx,
    page,
    "W3-3 취소 토스트",
    "15:00-16:30 회의실 B 예약을 취소했습니다"
  )
  now = await ctx.reservationNow(ctx.api, created.id)
  ctx.check(
    now.revision === 4 && now.cancelled === true,
    `W3-3 취소 — revision ${now.revision} · cancelled ${now.cancelled}`
  )
  await ctx.closeDialogs(page)
  // 취소된 예약은 격자에서 빠지고(W3-61) 방 상세에 「취소됨」으로 남음 · 단추 없음
  await ctx.waitFor(
    "W3-3 취소가 격자에서 빠짐",
    async () => (await barOf(page).count()) === 0
  )
  const gone = await ctx.dayItem(page, created.id, "room-b")
  ctx.check(
    gone?.cancelled === true &&
      gone.actions.length === 0 &&
      gone.revision === 4 &&
      gone.statusText === "취소됨",
    `W3-3 취소된 예약 상세 — ${JSON.stringify(gone)?.slice(0, 300)}`
  )

  // 남의 예약(운영자의 시드 회의실 B)에는 단추가 없음
  await ctx.openRooms(page, ctx.base)
  const seedB = await ctx.dayItem(page, "rsv-seed-2", "room-b")
  ctx.check(
    seedB !== undefined && seedB.actions.length === 0,
    `W3-3 남의 예약에 단추 — ${JSON.stringify(seedB?.actions)}`
  )
}
