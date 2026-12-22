// 판정 표 07 W1-60 — 이상 기록 상태 열(크롬 +3폭)
// /api/anomalies를 page.route로 붙잡아: 로딩(그 칸만 스켈레톤) · 오류 500 · 끊김(그 칸만 「이상 기록을 받지 못했습니다」 + 다시 시도 — 타일 · 다른 패널은 그대로)
//   · 빈 목록(두 묶음의 빈 글) · 401 한 번(새 토큰을 받아 다시 — 목록이 그려짐)
// simulator 멈춤 → 로컬 시뮬레이션: 「지금」은 브라우저 안 값 · 확인 단추 없음 · 「오늘 해소됨」 자리에 「서버에 다시 연결되면 보입니다」 · 서버에 다시 받지 않음
// 다시 띄움 → 로컬 줄을 버리고 서버 기록 · 관리자 처음 상태로(세대 바뀜) → 이상 기록이 비고 확인 표시도 없음
// 갈래마다 문맥을 닫는다 — 한 사용자의 실시간 연결 수 한도(simulator connections.ts perUser 5)를 넘으면 다음 문맥이 서버에 붙지 못한다
export const name = "W1-60 이상 기록 상태 열"
export const only = "chromium"

const SENSOR = "room-a-env"

const part = (page, p) => page.locator(`[data-part="${p}"]`)

/** 그 칸만 바뀌고 다른 패널은 그대로인지 — 타일 · 전력 추이 · 기기 표가 보이고 페이지 전체 오류가 없음 */
async function othersIntact(ctx, page, where) {
  ctx.check(
    (await ctx.tiles(page)).connected?.of === 60,
    `W1-60 ${where} 타일이 그대로가 아니다`
  )
  for (const p of ["power-chart", "devices", "threshold-help"])
    ctx.check(
      (await part(page, p).count()) === 1,
      `W1-60 ${where} ${p} 패널이 없다`
    )
  ctx.check(
    (await part(page, "state-failed").count()) === 0,
    `W1-60 ${where} 페이지 전체 오류가 됐다`
  )
}

export async function run(ctx) {
  // ── 로딩 ──
  {
    const { page, context } = await ctx.open()
    const hold = await ctx.holdRoute(page, "**/api/anomalies")
    await ctx.signIn(page, ctx.base, "admin")
    await ctx.openAnomalies(page)
    await part(page, "anomalies-loading").waitFor()
    await othersIntact(ctx, page, "로딩")
    await ctx.wide(ctx, page, "W1-60 로딩")
    await hold.release()
    await part(page, "anomalies-now").waitFor()
    await context.close()
  }

  // ── 오류 500 · 끊김 → 그 칸만 · 다시 시도 ──
  for (const [kind, fail] of [
    [
      "500",
      (route) =>
        route.fulfill({
          status: 500,
          contentType: "application/problem+json",
          body: JSON.stringify({ status: 500, code: "INTERNAL", title: "x" }),
        }),
    ],
    ["끊김", (route) => route.abort("connectionreset")],
  ]) {
    const { page, context } = await ctx.open()
    // 실패는 「다시 시도」 단추에 포인터가 내려앉을 때까지 둔다 — 시험 쪽에서 먼저 풀면 2초 다시 받기가
    // 단추를 누르기 전에 목록을 되살려 단추가 사라진다(부하 10번 중 1번 — 누르기 시간 초과)
    let failing = true
    await page.exposeFunction("__vsoRetryPressed", () => {
      failing = false
    })
    await page.route("**/api/anomalies", (route) =>
      failing ? fail(route) : route.fallback()
    )
    await ctx.signIn(page, ctx.base, "admin")
    await ctx.openAnomalies(page)
    const failed = part(page, "anomalies-failed")
    await failed.waitFor()
    ctx.check(
      (await failed.innerText()).includes("이상 기록을 받지 못했습니다"),
      `W1-60 ${kind} 오류 글`
    )
    ctx.check(
      (await part(page, "anomalies")
        .locator('[data-part="anomalies-failed"]')
        .count()) === 1,
      `W1-60 ${kind} 오류가 이상 목록 칸 밖`
    )
    await othersIntact(ctx, page, kind)
    if (kind === "500") await ctx.wide(ctx, page, "W1-60 오류")
    const retry = failed.getByRole("button", { name: "다시 시도" })
    // 실패한 다시 받기마다 단추가 새로 그려질 수 있어 문서에 붙인다
    await page.evaluate(() =>
      document.addEventListener(
        "pointerdown",
        (e) => {
          const button = e.target.closest?.("button")
          if (button?.closest('[data-part="anomalies-failed"]'))
            window.__vsoRetryPressed()
        },
        { capture: true }
      )
    )
    await retry.click()
    await ctx.waitFor(`W1-60 ${kind} 다시 시도 단추를 눌렀다`, () => !failing)
    await part(page, "anomalies-now").waitFor()
    await context.close()
  }

  // ── 빈 목록 ──
  {
    const { page, context } = await ctx.open()
    await page.route("**/api/anomalies", (route) =>
      ctx.rewriteJson(route, (body) => ({
        generation: body.generation,
        anomalies: [],
      }))
    )
    await ctx.signIn(page, ctx.base, "admin")
    await ctx.openAnomalies(page)
    await part(page, "anomalies-now").waitFor()
    const text = await part(page, "anomalies").innerText()
    for (const want of [
      "지금 기준을 넘은 값이 없습니다",
      "오늘 해소된 값이 없습니다",
      "기준을 넘은 값 0건",
    ])
      ctx.check(text.includes(want), `W1-60 빈 — 「${want}」 없음`)
    await ctx.wide(ctx, page, "W1-60 빈")
    await context.close()
  }

  // ── 401 한 번 → 새 토큰으로 다시 ──
  {
    const { page, context } = await ctx.open()
    const logins = []
    page.on("request", (r) => {
      if (r.url().endsWith("/api/login")) logins.push(Date.now())
    })
    let first = true
    // 기준은 401을 돌려준 그 순간의 로그인 수 — 대시보드는 로그인 직후 이상 기록을 받으므로 401 · 새 토큰 받기가
    // signIn 안에서 이미 끝날 수 있다(signIn 뒤에 잰 기준은 그 새 로그인을 품어 「받지 않았다」로 잘못 셈 · CI c5a9bf5 · D-072)
    let atReject = -1
    await page.route("**/api/anomalies", (route) => {
      if (!first) return route.fallback()
      first = false
      atReject = logins.length
      return route.fulfill({
        status: 401,
        contentType: "application/problem+json",
        body: JSON.stringify({ status: 401, code: "UNAUTHORIZED", title: "x" }),
      })
    })
    await ctx.signIn(page, ctx.base, "admin")
    await ctx.openAnomalies(page)
    await part(page, "anomalies-now").waitFor()
    ctx.check(!first, "W1-60 401 바꿔치기가 걸리지 않았다")
    ctx.check(
      (await part(page, "anomalies-failed").count()) === 0,
      "W1-60 401 뒤 오류가 남았다"
    )
    ctx.check(
      atReject >= 0 && logins.length > atReject,
      "W1-60 401 뒤 새 토큰을 받지 않았다"
    )
    await context.close()
  }

  // ── 로컬 시뮬레이션 → 다시 띄움 ──
  await ctx.calmValues(ctx.api)
  const { page } = await ctx.open()
  const polls = []
  page.on("request", (r) => {
    if (/\/api\/anomalies$/.test(r.url())) polls.push(Date.now())
  })
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openAnomalies(page)
  const high = ctx.THRESHOLDS.pm25.max + 40
  await ctx.api.setValues(SENSOR, { pm25: high })
  await ctx.waitFor("W1-60 서버 기록 줄", async () =>
    (await ctx.anomalyText(page)).includes("회의실 A 환경 센서")
  )
  const serverIds = await part(page, "anomalies-now")
    .locator("[data-anomaly]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-anomaly")))
  await ctx.sim.stopSim()
  await ctx.waitFor(
    "W1-60 로컬로 넘어감",
    async () => (await ctx.modeOf(page)) === "local",
    { timeout: 25_000 }
  )
  await ctx.waitFor("W1-60 로컬 「지금」 — 브라우저 안 값", async () => {
    const ids = await part(page, "anomalies-now")
      .locator("[data-anomaly]")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-anomaly")))
    return ids.length > 0 && ids.every((id) => id.startsWith("local-"))
  })
  const localPolls = polls.length
  ctx.check(
    (await part(page, "anomaly-ack").count()) === 0,
    "W1-60 로컬에서 확인 단추가 있다"
  )
  ctx.check(
    (await part(page, "anomalies-local").innerText()).includes(
      "서버에 다시 연결되면 보입니다"
    ),
    "W1-60 로컬 「오늘 해소됨」 자리 안내가 없다"
  )
  await ctx.wide(ctx, page, "W1-60 로컬")
  ctx.check(
    polls.length === localPolls,
    `W1-60 로컬 동안 서버 이상 기록을 다시 받았다(${polls.length - localPolls}번)`
  )
  await ctx.sim.startSim()
  await ctx.waitLive(page, 45_000)
  // 서버로 돌아와 맞추는 동안은 로컬 값을 버리고 불러오는 중을 거쳐 다시 그린다(U-6 · W1-37 — 2026-12-19) — 그래서 펼쳐 둔 이상 목록이 접힌 채로 돌아온다
  await ctx.openAnomalies(page)
  await ctx.waitFor("W1-60 돌아오면 로컬 줄을 버림", async () => {
    const ids = await part(page, "anomalies-now")
      .locator("[data-anomaly]")
      .evaluateAll((els) => els.map((e) => e.getAttribute("data-anomaly")))
    return ids.every(
      (id) => !id.startsWith("local-") && !serverIds.includes(id)
    )
  })

  // ── 관리자 처음 상태로 → 비고 확인 표시 없음 ──
  await ctx.calmValues(ctx.api)
  await ctx.api.setValues(SENSOR, { pm25: high })
  await ctx.waitFor("W1-60 처음 상태로 앞 줄", async () =>
    (await ctx.anomalyText(page)).includes("회의실 A 환경 센서")
  )
  const token = await ctx.tokenOf(ctx.api, "admin")
  const row = (await ctx.api.anomalies(token)).anomalies.find(
    (a) => a.deviceId === SENSOR
  )
  await ctx.api.ack(token, row.id, crypto.randomUUID())
  await ctx.waitFor("W1-60 확인 표시", async () =>
    (await ctx.anomalyText(page)).includes("확인 · ")
  )
  await ctx.api.adminReset(token)
  await ctx.waitFor(
    "W1-60 처음 상태로 뒤 이상 기록이 빔",
    async () => {
      const t = await ctx.anomalyText(page)
      return (
        t.includes("지금 기준을 넘은 값이 없습니다") && !t.includes("확인 · ")
      )
    },
    { timeout: 30_000 }
  )
  ctx.note(
    `W1-60 로딩 · 500 · 끊김 · 빈 · 401 한 번 · 로컬(서버 다시 받기 0번) · 다시 띄움 뒤 로컬 줄 버림 · 처음 상태로 뒤 빔`
  )
}
