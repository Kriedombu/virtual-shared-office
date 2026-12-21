// 판정 표 09 W3-35 · W3-36 · W3-49 · W3-81 — 다시 뜬 뒤의 처리(안 나) · 앞 세대 기록을 되살리지 않음 · 다시 맞추는 중 ·
// 뜬 때보다 앞선 풀릴 시각은 돌지 않음(엔진 셋 +3폭)
// W3-35: 뜬 때 이미 진행 중인 시드 예약(회의실 B)은 「자동화가 실행되지 않았습니다」 · 기기는 시드 처음 상태 · 뜬 뒤 시각이 오는 시드(회의실 A)는 돎
// W3-36 · W3-49: 자동화가 돌고 예약을 만들고 바꾼 뒤 관리자 「초기화」 → 다시 맞추는 중(/api/state를 붙잡아 봄) → 새 세대 응답 그대로
export const name =
  "W3-35 · W3-36 · W3-49 · W3-81 다시 뜬 뒤 · 앞 세대 · 다시 맞추는 중 · 앞선 풀림"

const hm = (iso) => /T(\d{2}:\d{2})/.exec(iso)?.[1]

async function missedSeedB(ctx, page, where) {
  const seed = await ctx.reservationNow(ctx.api, "rsv-seed-2")
  await ctx.showDayOf(page, ctx.base, seed)
  const want = `서버가 재시작되어 ${hm(seed.startAt)} 예약의 자동화가 실행되지 않았습니다`
  await ctx.waitFor(
    `${where} 회의실 B 「자동화가 실행되지 않았습니다」`,
    async () => {
      // 격자 막대 경고 글 · 예약 상세 대화상자(automation-missed) · 행 머리 자동 제어 상태
      const bar = (await ctx.bars(page)).find((b) => b.id === "rsv-seed-2")
      const r = await ctx.dayItem(page, "rsv-seed-2", "room-b")
      const c = (await ctx.roomCells(page))["room-b"]
      return (
        bar?.missed === true &&
        bar.text.includes("자동화가 실행되지 않았습니다") &&
        r?.missed?.includes(want) === true &&
        r.lines.length === 0 &&
        c?.auto === "missed" &&
        c.autoText.includes("자동화가 실행되지 않았습니다")
      )
    }
  )
  // W3-81 뜬 때 이미 지난 풀릴 시각(시작 + 10분)은 돌지 않음 — 풀리지 않고 「돌지 않았습니다」 그대로 · 풀림 기록 · 글 없음
  const now = await ctx.reservationNow(ctx.api, "rsv-seed-2")
  const shown = await ctx.dayItem(page, "rsv-seed-2", "room-b")
  ctx.check(
    now.status !== "released" &&
      !now.automation.some((a) => a.kind === "release") &&
      shown.statusText !== "자동 해제" &&
      !shown.text.includes("체크인이 없어 예약을 자동 해제했습니다"),
    `W3-81 ${where} 회의실 B 풀림 — 상태 ${now.status} · 기록 ${JSON.stringify(now.automation.map((a) => a.kind))} · 화면 ${shown.statusText}`
  )
  return seed
}

export async function run(ctx) {
  const page = (await ctx.open()).page
  await ctx.signIn(page, ctx.base, "operator")

  // ── W3-35 회의실 B — 안 나: 켜지 않고 「돌지 않았습니다」 ──
  const seedB = await missedSeedB(ctx, page, "W3-35")
  for (const id of ["room-b-light-1", "room-b-light-2", "room-b-hvac"])
    ctx.check(
      (await ctx.deviceNow(ctx.api, id)).state.values.power === "off",
      `W3-35 ${id}가 시드 처음 상태(꺼짐)가 아님`
    )
  ctx.check(
    seedB.automation.length === 0,
    `W3-35 회의실 B 기록 ${JSON.stringify(seedB.automation)}`
  )
  await ctx.wide(ctx, page, "W3-35 자동화가 실행되지 않았습니다")

  // 뜬 뒤 시각이 오는 회의실 A 시드는 시각이 되면 돎
  const seedA = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  await ctx.shiftTo(ctx.api, Date.parse(seedA.startAt) + 1000)
  const ranA = (await ctx.waitRecords(ctx.api, "rsv-seed-1", 1)).automation[0]
  ctx.check(ranA.kind === "start", `W3-35 회의실 A 시작 기록 ${ranA.kind}`)
  await ctx.showDayOf(page, ctx.base, seedA)
  await ctx.waitFor("W3-35 회의실 A 「자동으로 켰습니다」", async () => {
    const r = await ctx.dayItem(page, "rsv-seed-1", "room-a")
    return r?.lines[0]?.kind === "on" && r.missed === null
  })

  // ── W3-36 앞 세대에 만든 예약 · 바꾼 시각 · 실행 기록 ──
  const op = await ctx.tokenOf(ctx.api, "operator")
  // 시각은 15분 칸(R2) — 지금 + 70분 뒤 첫 칸 · 시드 C는 30분 뒤 첫 칸으로(길이 그대로)
  const later = ctx.nextSlot((await ctx.serverNow(ctx.api)) + 70 * 60_000)
  const made = (
    await ctx.api.reserve(op, {
      roomId: "room-a",
      title: "앞 세대 예약",
      startAt: ctx.seoulIso(later),
      endAt: ctx.seoulIso(later + 30 * 60_000),
    })
  ).reservation
  const seedC = await ctx.reservationNow(ctx.api, "rsv-seed-3")
  const movedC = ctx.nextSlot(Date.parse(seedC.startAt) + 30 * 60_000)
  await ctx.api.retime(op, "rsv-seed-3", {
    startAt: ctx.seoulIso(movedC),
    endAt: ctx.seoulIso(
      movedC + Date.parse(seedC.endAt) - Date.parse(seedC.startAt)
    ),
  })
  const before = await ctx.api.state(await ctx.tokenOf(ctx.api, "admin"))

  // ── W3-49 다시 맞추는 중 — 세대가 바뀐 뒤의 /api/state를 붙잡아 그 단계를 화면에서 봄 ──
  const hold = await ctx.holdRoute(page, "**/api/state")
  await ctx.api.adminReset(await ctx.tokenOf(ctx.api, "admin"))
  await page
    .locator('[data-part="syncing"]')
    .waitFor({ timeout: 20_000 })
    .catch(() => {
      throw new Error("W3-49 다시 맞추는 중을 거치지 않음")
    })
  await ctx.wide(ctx, page, "W3-49 다시 맞추는 중")
  await hold.release()
  await page
    .locator('[data-part="generation-changed"]')
    .waitFor({ timeout: 20_000 })
  await ctx.waitRooms(page)
  const after = await ctx.api.state(await ctx.tokenOf(ctx.api, "admin"))
  ctx.check(
    after.generation !== before.generation,
    `W3-36 세대 그대로 ${after.generation}`
  )

  // 새 세대 응답 그대로 — 만든 예약 없음 · 바꾼 시각 없음 · 앞 세대 기록 없음
  const list = (await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin")))
    .reservations
  const newA = list.find((r) => r.id === "rsv-seed-1")
  const newC = list.find((r) => r.id === "rsv-seed-3")
  ctx.check(
    !list.some((r) => r.id === made.id || r.title === "앞 세대 예약") &&
      newA.automation.length === 0 &&
      newC.revision === 1 &&
      Date.parse(newC.startAt) !== movedC,
    `W3-36 새 세대 목록 ${JSON.stringify(list.map((r) => [r.id, r.revision, r.startAt, r.automation.length]))}`
  )
  await ctx.showDayOf(page, ctx.base, newA)
  await ctx.waitFor("W3-36 화면 — 앞 세대 기록 · 예약 없음", async () => {
    const items = await ctx.dayItems(page, "room-a")
    const a = await ctx.dayItem(page, "rsv-seed-1", "room-a")
    return (
      a !== undefined &&
      a.lines.length === 0 &&
      a.revision === 1 &&
      !items.some((r) => r.text.includes("앞 세대 예약")) &&
      !(await ctx.bars(page)).some((b) => b.text.includes("앞 세대 예약"))
    )
  })

  // ── W3-49 세대가 바뀐 뒤 지난 시드 예약(회의실 B)에 「돌지 않았습니다」 ──
  await missedSeedB(ctx, page, "W3-49")
  await ctx.wide(ctx, page, "W3-49 세대 바뀐 뒤")
  ctx.note(
    `W3-35 회의실 B ${hm(seedB.startAt)} 돌지 않음 · 회의실 A 켬 ${ctx.hms(ranA.at)} · W3-36 세대 ${before.generation} → ${after.generation}`
  )
}
