// 판정 표 09 W3-81 — 다시 뜬 뒤 체크인 · 풀림은 안 나(D-010 4번 · 플랜 440 · 447행 · 아래 층 S-59) — 크롬 +3폭
// 풀릴 시각(시작 + 10분)을 사이에 두고 서버가 멈춤: 회의실 C 인원 0으로 체크인 없는 예약을 다음 15분 칸에 만들고 시작을 지난 뒤
// 시계를 풀릴 시각 20초 앞으로 → 30초 멈춤(실제 시각) → 같은 포트로 다시 띄움(시계 옮김은 REVIEW_CLOCK_OFFSET_MS로 이어받음)
// → 다시 뜬 서버 시계는 풀릴 시각을 지났지만 앞 세대 예약 · 풀림 기록이 없고 · 뜬 때 이미 진행 중인 시드 B는 풀리지 않고 「자동화가 실행되지 않았습니다」 그대로 ·
// 「체크인이 없어 예약을 풀었습니다」가 화면 어디에도 없음. 45(시작 · 종료를 사이에 두고 멈춤)와 같은 꼴 · 이 모듈 하나가 약 1분
export const name =
  "W3-81 다시 뜬 뒤 풀림 — 안 나(풀릴 시각을 사이에 두고 멈춤)"
export const only = "chromium"

const ROOM = "room-c"
const SEED_IDS = ["rsv-seed-1", "rsv-seed-2", "rsv-seed-3", "rsv-seed-4"]
const RELEASE_TEXT = "체크인이 없어 예약을 자동 해제했습니다"

const realWait = (ms) => new Promise((r) => setTimeout(r, ms))

export async function run(ctx) {
  const page = (await ctx.open()).page
  await ctx.signIn(page, ctx.base, "operator")
  await ctx.api.setPeople(ROOM, 0)
  const slot = await ctx.slotAhead(ctx.api, { lead: 5_000 })
  const made = (
    await ctx.api.reserve(await ctx.tokenOf(ctx.api, "operator"), {
      roomId: ROOM,
      title: "멈춤 사이 풀림",
      startAt: ctx.seoulIso(slot),
      endAt: ctx.seoulIso(slot + 30 * 60_000),
    })
  ).reservation
  await ctx.shiftTo(ctx.api, slot + 5_000)
  const waiting = await ctx.waitFor("W3-81 체크인 전", async () => {
    const r = await ctx.reservationNow(ctx.api, made.id)
    return r.status === "awaitingCheckIn" ? r : false
  })
  const releaseAt = Date.parse(waiting.releaseAt)
  // 화면을 먼저 열고 시계를 옮긴다 — 풀리기 전 토스트는 예약마다 한 번(localStorage 기록)이라, 옮긴 뒤 열면 옮김 뒤 다시 붙은 앞 화면에
  // 이미 떠 기록된 토스트가 새로 연 화면에는 뜨지 않았다(시계 옮김 뒤 다시 붙기를 기다리게 된 뒤 — 검증기록 13 §11-12)
  await ctx.openRooms(page, ctx.base, { date: ctx.seoulDay(slot) })
  await ctx.shiftTo(ctx.api, releaseAt - 20_000)
  const before = await ctx.reservationNow(ctx.api, made.id)
  ctx.check(
    before.status === "awaitingCheckIn" && before.checkIn === null,
    `W3-81 멈추기 전에 이미 ${before.status}`
  )
  // 풀리기 5분 안 — 만든 사람(운영자)에게 풀리기 전 토스트(W3-76)가 떠 있음
  const soon = `${ctx.seoulHm(slot)} 회의실 C 예약이 5분 뒤 자동 해제됩니다`
  await ctx.waitFor("W3-81 멈추기 전 풀리기 전 토스트", async () =>
    (await ctx.toasts(page)).some((t) => t.text.includes(soon))
  )

  await ctx.sim.stopSim()
  await realWait(30_000)
  await ctx.sim.startSim()
  await ctx.waitRooms(page, 45_000)

  const now = await ctx.serverNow(ctx.api)
  ctx.check(
    now > releaseAt,
    "W3-81 다시 뜬 서버 시계가 풀릴 시각을 지나지 않음(시계 넘김)"
  )
  // 서버 — 시드 넷만 · 풀림 기록 없음 · 뜬 때 이미 진행 중인 시드 B는 풀리지 않음
  const list = (await ctx.api.reservations(await ctx.tokenOf(ctx.api, "admin")))
    .reservations
  ctx.check(
    list.map((r) => r.id).join(",") === SEED_IDS.join(",") &&
      !list.some((r) => r.title === made.title) &&
      list.every(
        (r) =>
          r.status !== "released" &&
          !r.automation.some((a) => a.kind === "release")
      ),
    `W3-81 다시 띄운 뒤 목록 ${JSON.stringify(list.map((r) => [r.id, r.status, r.automation.map((a) => a.kind)]))}`
  )
  const seedB = list.find((r) => r.id === "rsv-seed-2")
  ctx.check(
    seedB.status !== "released" && seedB.checkIn === null,
    `W3-81 시드 B — ${seedB.status} · ${JSON.stringify(seedB.checkIn)}`
  )
  // 앞 세대 예약의 토스트(「체크인」 단추)는 다시 뜬 뒤 닫힘 — 없는 예약을 알리지 않음
  await ctx.waitFor(
    "W3-81 앞 세대 풀리기 전 토스트가 닫힘",
    async () => !(await ctx.toasts(page)).some((t) => t.text.includes(soon))
  )
  // 화면 — 시드 B는 「자동화가 실행되지 않았습니다」 그대로 · 「풀었습니다」 · 「풀림」이 어디에도 없음
  await ctx.showDayOf(page, ctx.base, { startAt: ctx.seoulIso(now) })
  const b = await ctx.waitFor(
    "W3-81 시드 B 막대",
    async () =>
      (await ctx.bars(page)).find((x) => x.id === "rsv-seed-2") ?? false
  )
  ctx.check(
    b.missed && b.status !== "released",
    `W3-81 시드 B 막대 — ${JSON.stringify(b)}`
  )
  const bad = []
  for (const x of await ctx.bars(page))
    if (x.text.includes(RELEASE_TEXT) || x.status === "released")
      bad.push(`막대 ${x.id}`)
  for (const room of ["room-a", "room-b", "room-c", "room-d"])
    for (const item of await ctx.dayItems(page, room))
      if (item.text.includes(RELEASE_TEXT) || item.status === "released")
        bad.push(`방 상세 ${item.id}`)
  for (const id of SEED_IDS) {
    const d = await ctx.dayItem(page, id)
    if (d === undefined) continue
    if (d.text.includes(RELEASE_TEXT)) bad.push(`예약 상세 ${id}`)
    if (id === "rsv-seed-2" && d.missed === null)
      bad.push("시드 B 「자동화가 실행되지 않았습니다」 없음")
  }
  ctx.check(bad.length === 0, `W3-81 화면 — ${bad.join(" · ")}`)
  await ctx.wide(ctx, page, "W3-81 다시 뜬 뒤")
  ctx.note(
    `W3-81 풀릴 시각 ${ctx.hms(ctx.seoulIso(releaseAt))} 20초 앞 · 30초 멈춤 → 다시 뜬 시계 ${ctx.hms(ctx.seoulIso(now))} · 시드 넷 · 풀림 기록 0`
  )
}
