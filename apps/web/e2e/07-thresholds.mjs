// 판정 표 07 W1-23 — 임계값을 넘으면 이상 표시(엔진 셋 +3폭)
// 넘기는 길: 검토 모드 시험 약속 「기기 값 넣기」(사람이 정할 것 3번 · D-026). 넣는 값은 core THRESHOLDS에서 — 화면과 시험이 같은 값을 읽는다
// 기대: 넘은 값에 「기준 넘음」 배지(글 — 색만으로 말하지 않음) · notice 이상 요약 · 이상 목록 줄 · 기기 표 이상 칸 · 방 패널 배지 · 돌아오면 모두 풀림
export const name = "W1-23 임계값 이상 표시"

export async function run(ctx) {
  await ctx.calmValues(ctx.api)
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  const T = ctx.THRESHOLDS
  const pm25 = T.pm25.max + 32
  const watts = T.outletWatts.max + 50
  const temperature = T.temperature.max + 2
  const humidity = T.humidity.max + 5
  await ctx.api.setValues("room-a-env", { pm25 })
  await ctx.api.setValues("lounge-outlet-1", { watts })
  await ctx.api.setValues("lounge-env-1", { temperature })
  await ctx.api.setValues("lounge-env-2", { humidity })
  ctx.note(
    `W1-23 넣은 값 회의실 A 미세먼지 ${pm25} · 라운지 콘센트 1 ${watts}W · 라운지 환경 센서 1 ${temperature}℃ · 2 ${humidity}%`
  )

  // 값은 1초마다 조금씩 움직인다(core evolveValues) — 글의 숫자는 꼴로 보고 기준을 넘는지만 본다
  const lines = {
    "회의실 A 환경 센서": /미세먼지 (\d+)㎍\/㎥ · 기준 넘음/,
    "라운지 콘센트 1": /콘센트 전력 ([\d,]+)W · 기준 넘음/,
    "라운지 환경 센서 1": /온도 ([\d.]+)℃ · 기준 넘음/,
    "라운지 환경 센서 2": /습도 ([\d.]+)% · 기준 넘음/,
  }
  await ctx.waitFor("W1-23 이상 목록 넷", async () => {
    const list = await page.locator('[data-part="anomalies"]').innerText()
    const missing = Object.entries(lines).filter(
      ([n, re]) => !(list.includes(n) && re.test(list))
    )
    if (missing.length)
      throw new Error(`없음 ${missing.map(([n]) => n).join(" · ")}`)
    return true
  })
  const list = await page.locator('[data-part="anomalies"]').innerText()
  ctx.check(
    ctx.parseNum(lines["회의실 A 환경 센서"].exec(list)[1]) > T.pm25.max,
    "W1-23 미세먼지 값이 기준 안"
  )
  ctx.check(
    (list.match(/기준 넘음/g) ?? []).length >= 8,
    "W1-23 이상 목록 배지 글이 모자람"
  ) // 줄마다 글 + 배지

  const summary = await page.locator('[data-part="exceed-summary"]').innerText()
  ctx.check(
    /기준을 넘은 값 4개/.test(summary),
    `W1-23 이상 요약 — ${summary.replace(/\s+/g, " ")}`
  )
  const rows = await ctx.deviceRows(page)
  for (const n of Object.keys(lines)) {
    const row = rows.find((r) => r.name === n)
    ctx.check(
      row && lines[n].test(row.alert),
      `W1-23 기기 표 ${n} 이상 칸 — ${row?.alert}`
    )
  }
  const roomA = page.locator(
    '[data-part="room"][data-room="room-a"] [data-part="room-exceed"]'
  )
  ctx.check(
    (await roomA.count()) === 1 &&
      (await roomA.innerText()).includes("기준 넘음"),
    "W1-23 회의실 A 패널 배지 없음"
  )
  await ctx.wide(ctx, page, "W1-23 이상 표시")

  // ── 기준 안으로 돌아오면 풀림 ──
  await ctx.api.setValues("room-a-env", { pm25: 12 })
  await ctx.api.setValues("lounge-outlet-1", { watts: 55 })
  await ctx.api.setValues("lounge-env-1", { temperature: 22 })
  await ctx.api.setValues("lounge-env-2", { humidity: 45 })
  await ctx.waitFor(
    "W1-23 이상 표시가 풀림",
    async () =>
      (await page
        .locator(
          '[data-part="exceed-summary"], [data-part="room-exceed"], [data-part="device-exceed"]'
        )
        .count()) === 0
  )
  ctx.check(
    (await page.locator('[data-part="anomalies"]').innerText()).includes(
      "기준을 넘은 값이 없습니다"
    ),
    "W1-23 이상 목록 빈 글이 없다"
  )
}
