// 판정 표 09 W3-26 · W3-18 · W3-31 — 「알 수 없음」을 지나면 0명 셈을 다시 시작 · 30초 넘게 늦은 「0명」(순번은 큼)은 표시에 쓰고 끄기 판단에는 쓰지 않음(크롬)
// 늦은 0명은 시나리오 late-zero(0명 보고를 35초 붙잡았다 보냄 — [추가] S-49). 붙잡는 동안 다른 보고가 없어 그 보고의 순번이 가장 크다.
// late-zero는 실제 시각으로 35초를 기다린다(한 번에 건너뛰면 붙잡은 보고보다 1초 보고가 먼저 나가 옛 보고로 거절됨 — 시험 시계 타이머는 옮긴 시각에 한 번씩 돎)
export const name = "W3-26 · W3-18 · W3-31 알 수 없음 뒤 셈 · 늦은 0명"
export const only = "chromium"

const ROOM = "room-a"
const OCC = "room-a-occ"
const AUTO = ["room-a-light-1", "room-a-light-2", "room-a-hvac"]
const MIN = 60_000
const TEN = 10 * MIN

const empties = (r) => r.automation.filter((a) => a.kind === "emptyOff")

async function allOn(ctx) {
  for (const id of AUTO)
    if ((await ctx.deviceNow(ctx.api, id)).state.values.power !== "on")
      return false
  return true
}

export async function run(ctx) {
  await ctx.clearDailyReset(ctx.api, 200)
  const seed = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  const s0 = Date.parse(seed.startAt)
  const e0 = Date.parse(seed.endAt)
  const base = ctx.nextSlot(e0)
  const r2 = (
    await ctx.api.reserve(await ctx.tokenOf(ctx.api, "operator"), {
      roomId: ROOM,
      title: "늦은 0명",
      startAt: ctx.seoulIso(base + 30 * MIN),
      endAt: ctx.seoulIso(base + 90 * MIN),
    })
  ).reservation
  const page = (await ctx.open()).page
  await ctx.signIn(page, ctx.base, "operator")
  await ctx.showDayOf(page, ctx.base, seed)
  await ctx.shiftTo(ctx.api, s0 + 1000)
  await ctx.waitRecords(ctx.api, seed.id, 1)
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "on")
  // 체크인을 확인한 뒤 인원을 0으로 — 체크인이 없으면 시작 + 10분 풀림이 끼어든다(waitCheckedIn 설명)
  await ctx.waitCheckedIn(ctx.api, seed.id)

  // ── W3-26 인원 0 5분 → sensor-silence(60초) → 다시 0명 → 이어진 뒤 10분이 지나야 끔 ──
  const zeroFrom = await ctx.serverNow(ctx.api)
  await ctx.api.setPeople(ROOM, 0)
  await ctx.waitFor("W3-26 인원 0 보고", async () => {
    const o = await ctx.occupancyNow(ctx.api, ROOM)
    return o?.view === "absent"
  })
  await ctx.walkTo(ctx.api, zeroFrom + 5 * MIN)
  await ctx.injectFault(ctx.api, OCC, "sensor-silence")
  const silentAt = await ctx.serverNow(ctx.api)
  await ctx.walkTo(ctx.api, silentAt + 40_000)

  ctx.check(
    (await ctx.occupancyNow(ctx.api, ROOM)).view === "unknown",
    "W3-26 침묵 40초에 알 수 없음이 아님"
  )
  await ctx.walkTo(ctx.api, silentAt + 61_000)

  // 셈은 침묵이 끝난 뒤 첫 새 보고부터 — 그 때는 침묵 끝(silentAt + 60초) 뒤 · back(그 뒤 받은 보고) 앞
  const back = await ctx.settleRoom(ctx.api, ROOM)
  const resumedMin = silentAt + 60_000
  const resumedMax = Date.parse(back.lastOkAt)
  // 앞 5분을 이어 셌다면 zeroFrom + 10분에 껐을 것 — 그 뒤 30초까지 켜진 그대로
  await ctx.walkTo(ctx.api, zeroFrom + TEN + 30_000)
  let now = await ctx.reservationNow(ctx.api, seed.id)
  ctx.check(
    empties(now).length === 0 && (await allOn(ctx)),
    `W3-26 앞 셈을 이음 — 기록 ${JSON.stringify(empties(now))}`
  )
  await ctx.walkTo(ctx.api, resumedMin + TEN - 3000)
  now = await ctx.reservationNow(ctx.api, seed.id)
  ctx.check(
    empties(now).length === 0 && (await allOn(ctx)),
    `W3-26 이어진 뒤 10분 전에 끔 — ${JSON.stringify(empties(now))}`
  )
  await ctx.walkTo(ctx.api, resumedMax + TEN + 3000)
  now = await ctx.waitRecords(ctx.api, seed.id, 2)
  // 끔 기록의 때는 서버가 1초마다 평가한 때(초 버림) — 걸음이 닿은 때가 아니라 기록을 본 때가 상한(D-108)
  const seen26 = await ctx.serverNow(ctx.api)
  const off26 = empties(now)[0]
  const at26 = Date.parse(off26?.at ?? "")
  ctx.check(
    off26 !== undefined &&
      at26 >= Math.floor((resumedMin + TEN) / 1000) * 1000 &&
      at26 <= seen26,
    `W3-26 이어진 뒤 10분 기록 ${JSON.stringify(off26)} · 이어진 때 ${ctx.seoulIso(resumedMin)}-${back.lastOkAt} · 본 때 ${ctx.seoulIso(seen26)}`
  )
  await ctx.api.setPeople(ROOM, null)

  // ── W3-18 · W3-31 ⑤ 30초 넘게 늦은 「0명」 — 표시에는 쓰고 끄기 셈은 그 보고로 시작하지 않음 ──
  await ctx.shiftTo(ctx.api, Date.parse(r2.startAt) + 1000)
  await ctx.waitRecords(ctx.api, r2.id, 1)
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "on")
  await ctx.waitCheckedIn(ctx.api, r2.id)
  await ctx.showDayOf(page, ctx.base, r2)
  await ctx.waitFor("W3-18 재실 있음(3명)", async () => {
    const o = await ctx.occupancyNow(ctx.api, ROOM)
    return o?.view === "present"
  })
  const made = await ctx.serverNow(ctx.api)
  await ctx.injectFault(ctx.api, OCC, "late-zero")
  await ctx.api.setPeople(ROOM, 0)
  // 실제 시각 35초 — 붙잡은 0명 보고가 받아질 때까지
  const arrived = await ctx.waitFor(
    "W3-18 늦은 0명 받음",
    async () => {
      const o = await ctx.occupancyNow(ctx.api, ROOM)
      return o?.view === "absent" && Date.parse(o.lastOkAt) >= made + 34_000
        ? o
        : false
    },
    { timeout: 50_000, every: 250 }
  )
  ctx.check(arrived.count === 0, `W3-18 표시에 늦은 0명 — ${arrived.count}`)
  await ctx.waitFor("W3-18 화면 재실 없음", async () => {
    const c = (await ctx.roomCells(page))[ROOM]
    return c?.occupancy === "absent"
  })
  const arrivedAt = Date.parse(arrived.lastOkAt)
  // 늦은 0명은 셈을 시작하지 않으므로 셈은 그 뒤 첫 새 보고부터 — 그 보고가 받아질 때까지(실제 시각 1초 보고 또는 다음 걸음의 보고).
  // 고치기 전: 받은 때(arrivedAt)부터 10분으로 기대했는데, 첫 걸음이 1초 보고보다 먼저 시계를 옮기면 셈이 25초 늦게 시작해 부하 6번 중 3-4번 빨강
  // (검증기록 — simulator를 프로세스 안에서 띄운 탐침으로 emptySince가 첫 걸음의 보고에서 시작함을 봄)
  const fresh = await ctx.settleRoom(ctx.api, ROOM)
  const countFrom = Date.parse(fresh.lastOkAt)
  // 늦은 보고가 만든 때(made)로 셌다면 made + 10분에 껐을 것 — 그 뒤 20초까지 켜진 그대로
  await ctx.walkTo(ctx.api, made + TEN + 20_000)
  now = await ctx.reservationNow(ctx.api, r2.id)
  ctx.check(
    empties(now).length === 0 && (await allOn(ctx)),
    `W3-18 늦은 0명으로 셈 — ${JSON.stringify(empties(now))}`
  )
  await ctx.walkTo(ctx.api, countFrom + TEN + 3000)
  now = await ctx.waitRecords(ctx.api, r2.id, 2).catch(async (e) => {
    const o = await ctx.occupancyNow(ctx.api, ROOM)
    const r = await ctx.reservationNow(ctx.api, r2.id)
    throw new Error(
      `${e.message} · 재실 ${JSON.stringify(o)} · 지금 ${ctx.seoulIso(await ctx.serverNow(ctx.api))} · 기록 ${JSON.stringify(r.automation)} · 손 조작 ${r.manualOverride}`
    )
  })
  const seen18 = await ctx.serverNow(ctx.api)
  const off18 = empties(now)[0]
  ctx.check(
    off18 !== undefined &&
      Date.parse(off18.at) >= arrivedAt + TEN &&
      Date.parse(off18.at) <= seen18,
    `W3-18 늦은 0명 뒤 새 보고로 10분 기록 ${JSON.stringify(off18)} · 받은 때 ${arrived.lastOkAt} · 새 보고 ${fresh.lastOkAt} · 본 때 ${ctx.seoulIso(seen18)}`
  )
  await ctx.api.setPeople(ROOM, null)
  ctx.note(
    `W3-26 이어진 때 ${ctx.hms(ctx.seoulIso(resumedMin))}-${ctx.hms(back.lastOkAt)} → 끔 ${ctx.hms(off26.at)} · W3-18 만든 때 ${ctx.hms(ctx.seoulIso(made))} · 받은 때 ${ctx.hms(arrived.lastOkAt)} → 끔 ${ctx.hms(off18.at)}`
  )
}
