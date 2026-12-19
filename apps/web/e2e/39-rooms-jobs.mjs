// 판정 표 09 W3-27 · W3-28 · W3-29 · W3-32 — 자동화 작업 규칙: 시작 전 취소 · 시작 시각 바꿈 · 진행 중 연장 · 옛 수정 순번의 기록 없음(크롬)
// 바꾸기 · 연장 · 취소는 화면(W-3 예약 상세 대화상자)으로 하고, 시계는 시험 시계 건너뛰기(shiftMs — D-021) · 새 시각은 15분 칸(R2)
export const name =
  "W3-27 · W3-28 · W3-29 · W3-32 취소 · 시간 변경 · 연장 · 옛 수정 순번"
export const only = "chromium"

const ROOM = "room-a"
const AUTO = ["room-a-light-1", "room-a-light-2", "room-a-hvac"]
const MIN = 60_000

async function powers(ctx) {
  const out = {}
  for (const id of AUTO)
    out[id] = (await ctx.deviceNow(ctx.api, id)).state.values.power
  return out
}

async function seqs(ctx) {
  const out = {}
  for (const id of AUTO)
    out[id] = (await ctx.deviceNow(ctx.api, id)).state.appliedSeq
  return out
}

async function waitToast(ctx, page, where, text) {
  await ctx.waitFor(where, async () =>
    (await ctx.toasts(page)).some((t) => t.text.includes(text))
  )
}

const at = (ctx, ms) => {
  const iso = ctx.seoulIso(ms)
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) }
}

export async function run(ctx) {
  await ctx.clearDailyReset(ctx.api, 200)
  const seed = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  const s0 = Date.parse(seed.startAt)
  const e0 = Date.parse(seed.endAt)
  const page = (await ctx.open()).page
  await ctx.signIn(page, ctx.base, "operator")
  await ctx.showDayOf(page, ctx.base, seed)
  const detail = (id) =>
    page.locator(`[data-part="rsv-detail"][data-id="${id}"]`)
  /** 상세 대화상자를 열어 그 양식으로(단추 data-part) */
  const openForm = async (id, part) => {
    await ctx.closeDialogs(page)
    await ctx.openDetail(page, id, ROOM)
    await ctx.detailAction(page, id, part)
    await page
      .locator(`[data-part="rsv-detail"][data-id="${id}"][data-mode="${part}"]`)
      .waitFor()
    return detail(id)
  }

  // ── W3-28 시작 시각을 30분 뒤로(화면 바꾸기) ──
  // 화면 시각은 15분 칸 — 시드 시각(뜬 때 + 상대 분 · 초 있음)에서 30분 뒤를 다음 칸으로 올림 · 길이 60분 그대로
  const s1 = ctx.nextSlot(s0 + 30 * MIN)
  const e1 = s1 + (e0 - s0)
  let dialog = await openForm("rsv-seed-1", "retime")
  const a = at(ctx, s1)
  const b = at(ctx, e1)
  await ctx.fillTimes(dialog, {
    startDate: a.date,
    startTime: a.time,
    endDate: b.date,
    endTime: b.time,
  })
  await dialog.getByRole("button", { name: "바꾸기", exact: true }).click()
  await waitToast(ctx, page, "W3-28 바꾸기 토스트", "예약을")
  await ctx.closeDialogs(page)
  let now = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  ctx.check(
    now.revision === 2 && Date.parse(now.startAt) === s1,
    `W3-28 바꾼 예약 revision ${now.revision} · ${now.startAt}`
  )
  // 옛 시작 시각을 지나도 아무것도 안 함
  const seqBefore = await seqs(ctx)
  await ctx.shiftTo(ctx.api, s0 + 1000)
  await ctx.settleRoom(ctx.api, ROOM)
  now = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  ctx.check(
    now.automation.length === 0,
    `W3-28 옛 시작 시각에 기록 ${JSON.stringify(now.automation)}`
  )
  ctx.check(
    JSON.stringify(await seqs(ctx)) === JSON.stringify(seqBefore),
    "W3-28 옛 시작 시각에 기기 명령이 감"
  )
  // 새 시각에 켬 · 기록의 revision은 바뀐 뒤 순번
  await ctx.shiftTo(ctx.api, s1 + 1000)
  const st = (await ctx.waitRecords(ctx.api, "rsv-seed-1", 1)).automation[0]
  ctx.check(
    st.kind === "start" && st.revision === 2 && st.commands.length === 3,
    `W3-28 새 시각 시작 기록 ${JSON.stringify(st)}`
  )
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "on")
  await ctx.waitFor("W3-28 화면 「켰습니다」 한 줄", async () => {
    const r = await ctx.dayItem(page, "rsv-seed-1", ROOM)
    return (
      r?.lines.length === 1 &&
      r.lines[0].text.includes(`자동으로 켰습니다 ${ctx.hms(st.at)}`)
    )
  })

  // ── W3-29 진행 중 예약을 30분 연장(화면) → 옛 종료에 끄지 않음 · 새 종료에 끔 ──
  dialog = await openForm("rsv-seed-1", "extend")
  await dialog.getByRole("button", { name: "연장", exact: true }).click()
  await waitToast(ctx, page, "W3-29 연장 토스트", "늘렸습니다")
  await ctx.closeDialogs(page)
  now = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  const e2 = e1 + 30 * MIN
  ctx.check(
    now.revision === 3 && Date.parse(now.endAt) === e2,
    `W3-29 연장 revision ${now.revision} · ${now.endAt}`
  )
  await ctx.shiftTo(ctx.api, e1 + 1000)
  await ctx.settleRoom(ctx.api, ROOM)
  now = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  const onStill = await powers(ctx)
  ctx.check(
    now.automation.length === 1 &&
      Object.values(onStill).every((p) => p === "on"),
    `W3-29 옛 종료 시각 — 기록 ${now.automation.length} · ${JSON.stringify(onStill)}`
  )
  await ctx.shiftTo(ctx.api, e2 + 1000)
  const en = (await ctx.waitRecords(ctx.api, "rsv-seed-1", 2)).automation[1]
  ctx.check(
    en.kind === "end" && en.revision === 3 && en.commands.length === 3,
    `W3-29 새 종료 기록 ${JSON.stringify(en)}`
  )
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "off")

  // ── W3-32 화면 쪽 확인: 실행 기록에 옛 수정 순번(1)의 기록이 없음 ──
  now = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  ctx.check(
    now.automation.every((r) => r.revision >= 2) && now.automation.length === 2,
    `W3-32 기록 순번 ${now.automation.map((r) => r.revision).join(",")}`
  )
  await ctx.waitFor("W3-32 화면 두 줄(켬 · 끔)", async () => {
    const r = await ctx.dayItem(page, "rsv-seed-1", ROOM)
    return (
      r?.lines.length === 2 &&
      r.lines[0].kind === "on" &&
      r.lines[1].kind === "off"
    )
  })

  // ── W3-27 시작 전에 취소(화면) → 시작 시각을 지나도 기기 · 기록 그대로 ──
  const s3 = ctx.nextSlot(e2 + 30 * MIN)
  const made = (
    await ctx.api.reserve(await ctx.tokenOf(ctx.api, "operator"), {
      roomId: ROOM,
      title: "취소할 예약",
      startAt: ctx.seoulIso(s3),
      endAt: ctx.seoulIso(s3 + 30 * MIN),
    })
  ).reservation
  await ctx.showDayOf(page, ctx.base, made)
  await ctx.waitFor("W3-27 만든 예약이 화면에", async () =>
    Boolean(await ctx.dayItem(page, made.id, ROOM))
  )
  const confirm = await openForm(made.id, "cancel")
  ctx.check(
    ((await confirm.textContent()) ?? "").includes("예약을 취소합니까"),
    "W3-27 취소 확인 글 없음"
  )
  await confirm.getByRole("button", { name: "예약 취소", exact: true }).click()
  await waitToast(ctx, page, "W3-27 취소 토스트", "예약을 취소했습니다")
  await ctx.closeDialogs(page)
  const seqCancel = await seqs(ctx)
  await ctx.shiftTo(ctx.api, s3 + 1000)
  await ctx.settleRoom(ctx.api, ROOM)
  const gone = await ctx.reservationNow(ctx.api, made.id)
  ctx.check(
    gone.cancelled === true && gone.automation.length === 0,
    `W3-27 취소한 예약의 기록 ${JSON.stringify(gone.automation)}`
  )
  ctx.check(
    JSON.stringify(await seqs(ctx)) === JSON.stringify(seqCancel) &&
      Object.values(await powers(ctx)).every((p) => p === "off"),
    "W3-27 취소한 예약 시각에 기기가 바뀜"
  )
  await ctx.waitFor("W3-27 화면 취소됨 · 기록 없음", async () => {
    const r = await ctx.dayItem(page, made.id, ROOM)
    return (
      r?.cancelled === true &&
      r.lines.length === 0 &&
      !r.text.includes("자동으로 켰습니다")
    )
  })
  ctx.note(
    `W3-28 새 시작 ${ctx.hms(st.at)}(r${st.revision}) · W3-29 새 종료 ${ctx.hms(en.at)}(r${en.revision})`
  )
}
