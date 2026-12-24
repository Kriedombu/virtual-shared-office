// 판정 표 10 AD-12 · AD-13 · AD-14 · AD-18 · AD-20 · AD-21 · AD-22 — 화면 A-1 서버 상태 기본(엔진 셋 +3폭 · AD-14 · AD-21은 크롬)
// AD-12 「초기화 회차 3f9a…」 · 「hh:mm:ss에 시작했습니다」 = 같은 때 /api/state의 generation · startedAt · 시각은 한국 시간(브라우저 시간대 America/Los_Angeles — 점검 10)
// AD-13 문구 둘(플랜 452행 그대로)이 A-1에 늘 보임
// AD-14 「재시작되면 돌아가는 것」 = 플랜 3장 3번 표(README 표) — 권한 · 단말 · 예약은 초기 데이터로 복구 · 명령 기록 · 제어 기록 · 오늘 회의실 사용 집계 · 자동화 기록 · 사용자 토큰 · 장애 주입은 삭제됨
// AD-18 「다음 매일 되돌림 04:00(한국 시간)」 · 「마지막 되돌림 hh:mm:ss」 = startedAt
// AD-20 빈 「켜진 장애 주입이 없습니다」 → 시연용 기기에 지정 시나리오를 켬(web이 부르는 POST /api/faults) → 기기 · 시나리오 · 켠 시각(log의 처음 걸린 때)
// AD-21 「활성 연결 n」 = 서버 연결 목록 수(GET /api/admin/status) · 다른 문맥(web)이 붙고 떨어지면 따라 바뀜
// AD-22 기기 · 시연용 기기 타일 = /api/state의 기기 수 · demo 표시 수
export const name = "AD-12 - AD-14 · AD-18 · AD-20 - AD-22 A-1 서버 상태 기본"

const REVERTS = [
  ["권한(역할 · 담당 구역)", "초기 데이터로 복구"],
  ["단말 등록", "초기 데이터로 복구"],
  ["예약", "초기 데이터로 복구"],
  ["자동화 규칙", "초기 데이터로 복구"],
  ["승인형 제안", "초기 데이터로 복구"],
  ["명령 기록", "삭제됨"],
  // 제어 기록 · 오늘 회의실 사용 집계(D-083 — 서버 메모리 · README 「다시 뜬 뒤」 표와 같음)
  ["제어 기록", "삭제됨"],
  ["오늘 회의실 사용 집계", "삭제됨"],
  ["자동화 기록", "삭제됨"],
  ["사용자 토큰", "삭제됨"],
  ["장애 주입", "삭제됨"],
]

/** 활성 연결 타일의 수 */
async function connectionsShown(ctx, page) {
  const t = await ctx.statusTile(page, "활성 연결")
  const m = /활성 연결\s*(\d+)/.exec(t ?? "")
  return m ? Number(m[1]) : null
}

export async function run(ctx) {
  const { page } = await ctx.open({ timezoneId: "America/Los_Angeles" })
  await ctx.adminSignIn(page, ctx.base, "admin")
  const admin = await ctx.tokenOf(ctx.api, "admin")

  // ── AD-12 세대 · 시작 시각(한국 시간) ──
  const st = await ctx.api.state(admin)
  const short = `${st.generation.slice(0, 4)}…`
  const hms = ctx.hms(st.startedAt)
  ctx.check(
    st.startedAt.endsWith("+09:00"),
    `AD-12 startedAt이 한국 시간 꼴 아님 ${st.startedAt}`
  )
  const gen = await ctx.statusTile(page, "초기화 회차")
  ctx.check(
    gen === `초기화 회차 ${short}`,
    `AD-12 세대 타일 ${gen} · 기대 ${short}`
  )
  const started = await ctx.statusTile(page, "시작 시각")
  ctx.check(
    started === `시작 시각 ${hms}`,
    `AD-12 시작 시각 타일 ${started} · 기대 ${hms}`
  )
  const body = await ctx.bodyText(page)
  ctx.check(
    body.includes(`초기화 회차 ${short} · ${hms}에 시작했습니다`),
    `AD-12 헤더 meta 「초기화 회차 ${short} · ${hms}에 시작했습니다」 없음`
  )
  // 브라우저 시간대가 한국이 아닌지(겨울 1월 기준 UTC와의 차 — 로스앤젤레스 480분 · 서울 -540분)
  const offset = await page.evaluate(() =>
    new Date(2026, 0, 1).getTimezoneOffset()
  )
  ctx.check(offset !== -540, `AD-12 브라우저가 한국 시간대로 돎(${offset})`)
  ctx.note(
    `AD-12 브라우저 UTC 차 ${offset}분(America/Los_Angeles) · startedAt ${st.startedAt} → 화면 ${hms}`
  )

  // ── AD-13 문구 둘 ──
  const note = await page.locator('[data-part="changes-note"]').innerText()
  for (const line of ctx.CHANGES_NOTE)
    ctx.check(note.includes(line), `AD-13 문구 없음 — ${line}`)

  // ── AD-18 되돌리기 ──
  const rollback = (
    await page.locator('[data-part="rollback"]').innerText()
  ).replace(/\s+/g, " ")
  ctx.check(
    rollback.includes("다음 매일 되돌림 04:00(한국 시간)"),
    `AD-18 다음 매일 되돌림 — ${rollback}`
  )
  ctx.check(
    rollback.includes(`마지막 되돌림 ${hms}`),
    `AD-18 마지막 되돌림 ${hms} — ${rollback}`
  )

  // ── AD-22 기기 타일 ──
  const all = st.devices.length
  const demo = st.devices.filter((d) => d.demo).length
  const devices = await ctx.statusTile(page, "기기")
  const demoTile = await ctx.statusTile(page, "시연용 기기")
  ctx.check(
    devices === `기기 ${all}대`,
    `AD-22 기기 타일 ${devices} · 기대 ${all}대`
  )
  ctx.check(
    demoTile === `시연용 기기 ${demo}대`,
    `AD-22 시연용 기기 타일 ${demoTile} · 기대 ${demo}대`
  )

  // ── AD-20 빈 → 시나리오를 켬 ──
  const faults = page.locator('[data-part="faults"]')
  await page.locator('[data-part="faults-empty"]').waitFor()
  ctx.check(
    (await faults.innerText()).includes("켜진 장애 주입이 없습니다"),
    "AD-20 빈 글"
  )
  await ctx.wide(ctx, page, "AD-12 · AD-20 빈")
  const board = await ctx.api.faults(admin)
  const target = board.active[0].deviceId
  const scenario = board.scenarios.find((x) => x.name === "drop-and-return")
  ctx.check(scenario !== undefined, "AD-20 시나리오 drop-and-return 없음")
  await ctx.api.fault(admin, target, scenario.name)
  await ctx.waitFor("AD-20 켠 장애가 패널에", async () => {
    const t = await faults.innerText()
    return t.includes(target) && t.includes(scenario.label)
  })
  // 첫 단계가 걸리면(그 기기의 다음 보고) log의 처음 걸린 때가 켠 시각으로
  const logged = await ctx.waitFor(
    "AD-20 log에 첫 단계",
    async () => {
      const b = await ctx.api.faults(admin)
      return b.log.find((e) => e.deviceId === target)
    },
    { timeout: 20_000 }
  )
  await ctx.waitFor("AD-20 켠 시각 = log의 처음 걸린 때", async () =>
    (await faults.innerText()).includes(ctx.hms(logged.at))
  )
  const rows = await page
    .locator('[data-part="faults"] [data-row-id]')
    .evaluateAll((els) => els.filter((e) => e.checkVisibility()).length)
  ctx.check(rows === 1, `AD-20 켠 장애 하나에 ${rows}줄(기대 1)`)
  // 같은 기기 · 같은 시나리오의 기록이 둘이 되어도 한 줄(처음 걸린 때) — log가 하나뿐일 때만 세면 묶음을 풀어도 초록이었다(위반 주입 2026-12-19)
  // 같은 시나리오를 한 번 더 켜고 끊김 10초를 시계로 건너뛰어 돌아온 기기의 다음 보고에서 둘째 기록이 걸리게 한다
  await ctx.api.fault(admin, target, scenario.name)
  const twoLogged = page.waitForResponse(
    async (r) =>
      /\/api\/faults$/.test(new URL(r.url()).pathname) &&
      r.ok() &&
      (await r.json()).log.filter((e) => e.deviceId === target).length >= 2,
    { timeout: 30_000 }
  )
  await ctx.api.shift(11_000)
  await twoLogged
  // 둘째 기록을 받은 응답이 그려질 때까지 — 다음 다시 받기(2초 간격) 응답이 오면 앞 응답은 그려져 있다
  await page.waitForResponse(
    (r) => /\/api\/faults$/.test(new URL(r.url()).pathname),
    { timeout: 10_000 }
  )
  const rows2 = await page
    .locator('[data-part="faults"] [data-row-id]')
    .evaluateAll((els) => els.filter((e) => e.checkVisibility()).length)
  ctx.check(
    rows2 === 1,
    `AD-20 같은 장애 기록 둘이 ${rows2}줄(기대 1 — 처음 걸린 때)`
  )
  ctx.check(
    (await faults.innerText()).includes(ctx.hms(logged.at)),
    "AD-20 기록이 둘이 된 뒤 켠 시각이 처음 걸린 때가 아님"
  )
  await ctx.wide(ctx, page, "AD-20 장애 기록")
  ctx.note(
    `AD-20 ${target}에 ${scenario.name} → log 처음 걸린 때 ${ctx.hms(logged.at)}(${logged.condition})`
  )

  // ── AD-14 재시작되면 돌아가는 것(크롬) ──
  if (ctx.engine === "chromium") {
    const items = await page
      .locator('[data-part="reverts"] dt, [data-part="reverts"] dd')
      .allInnerTexts()
    const pairs = []
    for (let i = 0; i + 1 < items.length; i += 2)
      pairs.push([items[i].trim(), items[i + 1].trim()])
    ctx.check(
      JSON.stringify(pairs) === JSON.stringify(REVERTS),
      `AD-14 표와 다름 — ${JSON.stringify(pairs)}`
    )
  }

  // ── AD-21 활성 연결 = 서버 연결 목록 · 다른 문맥이 붙고 떨어지면 따라 바뀜(크롬) ──
  if (ctx.engine === "chromium") {
    const n0 = (await ctx.adminStatus(ctx.sim.simUrl, admin)).connections
    await ctx.waitFor(
      "AD-21 활성 연결 = 서버 목록",
      async () => (await connectionsShown(ctx, page)) === n0
    )
    const { page: web, context: webContext } = await ctx.open()
    await ctx.signIn(web, ctx.bases.web, "user")
    await ctx.waitFor(
      "AD-21 다른 문맥이 붙어 +1",
      async () => (await connectionsShown(ctx, page)) === n0 + 1
    )
    const n1 = (await ctx.adminStatus(ctx.sim.simUrl, admin)).connections
    ctx.check(n1 === n0 + 1, `AD-21 서버 목록 ${n1} · 기대 ${n0 + 1}`)
    await webContext.close()
    await ctx.waitFor(
      "AD-21 다른 문맥이 떨어져 -1",
      async () => (await connectionsShown(ctx, page)) === n0
    )
    ctx.note(`AD-21 활성 연결 ${n0} → web 문맥 붙음 ${n0 + 1} → 닫음 ${n0}`)
  }
}
