// 판정 표 09 W3-13 · W3-16 · W3-24 · W3-25 — 재실 0명 10분 끄기(9분 59초까지 켜진 그대로) · 「알 수 없음」 동안 끄지 않음 · 다시 이어진 뒤 옛 보고 거절(크롬)
// 인원은 검토 모드 시험 약속 「방 인원 넣기」 · 센서 침묵 · 옛 보고는 시연용 재실 센서(회의실 A)의 지정 시나리오
// 0명 셈을 이어 재는 동안은 시계를 20초씩 걸어 옮긴다(walkTo — 한 번에 건너뛰면 「알 수 없음」으로 셈이 다시 시작)
export const name =
  "W3-13 · W3-16 · W3-24 · W3-25 재실 0명 10분 · 알 수 없음 · 옛 보고"
export const only = "chromium"

const ROOM = "room-a"
const OCC = "room-a-occ"
const AUTO = ["room-a-light-1", "room-a-light-2", "room-a-hvac"]
const MIN = 60_000
const TEN = 10 * MIN

async function allPower(ctx) {
  const out = {}
  for (const id of AUTO)
    out[id] = (await ctx.deviceNow(ctx.api, id)).state.values.power
  return out
}

const empties = (r) => r.automation.filter((a) => a.kind === "emptyOff")

async function faultLog(ctx) {
  const r = await fetch(`${ctx.sim.simUrl}/api/faults`, {
    headers: {
      authorization: `Bearer ${await ctx.tokenOf(ctx.api, "admin")}`,
    },
  })
  return (await r.json()).log.filter((e) => e.deviceId === OCC)
}

export async function run(ctx) {
  await ctx.clearDailyReset(ctx.api, 200)
  const seed = await ctx.reservationNow(ctx.api, "rsv-seed-1")
  const s0 = Date.parse(seed.startAt)
  const e0 = Date.parse(seed.endAt)
  const r2 = (
    await ctx.api.reserve(await ctx.tokenOf(ctx.api, "operator"), {
      roomId: ROOM,
      title: "센서 침묵",
      startAt: ctx.seoulIso(ctx.nextSlot(e0) + 30 * MIN),
      endAt: ctx.seoulIso(ctx.nextSlot(e0) + 90 * MIN),
    })
  ).reservation
  const page = (await ctx.open()).page
  await ctx.signIn(page, ctx.base, "operator")
  await ctx.showDayOf(page, ctx.base, seed)

  await ctx.shiftTo(ctx.api, s0 + 1000)
  await ctx.waitRecords(ctx.api, seed.id, 1)
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "on")
  // 체크인(시작 뒤 첫 재실 보고)을 확인한 뒤 인원을 0으로 — 체크인이 없으면 시작 + 10분 풀림이 0명 10분 끄기와 겹친다(waitCheckedIn 설명)
  await ctx.waitCheckedIn(ctx.api, seed.id)

  // ── W3-16 · W3-13 ③ 진행 중 예약의 방 인원을 0으로 → 9분 59초까지 켜진 그대로 → 10분에 끔 ──
  const before = await ctx.serverNow(ctx.api)
  await ctx.api.setPeople(ROOM, 0)
  const after = await ctx.serverNow(ctx.api)
  await ctx.waitFor("W3-16 인원 0 보고", async () => {
    const o = await ctx.occupancyNow(ctx.api, ROOM)
    return o?.view === "absent" && o.count === 0
  })
  // 0명이 시작된 때(서버가 받은 첫 0명 보고 — 인원을 넣을 때 곧바로 보고)는 before-after 사이
  await ctx.walkTo(ctx.api, before + TEN - 1500 - (after - before))
  let now = await ctx.reservationNow(ctx.api, seed.id)
  const nearly = await allPower(ctx)
  ctx.check(
    empties(now).length === 0 && Object.values(nearly).every((p) => p === "on"),
    `W3-16 10분 전(9분 58초대) — 기록 ${JSON.stringify(empties(now))} · ${JSON.stringify(nearly)}`
  )
  await ctx.walkTo(ctx.api, after + TEN + 1500)
  now = await ctx.waitRecords(ctx.api, seed.id, 2)
  // 끔 기록의 때는 서버가 1초마다 평가한 때(초 버림) — 걸음이 닿은 때가 아니라 기록을 본 때가 상한(D-108)
  const seen16 = await ctx.serverNow(ctx.api)
  const off = empties(now)[0]
  const offAt = Date.parse(off?.at ?? "")
  ctx.check(
    off !== undefined &&
      off.commands.length === 3 &&
      offAt >= Math.floor((before + TEN) / 1000) * 1000 &&
      offAt <= seen16,
    `W3-16 0명 10분 기록 ${JSON.stringify(off)} · 0명 시작 ${ctx.seoulIso(before)}-${ctx.seoulIso(after)} · 본 때 ${ctx.seoulIso(seen16)}`
  )
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "off")
  await ctx.waitFor("W3-16 화면 「재실 0명 10분이라 껐습니다」", async () => {
    const r = await ctx.dayItem(page, seed.id, ROOM)
    return r?.lines.some(
      (l) =>
        l.kind === "empty" &&
        l.text.includes(`재실 0명 10분이라 껐습니다 ${ctx.hms(off.at)}`)
    )
  })
  await ctx.api.setPeople(ROOM, null)

  // ── W3-24 인원 0 보고 뒤 long-sensor-silence(15분) → 10분 넘게 지나도 끄지 않음 ──
  await ctx.shiftTo(ctx.api, Date.parse(r2.startAt) + 1000)
  await ctx.waitRecords(ctx.api, r2.id, 1)
  for (const id of AUTO) await ctx.waitPower(ctx.api, id, "on")
  await ctx.waitCheckedIn(ctx.api, r2.id)
  await ctx.showDayOf(page, ctx.base, r2)
  const silentFrom = await ctx.serverNow(ctx.api)
  await ctx.api.setPeople(ROOM, 0)
  await ctx.waitFor("W3-24 인원 0 보고", async () => {
    const o = await ctx.occupancyNow(ctx.api, ROOM)
    return o?.view === "absent"
  })
  await ctx.injectFault(ctx.api, OCC, "long-sensor-silence")
  await ctx.walkTo(ctx.api, silentFrom + 12 * MIN)

  const unknown = await ctx.occupancyNow(ctx.api, ROOM)
  now = await ctx.reservationNow(ctx.api, r2.id)
  const held = await allPower(ctx)
  ctx.check(
    unknown.view === "unknown" &&
      empties(now).length === 0 &&
      Object.values(held).every((p) => p === "on"),
    `W3-24 침묵 12분 — ${unknown.view} · 기록 ${JSON.stringify(empties(now))} · ${JSON.stringify(held)}`
  )
  await ctx.waitFor("W3-24 화면 「알 수 없음」 · 안 끔 안내", async () => {
    const c = (await ctx.roomCells(page))[ROOM]
    return (
      c?.occupancy === "unknown" &&
      c.occupancyText.includes(
        "알 수 없음인 동안에는 재실 0명 자동 끄기가 실행되지 않습니다"
      )
    )
  })

  // ── W3-25 침묵이 끝난 뒤 새 보고(순번 큼)로 표시가 돌아옴 · 0명 셈은 새로(앞 12분을 잇지 않음) ──
  await ctx.walkTo(ctx.api, silentFrom + 15 * MIN + 2000)

  const back = await ctx.settleRoom(ctx.api, ROOM)
  now = await ctx.reservationNow(ctx.api, r2.id)
  ctx.check(
    back.view === "absent" && empties(now).length === 0,
    `W3-25 이어진 뒤 — ${back.view} · 기록 ${JSON.stringify(empties(now))}`
  )
  await ctx.waitFor("W3-25 화면 재실 없음으로 돌아옴", async () => {
    const c = (await ctx.roomCells(page))[ROOM]
    return c?.occupancy === "absent"
  })
  // 곧 late-old-report로 앞 순번 보고(2명)가 늦게 와도 거절 · 표시 그대로(0명)
  await ctx.api.setPeople(ROOM, 2)
  await ctx.waitFor("W3-25 2명 보고", async () => {
    const o = await ctx.occupancyNow(ctx.api, ROOM)
    return o?.view === "present" && o.count === 2
  })
  await ctx.injectFault(ctx.api, OCC, "late-old-report")
  await ctx.api.setPeople(ROOM, 0)
  await ctx.waitFor("W3-25 0명 보고", async () => {
    const o = await ctx.occupancyNow(ctx.api, ROOM)
    return o?.view === "absent" && o.count === 0
  })
  // 붙잡힌 옛 보고(2명)는 시계를 옮긴 그때 1초 보고 다음에 온다(타이머는 기한 차례). 그다음 1초 보고(새 순번 · 0명)가
  // 곧 덮으므로, 옮긴 직후 다음 보고가 올 때까지 재실을 거듭 읽어 한 번이라도 2명이면 옛 보고를 받은 것이다
  // (settleRoom 뒤 한 번 읽기는 새 보고가 덮은 뒤라 거절 여부를 가리지 못했다 — 위반 주입으로 확인)
  await ctx.api.shift(5_500)
  const shiftedAt = await ctx.serverNow(ctx.api)
  const seen = []
  await ctx.waitFor("W3-25 옛 보고 다음 1초 보고", async () => {
    const o = await ctx.occupancyNow(ctx.api, ROOM)
    seen.push(o?.count)
    return o !== undefined && Date.parse(o.lastOkAt) >= shiftedAt + 1000
  })
  ctx.check(
    !seen.includes(2),
    `W3-25 옛 보고(2명)를 받아들임 — 읽은 인원 ${JSON.stringify(seen)}`
  )
  await ctx.settleRoom(ctx.api, ROOM)
  const resent = (await faultLog(ctx)).filter(
    (e) => e.step.kind === "lateOldReport"
  )
  const kept = await ctx.occupancyNow(ctx.api, ROOM)
  ctx.check(
    resent.length === 1 && kept.view === "absent" && kept.count === 0,
    `W3-25 옛 보고 뒤 — ${kept.view} ${kept.count} · 장애 기록 ${JSON.stringify(resent)}`
  )
  await ctx.waitFor("W3-25 화면 재실 없음 그대로", async () => {
    const c = (await ctx.roomCells(page))[ROOM]
    return c?.occupancy === "absent"
  })
  await ctx.api.setPeople(ROOM, null)
  ctx.note(
    `W3-16 0명 시작 ${ctx.hms(ctx.seoulIso(before))} → 끔 ${ctx.hms(off.at)} · W3-24 침묵 12분 안 끔 · W3-25 ${resent[0]?.condition ?? ""}`
  )
}
