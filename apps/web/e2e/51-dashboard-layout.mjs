// 판정 표 07 W1-54 · W1-53 · W1-55 — W-1 배치 · 제목 아래 설명 한 줄 · 기준 도움말(엔진 셋 +3폭)
// W1-54 영역 차례(DOM 순서): 제목 → 배지 「함께 쓰는 데모」 → (설명 · 갱신 meta) → 「데모 안내」 단추(머리 액션 칸 — D-037) → 연결 모드 → 수치 카드 → 전력 추이 → 이상 목록 ▾ → 기준 ▾ → 방 카드 → 기기 표(맨 아래)
//   본문에 데모 안내 카드가 없다(서랍은 닫혀 있으면 문서에 없음 — D-037)
//   1280: 접힌 보조 칸 내용 높이 ≤ 전력 추이 패널 높이 · 전력 추이 줄 아래 끝과 방 카드 위 끝 사이 = --kui-sec 하나 ·
//         이상 기록 30건(page.route)을 펼쳐도 보조 칸이 전력 추이 높이를 넘지 않고 칸 안에서 스크롤(키보드로 닿음 — axe 0) · 기간 고르기 없음
//   768 · 360: 한 열(전력 추이 → 이상 목록 → 기준 → 방 카드 → 기기 표 — 위에서 아래)
// W1-53 역할 셋 · 로딩 · 빈 · 전체 상태 오류에서 같은 설명 글
// W1-55 기준은 접힘 · 펼치면 여섯 줄(임계값 넷 · 끊김 · 해소 대기)
// R-17 전력 추이 칸의 제목은 그림 틀 h2 하나(패널 제목과 같은 글이 두 번 있던 꼴 — D-123)
export const name = "W1-54 · W1-53 · W1-55 W-1 배치 · 설명 · 기준"

const DESCRIPTION =
  "볼 수 있는 기기의 지금 상태 · 전력 · 공기질 · 재실을 1초마다 봅니다. 기준을 넘은 값은 이상 목록에 모입니다"

const descriptionOf = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("p.kui-page-sub:not([data-num])")].map(
      (p) => p.textContent
    )
  )

async function sameDescription(ctx, page, where) {
  await ctx.waitFor(`W1-53 ${where} 설명 한 줄`, async () => {
    const d = await descriptionOf(page)
    if (d.length !== 1 || d[0] !== DESCRIPTION)
      throw new Error(JSON.stringify(d))
    return true
  })
}

/** 영역마다 첫 요소의 문서 차례 · 상자 */
function regions(page) {
  return page.evaluate(() => {
    const tiles = [...document.querySelectorAll("li")]
      .find((l) => l.textContent?.startsWith("전력 사용량"))
      ?.closest("ul, ol")
    const els = {
      title: document.querySelector("main h1"),
      badge: [
        ...(document.querySelector("main h1")?.parentElement?.children ?? []),
      ].find(
        (e) => e.tagName !== "H1" && e.textContent?.trim() === "함께 쓰는 데모"
      ),
      guide: document.querySelector('[data-part="demo-guide-open"]'),
      connection: document.querySelector('[data-part="connection"]'),
      tiles,
      chart: document.querySelector('[data-part="power-chart"]'),
      anomalies: document.querySelector('[data-part="anomalies"]'),
      help: document.querySelector('[data-part="threshold-help"]'),
      rooms: document.querySelector('[data-part="room"]'),
      devices: document.querySelector('[data-part="devices"]'),
    }
    const missing = Object.entries(els)
      .filter(([, e]) => !e)
      .map(([k]) => k)
    const order = Object.entries(els)
      .filter(([, e]) => e)
      .sort(([, a], [, b]) =>
        a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
      )
      .map(([k]) => k)
    const box = (e) => {
      if (!e) return null
      const r = e.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, height: r.height }
    }
    const aside = document.querySelector('[data-part="w1-aside"]')
    // --kui-sec 계산 값 — 같은 변수로 높이를 준 탐침 하나를 잠깐 붙여 잰다(시험만 — 앱은 고치지 않음)
    const probe = document.createElement("div")
    probe.style.height = "var(--kui-sec)"
    ;(els.chart?.parentElement ?? document.body).appendChild(probe)
    const sec = probe.getBoundingClientRect().height
    probe.remove()
    return {
      missing,
      order,
      chart: box(els.chart),
      split: box(els.chart?.closest(".kui-grid-box")),
      rooms: box(els.rooms),
      anomalies: box(els.anomalies),
      help: box(els.help),
      devices: box(els.devices),
      aside: aside && {
        ...box(aside),
        client: aside.clientHeight,
        scroll: aside.scrollHeight,
        tab: aside.tabIndex,
        // 칸 안에서 실제로 스크롤되는지 — 넘친 내용이 칸 밖(방 카드 위)에 그려지면 scrollTop이 움직이지 않는다
        scrolls: (() => {
          aside.scrollTop = 40
          const moved = aside.scrollTop > 0
          aside.scrollTop = 0
          return moved
        })(),
      },
      sec,
      period: /기간/.test(document.querySelector("main")?.textContent ?? ""),
      // 본문 안내 카드(앞 꼴) — 서랍이 닫힌 채 문서에 있으면 본문에 남은 것
      demoCards: document.querySelectorAll('[data-part="shared-demo"]').length,
      // R-17 전력 추이 칸의 제목 글 — 패널 제목과 그림 틀 제목이 같은 글로 두 번 있던 꼴
      chartHeadings: [
        ...(els.chart?.querySelectorAll("h1, h2, h3, h4, h5, h6") ?? []),
      ].map((h) => `${h.tagName}:${h.textContent?.trim()}`),
    }
  })
}

const ORDER = [
  "title",
  "badge",
  "guide",
  "connection",
  "tiles",
  "chart",
  "anomalies",
  "help",
  "rooms",
  "devices",
]

async function layoutAt(ctx, page, width, where) {
  const { height } = page.viewportSize()
  await page.setViewportSize({ width, height })
  await ctx.waitFor(`W1-54 ${where} ${width} 배치`, async () => {
    const r = await regions(page)
    if (r.missing.length) throw new Error(`없음 ${r.missing.join(" · ")}`)
    return true
  })
  const r = await regions(page)
  ctx.check(
    r.order.join() === ORDER.join(),
    `W1-54 ${where} ${width} 영역 차례 ${r.order.join(" → ")}`
  )
  ctx.check(!r.period, `W1-54 ${where} 기간 고르기가 있다`)
  ctx.check(
    r.demoCards === 0,
    `W1-54 ${where} ${width} 본문에 데모 안내 카드가 있다(${r.demoCards}) — 머리 배지 · 단추로 옮김`
  )
  ctx.check(
    r.chartHeadings.length === 1 && r.chartHeadings[0] === "H2:전력 추이",
    `R-17 ${where} ${width} 전력 추이 칸 제목은 h2 하나 — ${r.chartHeadings.join(" · ")}`
  )
  ctx.check(
    r.devices.top >= r.rooms.bottom - 1,
    `W1-54 ${where} ${width} 기기 표가 맨 아래가 아니다`
  )
  if (width >= 1280) {
    // 두 칸 — 접힌 보조 칸의 내용 높이 ≤ 전력 추이 패널 높이 · 칸 상자 높이도 넘지 않음(펼치면 칸 안에서 스크롤)
    if (where === "접힘")
      ctx.check(
        r.aside.scroll <= r.chart.height + 1,
        `W1-54 ${where} 보조 칸 > 전력 추이 — 내용 ${r.aside.scroll} · 차트 ${r.chart.height}`
      )
    ctx.check(
      r.aside.height <= r.chart.height + 1,
      `W1-54 ${where} 보조 칸 > 전력 추이 — 칸 ${r.aside.height} · 차트 ${r.chart.height}`
    )
    ctx.check(
      Math.abs(r.anomalies.top - r.chart.top) <= 1,
      `W1-54 ${where} 보조 칸이 전력 추이 옆이 아니다 — ${r.anomalies.top} · ${r.chart.top}`
    )
    const gap = r.rooms.top - r.split.bottom
    ctx.check(
      Math.abs(gap - r.sec) <= 1,
      `W1-54 ${where} 전력 추이 줄과 방 카드 사이 ${gap.toFixed(1)}px · --kui-sec ${r.sec}px`
    )
  } else {
    // 한 열 — 위에서 아래로
    ctx.check(
      r.chart.bottom <= r.anomalies.top + 1 &&
        r.anomalies.bottom <= r.help.top + 1 &&
        r.help.bottom <= r.rooms.top + 1,
      `W1-54 ${where} ${width} 한 열 차례가 아니다 — 차트 ${r.chart.bottom} · 이상 ${r.anomalies.top}-${r.anomalies.bottom} · 기준 ${r.help.top}-${r.help.bottom} · 방 ${r.rooms.top}`
    )
  }
  await page.setViewportSize({ width: 1280, height })
  return r
}

/** 이상 기록 n건(바꿔치기) — 「지금」에 열린 줄 n개(보이는 기기 · 같은 세대) */
async function routeAnomalies(ctx, page, n) {
  // 서버 시각(시험 시계를 옮겨 시작해도 화면의 「오늘」과 같은 날 — 리셋 도우미 `dailyResetShift`)
  const now = await ctx.serverNow(ctx.api)
  const at = new Date(now + 9 * 3_600_000).toISOString().slice(0, 19)
  await page.route("**/api/anomalies", (route) =>
    ctx.rewriteJson(route, (body) => ({
      generation: body.generation,
      anomalies: Array.from({ length: n }, (_, i) => ({
        id: `layout-${i + 1}`,
        deviceId: "room-a-env",
        roomId: "room-a",
        metric: "pm25",
        side: "high",
        limit: 50,
        startedAt: `${at}+09:00`,
        worstValue: 90 + i,
        repeats: i % 3,
        backInRangeAt: null,
        resolvedAt: null,
        ack: null,
      })),
    }))
  )
}

export async function run(ctx) {
  // ── W1-53 역할 셋 ──
  for (const role of ["user", "operator", "admin"]) {
    const { page } = await ctx.open()
    await ctx.signIn(page, ctx.base, role)
    await sameDescription(ctx, page, role)
    // 다 쓴 문맥은 닫는다 — 무거운 실시간 화면 셋 이하(실행기 HEAVY_MAX · 검증기록 13 §11-11)
    await page.context().close()
  }

  // ── W1-53 로딩 · 빈 · 전체 상태 오류 ──
  {
    const { page } = await ctx.open()
    const hold = await ctx.holdRoute(page, "**/api/state")
    await page.goto(`${ctx.base}/`)
    await page.getByRole("button", { name: "운영자로 들어가기" }).click()
    await page.locator('[data-part="dashboard-loading"]').waitFor()
    await sameDescription(ctx, page, "로딩")
    await hold.release()
    await page.context().close()
  }
  {
    const { page } = await ctx.open()
    await page.route("**/api/state", (route) =>
      ctx.rewriteJson(route, (s) => ({ ...s, devices: [] }))
    )
    await page.goto(`${ctx.base}/`)
    await page.getByRole("button", { name: "일반 사용자로 들어가기" }).click()
    await page.locator('[data-part="dashboard-empty"]').waitFor()
    await sameDescription(ctx, page, "빈")
    await page.context().close()
  }
  {
    const { page } = await ctx.open()
    await page.route("**/api/state", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/problem+json",
        body: JSON.stringify({ status: 500, code: "INTERNAL", title: "x" }),
      })
    )
    await page.goto(`${ctx.base}/`)
    await page.getByRole("button", { name: "관리자로 들어가기" }).click()
    await page
      .locator('[data-part="state-failed"]')
      .waitFor({ timeout: 30_000 })
    await sameDescription(ctx, page, "전체 상태 오류")
    await page.context().close()
  }

  // ── W1-54 배치 · W1-55 기준 ──
  const { page } = await ctx.open()
  await routeAnomalies(ctx, page, 30)
  await ctx.signIn(page, ctx.base, "admin")
  const fold = (part) =>
    page.locator(`[data-part="${part}"]`).getByRole("button").first()
  ctx.check(
    (await fold("anomalies").getAttribute("aria-expanded")) === "false" &&
      (await fold("threshold-help").getAttribute("aria-expanded")) === "false",
    "W1-54 이상 목록 · 기준이 접혀 있지 않다"
  )
  for (const width of [1280, 768, 360]) await layoutAt(ctx, page, width, "접힘")
  await ctx.wide(ctx, page, "W1-54 접힘")

  // W1-55 기준 펼치면 여섯 줄
  // 펼침은 칸의 hidden이 풀릴 때까지(ctx.openFold) — 줄은 접혀도 문서에 있어(hidden="until-found") 줄 수로는 펼침을 가르지 못한다
  await ctx.openFold(page, "threshold-help")
  ctx.check(
    (await page.locator('[data-part="threshold-help"] li').count()) === 6,
    "W1-55 기준 여섯 줄이 아님"
  )
  const help = await page.locator('[data-part="threshold-help"]').innerText()
  for (const want of ["50㎍/㎥", "40-60%", "18-28℃", "150W", "5초", "30초"])
    ctx.check(
      help.includes(want),
      `W1-55 기준에 「${want}」 없음 — 읽은 글 「${help.replace(/\s+/g, " ").slice(0, 400)}」`
    )
  await fold("threshold-help").click()

  // 이상 기록 30건을 펼쳐도 보조 칸은 전력 추이 높이 안 — 칸 안에서 스크롤 · 키보드로 닿음
  await ctx.openAnomalies(page)
  await ctx.waitFor(
    "W1-54 이상 기록 30건",
    async () =>
      (await page
        .locator('[data-part="anomalies-now"] [data-anomaly]')
        .count()) === 30
  )
  const r = await layoutAt(ctx, page, 1280, "펼침")
  ctx.check(
    r.aside.scroll > r.aside.client + 1 && r.aside.scrolls,
    `W1-54 펼친 이상 목록이 칸 안에서 스크롤하지 않는다 — 내용 ${r.aside.scroll} · 칸 ${r.aside.client} · 스크롤 ${r.aside.scrolls}`
  )
  ctx.check(
    r.aside.tab === 0,
    "W1-54 스크롤 칸이 키보드로 닿지 않는다(tabIndex)"
  )
  for (const width of [768, 360]) await layoutAt(ctx, page, width, "펼침")
  await ctx.wide(ctx, page, "W1-54 이상 목록 펼침")
  ctx.note(
    `W1-54 1280 전력 추이 ${r.chart.height.toFixed(0)}px · 보조 칸 ${r.aside.client}px(내용 ${r.aside.scroll}px — 30건 펼침) · 사이 --kui-sec ${r.sec}px`
  )
}
