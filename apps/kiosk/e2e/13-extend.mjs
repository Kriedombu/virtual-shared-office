// 판정 표 11 KI-51 · KI-52 · KI-53 — 연장(엔진 셋 +고정)
// KI-51 진행 중 예약 「30분 연장」 → 200 · kioskExtensions 1 → 2 · 2번 뒤 화면은 단추를 잠그고 까닭 글 · 화면 잠금을 빼고 REST로 셋째 → 409 EXTEND_LIMIT
// KI-52 다음 예약까지 30분이 안 남은 예약 → 화면은 연장을 잠그고 까닭 글 · REST 연장 → 409 CONFLICT · 예약 그대로(수정 순번 그대로)
// KI-53 연장 뒤 끝 시각과 다음 예약 시작이 15분 안(사람이 정할 것 8번 권고) → 「연장했습니다. hh:mm에 다음 예약이 있습니다」
export const name = "KI-51 · KI-52 · KI-53 연장"

const MIN = 60_000

/** 그 단말 화면에서 즉시 예약 30분 → 만든 예약 */
async function book30(ctx, page) {
  await page
    .locator('[data-part="door-actions"] [data-part="book"][data-minutes="30"]')
    .click()
  const dialog = ctx.kioskDialog(page)
  await dialog.waitFor()
  const res = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname === "/api/kiosk/reservations"
  )
  await dialog.getByRole("button", { name: "예약", exact: true }).click()
  const r = await res
  ctx.check(r.status() === 201, `즉시 예약 → ${r.status()}`)
  await ctx.waitFor(
    "즉시 예약 뒤 연장 단추",
    async () =>
      (await page
        .locator('[data-part="door-actions"] [data-part="extend"]')
        .count()) === 1
  )
  return (await r.json()).reservation
}

/** 연장 대화상자를 열어 보내고 응답(200)과 결과 글 */
async function extendOnce(ctx, page, where) {
  await page.locator('[data-part="door-actions"] [data-part="extend"]').click()
  const dialog = ctx.kioskDialog(page)
  await dialog.waitFor()
  const range = await dialog.locator('[data-part="extend-range"]').innerText()
  const res = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      /\/api\/reservations\/[\w-]+\/extend$/.test(new URL(r.url()).pathname)
  )
  await dialog.getByRole("button", { name: "30분 연장", exact: true }).click()
  const r = await res
  ctx.check(r.status() === 200, `${where} 연장 → ${r.status()}`)
  await ctx.waitFor(
    `${where} 대화상자 닫힘`,
    async () => (await ctx.kioskDialog(page).count()) === 0
  )
  const result = await page
    .locator('[data-part="result"]')
    .evaluate((e) => e.innerText.replace(/\s+/g, " ").trim())
  return { reservation: (await r.json()).reservation, range, result }
}

const listed = async (ctx, admin, id) =>
  (await ctx.api.reservations(admin)).reservations.find((r) => r.id === id)

export async function run(ctx) {
  const admin = await ctx.adminTokenFor(ctx.api)
  const user = await ctx.tokenOf(ctx.api, "user")

  // ── KI-51 회의실 C — 두 번까지 ──
  const c = await ctx.issueTerminal(ctx, "room-c")
  const cRest = await ctx.issueTerminal(ctx, "room-c", { name: "E2E REST" })
  const cToken = (await ctx.terminalSession(ctx, cRest.code)).token
  const { page } = await ctx.kioskOpen(ctx, "door")
  await ctx.registerCode(page, ctx.base, c.code)
  const made = await book30(ctx, page)
  const end0 = Date.parse(made.endAt)
  // 대화상자 · 고정 크기
  await page.locator('[data-part="door-actions"] [data-part="extend"]').click()
  const dialog = ctx.kioskDialog(page)
  await dialog.waitFor()
  const target = await dialog.locator('[data-part="extend-target"]').innerText()
  const range = await dialog.locator('[data-part="extend-range"]').innerText()
  ctx.check(
    target.startsWith(`${made.title} · `) &&
      range ===
        `끝 시각 ${ctx.seoulHm(end0)} → ${ctx.seoulHm(end0 + 30 * MIN)}`,
    `KI-51 연장 대화상자 — ${target} / ${range}`
  )
  await ctx.fixedSize(ctx, page, "KI-51 연장 대화상자", "door", {
    oneScreen: true,
  })
  await ctx.closeKioskDialog(page)
  const e1 = await extendOnce(ctx, page, "KI-51 첫째")
  ctx.check(
    e1.reservation.kioskExtensions === 1 &&
      Date.parse(e1.reservation.endAt) === end0 + 30 * MIN &&
      // Alert 아이콘 글이 앞에 붙는다 — 글 끝까지 견줌
      e1.result.endsWith("연장했습니다"),
    `KI-51 첫째 연장 — ${JSON.stringify({ k: e1.reservation.kioskExtensions, end: e1.reservation.endAt, result: e1.result })}`
  )
  const e2 = await extendOnce(ctx, page, "KI-51 둘째")
  ctx.check(
    e2.reservation.kioskExtensions === 2 &&
      Date.parse(e2.reservation.endAt) === end0 + 60 * MIN,
    `KI-51 둘째 연장 — ${JSON.stringify(e2.reservation)}`
  )
  await ctx.waitFor("KI-51 두 번 뒤 연장 잠금 · 까닭", async () => {
    const v = await ctx.doorView(page)
    const ext = v.actions.find((a) => a.part === "extend")
    return (
      ext?.locked === true &&
      v.lockReason === "이 예약은 더 연장할 수 없습니다(2번까지)"
    )
  })
  await ctx.fixedSize(ctx, page, "KI-51 2번 뒤 잠금", "door", {
    oneScreen: true,
  })
  const third = await ctx.kioskCall(
    ctx,
    "POST",
    `/reservations/${made.id}/extend`,
    { token: cToken, body: {} }
  )
  ctx.check(
    third.status === 409 && third.body?.code === "EXTEND_LIMIT",
    `KI-51 화면 잠금을 빼고 셋째 → ${third.status} ${third.body?.code}`
  )
  const kept = await listed(ctx, admin, made.id)
  ctx.check(
    kept.kioskExtensions === 2 && Date.parse(kept.endAt) === end0 + 60 * MIN,
    `KI-51 셋째 거절 뒤 예약 — ${JSON.stringify(kept)}`
  )
  ctx.note(
    `KI-51 연장 ${ctx.seoulHm(end0)} → ${ctx.seoulHm(end0 + 60 * MIN)} · 셋째 REST ${third.status} ${third.body?.code}`
  )

  // ── KI-53 회의실 D — 연장 뒤 15분 안에 다음 예약 ──
  const d = await ctx.issueTerminal(ctx, "room-d")
  const pd = (await ctx.kioskOpen(ctx, "door")).page
  await ctx.registerCode(pd, ctx.base, d.code)
  const md = await book30(ctx, pd)
  const newEnd = Date.parse(md.endAt) + 30 * MIN
  const s = ctx.nextSlot(newEnd)
  await ctx.api.reserve(user, {
    roomId: "room-d",
    title: "이어지는 회의",
    startAt: ctx.seoulIso(s),
    endAt: ctx.seoulIso(s + 15 * MIN),
  })
  await ctx.waitFor("KI-53 다음 예약이 들어옴", async () =>
    (await ctx.doorView(pd)).next.includes("이어지는 회의")
  )
  const e53 = await extendOnce(ctx, pd, "KI-53")
  ctx.check(
    e53.result.endsWith(
      `연장했습니다. ${ctx.seoulHm(s)}에 다음 예약이 있습니다`
    ),
    `KI-53 성공 + 경고 — ${e53.result}`
  )
  await ctx.fixedSize(ctx, pd, "KI-53 연장 성공 + 경고", "door", {
    oneScreen: true,
  })
  ctx.note(
    `KI-53 새 끝 ${ctx.seoulHm(newEnd)} · 다음 예약 ${ctx.seoulHm(s)}(${Math.round((s - newEnd) / 1000)}초 뒤)`
  )

  // ── KI-52 회의실 A — 다음 예약까지 30분이 안 남음 ──
  const cancelSeed = await ctx.api.cancel(admin, "rsv-seed-1")
  ctx.check(
    cancelSeed?.reservation?.cancelled === true,
    "KI-52 시드 예약(회의실 A) 취소가 되지 않음"
  )
  const a = await ctx.reissueTerminal(ctx, "kiosk-room-a")
  const aRest = await ctx.issueTerminal(ctx, "room-a", { name: "E2E REST" })
  const aToken = (await ctx.terminalSession(ctx, aRest.code)).token
  const pa = (await ctx.kioskOpen(ctx, "door")).page
  await ctx.registerCode(pa, ctx.base, a.code)
  const ma = await book30(ctx, pa)
  const sa = ctx.nextSlot(Date.parse(ma.endAt))
  await ctx.api.reserve(user, {
    roomId: "room-a",
    title: "막는 회의",
    startAt: ctx.seoulIso(sa),
    endAt: ctx.seoulIso(sa + 15 * MIN),
  })
  await ctx.waitFor("KI-52 연장 잠금 · 까닭", async () => {
    const v = await ctx.doorView(pa)
    const ext = v.actions.find((x) => x.part === "extend")
    return (
      ext?.locked === true &&
      v.lockReason === "다음 예약이 이어져 연장할 수 없습니다"
    )
  })
  await ctx.fixedSize(ctx, pa, "KI-52 연장 잠금", "door", { oneScreen: true })
  const before = await listed(ctx, admin, ma.id)
  const r52 = await ctx.kioskCall(
    ctx,
    "POST",
    `/reservations/${ma.id}/extend`,
    {
      token: aToken,
      body: {},
    }
  )
  ctx.check(
    r52.status === 409 && r52.body?.code === "CONFLICT",
    `KI-52 화면 사전 검사를 빼고 REST 연장 → ${r52.status} ${r52.body?.code}`
  )
  const after = await listed(ctx, admin, ma.id)
  ctx.check(
    after.revision === before.revision &&
      after.endAt === before.endAt &&
      after.kioskExtensions === before.kioskExtensions,
    `KI-52 거절 뒤 예약이 바뀜 — ${JSON.stringify({ before, after })}`
  )
  ctx.note(
    `KI-52 끝 ${ctx.seoulHm(Date.parse(ma.endAt))} · 다음 예약 ${ctx.seoulHm(sa)} → REST ${r52.status} · 수정 순번 ${after.revision} 그대로`
  )
}
