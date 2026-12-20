// 판정 표 07 W1-30 · W1-31 · W1-45 — W-1 로딩 · 빈 · 넘침 자료(크롬 +3폭)
// 모두 /api/state 응답을 page.route로 붙잡거나 바꿔치기한다(화면 그리기만 봄 — 서버 범위 판정은 S-2 · C-10)
// W1-30 처음 전체 상태를 받는 동안 「관제 정보를 불러오는 중입니다」 · W1-31 기기 목록이 빈 전체 상태 → 빈 글
// W1-45 전력 「12,345.6 kW」 · 긴 방 이름 · 기기 1,000대 · 이상 기록 200건(/api/anomalies 바꿔치기 — 펼친 목록이 보조 칸 안에서 스크롤 · W1-54)
//   · 긴 예약 제목(40자 — 방 카드 「지금 예약」 W1-61)에서 넘침 · 잘림 · 가로 스크롤 없음(1,000대를 실제로 띄운 성능은 순서 17번 표)
export const name = "W1-30 · W1-31 · W1-45 W-1 로딩 · 빈 · 넘침"

const MIN = 60_000
const LONG_TITLE =
  "분기 실적 점검과 다음 분기 운영 계획을 함께 보는 아주 긴 이름의 정기 회의 자리입니다".slice(
    0,
    40
  )

/** 서버 「HH:MM:SS+09:00」 꼴 */
const seoul = (ms) =>
  `${new Date(ms + 9 * 3_600_000).toISOString().slice(0, 19)}+09:00`
export const only = "chromium"

const LONG_ROOM =
  "회의실 A — 창가 쪽 열두 명이 앉는 아주 긴 이름의 회의실(동쪽 구역 끝)"

/** 바꿔치기한 전체 상태의 「지금」(가장 늦은 보고) — 이상 기록 바꿔치기가 같은 날 · 같은 때를 쓴다 */
let wideNow = Date.now()

/** 1,000대 — 콘센트만(합 12,345,600W = 12,345.6 kW). 실제 기기 ID와 겹치지 않게 해 1초 보고가 섞이지 않는다 */
function overflow(state) {
  const base = state.devices.find((d) => d.kind === "outlet")
  const devices = Array.from({ length: 1000 }, (_, i) => ({
    ...base,
    id: `wide-outlet-${i + 1}`,
    roomId: i < 500 ? "room-a" : undefined,
    shared: i >= 500,
    state: {
      ...base.state,
      values: { kind: "outlet", power: "on", watts: 12_345.6 },
    },
  }))
  for (const d of devices) if (d.roomId === undefined) delete d.roomId
  // 회의실 A에 지금 진행 중인 긴 제목 예약(지금 = 가장 늦은 보고 — 바꿔치기한 기기의 보고 시각)
  const now = Date.parse(base.state.lastReportAt)
  wideNow = now
  return {
    ...state,
    devices,
    rooms: state.rooms.map((r) =>
      r.id === "room-a" ? { ...r, name: LONG_ROOM } : r
    ),
    reservations: [
      ...state.reservations.filter((r) => r.roomId !== "room-a"),
      {
        ...(state.reservations.find((r) => r.roomId === "room-a") ?? {}),
        id: "wide-reservation",
        roomId: "room-a",
        title: LONG_TITLE,
        startAt: seoul(now - 10 * MIN),
        endAt: seoul(now + 50 * MIN),
        status: "inUse",
        cancelled: false,
        revision: 1,
      },
    ],
  }
}

/** 이상 기록 200건 — 열린 줄 100 · 오늘 해소된 줄 100(바꿔치기한 기기 · 한국 시간 오늘 — 자정 앞으로 넘어가지 않게 그날 시작에서 자름) */
function anomalies(generation, nowMs) {
  const day = 86_400_000
  const seoulDayStart =
    Math.floor((nowMs + 9 * 3_600_000) / day) * day - 9 * 3_600_000
  return {
    generation,
    anomalies: Array.from({ length: 200 }, (_, i) => {
      const open = i < 100
      const start = Math.max(seoulDayStart + 1_000, nowMs - (i + 2) * 1_000)
      return {
        id: `wide-anomaly-${i + 1}`,
        deviceId: `wide-outlet-${i + 1}`,
        roomId: i < 500 ? "room-a" : null,
        metric: "outletWatts",
        side: "high",
        limit: 150,
        startedAt: seoul(start),
        worstValue: 12_345.6,
        repeats: i % 4,
        backInRangeAt: null,
        resolvedAt: open ? null : seoul(Math.min(start + 500, nowMs)),
        ack:
          i % 3 === 0
            ? {
                userId: "demo-admin",
                name: "정하늘",
                role: "admin",
                at: seoul(Math.min(start + 300, nowMs)),
              }
            : null,
      }
    }),
  }
}

async function withState(ctx, change) {
  const { page } = await ctx.open()
  await page.route("**/api/state", async (route) => {
    const res = await route.fetch()
    await route.fulfill({ response: res, json: change(await res.json()) })
  })
  return page
}

export async function run(ctx) {
  // ── W1-30 로딩 ──
  const { page } = await ctx.open()
  const hold = await ctx.holdRoute(page, "**/api/state")
  await page.goto(`${ctx.base}/`)
  await page.getByRole("button", { name: "운영자로 들어가기" }).click()
  const loading = page.locator('[data-part="dashboard-loading"]')
  await loading.waitFor()
  ctx.check(
    (await page.locator("body").innerText()).includes(
      "관제 정보를 불러오는 중입니다"
    ),
    "W1-30 로딩 글"
  )
  await ctx.skeletonsShown(
    ctx,
    page,
    '[data-part="dashboard-loading"]',
    "W1-30"
  )
  await ctx.wide(ctx, page, "W1-30 로딩")
  await hold.release()
  await ctx.waitLive(page)

  // ── W1-31 빈 ──
  const empty = await withState(ctx, (s) => ({ ...s, devices: [] }))
  await empty.goto(`${ctx.base}/`)
  await empty.getByRole("button", { name: "일반 사용자로 들어가기" }).click()
  await empty.locator('[data-part="dashboard-empty"]').waitFor()
  ctx.check(
    (await empty.locator('[data-part="dashboard-empty"]').innerText()).includes(
      "볼 수 있는 기기가 없습니다. 회의실을 예약하면 그 방의 기기가 보입니다"
    ),
    "W1-31 빈 글"
  )
  await ctx.wide(ctx, empty, "W1-31 빈")

  // ── W1-45 넘침 ──
  const wide = await withState(ctx, overflow)
  await wide.route("**/api/anomalies", async (route) => {
    const res = await route.fetch()
    const body = await res.json()
    await route.fulfill({
      response: res,
      json: anomalies(body.generation, wideNow),
    })
  })
  await wide.goto(`${ctx.base}/`)
  await wide.getByRole("button", { name: "관리자로 들어가기" }).click()
  await ctx.waitFor(
    "W1-45 1,000대가 그려짐",
    async () => (await ctx.tiles(wide)).connected?.of === 1000,
    { timeout: 30_000 }
  )
  // 그리기만 보므로 시험 시계를 멈춰 1초 보고를 세운다 — 1,000줄 표를 1초마다 다시 그리면 한 번에 0.6-0.8초 걸려(긴 작업)
  // 부하에서 axe · 폭 검사가 실행되지 못해 모듈 시간 4분을 넘겼다(검증기록 7 · 1,000대 갱신 성능은 순서 17번 표)
  await ctx.api.freeze()
  try {
    const t = await ctx.tiles(wide)
    ctx.check(
      t.power.text.includes("12,345.6"),
      `W1-45 전력 글 ${t.power.text}`
    )
    ctx.check(
      (await ctx.roomText(wide, "room-a"))?.includes(LONG_ROOM),
      "W1-45 긴 방 이름"
    )
    ctx.check(
      LONG_TITLE.length === 40,
      `W1-45 긴 예약 제목 ${LONG_TITLE.length}자`
    )
    ctx.check(
      (await ctx.roomText(wide, "room-a"))?.includes(LONG_TITLE),
      `W1-45 회의실 A 지금 예약에 긴 제목이 없다 — ${await ctx.roomText(wide, "room-a")}`
    )
    // 이상 기록 200건을 펼친 채로 — 열린 100줄이 「지금」에
    await ctx.openAnomalies(wide)
    await ctx.waitFor(
      "W1-45 이상 기록 200건이 그려짐",
      async () =>
        (await wide
          .locator('[data-part="anomalies"] [data-anomaly]')
          .count()) === 200
    )
    // axe는 기기 표 패널을 뺀다 — 1,000줄 표는 axe 표 규칙이 줄 수보다 빠르게 늘어 혼자 약 30초 · 넷이 함께 돌면 8분을 넘김(검증기록 7).
    // 표 구조 · 대비 규칙은 같은 표를 60줄로 그린 다른 W-1 axe(05 · 09 · 14 …)가 보고, 여기서는 넘침 글(전력 · 긴 방 이름)이 있는 나머지를 본다
    await ctx.wide(ctx, wide, "W1-45 넘침", {
      exclude: ['[data-part="devices"]'],
    })
    if (ctx.engine === "chromium") {
      const r = await ctx.checkRender(wide)
      const clipped = r.clippedText.filter((c) =>
        /12,345|회의실 A —|분기 실적|콘센트 전력/.test(c)
      )
      ctx.check(clipped.length === 0, `W1-45 잘린 글 ${clipped.join(" · ")}`)
    }
  } finally {
    await ctx.api.resume()
  }
  ctx.note(
    "W1-45 /api/state 바꿔치기 — 콘센트 1,000대 · 12,345.6 kW · 긴 방 이름 · 긴 예약 제목 40자 · /api/anomalies 200건(펼침) · 시험 시계 멈춤(그리기만)"
  )
}
