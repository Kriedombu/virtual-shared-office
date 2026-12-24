// 판정 표 09 W3-6 · W3-7 · W3-9 · W3-10 — 두 화면 동시 예약 · 「예약」 두 번 · 남의 예약 바꾸기 거절 · 키오스크 예약 「현장 예약」(크롬)
// W3-9는 승인된 검토 빌드 시험 창구 대신 page.route로 목록 응답만 고쳐(남의 예약을 내 예약처럼) 예약 상세 대화상자에 단추를 내고,
//   서버의 실제 403을 대화상자가 보이는지 본다 — 판정 표 08 W2-24와 같은 길(사람 확인 필요 — 최종 보고)
// 시각은 모두 15분 칸(R2)
export const name =
  "W3-6 · W3-7 · W3-9 · W3-10 동시 예약 · 두 번 · 거절 · 현장 예약"
export const only = "chromium"

const dialogText = async (page) =>
  (await page.getByRole("dialog").textContent())?.replace(/\s+/g, " ") ?? ""

async function list(ctx) {
  return (await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin")))
    .reservations
}

export async function run(ctx) {
  const day1 = (await ctx.seoulAt(ctx.api, 24 * 60)).date
  const a = (await ctx.open()).page
  const b = (await ctx.open()).page
  await ctx.signIn(a, ctx.base, "user")
  await ctx.signIn(b, ctx.base, "operator")
  await ctx.openRooms(a, ctx.base, { date: day1 })
  await ctx.openRooms(b, ctx.base, { date: day1 })

  // ── W3-6 두 화면이 같은 방 · 같은 시간에 함께 「예약」 → 하나만 성공 ──
  const form = {
    room: "회의실 B",
    startDate: day1,
    startTime: "10:00",
    endDate: day1,
    endTime: "11:00",
  }
  const da = await ctx.bookForm(a, { ...form, title: "동시 A" })
  const db = await ctx.bookForm(b, { ...form, title: "동시 B" })
  // 성공 토스트는 3초 뒤 닫힘 — 다른 화면의 충돌 경고와 함께 기다리므로 누르기 전부터 지켜본다(ctx.watchToast · 검증기록 09 §7-8)
  const madeText = "10:00-11:00 회의실 B를 예약했습니다"
  const okSeen = [
    await ctx.watchToast(a, madeText),
    await ctx.watchToast(b, madeText),
  ]
  await Promise.all([
    da.getByRole("button", { name: "예약", exact: true }).click(),
    db.getByRole("button", { name: "예약", exact: true }).click(),
  ])
  const conflict =
    "같은 시간에 이미 예약이 있습니다. 방금 다른 화면에서 예약했을 수 있습니다"
  const outcome = await ctx.waitFor(
    "W3-6 하나는 성공 · 하나는 충돌",
    async () => {
      const ok = [await okSeen[0].seen(), await okSeen[1].seen()]
      const no = [
        (await a.getByRole("dialog").count()) > 0 &&
          (await dialogText(a)).includes(conflict),
        (await b.getByRole("dialog").count()) > 0 &&
          (await dialogText(b)).includes(conflict),
      ]
      return (ok[0] && no[1]) || (ok[1] && no[0]) ? { ok, no } : false
    }
  )
  const made = (await list(ctx)).filter(
    (r) =>
      r.roomId === "room-b" &&
      r.startAt === `${day1}T10:00:00+09:00` &&
      !r.cancelled
  )
  ctx.check(made.length === 1, `W3-6 예약 수 ${made.length}`)
  ctx.note(
    `W3-6 성공 ${outcome.ok[0] ? "A(일반 사용자)" : "B(운영자)"} · 예약 ${made[0].id}`
  )
  for (const p of [a, b]) await ctx.closeDialogs(p)

  // ── W3-7 「예약」을 빠르게 두 번 — 예약 하나 · 두 요청이면 같은 키 · 두 번째 응답 = 첫 응답 ──
  const posts = []
  a.on("response", async (r) => {
    if (r.request().method() === "POST" && /\/api\/reservations$/.test(r.url()))
      posts.push({
        key: r.request().headers()["idempotency-key"],
        body: await r.text().catch(() => ""),
      })
  })
  const dd = await ctx.bookForm(a, {
    ...form,
    title: "두 번 누름",
    startTime: "13:00",
    endTime: "14:00",
  })
  await dd.getByRole("button", { name: "예약", exact: true }).dblclick()
  await ctx.waitFor("W3-7 성공", async () =>
    (await ctx.toasts(a)).some((t) =>
      t.text.includes("13:00-14:00 회의실 B를 예약했습니다")
    )
  )
  const twice = (await list(ctx)).filter((r) => r.title === "두 번 누름")
  ctx.check(twice.length === 1, `W3-7 예약 수 ${twice.length}`)
  ctx.check(
    posts.length === 1 ||
      (posts.length === 2 &&
        posts[0].key === posts[1].key &&
        posts[0].body === posts[1].body),
    `W3-7 요청 ${posts.length}개 · 키 ${posts.map((p) => p.key).join(",")}`
  )
  ctx.note(`W3-7 두 번 눌러 요청 ${posts.length}개`)

  // ── W3-9 일반 사용자가 남의 예약(운영자의 시드 회의실 B — 사용 중)을 바꾸려 함 ──
  await ctx.closeDialogs(a)
  await ctx.openRooms(a, ctx.base)
  const seed = await ctx.dayItem(a, "rsv-seed-2", "room-b")
  ctx.check(
    seed !== undefined && seed.actions.length === 0,
    `W3-9 남의 예약에 단추가 있음 — ${JSON.stringify(seed?.actions)}`
  )
  // 목록 응답만 고쳐 내 예약처럼 보이게 → 상세 대화상자에 단추 → 취소 → 서버가 403 → 대화상자 안 거절 글
  await a.route(/\/api\/reservations$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback()
    return ctx.rewriteJson(route, (body) => {
      for (const r of body.reservations)
        if (r.id === "rsv-seed-2")
          r.createdBy = { kind: "user", id: "demo-user" }
      return body
    })
  })
  await ctx.openDetail(a, "rsv-seed-2", "room-b")
  const detail = a.locator('[data-part="rsv-detail"][data-id="rsv-seed-2"]')
  // 목록 다시 받기(2초)가 고친 응답을 받으면 단추가 생김
  await detail
    .locator('[data-part="reservation-actions"] [data-part="cancel"]')
    .waitFor({ timeout: 10_000 })
  await ctx.detailAction(a, "rsv-seed-2", "cancel")
  await a
    .locator(
      '[data-part="rsv-detail"][data-id="rsv-seed-2"][data-mode="cancel"]'
    )
    .waitFor()
  ctx.check(
    ((await detail.textContent()) ?? "").includes("예약을 취소합니까"),
    "W3-9 취소 확인 글 없음"
  )
  await detail.getByRole("button", { name: "예약 취소", exact: true }).click()
  await ctx.waitFor("W3-9 서버 거절 글", async () =>
    ((await detail.textContent()) ?? "").includes(
      "이 예약을 바꿀 권한이 없습니다"
    )
  )
  ctx.check(
    (await ctx.reservationNow(ctx.api, "rsv-seed-2")).cancelled === false,
    "W3-9 남의 예약이 취소됨"
  )
  await ctx.axe(ctx, a, "W3-9 거절")
  await ctx.closeDialogs(a)
  await a.unroute(/\/api\/reservations$/)

  // ── W3-10 키오스크(체험 단말 — 회의실 B)에서 만든 예약 → W-3에 주최 「현장 예약」 ──
  await ctx.api.cancel(await ctx.tokenOf(ctx.api, "operator"), "rsv-seed-2")
  const kiosk = await ctx.api.kioskTrial()
  const k = await ctx.api.kioskReserve(kiosk.token, { minutes: 30 })
  await ctx.openRooms(a, ctx.base)
  // 격자 막대 · 상세 대화상자 모두 주최 「현장 예약」 · 단추 없음
  await ctx.waitFor("W3-10 격자 막대에 현장 예약", async () =>
    (await ctx.bars(a)).some(
      (x) => x.id === k.reservation.id && x.text.includes("현장 예약")
    )
  )
  ctx.check(
    (await a
      .locator(
        `[data-part="rsv-bar"][data-id="${k.reservation.id}"] [data-part="on-site"]`
      )
      .count()) === 1,
    "W3-10 막대에 「현장 예약」 표시 없음"
  )
  const onSite = await ctx.dayItem(a, k.reservation.id, "room-b")
  ctx.check(
    /주최\s*현장 예약/.test(onSite?.text ?? "") && onSite.actions.length === 0,
    `W3-10 상세 대화상자 주최 — ${onSite?.text.slice(0, 200)} · 단추 ${JSON.stringify(onSite?.actions)}`
  )
  ctx.note(`W3-10 키오스크 예약 ${k.reservation.id}`)
}
