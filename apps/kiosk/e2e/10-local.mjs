// 판정 표 11 KI-43 · KI-58(로컬) · KI-65(로컬) — 로컬 시뮬레이션(엔진 셋 +고정)
// KI-43 (가) 인증 거절이면 로컬로 넘어가지 않고 K-1 — 등록 단말이 붙은 채 simulator를 다시 띄움(새 세대 · 새 서명 열쇠) → 옛 토큰 거절 · 갱신 401 →
//          K-1 「단말 등록이 없습니다」 · 그 사이 모드 표시가 한 번도 로컬이 아님(모드 기록 — MutationObserver)
//       (나) simulator를 멈추고 10초 넘게 → 「로컬 시뮬레이션 — 이 화면의 예약 정보는 실제와 다를 수 있습니다」 · 예약 단추 잠금(공용 화면) ·
//          로컬에서 만든 것이 서버로 가지 않음(예약 요청 0) · 다시 띄우면 로컬 값을 버리고 다시 맞춤(새 체험 토큰 · /api/state · 세대 바뀜 안내)
// KI-58 대화상자를 연 채 로컬로 넘어가면 닫힘 · 잠긴 단추를 눌러도 열리지 않음
// KI-65 층 입구 로컬 → 카드 값 대신 「서버가 답하지 않아 현황을 확인할 수 없습니다」(띠 · 지금 예약 · 재실 · 도면 칠하기 없음)
export const name = "KI-43 · KI-58 · KI-65 로컬 시뮬레이션"

/** 모드 표시가 지나간 값을 페이지 안에서 모두 적는다(한 번이라도 로컬이었는지) */
async function recordModes(page) {
  await page.evaluate(() => {
    const seen = (globalThis.__kioskModes = [])
    const note = () => {
      const m = document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode")
      if (m && seen.at(-1) !== m) seen.push(m)
    }
    note()
    new MutationObserver(note).observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["data-mode"],
    })
  })
}
const modesOf = (page) => page.evaluate(() => globalThis.__kioskModes)

const reservationPosts = (page) => {
  const out = []
  page.on("request", (r) => {
    const path = new URL(r.url()).pathname
    if (
      r.method() !== "GET" &&
      (path.startsWith("/api/reservations") ||
        path.startsWith("/api/kiosk/reservations"))
    )
      out.push(`${r.method()} ${path}`)
  })
  return out
}

export async function run(ctx) {
  // ── KI-43 (가) 인증 거절 → K-1(로컬 아님) ──
  const { code } = await ctx.issueTerminal(ctx, "room-c")
  const reg = await ctx.kioskOpen(ctx, "door")
  await ctx.registerCode(reg.page, ctx.base, code)
  await recordModes(reg.page)
  const refreshes = []
  reg.page.on("response", (r) => {
    if (new URL(r.url()).pathname === "/api/terminal/refresh")
      refreshes.push(r.status())
  })
  await ctx.sim.stopSim()
  await ctx.sim.startSim()
  const rejection = reg.page.locator('[data-part="start-rejection"]')
  await ctx.waitFor(
    "KI-43 다시 띄운 뒤 등록 단말 K-1",
    async () =>
      (await rejection.count()) === 1 &&
      (await rejection.getAttribute("data-rejection")) === "notRegistered",
    { timeout: 45_000 }
  )
  const regModes = await modesOf(reg.page)
  ctx.check(
    !regModes.includes("local"),
    `KI-43 인증 거절인데 로컬로 넘어감 — 모드 ${regModes.join("→")}`
  )
  ctx.check(
    refreshes.includes(401),
    `KI-43 갱신 401을 거치지 않음 — ${refreshes.join(",")}`
  )
  ctx.note(
    `KI-43 (가) 다시 띄움 → 모드 ${regModes.join("→")} · 갱신 ${refreshes.join(",")} → K-1 단말 등록 없음`
  )

  // ── KI-43 (나) 체험 문 앞 · 층 입구 → simulator 멈춤 → 로컬 ──
  const door = await ctx.kioskOpen(ctx, "door")
  await ctx.startTrial(door.page, ctx.base, "door")
  const floor = await ctx.kioskOpen(ctx, "floor")
  await ctx.startTrial(floor.page, ctx.base, "floor")
  const page = door.page
  const fpage = floor.page
  const doorPosts = reservationPosts(page)
  const trials = []
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/terminal/trial")
      trials.push(Date.now())
  })

  await page.locator('[data-part="door-actions"] [data-part="extend"]').click()
  await ctx.kioskDialog(page).waitFor()
  const stoppedAt = Date.now()
  await ctx.sim.stopSim()
  await ctx.waitFor(
    "KI-43 문 앞 로컬",
    async () => (await ctx.kioskMode(page)) === "local",
    { timeout: 25_000 }
  )
  const after = Date.now() - stoppedAt
  ctx.check(after >= 10_000, `KI-43 ${after}ms 만에 로컬(10초 전)`)
  const conn = await page
    .locator('[data-part="connection"]')
    .evaluate((e) => e.textContent.replace(/\s+/g, " ").trim())
  ctx.check(
    conn.includes("로컬 시뮬레이션") &&
      conn.includes("이 화면의 예약 정보는 실제와 다를 수 있습니다"),
    `KI-43 로컬 글 — ${conn}`
  )

  // KI-58 연 대화상자는 닫힘 · 잠긴 단추를 눌러도 열리지 않음
  await ctx.waitFor(
    "KI-58 로컬로 넘어가면 대화상자 닫힘",
    async () => (await ctx.kioskDialog(page).count()) === 0
  )
  const loc = await ctx.doorView(page)
  ctx.check(
    loc.actions.length > 0 && loc.actions.every((a) => a.locked),
    `KI-43 로컬인데 단추가 잠기지 않음 — ${JSON.stringify(loc.actions)}`
  )
  ctx.check(
    loc.lockReason ===
      "로컬 시뮬레이션에서는 예약할 수 없습니다. 서버에 다시 연결되면 예약할 수 있습니다",
    `KI-43 잠금 까닭 — ${loc.lockReason}`
  )
  // 잠긴 단추에 누름 사건을 직접 보냄(누름 도우미는 잠긴 단추를 기다리다 멈춤) — 대화상자가 열리지 않음
  await page
    .locator('[data-part="door-actions"] [data-part="extend"]')
    .dispatchEvent("click")
  ctx.check(
    (await ctx.kioskDialog(page).count()) === 0,
    "KI-58 로컬인데 대화상자가 열림"
  )
  await ctx.fixedSize(ctx, page, "KI-43 로컬", "door", { oneScreen: true })

  // KI-65 층 입구 로컬
  await ctx.waitFor(
    "KI-65 층 입구 로컬",
    async () => (await ctx.kioskMode(fpage)) === "local",
    { timeout: 25_000 }
  )
  const localNote = await fpage
    .locator('[data-part="floor-local"]')
    .evaluate((e) => e.textContent.replace(/\s+/g, " ").trim())
  ctx.check(
    localNote.endsWith("서버가 답하지 않아 현황을 확인할 수 없습니다"),
    `KI-65 로컬 글 — ${localNote}`
  )
  const fv = await ctx.floorView(fpage)
  const drawn = await fpage.evaluate(
    () =>
      document.querySelectorAll(
        '[data-part="floor-room-band"], [data-part="plan-room-band"], [data-part="floor-room"] [data-part="occupancy"]'
      ).length
  )
  ctx.check(
    fv.rows.length === 4 &&
      fv.rows.every((r) => r.band === "none") &&
      fv.fills.every((f) => f.tone === "none") &&
      drawn === 0 &&
      fv.rows.every((r) => !/까지 비어 있음|예약 없음|재실/.test(r.text)),
    `KI-65 로컬 값을 그림 — ${JSON.stringify({ fv, drawn })}`
  )
  await ctx.fixedSize(ctx, fpage, "KI-65 로컬", "floor", { oneScreen: true })

  // ── 다시 띄움 → 로컬 값을 버리고 다시 맞춤 ──
  const t0 = trials.length
  let synced = false
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/state") synced = true
  })
  await ctx.sim.startSim()
  await ctx.waitKiosk(page, 45_000)
  await ctx.waitKiosk(fpage, 45_000)
  ctx.check(trials.length > t0, "KI-43 다시 띄운 뒤 새 체험 토큰을 받지 않음")
  ctx.check(synced, "KI-43 다시 띄운 뒤 /api/state를 다시 받지 않음")
  const st = await ctx.api.state(await ctx.adminTokenFor(ctx.api))
  const seedNow = st.reservations?.find?.((r) => r.id === "rsv-seed-2")
  const back = await ctx.doorView(page)
  ctx.check(
    back.room === ctx.TRIAL_ROOM.name &&
      back.actions.every((a) => !a.locked) &&
      back.lockReason === "" &&
      (seedNow === undefined || back.now.includes(seedNow.title)),
    `KI-43 다시 맞춘 K-2 — ${JSON.stringify(back)}`
  )
  ctx.check(
    (await fpage.locator('[data-part="floor-local"]').count()) === 0 &&
      (await ctx.floorView(fpage)).rows.every((r) => r.band !== "none"),
    "KI-65 다시 띄운 뒤에도 층 입구가 로컬 표시"
  )
  ctx.check(
    doorPosts.length === 0,
    `KI-43 로컬 동안 · 뒤 예약 요청이 서버로 감 — ${doorPosts.join(",")}`
  )
  ctx.note(
    `KI-43 (나) 멈춘 뒤 ${after}ms 만에 로컬 · 다시 띄운 뒤 체험 토큰 ${trials.length - t0}번`
  )
}
