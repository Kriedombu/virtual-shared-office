// 판정 표 07 W1-19 · W1-20 · W1-21 — 재실 셋(엔진 셋 +3폭)
// 인원은 검토 모드 시험 약속 「방 인원 넣기」(사람이 정할 것 6번) · 침묵은 시연용 재실 센서(회의실 A)에 sensor-silence(60초) · 시간은 시험 시계 건너뛰기
// W1-20 침묵 30초 넘음 → 「알 수 없음 · 마지막 정상 보고 hh:mm:ss」(0명 · 재실 없음으로 보이지 않음) · 성공 + 경고 요약에 그 방 · 침묵이 끝나면 다시 「재실 있음」
// W1-21 인원 0 → 「재실 없음」(알 수 없음과 다른 글 · 다른 tone)
export const name = "W1-19-W1-21 재실 셋"

const toneOf = (page, room) =>
  page.evaluate(
    (id) =>
      document
        .querySelector(
          `[data-part="room"][data-room="${id}"] [data-slot="status-badge"]`
        )
        ?.getAttribute("data-tone") ?? null,
    room
  )

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  const admin = await ctx.tokenOf(ctx.api, "admin")

  // ── W1-19 인원 2 → 재실 있음 ──
  await ctx.api.setPeople("room-a", 2)
  await ctx.waitFor("W1-19 회의실 A 재실 있음", async () =>
    (await ctx.roomText(page, "room-a"))?.includes("재실 있음")
  )
  const presentTone = await toneOf(page, "room-a")

  // ── W1-20 침묵 → 30초 넘음 → 알 수 없음 ──
  await ctx.api.fault(admin, "room-a-occ", "sensor-silence")
  await ctx.api.shift(31_000)
  await ctx.waitFor("W1-20 회의실 A 알 수 없음", async () =>
    (await ctx.roomText(page, "room-a"))?.includes("알 수 없음")
  )
  const st = await ctx.api.state(admin)
  const occ = st.rooms.find((r) => r.id === "room-a").occupancy
  ctx.check(occ.view === "unknown", `W1-20 서버 재실 ${JSON.stringify(occ)}`)
  const lastOk = ctx.hms(occ.lastOkAt)
  const roomA = await ctx.roomText(page, "room-a")
  ctx.check(
    roomA.includes(`마지막 정상 보고 ${lastOk}`),
    `W1-20 마지막 정상 보고 ${lastOk} — ${roomA}`
  )
  ctx.check(
    !/재실 없음|0명/.test(roomA),
    `W1-20 알 수 없음이 0명 · 재실 없음으로 보인다 — ${roomA}`
  )
  const warn = await page.locator('[data-part="partial-warning"]').innerText()
  ctx.check(
    warn.includes(`회의실 A 재실 알 수 없음 · 마지막 정상 보고 ${lastOk}`),
    `W1-20 성공 + 경고 요약 — ${warn}`
  )
  const unknownTone = await toneOf(page, "room-a")
  await ctx.wide(ctx, page, "W1-20 알 수 없음")
  ctx.note(
    `W1-20 sensor-silence(60초) · 시계 +31초 → 알 수 없음 · 마지막 정상 보고 ${lastOk}`
  )

  // ── 침묵이 끝나면 다시 재실 있음 ──
  await ctx.api.shift(30_000)
  await ctx.waitFor("W1-20 침묵이 끝나 재실 있음", async () =>
    (await ctx.roomText(page, "room-a"))?.includes("재실 있음")
  )
  // 시계를 30초 옮기면 기기 60대의 보고가 한꺼번에 몰려와, 다 닿기 전 한 그림에서는 몇 대가 늦어 보일 수 있다 → 풀릴 때까지 기다림(09 W1-35와 같은 꼴)
  await ctx.waitFor(
    "W1-20 침묵이 끝나 경고 요약이 풀림",
    async () =>
      (await page.locator('[data-part="partial-warning"]').count()) === 0
  )

  // ── W1-21 인원 0 → 재실 없음 ──
  await ctx.api.setPeople("room-b", 0)
  await ctx.waitFor("W1-21 회의실 B 재실 없음", async () =>
    (await ctx.roomText(page, "room-b"))?.includes("재실 없음")
  )
  const absentTone = await toneOf(page, "room-b")
  ctx.check(
    new Set([presentTone, unknownTone, absentTone]).size === 3,
    `W1-21 tone이 셋으로 갈리지 않음 — 있음 ${presentTone} · 알 수 없음 ${unknownTone} · 없음 ${absentTone}`
  )
  await ctx.wide(ctx, page, "W1-21 재실 없음")
}
