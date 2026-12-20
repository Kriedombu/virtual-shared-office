// 판정 표 09 W3-44 · W3-48 · W3-50 — 로딩 · 연결 끊김(MQTT만) · 로컬 시뮬레이션(엔진 셋 +3폭)
// W3-44 /api/reservations를 붙잡아 「예약을 불러오는 중입니다」 스켈레톤(07 표와 같은 방법 — page.route)
// W3-48 MQTT만 끊음(page.routeWebSocket — 07 표 사람이 정할 것 10번과 같은 꼴) → 예약 단추는 열려 있고 예약이 됨(REST) · 재실 칸은 마지막 값 + 「연결이 끊겨 재실 정보가 멈췄습니다 · 마지막 수신 hh:mm:ss」 ·
//   다시 붙으면 다시 맞춤. 10초 넘게 닿지 않으면 로컬로 넘어가므로(W1-37) 끊긴 화면은 그 안에서 본다(wideWhile)
// W3-50 simulator를 멈춰 로컬 → 여기서 만든 예약은 서버로 가지 않음 · 「로컬 시뮬레이션 — 여기서 만든 예약은 저장되지 않습니다」 · 다시 띄우면 버림
// W3-80 체크인 전 예약(회의실 C — 인원 0으로 둬 체크인되지 않음)의 체크인 · 지금 끝내기: MQTT 끊김에는 열려 있고 로컬에서는 잠김 글
export const name = "W3-44 · W3-48 · W3-50 · W3-80 로딩 · 연결 끊김 · 로컬"

async function waitToast(ctx, page, where, text) {
  return ctx.waitFor(where, async () =>
    (await ctx.toasts(page)).find((t) => t.text.includes(text))
  )
}

export async function run(ctx) {
  // W3-80 재료 — 다음 15분 칸에 시작하는 회의실 C 예약(인원 0 — 체크인 전으로 남음)
  await ctx.api.setPeople("room-c", 0)
  const slot = await ctx.slotAhead(ctx.api, { lead: 3_000 })
  const waiting = (
    await ctx.api.reserve(await ctx.tokenOf(ctx.api, "operator"), {
      roomId: "room-c",
      title: "체크인 전",
      startAt: ctx.seoulIso(slot),
      endAt: ctx.seoulIso(slot + 30 * 60_000),
    })
  ).reservation
  await ctx.waitRecords(ctx.api, waiting.id, 1)
  await ctx.waitFor("W3-80 체크인 전 상태", async () => {
    const r = await ctx.reservationNow(ctx.api, waiting.id)
    return r.status === "awaitingCheckIn" && r.checkIn === null
  })
  /** 연 예약 상세 대화상자의 단추 · 잠김 글 */
  const actionsOf = async (page) => {
    await ctx.openDetail(page, waiting.id, "room-c")
    const d = await ctx.readDetail(page, waiting.id)
    const enabled = await page
      .locator(
        `[data-part="rsv-detail"][data-id="${waiting.id}"] [data-part="reservation-actions"] button:not([disabled]):not([data-disabled])`
      )
      .count()
    await ctx.closeDialogs(page)
    return { ...d, enabled }
  }

  /** 화면 안에서 날짜 옮기기(다시 불러오지 않음 — 끊김 · 로컬 상태를 그대로 둠) — 앞 · 뒤 날 단추 */
  const goDay = async (page, date) => {
    for (let i = 0; i < 8; i++) {
      const at = await page
        .locator('[data-part="rooms"]')
        .getAttribute("data-date")
      if (at === date) return
      await page
        .locator(`[data-part="${at < date ? "day-next" : "day-prev"}"]`)
        .click()
      await ctx.waitFor(
        `날짜 옮김 ${at} →`,
        async () =>
          (await page
            .locator('[data-part="rooms"]')
            .getAttribute("data-date")) !== at
      )
    }
    throw new Error(`날짜 ${date}로 옮기지 못함`)
  }

  const { page, context } = await ctx.open()
  const gate = await ctx.mqttGate(context)
  await ctx.signIn(page, ctx.base, "operator")
  const day = (await ctx.seoulAt(ctx.api, 24 * 60)).date

  // ── W3-44 로딩 ──
  const hold = await ctx.holdRoute(page, "**/api/reservations")
  await page.goto(`${ctx.base}/rooms?date=${day}`)
  const loading = page.locator('[data-part="rooms-loading"]')
  await loading.waitFor({ timeout: 20_000 })
  ctx.check(
    (await loading.innerText()).includes("예약을 불러오는 중입니다"),
    `W3-44 로딩 글 — ${await loading.innerText()}`
  )
  await ctx.skeletonsShown(ctx, page, '[data-part="rooms-loading"]', "W3-44")
  await ctx.wide(ctx, page, "W3-44 로딩")
  await hold.release()
  await ctx.waitRooms(page)

  // ── W3-48 MQTT만 끊김 — 예약은 됨 · 재실은 멈춘 마지막 값 ──
  const dialog = await ctx.bookForm(page, {
    room: "회의실 A",
    title: "끊김 중 예약",
    startDate: day,
    startTime: "09:00",
    endDate: day,
    endTime: "10:00",
  })
  const cut = async () => {
    gate.blocked = true
    await gate.cut()
    await ctx.waitFor(
      "W3-48 모드 경고(offline)",
      async () => (await ctx.modeOf(page)) === "offline",
      { timeout: 5_000 }
    )
  }
  await cut()
  await dialog.getByRole("button", { name: "예약", exact: true }).click()
  await waitToast(
    ctx,
    page,
    "W3-48 끊긴 동안 예약 성공",
    "09:00-10:00 회의실 A를 예약했습니다"
  )
  const made = (
    await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin"))
  ).reservations.find((r) => r.title === "끊김 중 예약")
  ctx.check(made !== undefined, "W3-48 끊긴 동안 만든 예약이 서버에 없음")
  const frozen = (await ctx.roomCells(page))["room-a"]
  ctx.check(
    /연결이 끊겨 재실 정보가 멈췄습니다 · 마지막 수신 \d{2}:\d{2}:\d{2}/.test(
      frozen?.occupancyText ?? ""
    ) && frozen?.occupancy === "absent",
    `W3-48 재실 칸 — ${JSON.stringify(frozen)}`
  )
  ctx.check(
    await page.locator('[data-part="book"]:visible').first().isEnabled(),
    "W3-48 끊긴 동안 「예약하기」가 닫힘"
  )
  // W3-80 · W3-48 끊긴 동안(MQTT만) 체크인 · 지금 끝내기는 열려 있음(REST)
  await goDay(page, ctx.seoulDay(slot))
  // 끊김은 10초 안에 로컬로 넘어간다(W1-37) — 읽는 동안 끊김이 그대로였을 때만 받음(넘어갔으면 다시 붙였다 끊고 다시 읽음 · wideWhile과 같은 꼴)
  let cutActions
  for (let i = 0; i < 3 && cutActions === undefined; i++) {
    if ((await ctx.modeOf(page)) !== "offline") {
      gate.blocked = false
      await ctx.waitRooms(page, 30_000)
      await cut()
    }
    const read = await actionsOf(page)
    if ((await ctx.modeOf(page)) === "offline") cutActions = read
  }
  ctx.check(
    cutActions.actions.join(",") === "체크인,지금 끝내기,시간 변경,연장,취소" &&
      cutActions.enabled === 5,
    `W3-80 · W3-48 끊긴 동안 단추 — ${cutActions.actions.join(",")} · 열림 ${cutActions.enabled}`
  )
  await goDay(page, day)
  await ctx.wideWhile(ctx, page, "W3-48 연결 끊김", {
    holds: async () => (await ctx.modeOf(page)) === "offline",
    enter: async () => {
      gate.blocked = false
      await ctx.waitRooms(page, 30_000)
      await cut()
    },
  })
  gate.blocked = false
  await ctx.waitRooms(page, 30_000)
  await ctx.waitFor("W3-48 다시 붙어 재실 칸이 풀림", async () => {
    const c = (await ctx.roomCells(page))["room-a"]
    return c !== undefined && !c.occupancyText.includes("멈췄습니다")
  })
  await ctx.waitFor("W3-48 끊긴 동안 만든 예약이 표에", async () =>
    Boolean(await ctx.dayItem(page, made.id, "room-a"))
  )

  // ── W3-50 로컬 시뮬레이션 — 여기서 만든 예약은 서버로 가지 않음 ──
  await ctx.sim.stopSim()
  await ctx.waitFor(
    "W3-50 로컬로 넘어감",
    async () => (await ctx.modeOf(page)) === "local",
    { timeout: 25_000 }
  )
  await page.locator('[data-part="rooms-local"]').waitFor()
  const local = await ctx.bookForm(page, {
    room: "회의실 A",
    title: "로컬 예약",
    startDate: day,
    startTime: "13:00",
    endDate: day,
    endTime: "14:00",
  })
  await local.getByRole("button", { name: "예약", exact: true }).click()
  await waitToast(
    ctx,
    page,
    "W3-50 로컬 토스트",
    "로컬 시뮬레이션 — 여기서 만든 예약은 저장되지 않습니다"
  )
  await ctx.closeDialogs(page)
  // 토스트가 떠 있는 로컬 화면 폭 셋 + axe — 뜬 토스트를 곧바로 붙잡는다(초점 — 닫히는 3초 시계를 멈춤).
  // 방 상세 · 예약 상세 · 날짜 이동은 초점을 옮겨 시계를 다시 돌리므로 그 읽기는 이 뒤에(holdToast)
  await ctx.holdToast(
    page,
    "W3-50 로컬 토스트",
    "로컬 시뮬레이션 — 여기서 만든 예약은 저장되지 않습니다"
  )
  await ctx.wide(ctx, page, "W3-50 로컬 시뮬레이션", { toasts: "paused" })
  await page.keyboard.press("Escape")
  const items = await ctx.dayItems(page, "room-a")
  const mine = items.find((r) => r.text.includes("로컬 예약"))
  ctx.check(
    mine?.local === true && mine.text.includes("로컬"),
    `W3-50 로컬 예약 칸 — ${JSON.stringify(mine)}`
  )
  ctx.check(
    (await ctx.bars(page)).some((b) => b.local && b.text.includes("로컬 예약")),
    "W3-50 격자에 로컬 예약 막대 없음"
  )
  const server = await ctx.dayItem(page, made.id, "room-a")
  ctx.check(
    server !== undefined &&
      server.actions.length === 0 &&
      server.text.includes(
        "로컬 시뮬레이션 중에는 서버 예약을 바꿀 수 없습니다"
      ),
    `W3-50 서버 예약 잠김 — ${JSON.stringify(server)?.slice(0, 300)}`
  )
  // W3-80 로컬에서는 체크인 · 지금 끝내기 단추 대신 잠김 글
  await goDay(page, ctx.seoulDay(slot))
  const localActions = await actionsOf(page)
  ctx.check(
    localActions.actions.length === 0 &&
      localActions.text.includes(
        "로컬 시뮬레이션 중에는 서버 예약을 바꿀 수 없습니다"
      ),
    `W3-80 로컬 — 단추 ${localActions.actions.join(",")} · ${localActions.text.slice(0, 200)}`
  )
  await goDay(page, day)

  await ctx.sim.startSim()
  await ctx.waitRooms(page, 45_000)
  await ctx.waitFor("W3-50 돌아오면 로컬 예약을 버림", async () => {
    const list = await ctx.dayItems(page, "room-a")
    return (
      !list.some((r) => r.local || r.text.includes("로컬 예약")) &&
      (await page.locator('[data-part="rooms-local"]').count()) === 0
    )
  })
  const after = (
    await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin"))
  ).reservations
  ctx.check(
    !after.some((r) => r.title === "로컬 예약"),
    "W3-50 로컬 예약이 서버에 감"
  )
  ctx.note(
    `W3-48 끊긴 동안 예약 ${made.id} · ${frozen.occupancyText} · W3-50 로컬 예약은 서버에 없음`
  )
}
