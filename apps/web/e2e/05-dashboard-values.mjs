// 판정 표 07 W1-16 · W1-17 · W1-18 · W1-19 · W1-29 · W1-61 — W-1 값(엔진 셋 +3폭)
// 값을 같은 때로 견주려고 시험 시계를 잠깐 멈추고(1초 보고가 멈춤) 화면 타일 · 방 패널이 그때의 /api/state에서 따로 계산한 값과 같아질 때까지 기다린 뒤 다시 흐르게 한다
// W1-16 전력 사용량 = 콘센트 watts 합 ÷ 1000(소수 한 자리) · 추이 차트 요약의 지금 값도 같음 · 1초마다 점이 늚
// W1-17 연결된 기기 n/60 = 끊김이 아닌 기기 수 · W1-18 평균 온습도 · 미세먼지와 방마다 값 · W1-19 시드 기본 인원(3)인 방은 「재실 있음」
// W1-29 기본 — 1초마다 「마지막 갱신」이 오름 · notice 「서버 연결」
// W1-61 방 카드 「기기 n대 · 끊김 m대」 · 「지금 예약」 = 같은 때 /api/state에서 따로 센 값(지금 = 가장 늦은 기기 보고 · [시작, 끝) 안 · 취소 · 풀림 · 끝남 아님)
//   시드 예약(뜬 때 -30-+30분 회의실 B · +20-+80분 회의실 A) + REST로 만든 예약(회의실 C) 뒤 시계 건너뛰기
export const name = "W1-16-W1-19 · W1-29 · W1-61 W-1 값"

const MIN = 60_000
const CLOSED = new Set(["cancelled", "released", "ended"])

/** /api/state 한 벌 → 방마다 화면이 보여야 할 「기기 n대 · 끊김 m대」 · 「지금 예약」 글(판정 기준 — 화면 코드를 가져다 쓰지 않는다) */
function expectRooms(ctx, state) {
  const at = (d) =>
    d.state === null ? undefined : Date.parse(d.state.lastReportAt)
  const latest = Math.max(
    ...state.devices.map(at).filter((x) => x !== undefined)
  )
  const hhmm = (iso) => /T(\d{2}:\d{2})/.exec(iso)[1]
  return state.rooms.map((room) => {
    const ds = state.devices.filter((d) => d.roomId === room.id)
    const stale = ds.filter(
      (d) => at(d) === undefined || latest - at(d) > ctx.DEVICE_STALE_MS
    ).length
    const now = state.reservations
      .filter(
        (r) =>
          r.roomId === room.id &&
          !r.cancelled &&
          !CLOSED.has(r.status) &&
          Date.parse(r.startAt) <= latest &&
          latest < Date.parse(r.endAt)
      )
      .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0]
    return {
      id: room.id,
      count: `기기 ${ds.length}대 · 끊김 ${stale}대`,
      reservation:
        now === undefined
          ? "지금 예약 없음"
          : `${now.title} · ${hhmm(now.endAt)}까지`,
    }
  })
}

/** W1-61 — 시계를 멈춘 때의 화면 방 카드 = 그때의 /api/state */
async function roomsSameAsState(ctx, page, what) {
  const token = await ctx.tokenOf(ctx.api, "admin")
  await ctx.api.freeze()
  try {
    let rooms
    await ctx.waitFor(what, async () => {
      rooms = expectRooms(ctx, await ctx.api.state(token))
      const bad = []
      for (const r of rooms) {
        const text = (await ctx.roomText(page, r.id)) ?? ""
        const squash = text.replace(/\s+/g, "")
        if (!squash.includes(r.count.replace(/\s+/g, "")))
          bad.push(`${r.id} ${r.count} — ${text}`)
        if (!squash.includes(`지금예약${r.reservation.replace(/\s+/g, "")}`))
          bad.push(`${r.id} 지금 예약 ${r.reservation} — ${text}`)
      }
      if (bad.length) throw new Error(bad.join(" · "))
      return true
    })
    return rooms
  } finally {
    await ctx.api.resume()
  }
}

/** 시계를 멈추고 화면이 그때의 /api/state와 같아질 때까지 — 같으면 그 기대 값 */
async function sameAsState(ctx, page, what) {
  // 토큰은 견줄 때마다 새로 — 시계를 15분 넘게 옮기면 앞 토큰은 끝난다
  const token = await ctx.tokenOf(ctx.api, "admin")
  await ctx.api.freeze()
  try {
    let e
    await ctx.waitFor(what, async () => {
      e = ctx.expectBoard(await ctx.api.state(token))
      const diff = ctx.tileDiff(await ctx.tiles(page), e)
      if (diff.length) throw new Error(diff.join(" · "))
      return true
    })
    return { expect: e, state: await ctx.api.state(token) }
  } finally {
    await ctx.api.resume()
  }
}

const roomValue = (text, label, value) =>
  new RegExp(`${label} ?${value.replace(".", "\\.")}`).test(text)

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")

  // ── W1-29 기본 ──
  const h0 = await ctx.headerLine(page)
  ctx.check(h0?.startsWith("1초마다 갱신 · 마지막 갱신"), `W1-29 보조 줄 ${h0}`)
  await ctx.waitFor("W1-29 마지막 갱신이 오름", async () => {
    const h = await ctx.headerLine(page)
    return h !== h0 && h?.startsWith("1초마다 갱신")
  })
  ctx.check(
    (await ctx.modeOf(page)) === "server",
    "W1-29 연결 모드가 서버 연결이 아님"
  )
  ctx.check(
    (await page.locator('[data-part="connection"]').innerText()).includes(
      "서버 연결"
    ),
    "W1-29 「서버 연결」 글이 없다"
  )
  const chartPoints = async () =>
    Number(
      /최근 (\d+)번 갱신/.exec(
        await page.locator('[data-part="power-chart"]').innerText()
      )?.[1] ?? 0
    )
  const p0 = await chartPoints()
  await ctx.waitFor(
    "W1-16 추이 차트 점이 늚",
    async () => (await chartPoints()) > p0
  )
  await ctx.wide(ctx, page, "W1-29 기본")

  // ── W1-16 · W1-17 · W1-18 타일 = /api/state ──
  const { expect: e, state } = await sameAsState(
    ctx,
    page,
    "W1-16-W1-18 타일 = /api/state"
  )
  ctx.check(e.total === 60, `W1-17 관리자 기기 수 ${e.total}`)
  const chart = await page.locator('[data-part="power-chart"]').innerText()
  ctx.check(
    chart.includes(`지금 ${ctx.num(e.powerKw)} kW`),
    `W1-16 추이 요약의 지금 값 — ${chart.slice(0, 80)}`
  )
  // 방 패널 값 — 그 방 환경 센서
  for (const room of state.rooms) {
    const env = state.devices.find(
      (d) => d.roomId === room.id && d.kind === "envSensor"
    )?.state?.values
    const text = await ctx.roomText(page, room.id)
    if (!env || !text) throw new Error(`W1-18 ${room.id} 방 패널 · 센서 없음`)
    ctx.check(
      roomValue(text, "온도", `${ctx.num(ctx.round1(env.temperature))}℃`),
      `W1-18 ${room.id} 온도 ${env.temperature} — ${text}`
    )
    ctx.check(
      roomValue(text, "습도", `${ctx.num(ctx.round1(env.humidity))}%`),
      `W1-18 ${room.id} 습도 ${env.humidity} — ${text}`
    )
    ctx.check(
      roomValue(text, "미세먼지", `${Math.round(env.pm25)}㎍/㎥`),
      `W1-18 ${room.id} 미세먼지 ${env.pm25} — ${text}`
    )
  }
  ctx.note(
    `W1-16-W1-18 시계를 멈춘 때 전력 ${e.powerKw} kW · 연결 ${e.connected}/${e.total} · 평균 ${e.temperature}℃ ${e.humidity}% ${e.pm25}㎍/㎥`
  )

  // ── W1-61 방 카드 — 뜬 때: 회의실 B 시드 예약(-30-+30분)만 진행 중 ──
  const r0 = await roomsSameAsState(ctx, page, "W1-61 방 카드 = /api/state")
  ctx.check(
    r0.find((r) => r.id === "room-b")?.reservation.startsWith("입주 상담"),
    `W1-61 회의실 B 시드 예약이 지금 예약이 아님 — ${JSON.stringify(r0)}`
  )
  ctx.note(
    `W1-61 뜬 때 ${r0.map((r) => `${r.id} ${r.count} · ${r.reservation}`).join(" / ")}`
  )

  // ── W1-19 시드 기본 인원 — 회의실 A 예약 시작(뜬 때 + 20분) 자동화가 인원 3을 넣음 ──
  await ctx.api.shift(21 * 60_000)
  await ctx.waitLive(page, 30_000)
  await ctx.waitFor("W1-19 회의실 A 재실 있음", async () =>
    (await ctx.roomText(page, "room-a"))?.includes("재실 있음")
  )
  const after = await sameAsState(ctx, page, "W1-19 재실 있는 방 = /api/state")
  const occA = after.state.rooms.find((r) => r.id === "room-a").occupancy
  ctx.check(
    occA.view === "present" && occA.count === 3,
    `W1-19 회의실 A 서버 재실 ${JSON.stringify(occA)}`
  )
  ctx.check(
    after.expect.occupied >= 1,
    `W1-19 재실 있는 방 ${after.expect.occupied}`
  )
  ctx.note(
    `W1-19 시계 +21분 → 회의실 A 예약 시작 · 인원 ${occA.count} · 재실 있는 방 ${after.expect.occupied}/${after.expect.roomCount}`
  )

  // ── W1-61 REST로 만든 예약(회의실 C — 시드 +120분 앞) → 시계 건너뛰기 → 지금 예약 ──
  const now = await ctx.serverNow(ctx.api)
  const start = Math.ceil(now / (15 * MIN)) * 15 * MIN + 15 * MIN
  const made = (
    await ctx.api.reserve(await ctx.tokenOf(ctx.api, "admin"), {
      roomId: "room-c",
      title: "W1-61 지금 예약",
      startAt: ctx.seoulIso(start),
      endAt: ctx.seoulIso(start + 30 * MIN),
    })
  ).reservation
  await ctx.api.shift(start + 1000 - now)
  await ctx.waitLive(page, 30_000)
  const r1 = await roomsSameAsState(
    ctx,
    page,
    "W1-61 REST 예약 뒤 방 카드 = /api/state"
  )
  const c = r1.find((r) => r.id === "room-c")
  ctx.check(
    c?.reservation.startsWith("W1-61 지금 예약"),
    `W1-61 회의실 C 지금 예약이 만든 예약이 아님 — ${c?.reservation} · 만든 예약 ${made.id}`
  )
  ctx.note(
    `W1-61 +시계 ${r1.map((r) => `${r.id} ${r.count} · ${r.reservation}`).join(" / ")}`
  )

  // ── W1-61 끊긴 기기도 기기 수에 든다 — 회의실 A 재실 센서 침묵(sensor-silence) + 6초 → 「끊김 1대」 ──
  await ctx.api.fault(
    await ctx.tokenOf(ctx.api, "admin"),
    "room-a-occ",
    "sensor-silence"
  )
  await ctx.api.shift(6_000)
  const r2 = await roomsSameAsState(
    ctx,
    page,
    "W1-61 끊긴 기기 뒤 방 카드 = /api/state"
  )
  const a = r2.find((r) => r.id === "room-a")
  ctx.check(
    /끊김 1대/.test(a?.count ?? ""),
    `W1-61 회의실 A 끊긴 기기가 하나가 아님 — ${a?.count}`
  )
}
