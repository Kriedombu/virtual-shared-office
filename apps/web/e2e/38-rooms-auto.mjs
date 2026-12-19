// 판정 표 09 W3-11 · W3-12 · W3-14 · W3-17 · W3-34 · W3-47(①) — 예약 시작 · 종료 자동 제어 · 시작 때 이미 켜진 기기 · 종료 때 다음 예약 · 실행 기록은 서버 기록만(크롬 +3폭)
// 시계는 시험 시계 건너뛰기(shiftMs — D-021). 회의실 A 기기 중 자동화가 다루는 것은 조명 둘 · 냉난방(콘센트 · 센서는 건드리지 않음)
// 새 예약 시각은 15분 칸(R2 — ctx.nextSlot) · 다음 예약 간격 15분 = 그대로(NEXT_RESERVATION_KEEP_MS 포함) · 30분 이상 = 끔
export const name =
  "W3-11 · W3-12 · W3-14 · W3-17 · W3-34 예약 시작 · 종료 자동 제어"
export const only = "chromium"

const ROOM = "room-a"
const AUTO = ["room-a-light-1", "room-a-light-2", "room-a-hvac"]
const UNTOUCHED = ["room-a-outlet-1", "room-a-outlet-2"]
const MIN = 60_000

const ids = (cmds) => cmds.map((c) => c.deviceId).sort()

async function powers(ctx, list) {
  const out = {}
  for (const id of list)
    out[id] = (await ctx.deviceNow(ctx.api, id)).state.values.power
  return out
}

/** 예약 상세 대화상자의 그 예약 실행 기록이 n줄이 될 때까지(REST 2초 받기 — 대화상자를 연 채 다시 읽음) */
async function linesOf(ctx, page, id, n) {
  await ctx.closeDialogs(page)
  await ctx.showDayOf(page, ctx.base, await ctx.reservationNow(ctx.api, id))
  await ctx.openDetail(page, id, ROOM)
  const r = await ctx.waitFor(`${id} 화면 실행 기록 ${n}줄`, async () => {
    const d = await ctx.readDetail(page, id)
    return d.lines.length >= n ? d : false
  })
  await ctx.closeDialogs(page)
  return r
}

export async function run(ctx) {
  await ctx.clearDailyReset(ctx.api, 240)
  // 토큰은 15분 — 시계를 옮기므로 부를 때마다 새로
  const op = () => ctx.tokenOf(ctx.api, "operator")
  const seed = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  const t1 = Date.parse(seed.startAt)
  const page = (await ctx.open()).page
  await ctx.signIn(page, ctx.base, "operator")
  await ctx.showDayOf(page, ctx.base, seed)

  // ── W3-34 시작 전: 서버 기록이 없으면 실행 기록 칸은 「없음」 ──
  const before = await ctx.dayItem(page, "rsv-seed-1", ROOM)
  ctx.check(
    before.lines.length === 0 &&
      before.text.includes("서버가 남긴 실행 기록이 없습니다"),
    `W3-34 시작 전 실행 기록 — ${before.text}`
  )
  const startOff = await powers(ctx, AUTO)
  ctx.check(
    Object.values(startOff).every((p) => p === "off"),
    `W3-11 시작 전 기기 ${JSON.stringify(startOff)}`
  )
  const outletSeq = {}
  for (const id of UNTOUCHED)
    outletSeq[id] = (await ctx.deviceNow(ctx.api, id)).state.appliedSeq

  // ── W3-34 서버 기록을 감춘 응답(예약 시각은 지남) → 화면이 「켰습니다」를 미루어 말하지 않음 ──
  const hide = async (route) => {
    if (route.request().method() !== "GET") return route.fallback()
    const res = await route.fetch()
    const body = await res.json()
    for (const r of body.reservations) r.automation = []
    await route.fulfill({ response: res, json: body })
  }
  await page.route(/\/api\/reservations$/, hide)
  // 상세 대화상자를 연 채로 시각을 지남(닫힌 대화상자는 글이 DOM에 없어 저절로 통과 — 판정 표 W3-34 증거)
  await ctx.openDetail(page, "rsv-seed-1", ROOM)

  // ── W3-11 시작까지 건너뛰기 → 조명 둘 · 냉난방 켬 ──
  await ctx.shiftTo(ctx.api, t1 + 1000)
  const started = await ctx.waitRecords(ctx.api, "rsv-seed-1", 1)
  const rec = started.automation[0]
  ctx.check(
    rec.kind === "start" &&
      JSON.stringify(ids(rec.commands)) === JSON.stringify([...AUTO].sort()) &&
      rec.kept.length === 0,
    `W3-11 시작 기록 ${JSON.stringify(rec)}`
  )
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "on")
  for (const id of UNTOUCHED)
    ctx.check(
      (await ctx.deviceNow(ctx.api, id)).state.appliedSeq === outletSeq[id],
      `W3-11 ${id}에 명령이 감`
    )
  // 기록을 감춘 동안: 예약은 진행 중이지만 「자동으로 켰습니다」가 없음
  await ctx.waitFor("W3-34 진행 중 표시", async () => {
    const cells = await ctx.roomCells(page)
    return cells[ROOM]?.current === "rsv-seed-1"
  })
  // 대화상자도 진행 중 상태로 다시 그려진 뒤(목록 다시 받기) 읽음
  const hidden = await ctx.waitFor(
    "W3-34 상세 대화상자가 진행 중",
    async () => {
      const d = await ctx.readDetail(page, "rsv-seed-1")
      return d.status !== "scheduled" ? d : false
    }
  )
  ctx.check(
    hidden.lines.length === 0 && !hidden.text.includes("자동으로 켰습니다"),
    `W3-34 기록 없이 「켰습니다」 — ${hidden.text}`
  )
  await page.unroute(/\/api\/reservations$/, hide)

  // 서버 기록이 오면 그 at 시각으로 — 연 대화상자에 그대로 나타남
  const shown = await ctx.waitFor("W3-34 연 대화상자에 서버 기록", async () => {
    const d = await ctx.readDetail(page, "rsv-seed-1")
    return d.lines.length >= 1 ? d : false
  })
  ctx.check(
    shown.lines[0].kind === "on" &&
      shown.lines[0].text.includes(`자동으로 켰습니다 ${ctx.hms(rec.at)}`),
    `W3-11 · W3-34 화면 기록 — ${JSON.stringify(shown.lines)}`
  )
  await ctx.wide(ctx, page, "W3-11 시작 자동 제어")
  await ctx.closeDialogs(page)

  // W-2 기기 표시도 보고대로 켜짐
  await ctx.openControl(page, ctx.base, "room-a-hvac")
  await ctx.waitFor("W3-11 W-2 냉난방 켜짐", async () => {
    const s = await ctx.shownPower(page, "room-a-hvac")
    return s.plan === "on" && s.detail === "on"
  })
  await ctx.waitFor("W3-11 W-2 조명 2 켜짐", async () => {
    const s = await ctx.shownPower(page, "room-a-light-2")
    return s.plan === "on"
  })

  // ── W3-12 다음 예약이 15분 안에 없을 때 종료 → 끔 ──
  await ctx.openRooms(page, ctx.base, { date: seed.startAt.slice(0, 10) })
  await ctx.shiftTo(ctx.api, Date.parse(seed.endAt) + 1000)
  const ended = await ctx.waitRecords(ctx.api, "rsv-seed-1", 2)
  const end = ended.automation[1]
  ctx.check(
    end.kind === "end" &&
      end.keptForNext !== true &&
      JSON.stringify(ids(end.commands)) === JSON.stringify([...AUTO].sort()),
    `W3-12 종료 기록 ${JSON.stringify(end)}`
  )
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "off")
  const endLines = await linesOf(ctx, page, "rsv-seed-1", 2)
  ctx.check(
    endLines.lines[1].kind === "off" &&
      endLines.lines[1].text.includes(`자동으로 껐습니다 ${ctx.hms(end.at)}`),
    `W3-12 화면 기록 — ${JSON.stringify(endLines.lines)}`
  )

  // ── W3-14 ① 시작 전에 사람이 켜 둔 기기는 그대로 ──
  const e1 = Date.parse(seed.endAt)
  const s2 = ctx.nextSlot(e1 + 20 * MIN)
  const r2 = (
    await ctx.api.reserve(await op(), {
      roomId: ROOM,
      title: "켜 둔 방",
      startAt: ctx.seoulIso(s2),
      endAt: ctx.seoulIso(s2 + 30 * MIN),
    })
  ).reservation
  // 끝난 뒤 빈 방의 재실 0명 10분 검사를 먼저 지나게(꺼진 기기뿐이라 기록 없음) — 그 뒤 켠 조명이 0명 끄기에 꺼지지 않게
  await ctx.shiftTo(ctx.api, e1 + 12 * MIN)
  await ctx.settleRoom(ctx.api, ROOM)
  await ctx.openControl(page, ctx.base, "room-a-light-1")
  await ctx.pressFor(page, "turn-on")
  await ctx.waitPower(ctx.api, "room-a-light-1", "on")
  const seqKept = (await ctx.deviceNow(ctx.api, "room-a-light-1")).state
    .appliedSeq
  await ctx.openRooms(page, ctx.base, { date: r2.startAt.slice(0, 10) })
  await ctx.shiftTo(ctx.api, Date.parse(r2.startAt) + 1000)
  const r2s = (await ctx.waitRecords(ctx.api, r2.id, 1)).automation[0]
  ctx.check(
    r2s.kind === "start" &&
      JSON.stringify(ids(r2s.commands)) ===
        JSON.stringify(["room-a-hvac", "room-a-light-2"]) &&
      JSON.stringify(r2s.kept) === JSON.stringify(["room-a-light-1"]),
    `W3-14 시작 기록 ${JSON.stringify(r2s)}`
  )
  await ctx.waitPower(ctx.api, "room-a-light-2", "on")
  await ctx.waitPower(ctx.api, "room-a-hvac", "on")
  ctx.check(
    (await ctx.deviceNow(ctx.api, "room-a-light-1")).state.appliedSeq ===
      seqKept,
    "W3-14 켜 둔 조명 1에 명령이 감(appliedSeq 오름)"
  )
  const keptLine = (await linesOf(ctx, page, r2.id, 1)).lines[0]
  ctx.check(
    keptLine.kind === "on" &&
      keptLine.text.includes(`자동으로 켰습니다 ${ctx.hms(r2s.at)}`) &&
      keptLine.text.includes("이미 켜져 있던 기기는 그대로 두었습니다"),
    `W3-14 · W3-47 화면 「그대로 두었습니다」 — ${keptLine.text}`
  )
  await ctx.wide(ctx, page, "W3-14 이미 켜진 기기")

  // ── W3-17 (나) 다음 예약이 15분 안에 없음 → 사람이 켠 조명 1까지 끔 ──
  await ctx.shiftTo(ctx.api, Date.parse(r2.endAt) + 1000)
  const r2e = (await ctx.waitRecords(ctx.api, r2.id, 2)).automation[1]
  ctx.check(
    r2e.kind === "end" &&
      JSON.stringify(ids(r2e.commands)) === JSON.stringify([...AUTO].sort()),
    `W3-17(나) 종료 기록 ${JSON.stringify(r2e)}`
  )
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "off")

  // ── W3-17 (가) 다음 예약이 끝에서 15분 안(15분 뒤 — 15분 칸에서 가장 가까운 간격) → 끝나도 그대로 · 「다음 예약이 이어져」 ──
  const e2 = Date.parse(r2.endAt)
  const s3 = ctx.nextSlot(e2 + 20 * MIN)
  const r3 = (
    await ctx.api.reserve(await op(), {
      roomId: ROOM,
      title: "앞 예약",
      startAt: ctx.seoulIso(s3),
      endAt: ctx.seoulIso(s3 + 30 * MIN),
    })
  ).reservation
  const r4 = (
    await ctx.api.reserve(await op(), {
      roomId: ROOM,
      title: "뒤 예약",
      startAt: ctx.seoulIso(s3 + 45 * MIN),
      endAt: ctx.seoulIso(s3 + 75 * MIN),
    })
  ).reservation
  await ctx.shiftTo(ctx.api, Date.parse(r3.startAt) + 1000)
  await ctx.waitRecords(ctx.api, r3.id, 1)
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "on")
  await ctx.shiftTo(ctx.api, Date.parse(r3.endAt) + 1000)
  const r3e = (await ctx.waitRecords(ctx.api, r3.id, 2)).automation[1]
  ctx.check(
    r3e.kind === "end" && r3e.keptForNext === true && r3e.commands.length === 0,
    `W3-17(가) 종료 기록 ${JSON.stringify(r3e)}`
  )
  await ctx.settleRoom(ctx.api, ROOM)
  const stillOn = await powers(ctx, AUTO)
  ctx.check(
    Object.values(stillOn).every((p) => p === "on"),
    `W3-17(가) 끝나도 그대로 — ${JSON.stringify(stillOn)}`
  )
  const nextLine = (await linesOf(ctx, page, r3.id, 2)).lines[1]
  ctx.check(
    nextLine.kind === "keptForNext" &&
      nextLine.text.includes(
        `다음 예약이 이어져 그대로 두었습니다 ${ctx.hms(r3e.at)}`
      ),
    `W3-17(가) 화면 — ${nextLine.text}`
  )
  // 뒤 예약 시작 — 모두 이미 켜져 있어 명령 없이 기록만
  await ctx.shiftTo(ctx.api, Date.parse(r4.startAt) + 1000)
  const r4s = (await ctx.waitRecords(ctx.api, r4.id, 1)).automation[0]
  ctx.check(
    r4s.kind === "start" &&
      r4s.commands.length === 0 &&
      JSON.stringify([...r4s.kept].sort()) === JSON.stringify([...AUTO].sort()),
    `W3-17(가) 뒤 예약 시작 기록 ${JSON.stringify(r4s)}`
  )
  const allKept = (await linesOf(ctx, page, r4.id, 1)).lines[0]
  ctx.check(
    allKept.kind === "kept" &&
      allKept.text.includes(
        `이미 켜져 있던 기기는 그대로 두었습니다 ${ctx.hms(r4s.at)}`
      ),
    `W3-17(가) 뒤 예약 화면 — ${allKept.text}`
  )
  ctx.note(
    `W3-11 켬 ${ctx.hms(rec.at)} · W3-12 끔 ${ctx.hms(end.at)} · W3-14 그대로 ${r2s.kept.join(",")} · W3-17 이어짐 ${ctx.hms(r3e.at)}`
  )
}
