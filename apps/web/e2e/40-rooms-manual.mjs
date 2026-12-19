// 판정 표 09 W3-15 · W3-19 · W3-20 · W3-21 · W3-22 · W3-30 — 손 조작이 자동화보다 앞서는 기간과 풀리는 조건 · 같은 방 자동화 겹침(크롬)
// 손 조작은 운영자가 W-2에서 기기 단추로 한다(진행 중 예약이 있으면 서버가 그 예약에 손 조작을 건다). 시계는 시험 시계 건너뛰기(D-021)
export const name =
  "W3-15 · W3-19 · W3-20 · W3-21 · W3-22 · W3-30 손 조작 기간 · 풀림 · 겹침"
export const only = "chromium"

const ROOM = "room-a"
const LIGHT = "room-a-light-1"
const AUTO = ["room-a-light-1", "room-a-light-2", "room-a-hvac"]
const OTHERS = ["room-a-light-2", "room-a-hvac"]
const MIN = 60_000

const ids = (list) => [...list].sort().join(",")

async function power(ctx, id) {
  return (await ctx.deviceNow(ctx.api, id)).state.values.power
}

async function seqs(ctx, list) {
  const out = {}
  for (const id of list)
    out[id] = (await ctx.deviceNow(ctx.api, id)).state.appliedSeq
  return out
}

/** 운영자가 W-2에서 조명 1을 끔(손 조작) → W-3 그 예약 날로 돌아옴 */
async function turnOffByHand(ctx, page, r) {
  await ctx.openControl(page, ctx.base, LIGHT)
  await ctx.pressFor(page, "turn-off")
  await ctx.waitPower(ctx.api, LIGHT, "off")
  await ctx.showDayOf(page, ctx.base, r)
}

async function waitManual(ctx, page, id, manual) {
  await ctx.waitFor(`${id} 손 조작 ${manual}`, async () => {
    const r = await ctx.dayItem(page, id, ROOM)
    const cell = (await ctx.roomCells(page))[ROOM]
    return (
      (await ctx.reservationNow(ctx.api, id)).manualOverride === manual &&
      r?.manual === manual &&
      (cell?.auto === "manual") === manual
    )
  })
}

export async function run(ctx) {
  await ctx.clearDailyReset(ctx.api, 260)
  const op = () => ctx.tokenOf(ctx.api, "operator")
  const seed = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  const s0 = Date.parse(seed.startAt)
  const e0 = Date.parse(seed.endAt)
  const make = async (title, from, to) =>
    (
      await ctx.api.reserve(await op(), {
        roomId: ROOM,
        title,
        startAt: ctx.seoulIso(from),
        endAt: ctx.seoulIso(to),
      })
    ).reservation
  // 15분 칸에 맞춘 잇단 예약(R2 · R3 끝 = R4 시작)
  const base = ctx.nextSlot(e0)
  const r2 = await make("풀림 확인", base + 30 * MIN, base + 60 * MIN)
  const r3 = await make("앞 예약", base + 90 * MIN, base + 120 * MIN)
  const r4 = await make("뒤 예약", base + 120 * MIN, base + 150 * MIN)

  const page = (await ctx.open()).page
  await ctx.signIn(page, ctx.base, "operator")
  await ctx.showDayOf(page, ctx.base, seed)

  // 시작 → 자동으로 켬
  await ctx.shiftTo(ctx.api, s0 + 1000)
  await ctx.waitRecords(ctx.api, seed.id, 1)
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "on")
  // 체크인을 확인 — W3-19에서 인원을 0으로 넣을 때 시작 + 10분 풀림이 끼어들지 않게(waitCheckedIn 설명)
  await ctx.waitCheckedIn(ctx.api, seed.id)

  // ── W3-15 ② 예약 도중 자동으로 켠 조명 1을 사람이 끔 → 손 조작이 앞섬 ──
  await turnOffByHand(ctx, page, seed)
  await waitManual(ctx, page, seed.id, true)
  const cell = (await ctx.roomCells(page))[ROOM]
  ctx.check(
    cell.autoText.includes("손 조작이 앞섭니다"),
    `W3-15 방 표 자동 제어 상태 — ${cell.autoText}`
  )
  const manualItem = await ctx.dayItem(page, seed.id, ROOM)
  ctx.check(
    manualItem.text.includes("손 조작이 앞섭니다"),
    `W3-15 예약 칸 손 조작 알림 — ${manualItem.text}`
  )
  await ctx.wide(ctx, page, "W3-15 손 조작이 앞섬")

  // ── W3-19 손 조작이 앞서는 동안 재실 0명 10분 끄기도 멈춤(사람이 정할 것 2번 — 권고대로) ──
  const zeroFrom = await ctx.serverNow(ctx.api)
  await ctx.api.setPeople(ROOM, 0)
  await ctx.waitFor("W3-19 인원 0 보고", async () => {
    const o = await ctx.occupancyNow(ctx.api, ROOM)
    return o?.view === "absent"
  })
  // 0명 셈이 끊기지 않게 20초씩 걸어 10분 30초를 넘김(한 번에 건너뛰면 「알 수 없음」으로 셈이 다시 시작 — walkTo 설명)
  await ctx.walkTo(ctx.api, zeroFrom + 10.5 * MIN)
  await ctx.settleRoom(ctx.api, ROOM)
  let now = await ctx.reservationNow(ctx.api, seed.id)
  ctx.check(
    !now.automation.some((a) => a.kind === "emptyOff"),
    `W3-19 손 조작 중 0명 끄기 기록 ${JSON.stringify(now.automation)}`
  )
  for (const id of OTHERS)
    ctx.check((await power(ctx, id)) === "on", `W3-19 손 조작 중 ${id}가 꺼짐`)
  await ctx.api.setPeople(ROOM, null)

  // ── W3-15 · W3-19 끝나기 1분 전까지 건너뛰어도 꺼진 그대로 · 손 조작 남음 ──
  await ctx.shiftTo(ctx.api, e0 - MIN)
  await ctx.settleRoom(ctx.api, ROOM)
  now = await ctx.reservationNow(ctx.api, seed.id)
  ctx.check(
    (await power(ctx, LIGHT)) === "off" &&
      now.manualOverride === true &&
      now.automation.length === 1,
    `W3-15 끝 1분 전 — 조명 1 ${await power(ctx, LIGHT)} · 손 조작 ${now.manualOverride} · 기록 ${now.automation.length}`
  )

  // ── W3-20 풀림 ① 예약 종료 → 손 조작 풀림 · 다음 예약 시작 자동화가 다시 돎 ──
  await ctx.shiftTo(ctx.api, e0 + 1000)
  const end = (await ctx.waitRecords(ctx.api, seed.id, 2)).automation[1]
  now = await ctx.reservationNow(ctx.api, seed.id)
  ctx.check(
    end.kind === "end" &&
      ids(end.commands.map((c) => c.deviceId)) === ids(OTHERS) &&
      ids(end.kept) === LIGHT &&
      now.manualOverride === false,
    `W3-20 종료 기록 ${JSON.stringify(end)} · 손 조작 ${now.manualOverride}`
  )
  await ctx.shiftTo(ctx.api, Date.parse(r2.startAt) + 1000)
  const r2s = (await ctx.waitRecords(ctx.api, r2.id, 1)).automation[0]
  ctx.check(
    r2s.kind === "start" &&
      ids(r2s.commands.map((c) => c.deviceId)) === ids(AUTO),
    `W3-20 다음 예약 시작 기록 ${JSON.stringify(r2s)}`
  )
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "on")

  // ── W3-21 풀림 ② 손 조작 중인 예약을 취소(화면) → 풀림 · 방 표 상태가 바뀜 · 뒤 예약 자동화가 돎 ──
  await turnOffByHand(ctx, page, r2)
  await waitManual(ctx, page, r2.id, true)
  await ctx.openDetail(page, r2.id, ROOM)
  await ctx.detailAction(page, r2.id, "cancel")
  const confirm = page.locator(
    `[data-part="rsv-detail"][data-id="${r2.id}"][data-mode="cancel"]`
  )
  await confirm.waitFor()
  await confirm.getByRole("button", { name: "예약 취소", exact: true }).click()
  await ctx.waitFor(
    "W3-21 취소 대화상자가 상세로",
    async () =>
      (await page
        .locator(
          `[data-part="rsv-detail"][data-id="${r2.id}"][data-mode="detail"]`
        )
        .count()) === 1
  )
  await ctx.closeDialogs(page)
  await ctx.waitFor("W3-21 취소 → 손 조작 풀림", async () => {
    const r = await ctx.reservationNow(ctx.api, r2.id)
    const c = (await ctx.roomCells(page))[ROOM]
    return r.cancelled && r.manualOverride === false && c?.auto === "idle"
  })
  await ctx.shiftTo(ctx.api, Date.parse(r3.startAt) + 1000)
  const r3s = (await ctx.waitRecords(ctx.api, r3.id, 1)).automation[0]
  ctx.check(
    r3s.kind === "start" &&
      ids(r3s.commands.map((c) => c.deviceId)) === LIGHT &&
      ids(r3s.kept) === ids(OTHERS),
    `W3-21 뒤 예약 시작 기록 ${JSON.stringify(r3s)}`
  )
  await ctx.waitPower(ctx.api, LIGHT, "on")

  // ── W3-22 · W3-30 잇단 예약(앞 끝 = 뒤 시작) · 앞 예약 손 조작 중 ──
  await turnOffByHand(ctx, page, r3)
  await waitManual(ctx, page, r3.id, true)
  const seqOthers = await seqs(ctx, OTHERS)
  await ctx.shiftTo(ctx.api, Date.parse(r4.startAt) + 1000)
  const r3e = (await ctx.waitRecords(ctx.api, r3.id, 2)).automation[1]
  const r4s = (await ctx.waitRecords(ctx.api, r4.id, 1)).automation[0]
  // W3-30 앞 종료는 ④대로 그대로 둠 · 뒤 시작은 ①대로 켜진 기기에 명령 없음 · 기록은 예약마다 따로
  ctx.check(
    r3e.kind === "end" && r3e.keptForNext === true && r3e.commands.length === 0,
    `W3-30 앞 종료 기록 ${JSON.stringify(r3e)}`
  )
  ctx.check(
    r4s.kind === "start" &&
      ids(r4s.commands.map((c) => c.deviceId)) === LIGHT &&
      ids(r4s.kept) === ids(OTHERS),
    `W3-22 · W3-30 뒤 시작 기록 ${JSON.stringify(r4s)}`
  )
  await ctx.waitPower(ctx.api, LIGHT, "on")
  // 깜박임 없음 — 켜져 있던 조명 2 · 냉난방에 명령이 가지 않음
  ctx.check(
    JSON.stringify(await seqs(ctx, OTHERS)) === JSON.stringify(seqOthers),
    "W3-30 경계에서 켜진 기기에 명령이 감(깜박임)"
  )
  // W3-22 풀림 ③ — 뒤 예약 시작 뒤 손 조작이 어느 예약에도 없음 · 방 표는 자동 제어 중
  await ctx.showDayOf(page, ctx.base, r4)
  await waitManual(ctx, page, r3.id, false)
  await waitManual(ctx, page, r4.id, false)
  await ctx.waitFor("W3-22 방 표 자동 제어 중", async () => {
    const c = (await ctx.roomCells(page))[ROOM]
    return c?.auto === "active" && c.current === r4.id
  })
  await ctx.waitFor("W3-30 화면 기록 따로", async () => {
    const a = await ctx.dayItem(page, r3.id, ROOM)
    const b = await ctx.dayItem(page, r4.id, ROOM)
    return (
      a?.lines.map((l) => l.kind).join(",") === "on,keptForNext" &&
      b?.lines.map((l) => l.kind).join(",") === "on"
    )
  })
  ctx.note(
    `W3-20 종료 ${ctx.hms(end.at)} · W3-21 뒤 시작 ${ctx.hms(r3s.at)} · W3-30 이어짐 ${ctx.hms(r3e.at)} · 뒤 시작 ${ctx.hms(r4s.at)}`
  )
}
