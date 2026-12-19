// 판정 표 09 W3-38 · W3-39 · W3-41 — 서버가 멈춘 경우(플랜 447행 — 로컬에서 simulator를 멈췄다 같은 포트로 다시 띄움 · 크롬)
// 시각 값은 사람이 정할 것 5번(D-026 — 권고대로) · 11번: 예약은 15분 칸(R2)이라 「지금 + 30초 시작」 대신 시험 시계를 다음 15분 칸
// 30초 앞으로 옮긴 뒤 그 칸에 시작 · 40초 멈춤(W3-38). 시작 자동화가 돈 예약(15분)은 끝 30초 앞으로 시계를 옮긴 뒤 70초 멈춤(W3-39)
// 멈춘 동안은 실제 시각으로 기다린다(프로세스가 없으니 시험 시계도 없음) — 실행기가 멈추기 전 시계 옮김을 다시 뜬 서버에 넘긴다
// (REVIEW_CLOCK_OFFSET_MS — scripts/lib/flow-env.mjs) · 이 모듈 하나가 약 2분 반 · W3-81(시작 + 10분을 사이에 두고 멈춤)은 62-rooms-stop-release.mjs
export const name = "W3-38 · W3-39 · W3-41 서버가 멈춘 경우"
export const only = "chromium"

// 만드는 예약은 회의실 C(시드 C는 뜬 때 +120분 — 다음 한 시간 안 칸이 비어 있음 · 회의실 A는 시드 +20분과 겹침)
const ROOM = "room-c"
const AUTO = ["room-c-light-1", "room-c-light-2", "room-c-hvac"]
const SEED_IDS = ["rsv-seed-1", "rsv-seed-2", "rsv-seed-3", "rsv-seed-4"]

const realWait = (ms) => new Promise((r) => setTimeout(r, ms))

async function seedOnly(ctx, where, made) {
  const list = (await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin")))
    .reservations
  ctx.check(
    !list.some((r) => r.id === made.id && r.title === made.title) &&
      list.map((r) => r.id).join(",") === SEED_IDS.join(",") &&
      list.every((r) => r.automation.length === 0 || r.id === "rsv-seed-1"),
    `${where} 다시 띄운 뒤 목록 ${JSON.stringify(list.map((r) => [r.id, r.title, r.automation.length]))}`
  )
  for (const id of AUTO)
    ctx.check(
      (await ctx.deviceNow(ctx.api, id)).state.values.power === "off",
      `${where} ${id}가 시드 처음 상태(꺼짐)가 아님`
    )
  return list
}

/**
 * 다시 띄운 뒤 화면 어디에도 「자동으로 켰습니다/껐습니다」가 없음 — 격자 막대 · 방 넷의 방 상세 · 시드 회의실 A 예약 상세 대화상자
 * (실행 기록 줄은 예약 상세에만 있다 · 다른 시드의 기록이 없음은 seedOnly가 서버 목록으로 봄)
 */
async function noAutoText(ctx, page, where) {
  const bad = []
  for (const b of await ctx.bars(page))
    if (/자동으로 (켰|껐)습니다/.test(`${b.text} ${b.label}`)) bad.push(b.id)
  for (const room of ["room-a", "room-b", "room-c", "room-d"])
    for (const item of await ctx.dayItems(page, room))
      if (/자동으로 (켰|껐)습니다/.test(item.text)) bad.push(item.id)
  const a = await ctx.dayItem(page, "rsv-seed-1", "room-a")
  if (/자동으로 (켰|껐)습니다/.test(a?.text ?? "")) bad.push("rsv-seed-1")
  ctx.check(
    bad.length === 0,
    `${where} 화면에 돌지 않은 자동화 — ${JSON.stringify(bad)}`
  )
}

/** 그 방 상세의 그날 목록에 제목이 없음 */
async function absent(ctx, page, title) {
  for (const room of ["room-a", "room-b", "room-c", "room-d"])
    if ((await ctx.dayItems(page, room)).some((r) => r.text.includes(title)))
      return false
  return !(await ctx.bars(page)).some((b) => b.text.includes(title))
}

export async function run(ctx) {
  const page = (await ctx.open()).page
  await ctx.signIn(page, ctx.base, "operator")
  // ── W3-38 예약 시작 시각을 사이에 두고 서버가 멈춤(시계를 다음 15분 칸 30초 앞으로 → 그 칸 시작 · 40초 멈춤) ──
  const slot38 = await ctx.slotAhead(ctx.api, { lead: 30_000 })
  await ctx.openRooms(page, ctx.base, { date: ctx.seoulDay(slot38) })
  const made38 = (
    await ctx.api.reserve(await ctx.tokenOf(ctx.api, "operator"), {
      roomId: ROOM,
      title: "멈춤 사이 시작",
      startAt: ctx.seoulIso(slot38),
      endAt: ctx.seoulIso(slot38 + 15 * 60_000),
    })
  ).reservation
  await ctx.waitFor("W3-38 만든 예약이 화면에", async () =>
    Boolean(await ctx.dayItem(page, made38.id, ROOM))
  )
  await ctx.sim.stopSim()
  await realWait(40_000)
  await ctx.sim.startSim()
  await ctx.waitRooms(page, 45_000)
  await ctx.showDayOf(page, ctx.base, {
    startAt: ctx.seoulIso(await ctx.serverNow(ctx.api)),
    roomId: ROOM,
  })
  await seedOnly(ctx, "W3-38", made38)
  ctx.check(
    (await ctx.serverNow(ctx.api)) > slot38,
    "W3-38 다시 뜬 서버 시계가 시작 칸을 지나지 않음(시계 넘김)"
  )
  await ctx.waitFor("W3-38 화면 — 만든 예약 없음", () =>
    absent(ctx, page, "멈춤 사이 시작")
  )
  await noAutoText(ctx, page, "W3-38")

  // ── W3-39 시작 자동화가 돈 예약(15분)의 종료 시각을 사이에 두고 멈춤(시계를 끝 30초 앞으로 → 70초 멈춤) ──
  const slot39 = await ctx.slotAhead(ctx.api, { lead: 5_000 })
  const made39 = (
    await ctx.api.reserve(await ctx.tokenOf(ctx.api, "operator"), {
      roomId: ROOM,
      title: "멈춤 사이 종료",
      startAt: ctx.seoulIso(slot39),
      endAt: ctx.seoulIso(slot39 + 15 * 60_000),
    })
  ).reservation
  const ran = (await ctx.waitRecords(ctx.api, made39.id, 1)).automation[0]
  ctx.check(ran.kind === "start", `W3-39 시작 기록 ${ran.kind}`)
  await ctx.showDayOf(page, ctx.base, made39)
  await ctx.waitFor("W3-39 화면 「자동으로 켰습니다」", async () => {
    const r = await ctx.dayItem(page, made39.id, ROOM)
    return r?.lines[0]?.kind === "on"
  })
  // 체크인한 예약으로 — 체크인 전이면 시작 + 10분에 풀림(R5 · CR-06)이 돌아 끝 30초 앞까지 옮기는 사이 기록이 둘이 된다(풀림은 이 줄이 보려는 종료 자동화가 아님)
  await ctx.api.setPeople(ROOM, 1)
  await ctx.waitCheckedIn(ctx.api, made39.id)
  await ctx.shiftTo(ctx.api, Date.parse(made39.endAt) - 30_000)
  const before39 = (await ctx.reservationNow(ctx.api, made39.id)).automation
  ctx.check(
    before39.length === 1,
    `W3-39 멈추기 전에 종료 자동화가 돎 — ${before39.map((x) => x.kind).join(" · ")}`
  )
  await ctx.sim.stopSim()
  await realWait(70_000)
  await ctx.sim.startSim()
  await ctx.waitRooms(page, 45_000)
  await seedOnly(ctx, "W3-39", made39)
  ctx.check(
    (await ctx.serverNow(ctx.api)) > Date.parse(made39.endAt),
    "W3-39 다시 뜬 서버 시계가 종료를 지나지 않음(시계 넘김)"
  )
  await ctx.showDayOf(page, ctx.base, {
    startAt: ctx.seoulIso(await ctx.serverNow(ctx.api)),
  })
  await ctx.waitFor("W3-39 화면 — 앞 세대 예약 · 기록 없음", () =>
    absent(ctx, page, "멈춤 사이 종료")
  )
  await noAutoText(ctx, page, "W3-39")

  // ── W3-41 다시 붙었을 때 W-3 표 = 시드 예약 넷(새 뜬 때 기준) · 화면과 /api/state · /api/reservations가 같음 ──
  const st = await ctx.api.state(await ctx.tokenOf(ctx.api, "admin"))
  const startedAt = Date.parse(st.startedAt)
  const list = (await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin")))
    .reservations
  const rel = Object.fromEntries(
    list.map((r) => [
      r.id,
      Math.round((Date.parse(r.startAt) - startedAt) / 60_000),
    ])
  )
  ctx.check(
    rel["rsv-seed-1"] === 20 &&
      rel["rsv-seed-2"] === -30 &&
      rel["rsv-seed-3"] === 120 &&
      rel["rsv-seed-4"] === 240,
    `W3-41 시드 시각(뜬 때 기준 분) ${JSON.stringify(rel)}`
  )
  await ctx.openRooms(page, ctx.base)
  const cells = await ctx.roomCells(page)
  const want = {
    "room-a": { current: null, next: "rsv-seed-1" },
    "room-b": { current: "rsv-seed-2", next: null },
    "room-c": { current: null, next: "rsv-seed-3" },
    "room-d": { current: null, next: "rsv-seed-4" },
  }
  for (const [room, w] of Object.entries(want))
    ctx.check(
      cells[room]?.current === w.current && cells[room]?.next === w.next,
      `W3-41 방 표 ${room} — ${JSON.stringify(cells[room])}`
    )
  for (const room of st.rooms)
    ctx.check(
      cells[room.id]?.occupancy === room.occupancy.view,
      `W3-41 재실 ${room.id} 화면 ${cells[room.id]?.occupancy} · 서버 ${room.occupancy.view}`
    )
  ctx.note(
    `W3-38 시작 +30초 · 40초 멈춤 · W3-39 켬 ${ctx.hms(ran.at)} · 70초 멈춤 → 시드 넷(뜬 때 ${ctx.hms(st.startedAt)} 기준) · 기기 시드 처음 상태`
  )
}
