// 판정 표 09 W3-72-W3-77 · W3-80 — 체크인 · 재실 보고 체크인 · 풀림 · 「체크인 전 — n분 뒤 자동 해제」 · 풀리기 전 토스트 · 지금 끝내기 · 상태 열(크롬 +3폭)
// 시계는 시험 시계 건너뛰기(D-021) — 예약 시각은 15분 칸(R2). 회의실 C · D는 인원 0으로 두어 자동 체크인을 막는다(재실 보고 체크인은 D에서 따로)
// 409 NOT_STARTED · ENDED · RELEASED는 화면이 보낸 요청의 주소를 그 상태의 예약으로 바꿔(page.route) 서버가 실제로 거절하게 한다
// 세 엔진(판정 표 09 W3-72 · W3-75 · W3-80 층 「E2E·3엔진」 — 2026-12-27 넓힘)
export const name =
  "W3-72-W3-77 · W3-80 체크인 · 재실 체크인 · 풀림 · 남은 분 · 풀리기 전 토스트 · 지금 끝내기 · 상태 열"

const MIN = 60_000

/** 막대 하나(없으면 undefined) */
async function barOf(ctx, page, id) {
  return (await ctx.bars(page)).find((b) => b.id === id)
}

/**
 * 화면이 보낸 POST를 걷기 전까지 모두 다른 예약 주소로 바꿔 보냄 — 서버가 그 예약 상태로 거절하게.
 * 첫 요청만 바꾸면 토큰이 끝나 401 뒤 새 토큰으로 다시 보낸 요청이 진짜 예약으로 가 200이 된다.
 */
async function redirectPosts(page, fromId, toId, op) {
  const pattern = new RegExp(`/api/reservations/${fromId}/${op}$`)
  const handler = async (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    await route.fallback({
      url: route.request().url().replace(`/${fromId}/`, `/${toId}/`),
    })
  }
  await page.route(pattern, handler)
  return () => page.unroute(pattern, handler)
}

/** 열린 예약 상세 대화상자 전체 글 */
const dialogText = (page, id) =>
  page
    .locator(`[data-part="rsv-detail"][data-id="${id}"]`)
    .evaluate((d) => d.textContent?.replace(/\s+/g, " ").trim() ?? "")

/** 그동안(ms) 토스트에 그 글이 한 번도 나타나지 않았는지 — 화면 안에서 매 프레임 봄 */
async function neverToast(page, text, ms) {
  return page.evaluate(
    ({ text, ms }) =>
      new Promise((done) => {
        const end = performance.now() + ms
        const look = () => {
          const hit = [
            ...document.querySelectorAll('[data-slot="toast"]'),
          ].some((t) => t.textContent?.includes(text))
          if (hit) return done(false)
          if (performance.now() > end) return done(true)
          requestAnimationFrame(look)
        }
        look()
      }),
    { text, ms }
  )
}

export async function run(ctx) {
  await ctx.clearDailyReset(ctx.api, 120)
  await ctx.api.setPeople("room-a", 0)

  const now0 = await ctx.serverNow(ctx.api)
  const S = ctx.nextSlot(now0 + MIN)
  const tomorrow = ctx.seoulDay(now0 + 24 * 60 * MIN)
  // 토큰은 15분 — 시계를 크게 옮기므로 만들 때마다 새로 받음
  const make = async (role, roomId, title, start, minutes) =>
    (
      await ctx.api.reserve(await ctx.tokenOf(ctx.api, role), {
        roomId,
        title,
        startAt: ctx.seoulIso(start),
        endAt: ctx.seoulIso(start + minutes * MIN),
      })
    ).reservation
  const r1 = await make("user", "room-c", "체크인 회의", S, 30)
  const r2 = await make("admin", "room-d", "재실 체크인", S, 30)
  const rF = await make(
    "user",
    "room-c",
    "앞날 회의",
    Date.parse(`${tomorrow}T10:00:00+09:00`),
    30
  )

  // 시작 1분 앞에서 회의실 C · D 인원 0 — 앞서 오래 0명이면 시작 뒤 곧 재실 0명 10분 끄기가 돌아 W3-77 종료 자동화를 볼 수 없음
  await ctx.shiftTo(ctx.api, S - MIN)
  await ctx.api.setPeople("room-c", 0)
  await ctx.api.setPeople("room-d", 0)

  const { page: pu } = await ctx.open()
  await ctx.signIn(pu, ctx.base, "user")
  const today = ctx.seoulDay(S)
  await ctx.openRooms(pu, ctx.base, { date: today })
  const { page: po } = await ctx.open()
  await ctx.signIn(po, ctx.base, "operator")
  await ctx.openRooms(po, ctx.base, { date: today })
  const checkIns = []
  pu.on("request", (r) => {
    if (r.method() === "POST" && /\/check-in$/.test(r.url()))
      checkIns.push({ url: r.url(), key: r.headers()["idempotency-key"] })
  })

  // ── W3-72 시작 전에는 체크인 단추 없음 · W3-77 시작 전 예약에는 지금 끝내기 없음 ──
  await ctx.openDetail(pu, r1.id, "room-c")
  let d = await ctx.readDetail(pu, r1.id)
  ctx.check(
    d.status === "scheduled" && d.actions.join(",") === "시간 변경,연장,취소",
    `W3-72 · W3-77 시작 전 단추 — ${d.status} · ${d.actions.join(",")}`
  )
  await ctx.closeDialogs(pu)

  // ── 시작 + 5초 — 체크인 전 ──
  await ctx.shiftTo(ctx.api, S + 5_000)
  await ctx.waitFor(
    "W3-72 체크인 전",
    async () => (await barOf(ctx, pu, r1.id))?.status === "awaitingCheckIn"
  )
  // ── W3-75 「체크인 전 — n분 뒤 자동 해제」 — n = 서버 releaseAt − 서버 지금(분 올림) · 막대 · 내 예약 · 상세 · 노랑 ──
  const left = async (id = r1.id) => {
    const r = await ctx.reservationNow(ctx.api, id)
    return Math.ceil(
      (Date.parse(r.releaseAt) - (await ctx.serverNow(ctx.api))) / MIN
    )
  }
  const shows = async (n, id = r1.id) => {
    const want = `체크인 전 — ${n}분 뒤 자동 해제`
    const b = await barOf(ctx, pu, id)
    const my = await pu
      .locator(`[data-part="my-rsv"][data-id="${id}"]`)
      .textContent()
    return b?.text.includes(want) &&
      b.label.includes(want) &&
      b.tone === "warning" &&
      my?.includes(want)
      ? { b, my }
      : false
  }
  let n = await left()
  await ctx.waitFor(`W3-75 막대 · 내 예약 「${n}분 뒤 자동 해제」`, () =>
    shows(n)
  )
  // W3-75 · W3-69 좁은 폭(D-037) — 방 카드 「지금 예약」 줄에 같은 글 + 노랑 · 막대 조각은 글 없이 노랑 · 읽는 이름에만
  await pu.setViewportSize({ width: 360, height: 900 })
  await pu.locator('[data-part="room-cards"]').waitFor()
  await ctx.waitFor(`W3-75 360 카드 예약 줄 「${n}분 뒤 자동 해제」`, () =>
    pu.evaluate(
      ({ id, want }) => {
        const card = document.querySelector(
          '[data-part="room-card"][data-room="room-c"]'
        )
        const line = card?.querySelector('[data-part="room-current"]')
        const piece = card?.querySelector(
          `[data-part="rsv-bar"][data-id="${id}"]`
        )
        const tag = line?.querySelector('[data-part="rsv-status"]')
        const got = {
          line: line?.getAttribute("data-id") === id,
          text: line?.textContent?.includes(want) ?? false,
          tone: tag?.getAttribute("data-tone") ?? null,
          piece: piece?.textContent?.trim() ?? null,
          label: piece?.getAttribute("aria-label")?.includes(want) ?? false,
          pieceTone: piece?.getAttribute("data-tone") ?? null,
        }
        return got.line &&
          got.text &&
          got.tone === "warning" &&
          got.piece === "" &&
          got.label &&
          got.pieceTone === "warning"
          ? got
          : false
      },
      { id: r1.id, want: `체크인 전 — ${n}분 뒤 자동 해제` }
    )
  )
  await pu.setViewportSize({ width: 1280, height: 900 })
  await pu.locator('[data-part="rooms-grid"]').waitFor()
  // W3-70 · W3-72 내 예약에도 「체크인」
  const myCheckIn = await pu
    .locator(`[data-part="my-rsv"][data-id="${r1.id}"] [data-part="check-in"]`)
    .count()
  ctx.check(myCheckIn === 1, `W3-70 내 예약 「체크인」 단추 ${myCheckIn}`)
  await ctx.openDetail(pu, r1.id, "room-c")
  d = await ctx.readDetail(pu, r1.id)
  ctx.check(
    d.statusText === `체크인 전 — ${n}분 뒤 자동 해제`,
    `W3-75 상세 상태 글 — ${d.statusText} · 기대 ${n}분`
  )
  await ctx.closeDialogs(pu)
  await ctx.wide(ctx, pu, "W3-75 체크인 전")

  // ── W3-72 범위 — 일반 사용자는 남의 예약(r2 관리자)에 체크인 없음 · 운영자는 남의 예약(r1)에 체크인 · 지금 끝내기 ──
  await ctx.openDetail(pu, r2.id, "room-d")
  d = await ctx.readDetail(pu, r2.id)
  ctx.check(
    d.actions.length === 0,
    `W3-72 일반 사용자가 남의 예약에 단추 — ${d.actions.join(",")}`
  )
  await ctx.closeDialogs(pu)
  await ctx.openDetail(po, r1.id, "room-c")
  d = await ctx.readDetail(po, r1.id)
  ctx.check(
    d.actions.includes("체크인") && d.actions.includes("지금 끝내기"),
    `W3-72 운영자가 남의 예약 체크인 — ${d.actions.join(",")}`
  )
  await ctx.closeDialogs(po)

  // ── W3-80 거절 409 NOT_STARTED — 체크인 요청을 시작 전 예약(rF)으로 ──
  await ctx.openDetail(pu, r1.id, "room-c")
  let undo = await redirectPosts(pu, r1.id, rF.id, "check-in")
  await ctx.detailAction(pu, r1.id, "check-in")
  await pu.locator('[data-part="checkin-error"]').waitFor()
  ctx.check(
    (await dialogText(pu, r1.id)).includes("시작 전이라 체크인할 수 없습니다"),
    `W3-80 NOT_STARTED 글 — ${(await dialogText(pu, r1.id)).slice(0, 200)}`
  )
  await undo()

  // ── W3-72 두 번 눌러도 요청 하나 · W3-80 결과를 모르는 끊김은 같은 키로 「다시 시도」 ──
  const before = checkIns.length
  let held
  const gotHeld = new Promise((r) => (held = r))
  let drop
  const dropped = new Promise((r) => (drop = r))
  let holdUsed = false
  const holdOnce = async (route) => {
    if (holdUsed) return route.fallback()
    holdUsed = true
    held()
    await dropped
    await route.abort("failed")
  }
  await pu.route(/\/check-in$/, holdOnce)
  await ctx.detailAction(pu, r1.id, "check-in")
  await gotHeld
  await pu
    .locator(
      `[data-part="rsv-detail"][data-id="${r1.id}"] [data-part="check-in"]`
    )
    .click({ force: true, timeout: 3_000 })
    .catch(() => {})
  ctx.check(
    checkIns.length - before === 1,
    `W3-72 두 번 눌렀는데 요청 ${checkIns.length - before}개`
  )
  drop()
  const retry = pu
    .locator('[data-part="checkin-error"]')
    .getByRole("button", { name: "다시 시도" })
  await retry.waitFor()
  const revBefore = (await ctx.reservationNow(ctx.api, r1.id)).revision
  const answered = pu.waitForResponse(
    (r) => /\/check-in$/.test(r.url()) && r.status() === 200
  )
  await retry.click()
  await answered
  await pu.unroute(/\/check-in$/, holdOnce)
  const answeredAt = Date.now()
  const sent = checkIns.slice(before)
  ctx.check(
    sent.length === 2 &&
      sent[0].key === sent[1].key &&
      sent[0].key !== undefined,
    `W3-80 다시 시도가 같은 키 — ${JSON.stringify(sent)}`
  )
  // ── W3-72 체크인 — 토스트 · 사용 중 · revision 그대로 ──
  const after = await ctx.reservationNow(ctx.api, r1.id)
  const checkedText = `${ctx.seoulHm(Date.parse(after.checkIn.at))} 회의실 C에 체크인했습니다`
  await ctx.waitFor("W3-72 체크인 토스트", async () =>
    (await ctx.toasts(pu)).some((t) => t.text.includes(checkedText))
  )
  ctx.check(
    after.status === "inUse" &&
      after.checkIn.by !== "occupancy" &&
      after.revision === revBefore,
    `W3-72 서버 — ${after.status} · ${JSON.stringify(after.checkIn)} · revision ${revBefore} → ${after.revision}`
  )
  // W3-80 다른 탭(운영자)에도 2초 안에
  await ctx.waitFor(
    "W3-80 다른 탭 막대 사용 중(2초 안)",
    async () => (await barOf(ctx, po, r1.id))?.status === "inUse",
    { timeout: 2_000 }
  )
  ctx.note(`W3-80 다른 탭 반영 ${Date.now() - answeredAt}ms 안`)
  await ctx.waitFor(
    "W3-72 막대 사용 중",
    async () => (await barOf(ctx, pu, r1.id))?.status === "inUse"
  )
  await ctx.closeDialogs(pu)
  // 체크인 뒤 사람이 있음 — 재실 0명 10분 끄기가 먼저 돌지 않게(W3-77 종료 자동화를 보려고)
  await ctx.api.setPeople("room-c", 2)
  await ctx.wide(ctx, pu, "W3-72 체크인 뒤")

  // ── W3-77 지금 끝내기 — 확인 글 · NOT_STARTED 글 · 종료 = 서버 지금 · revision 오름 · 종료 자동화 바로 · 남은 칸이 빈 칸 ──
  await ctx.waitPower(ctx.api, "room-c-light-1", "on").catch(async (e) => {
    const r = await ctx.reservationNow(ctx.api, r1.id)
    const dv = await ctx.deviceNow(ctx.api, "room-c-light-1")
    throw new Error(
      `${e.message} · 기록 ${JSON.stringify(r.automation)} · 기기 ${JSON.stringify(dv?.state)}`
    )
  })
  await ctx.openDetail(pu, r1.id, "room-c")
  await ctx.detailAction(pu, r1.id, "finish")
  const finishForm = pu.locator(
    `[data-part="rsv-detail"][data-id="${r1.id}"][data-mode="finish"]`
  )
  await finishForm.waitFor()
  const range = `${ctx.seoulHm(S)}-${ctx.seoulHm(S + 30 * MIN)}`
  const confirmText = await dialogText(pu, r1.id)
  ctx.check(
    confirmText.includes(`${range} 체크인 회의를 지금 끝냅니까?`),
    `W3-77 확인 글 — ${confirmText.slice(0, 200)}`
  )
  await ctx.wide(ctx, pu, "W3-77 지금 끝내기 확인")
  undo = await redirectPosts(pu, r1.id, rF.id, "finish")
  await finishForm
    .getByRole("button", { name: "지금 끝내기", exact: true })
    .click()
  await ctx.waitFor("W3-80 지금 끝내기 NOT_STARTED 글", async () =>
    (await dialogText(pu, r1.id)).includes(
      "시작 전이라 지금 끝낼 수 없습니다. 취소를 눌러 주십시오"
    )
  )
  await undo()
  const fin0 = (await ctx.reservationNow(ctx.api, r1.id)).revision
  await finishForm
    .getByRole("button", { name: "지금 끝내기", exact: true })
    .click()
  const finishedAt = await ctx.serverNow(ctx.api)
  const ended = await ctx.waitFor("W3-77 끝남", async () => {
    const r = await ctx.reservationNow(ctx.api, r1.id)
    return r.status === "ended" ? r : false
  })
  const end = Date.parse(ended.endAt)
  ctx.check(
    Math.abs(end - finishedAt) <= 5_000 &&
      ended.revision === fin0 + 1 &&
      // 종료 자동화는 끝낸 그 응답 안에 이미 돎(「바로」 — 다음 작업으로 미루지 않음)
      ended.automation.some((a) => a.kind === "end") &&
      end < S + 30 * MIN,
    `W3-77 종료 = 서버 지금 · revision · 종료 기록 — ${JSON.stringify(ended.automation.map((a) => a.kind))} · ${ended.endAt} · 서버 ${new Date(finishedAt).toISOString()} · revision ${fin0} → ${ended.revision}`
  )
  // 조사는 끝 숫자를 읽는 소리로(0 · 3 · 6이면 「으로」 — core `josaRo` · D-091)
  const finishedText = `회의실 C 예약을 ${ctx.seoulHm(S)}-${ctx.seoulHm(end)}${/[036]$/.test(ctx.seoulHm(end)) ? "으로" : "로"} 끝냈습니다`
  await ctx.waitFor("W3-77 끝냄 토스트", async () =>
    (await ctx.toasts(pu)).some((t) => t.text.includes(finishedText))
  )
  // 종료 자동화가 바로 — 기기 끔 · 실행 기록
  await ctx.waitPower(ctx.api, "room-c-light-1", "off", 5_000)
  await ctx.closeDialogs(pu)
  const finLines = (await ctx.dayItem(pu, r1.id, "room-c"))?.lines ?? []
  ctx.check(
    finLines.some((l) => l.text.includes("자동으로 껐습니다")),
    `W3-77 실행 기록 — ${JSON.stringify(finLines)}`
  )
  const freeAt = ctx.seoulHm(ctx.nextSlot(end))
  await ctx.waitFor(
    "W3-77 남은 칸이 빈 칸",
    async () =>
      (await pu
        .locator(
          `[data-part="grid-cell"][data-room="room-c"][data-at="${freeAt}"]`
        )
        .getAttribute("data-state")
        .catch(() => null)) === "free"
  )

  // ── W3-73 재실 「있음」 보고로 체크인 — 시드 A(회의실 A · 인원 0으로 둠) · 알 수 없음(보고 멈춤)인 동안은 체크인으로 치지 않음 ──
  // (보고 멈춤 장애는 시연 방(회의실 A) 기기만 받음 — NOT_DEMO)
  const seedA = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  await ctx.shiftTo(ctx.api, Date.parse(seedA.startAt) + 5_000)
  await ctx.waitFor(
    "W3-73 시드 A 체크인 전",
    async () =>
      (await ctx.reservationNow(ctx.api, "rsv-seed-1")).status ===
      "awaitingCheckIn"
  )
  await ctx.injectFault(ctx.api, "room-a-occ", "sensor-silence")
  await ctx.api.setPeople("room-a", 2)
  await ctx.api.shift(31_000)
  await ctx.waitFor(
    "W3-73 회의실 A 알 수 없음",
    async () => (await ctx.occupancyNow(ctx.api, "room-a")).view === "unknown"
  )
  const silent = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  ctx.check(
    silent.checkIn === null && silent.status === "awaitingCheckIn",
    `W3-73 알 수 없음인데 체크인 — ${JSON.stringify(silent.checkIn)} · ${silent.status}`
  )
  await ctx.api.shift(30_000)
  const byOcc = await ctx.waitCheckedIn(ctx.api, "rsv-seed-1")
  ctx.check(
    byOcc.checkIn.by === "occupancy" && byOcc.status === "inUse",
    `W3-73 재실 보고 체크인 — ${JSON.stringify(byOcc.checkIn)} · ${byOcc.status}`
  )
  await ctx.waitFor(
    "W3-73 막대 사용 중",
    async () => (await barOf(ctx, pu, "rsv-seed-1"))?.status === "inUse"
  )

  await ctx.api.setPeople("room-c", 0)

  // ── W3-74 · W3-76 · W3-80 ENDED — 회의실 C 새 예약(체크인 없음) ──
  const S3 = ctx.nextSlot((await ctx.serverNow(ctx.api)) + 1_000)
  const r3 = await make("user", "room-c", "풀릴 회의", S3, 30)
  await ctx.shiftTo(ctx.api, S3 + 5_000)
  await ctx.waitFor(
    "W3-74 체크인 전",
    async () => (await barOf(ctx, pu, r3.id))?.status === "awaitingCheckIn"
  )
  // W3-75 1분마다 줄어듦 — 시계를 2분 옮기면 n도
  const n3 = await left(r3.id)
  await ctx.waitFor(`W3-75 「${n3}분 뒤 자동 해제」(r3)`, () =>
    shows(n3, r3.id)
  )
  await ctx.api.shift(2 * MIN)
  const n4 = await left(r3.id)
  ctx.check(n4 === n3 - 2, `W3-75 2분 옮긴 뒤 n — ${n3} → ${n4}`)
  await ctx.waitFor(`W3-75 2분 뒤 「${n4}분 뒤 자동 해제」`, () =>
    shows(n4, r3.id)
  )
  // W3-80 ENDED — 체크인 요청을 끝난 예약(r1)으로
  await ctx.openDetail(pu, r3.id, "room-c")
  undo = await redirectPosts(pu, r3.id, r1.id, "check-in")
  await ctx.detailAction(pu, r3.id, "check-in")
  await pu.locator('[data-part="checkin-error"]').waitFor()
  ctx.check(
    (await dialogText(pu, r3.id)).includes(
      "이미 끝난 예약이라 바꿀 수 없습니다"
    ),
    `W3-80 ENDED 글 — ${(await dialogText(pu, r3.id)).slice(0, 200)}`
  )
  await undo()
  await ctx.closeDialogs(pu)

  // ── W3-76 풀리기 전 토스트 — W-1에서 · 한 번만(새로고침 · 다른 탭에서도 다시 없음) ──
  await pu.goto(`${ctx.base}/dashboard`)
  await ctx.waitLive(pu)
  const soon = `${ctx.seoulHm(S3)} 회의실 C 예약이 5분 뒤 자동 해제됩니다. 체크인을 눌러 주십시오`
  await ctx.shiftTo(ctx.api, S3 + 5 * MIN + 2_000)
  await ctx.waitFor(
    "W3-76 풀리기 전 토스트(W-1)",
    async () => (await ctx.toasts(pu)).some((t) => t.text.includes(soon)),
    { timeout: 10_000 }
  )
  ctx.check(
    (await pu
      .locator(`[data-part="release-check-in"][data-id="${r3.id}"]`)
      .count()) === 1,
    "W3-76 토스트에 「체크인」 단추 없음"
  )
  // 닫히지 않는 토스트(timeout 0) — 맨 앞 토스트에 초점을 두고 폭 셋 + axe
  await ctx.holdToast(pu, "W3-76 풀리기 전 토스트", soon)
  await ctx.wide(ctx, pu, "W3-76 풀리기 전 토스트", { toasts: "paused" })
  const other = await pu.context().newPage()
  const otherErrors = []
  other.on("pageerror", (e) => otherErrors.push(String(e).slice(0, 200)))
  await ctx.signIn(other, ctx.base, "user")
  await other.goto(`${ctx.base}/control`)
  await ctx.waitScreen(other, "/control")
  ctx.check(await neverToast(other, soon, 3_000), "W3-76 다른 탭에서 다시 띄움")
  await pu.reload()
  await ctx.waitLive(pu)
  ctx.check(await neverToast(pu, soon, 3_000), "W3-76 새로고침 뒤 다시 띄움")
  ctx.check(
    otherErrors.length === 0,
    `W3-76 다른 탭 페이지 오류 — ${otherErrors.join(" · ")}`
  )
  await other.close()

  // ── W3-74 풀림 — 9분 59초까지 체크인 전 · 10분에 풀림 → 격자에서 빠짐 · 빈 칸 · 방 상세 「풀림」 · 실행 기록 · 기기 끔 ──
  await ctx.openRooms(pu, ctx.base, { date: today })
  await ctx.shiftTo(ctx.api, S3 + 9 * MIN + 59_000 - 1_500)
  const almost = await ctx.reservationNow(ctx.api, r3.id)
  ctx.check(
    almost.status === "awaitingCheckIn",
    `W3-74 9분 59초 앞에 이미 ${almost.status}`
  )
  await ctx.waitFor("W3-74 「1분 뒤 자동 해제」", async () =>
    (await barOf(ctx, pu, r3.id))?.text.includes("체크인 전 — 1분 뒤 자동 해제")
  )
  await ctx.shiftTo(ctx.api, S3 + 10 * MIN + 1_000)
  const rel = await ctx.waitFor("W3-74 서버 풀림", async () => {
    const r = await ctx.reservationNow(ctx.api, r3.id)
    return r.status === "released" ? r : false
  })
  await ctx.waitFor(
    "W3-74 막대가 격자에서 빠짐",
    async () => (await barOf(ctx, pu, r3.id)) === undefined
  )
  const freed = await pu
    .locator(
      // 풀린 뒤 남은 시간(다음 칸 — 시작 칸은 이미 지난 시각)이 빈 칸
      `[data-part="grid-cell"][data-room="room-c"][data-at="${ctx.seoulHm(S3 + 15 * MIN)}"]`
    )
    .getAttribute("data-state")
  ctx.check(freed === "free", `W3-74 풀린 시간이 빈 칸이 아님 — ${freed}`)
  const inRoom = (await ctx.dayItems(pu, "room-c")).find((x) => x.id === r3.id)
  ctx.check(
    inRoom?.text.includes("자동 해제"),
    `W3-74 방 상세 「풀림」 — ${JSON.stringify(inRoom)}`
  )
  const record = rel.automation.find((a) => a.kind === "release")
  const relLines = (await ctx.dayItem(pu, r3.id, "room-c"))?.lines ?? []
  const want = `체크인이 없어 예약을 자동 해제했습니다 ${ctx.hms(ctx.seoulIso(Date.parse(record.at)))}`
  ctx.check(
    record !== undefined && relLines.some((l) => l.text.includes(want)),
    `W3-74 실행 기록 — ${JSON.stringify(relLines)} · 기대 ${want}`
  )
  await ctx.waitPower(ctx.api, "room-c-light-1", "off")
  await ctx.wide(ctx, pu, "W3-74 풀린 뒤")

  // ── W3-80 RELEASED — 체크인 요청을 풀린 예약(r3)으로 ──
  const S5 = ctx.nextSlot((await ctx.serverNow(ctx.api)) + 1_000)
  const r5 = await make("user", "room-c", "다음 회의", S5, 30)
  await ctx.shiftTo(ctx.api, S5 + 5_000)
  await ctx.waitFor(
    "W3-80 r5 체크인 전",
    async () => (await barOf(ctx, pu, r5.id))?.status === "awaitingCheckIn"
  )
  await ctx.openDetail(pu, r5.id, "room-c")
  undo = await redirectPosts(pu, r5.id, r3.id, "check-in")
  await ctx.detailAction(pu, r5.id, "check-in")
  await pu.locator('[data-part="checkin-error"]').waitFor()
  ctx.check(
    (await dialogText(pu, r5.id)).includes(
      "체크인이 없어 풀린 예약이라 바꿀 수 없습니다"
    ),
    `W3-80 RELEASED 글 — ${(await dialogText(pu, r5.id)).slice(0, 200)}`
  )
  await undo()
  await ctx.closeDialogs(pu)

  // ── W3-76 화면을 연 뒤 만든 예약(D-091) — r5는 이 탭을 연 뒤 API로 만들었다(실시간 사건은 공개용 꼴 — 만든 사람 · 풀릴 시각 없음).
  //    새로 고치지 않고 시작 + 5분에 토스트(후보는 REST 목록에서 — 앞선 판은 실시간 데이터에서 골라 뜨지 않았음)
  const soon5 = `${ctx.seoulHm(S5)} 회의실 C 예약이 5분 뒤 자동 해제됩니다. 체크인을 눌러 주십시오`
  await ctx.shiftTo(ctx.api, S5 + 5 * MIN + 2_000)
  await ctx.waitFor(
    "W3-76 연 뒤 만든 예약의 토스트(새로고침 없이)",
    async () => (await ctx.toasts(pu)).some((t) => t.text.includes(soon5)),
    { timeout: 10_000 }
  )
  await ctx.api.setPeople("room-c", null)
  await ctx.api.setPeople("room-d", null)
  await ctx.api.setPeople("room-a", null)
  ctx.note(
    `W3-72-W3-80 S ${ctx.seoulHm(S)} · 끝냄 ${ctx.seoulHm(end)} · 풀림 ${ctx.hms(ctx.seoulIso(Date.parse(record.at)))}`
  )
}
