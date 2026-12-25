// 판정 표 11 KI-37 · KI-38 · KI-39 · KI-44 · KI-8 · KI-9 — K-2 기본 배치 · 지금 · 다음 예약 · 개인정보 · 로딩 · 빈 · 받기 실패(엔진 셋 +고정 · KI-8 · KI-9는 크롬)
// KI-37 띠 → 방 이름 → 지금 예약 → 재실 · 환경 → 단추 줄 / 오른쪽 오늘 일정 · 한 장(세로 스크롤 없음) · 바탕을 상태 색으로 칠하지 않음
// KI-38 지금 · 다음 예약 = 같은 때 /api/state(키오스크 토큰)의 그 방 예약 · 웹 사용자가 바꾸면 다시 받지 않고(/api/reservations 붙잡음) 이벤트로 그려짐
// KI-39 주최는 성만(「김○○」) 또는 「현장 예약」 · 네트워크 응답 · MQTT 이벤트에도 이름 원문 · 연락처 칸 없음(KI-21)
// KI-44 스켈레톤 「현황을 불러오는 중입니다」 / 오늘 예약 0건 「오늘 예약이 없습니다」 / 받기 실패 「예약 정보를 받지 못했습니다. n초 뒤 다시 받습니다」
// KI-8 구독 토픽이 세대 · 맡은 방 재실 · 예약 · 맡은 방 환경 센서뿐 · KI-9 온도 · 습도 = /api/state의 그 센서 한 대
export const name =
  "KI-37 · KI-38 · KI-39 · KI-44 K-2 기본 · 예약 · 개인정보 · 상태"

const PERSON = /^.○○$/
const okOrganizer = (o) => o === "현장 예약" || PERSON.test(o)
const PRIVATE_KEYS = [
  "createdBy",
  "email",
  "phone",
  "contact",
  "userId",
  "organizerId",
]

function privateLeak(obj) {
  const out = []
  const walk = (v) => {
    if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === "object")
      for (const [k, x] of Object.entries(v)) {
        if (PRIVATE_KEYS.includes(k)) out.push(k)
        if (k === "organizer" && typeof x === "string" && !okOrganizer(x))
          out.push(`organizer=${x}`)
        walk(x)
      }
  }
  walk(obj)
  return out
}

export async function run(ctx) {
  // ── KI-44 로딩 — /api/state를 붙잡은 채 체험 시작 ──
  const { page, context } = await ctx.kioskOpen(ctx, "door")
  const sock = await ctx.kioskSocket(context)
  const bodies = []
  page.on("response", async (r) => {
    const p = new URL(r.url()).pathname
    if (p === "/api/state" || p === "/api/reservations")
      bodies.push(await r.json().catch(() => undefined))
  })
  await page.goto(`${ctx.base}/`)
  await ctx.waitStart(page)
  const hold = await ctx.holdRoute(page, "**/api/state")
  await page.getByRole("button", { name: ctx.TRIAL_BUTTON.door }).click()
  const loading = page.locator('[data-part="door-loading"]')
  await loading.waitFor()
  // 체험 시작 직후 저절로 뜬 데모 안내(D-093)를 닫고 로딩 화면을 잰다 — 연 채면 안내가 페이지를 덮은 상태를 잼
  await ctx.closeAutoGuide(page)
  ctx.check(
    (await loading.getAttribute("aria-label")) === "현황을 불러오는 중입니다" ||
      (await loading.innerText()).includes("현황을 불러오는 중입니다"),
    "KI-44 로딩 글"
  )
  await ctx.skeletonsShown(
    ctx,
    page,
    '[data-part="door-loading"]',
    "KI-44 로딩"
  )
  await ctx.fixedSize(ctx, page, "KI-44 K-2 로딩", "door", { oneScreen: true })
  await hold.release()
  await ctx.waitKiosk(page)

  // ── KI-37 배치 ──
  const lay = await page.evaluate(() => {
    const b = (s) => document.querySelector(s)?.getBoundingClientRect() ?? null
    return {
      band: b('[data-part="band"]'),
      head: b('[data-part="room-head"]'),
      facts: b('[data-part="room-facts"]'),
      actions: b('[data-part="door-actions"]'),
      main: b('[data-part="door-main"]'),
      schedule: b('[data-part="schedule"]'),
      badges: document.querySelectorAll(
        '[data-part="door-main"] [data-part="room-head"] [data-slot="status-badge"]'
      ).length,
      // 띠 = 멀리서 읽는 상태 밴드(StatusBadge xl — 장부 K-12)
      bandSlot: (() => {
        const el = document.querySelector('[data-part="band"]')
        return el === null
          ? null
          : `${el.getAttribute("data-slot")} ${el.getAttribute("data-size")} ${el.getAttribute("data-tone")}`
      })(),
      // 바닥(맨 아래 줄 + 함께 쓰는 데모 띠)이 고정 크기 화면 아래 끝(PlainFrame footer — 장부 K-15)
      footerBottom:
        document
          .querySelector('[data-slot="plain-frame-footer"]')
          ?.getBoundingClientRect().bottom ?? null,
      viewH: window.innerHeight,
      bg: getComputedStyle(document.body).backgroundColor,
      frameBg: getComputedStyle(document.querySelector('[data-part="door"]'))
        .backgroundColor,
    }
  })
  ctx.check(
    lay.band.bottom <= lay.head.top &&
      lay.head.bottom <= lay.facts.top &&
      lay.facts.bottom <= lay.actions.top,
    `KI-37 왼쪽 칸 차례(띠 → 방 이름 → 재실 → 단추) 아님 — ${JSON.stringify(lay)}`
  )
  ctx.check(
    lay.schedule.left >= lay.main.right && lay.schedule.top < lay.facts.top,
    "KI-37 오늘 일정이 오른쪽 칸이 아님"
  )
  ctx.check(lay.badges === 0, "KI-37 방 이름 옆에 상태 배지(띠만 둠)")
  ctx.check(
    lay.bandSlot === "status-badge xl danger",
    `KI-37 띠가 StatusBadge xl(사용 중 = danger)이 아님 — ${lay.bandSlot}`
  )
  ctx.check(
    lay.footerBottom !== null && Math.abs(lay.footerBottom - lay.viewH) <= 1,
    `KI-37 바닥이 화면 아래 끝이 아님 — 바닥 ${lay.footerBottom} · 화면 ${lay.viewH}`
  )
  const v0 = await ctx.doorView(page)
  ctx.check(
    v0.band === "busy" && v0.bandText === "사용 중",
    `KI-38 시드 회의실 B는 「사용 중」 — ${v0.band} ${v0.bandText}`
  )
  await ctx.fixedSize(ctx, page, "KI-37 K-2 사용 중", "door", {
    oneScreen: true,
  })

  // ── KI-38 지금 예약 = /api/state ──
  const trial = (await ctx.trialSession(ctx, "door")).token
  const st = (await ctx.kioskCall(ctx, "GET", "/state", { token: trial })).body
  const cur =
    st.reservations.find(
      (r) => r.roomId === "room-b" && !r.cancelled && r.status === "inProgress"
    ) ?? st.reservations.find((r) => r.roomId === "room-b" && !r.cancelled)
  const range = (r) =>
    `${ctx.seoulHm(Date.parse(r.startAt))}-${ctx.seoulHm(Date.parse(r.endAt))}`
  const want = `${cur.title} · ${range(cur)} · ${cur.organizer}`
  ctx.check(
    v0.now.includes(want),
    `KI-38 지금 예약 「${v0.now}」 · /api/state 「${want}」`
  )
  ctx.check(okOrganizer(cur.organizer), `KI-39 주최 「${cur.organizer}」`)

  // 다음 예약 — 웹 사용자가 회의실 B에 만들고(이벤트) · 다시 받기를 붙잡은 채 시각을 바꿈
  const user = await ctx.tokenOf(ctx.api, "user")
  const s1 = ctx.nextSlot(Date.parse(cur.endAt))
  const made = await ctx.api.reserve(user, {
    roomId: "room-b",
    title: "다음 회의",
    startAt: ctx.seoulIso(s1),
    endAt: ctx.seoulIso(s1 + 30 * 60_000),
  })
  await ctx.waitFor("KI-38 다음 예약이 보임", async () =>
    (await ctx.doorView(page)).next.includes("다음 회의")
  )
  const polls = await ctx.holdRoute(page, "**/api/reservations")
  const s2 = s1 + 15 * 60_000
  await ctx.api.retime(user, made.reservation.id, {
    startAt: ctx.seoulIso(s2),
    endAt: ctx.seoulIso(s2 + 30 * 60_000),
  })
  const moved = `${ctx.seoulHm(s2)}-${ctx.seoulHm(s2 + 30 * 60_000)}`
  await ctx.waitFor("KI-38 다시 받지 않고 이벤트로 새 시각", async () =>
    (await ctx.doorView(page)).next.includes(moved)
  )
  const v1 = await ctx.doorView(page)
  ctx.check(
    v1.schedule.some((s) => s.text.includes(moved)) &&
      v1.schedule.some((s) => s.current),
    `KI-38 오늘 일정 — ${JSON.stringify(v1.schedule)}`
  )
  await polls.release()

  // ── KI-39 개인정보 — 응답 · 이벤트 ──
  const leaks = bodies.flatMap((b) => privateLeak(b))
  ctx.check(
    leaks.length === 0,
    `KI-39 · KI-21 응답에 사람 칸 — ${leaks.join(" · ")}`
  )
  const events = sock.downPublishes
    .map((p) => {
      const i = p.indexOf("{")
      try {
        return i < 0 ? undefined : JSON.parse(p.slice(i))
      } catch {
        return undefined
      }
    })
    .filter((e) => e && JSON.stringify(e).includes("organizer"))
  ctx.check(events.length > 0, "KI-39 예약 이벤트를 받지 않음")
  const evLeaks = events.flatMap((e) => privateLeak(e))
  ctx.check(
    evLeaks.length === 0,
    `KI-21 MQTT 이벤트에 사람 칸 — ${evLeaks.join(" · ")}`
  )
  ctx.check(
    !(await page.locator("body").innerText()).match(/@|010-/),
    "KI-39 화면에 연락처 꼴"
  )

  // ── KI-8 · KI-9(크롬) ──
  if (ctx.engine === "chromium") {
    const subs = [...new Set(sock.subscribed)].sort()
    const want8 = [
      "vso/gen",
      "vso/occupancy/room-b",
      "vso/reservation/room-b",
      "vso/state/f3/room-b-env",
    ]
    ctx.check(
      subs.join(" ") === want8.join(" "),
      `KI-8 · KI-9 구독 토픽 — ${subs.join(" ")}`
    )
    ctx.check(
      st.devices.length === 1 && st.devices[0].id === "room-b-env",
      `KI-9 보이는 기기 — ${st.devices.map((d) => d.id).join(",")}`
    )
    await ctx.api.freeze()
    try {
      await ctx.waitFor("KI-9 온도 · 습도 = /api/state", async () => {
        const s = (await ctx.kioskCall(ctx, "GET", "/state", { token: trial }))
          .body
        const v = s.devices[0].state.values
        const facts = (await ctx.doorView(page)).facts
        return (
          facts.includes(`${v.temperature.toFixed(1)}°C`) &&
          facts.includes(`${v.humidity.toFixed(0)}%`)
        )
      })
    } finally {
      await ctx.api.resume()
    }
  }

  // ── KI-44 빈(오늘 예약 0건) · 받기 실패 — 회의실 C 단말 · 시드 예약을 관리자가 취소 ──
  const admin = await ctx.adminTokenFor(ctx.api)
  await ctx.api.cancel(admin, "rsv-seed-3")
  const c = await ctx.issueTerminal(ctx, "room-c")
  const e = await ctx.kioskOpen(ctx, "door")
  await ctx.registerCode(e.page, ctx.base, c.code)
  await ctx.waitFor("KI-44 오늘 예약이 없습니다", async () =>
    (await e.page.locator('[data-part="schedule"]').innerText()).includes(
      "오늘 예약이 없습니다"
    )
  )
  const ve = await ctx.doorView(e.page)
  ctx.check(
    ve.band === "free" && ve.now.includes("오늘 남은 예약 없이 비어 있음"),
    `KI-44 빈 방 — ${ve.band} ${ve.now}`
  )
  await ctx.fixedSize(ctx, e.page, "KI-44 K-2 빈", "door", { oneScreen: true })
  await e.page.route("**/api/reservations", (r) =>
    r.fulfill({
      status: 500,
      contentType: "application/problem+json",
      body: "{}",
    })
  )
  const failed = e.page.locator('[data-part="poll-failed"]')
  await failed.waitFor({ timeout: 10_000 })
  ctx.check(
    /예약 정보를 받지 못했습니다\. \d+초 뒤 다시 받습니다/.test(
      await failed.innerText()
    ),
    `KI-44 받기 실패 글 — ${await failed.innerText()}`
  )
  await ctx.fixedSize(ctx, e.page, "KI-44 K-2 받기 실패", "door", {
    oneScreen: true,
  })
  await e.page.unroute("**/api/reservations")
  await failed.waitFor({ state: "detached", timeout: 20_000 })
  ctx.note(
    `KI-38 다음 예약 ${made.reservation.id} 시각 바꿈(/api/reservations 붙잡음) · KI-39 이벤트 ${events.length}개 · 응답 ${bodies.length}개 검사`
  )
}
