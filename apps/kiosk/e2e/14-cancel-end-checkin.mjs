// 판정 표 11 KI-56 · KI-77 · KI-76 — 취소 · 지금 끝내기 · 체크인(엔진 셋 · 고정 크기는 대화상자마다)
// KI-77 그 키오스크가 만든 진행 중 예약에만 「지금 끝내기」 → ConfirmDialog → 200 · 끝 시각 = 지금 · K-2 쓸 수 있음 /
//       web · 다른 단말이 만든 예약 → 403 · 허용 기능 「취소」가 꺼진 단말 → 403 · 거절 뒤 저장된 예약 그대로
// KI-56 그 키오스크가 만든(mine) 예약에만 「취소」 → ConfirmDialog → 200 / web · 다른 단말이 만든 예약 → 단추 없음 · REST 403 ·
//       끝난 예약 → 409 ENDED · 이미 취소 → 409 CANCELLED · 시작 전(시험 시계를 5분 되돌림 — REST)도 200
// KI-76 맡은 방 예약의 「체크인」 → 200 — web에서 만든 예약 · 다른 단말이 만든 예약도 · 허용 기능 칸과 무관(모두 끈 단말)
// 층 입구 · 맡지 않은 방의 403은 05-scope
export const name = "KI-56 · KI-77 · KI-76 취소 · 지금 끝내기 · 체크인"

const MIN = 60_000

export async function run(ctx) {
  // 시험 시계를 옮긴 뒤에는 토큰을 다시 받는다(KI-76에서 15분 가까이 옮김 — 사용자 토큰 15분이 끝남)
  let admin = await ctx.adminTokenFor(ctx.api)
  const user = await ctx.tokenOf(ctx.api, "user")
  const rest = (method, path, token, body) =>
    ctx.kioskCall(ctx, method, path, { token, body })
  const expect = (r, status, code, where) =>
    ctx.check(
      r.status === status && (code === undefined || r.body?.code === code),
      `${where} → ${r.status} ${r.body?.code ?? ""}(기대 ${status}${code ? ` ${code}` : ""})`
    )
  const tokenFor = async (roomId, abilities, name = "E2E REST") =>
    (
      await ctx.terminalSession(
        ctx,
        (await ctx.issueTerminal(ctx, roomId, { abilities, name })).code
      )
    ).token
  const stored = async (id) =>
    (await ctx.api.reservations(admin)).reservations.find((r) => r.id === id)
  const confirm = async (page, part, action, where) => {
    await page
      .locator(`[data-part="door-actions"] [data-part="${part}"]`)
      .click()
    const dialog = ctx.kioskDialog(page)
    await dialog.waitFor()
    const text = await dialog.evaluate((e) => e.innerText.replace(/\s+/g, " "))
    await ctx.fixedSize(ctx, page, `${where} 확인 대화상자`, "door", {
      oneScreen: true,
    })
    const res = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname.endsWith(`/${action}`)
    )
    await dialog
      .getByRole("button", {
        name: {
          cancel: "예약 취소",
          finish: "지금 끝내기",
          "check-in": "체크인",
        }[action],
        exact: true,
      })
      .click()
    const r = await res
    ctx.check(r.status() === 200, `${where} → ${r.status()}`)
    await ctx.waitFor(
      `${where} 대화상자 닫힘`,
      async () => (await ctx.kioskDialog(page).count()) === 0
    )
    return { text, reservation: (await r.json()).reservation }
  }
  const book30 = async (page) => {
    await page
      .locator(
        '[data-part="door-actions"] [data-part="book"][data-minutes="30"]'
      )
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
      "즉시 예약 뒤 대화상자 닫힘",
      async () => (await ctx.kioskDialog(page).count()) === 0
    )
    return (await r.json()).reservation
  }
  const freeAgain = (page, where) =>
    ctx.waitFor(
      `${where} 뒤 예약 가능`,
      async () => (await ctx.doorView(page)).band === "free"
    )

  // ── 회의실 C 화면 · REST 단말 둘(다른 단말 · 취소를 끈 단말) ──
  const c = await ctx.issueTerminal(ctx, "room-c")
  const { page } = await ctx.kioskOpen(ctx, "door")
  await ctx.registerCode(page, ctx.base, c.code)
  const other = await tokenFor("room-c", {
    instant: true,
    extend: true,
    cancel: true,
  })
  const noCancel = await tokenFor("room-c", {
    instant: true,
    extend: true,
    cancel: false,
  })

  // ── KI-77 지금 끝내기(화면) ──
  // 목록 다시 받기(GET /api/reservations)를 1.5초 늦춘다 — 이 단말 표시(mine)가 다시 받기가 아니라 예약 응답에서 와야
  // 예약 직후 「지금 끝내기」 · 「취소」가 곧바로 보인다(D-087 — 고치기 전 firefox 동시 6에서 24번 중 3번 「check-in,extend」뿐 · 늦음을 주입해 늘 재현)
  const RESERVATIONS = /\/api\/reservations(?:\?|$)/
  const slowList = async (route) => {
    if (route.request().method() === "GET")
      await new Promise((ok) => setTimeout(ok, 1500))
    await route.continue().catch(() => {})
  }
  await page.route(RESERVATIONS, slowList)
  const m1 = await book30(page)
  // 실시간 사건(공용 칸)이 오기까지만 기다리고, 그 뒤 한 번 읽는다
  await ctx.waitFor("KI-77 내 예약이 K-2에 진행 중으로 보임", async () =>
    ["busy", "awaiting"].includes((await ctx.doorView(page)).band)
  )
  const v1 = await ctx.doorView(page)
  ctx.check(
    ["end", "cancel"].every((p) => v1.actions.some((a) => a.part === p)),
    `KI-77 · KI-56 내 진행 중 예약에 단추가 없음 — ${v1.actions.map((a) => a.part).join(",")}`
  )
  await page.unroute(RESERVATIONS, slowList)
  const fin = await confirm(page, "end", "finish", "KI-77 지금 끝내기")
  ctx.check(
    fin.text.includes("이 예약을 지금 끝냅니까?") &&
      fin.text.includes(m1.title),
    `KI-77 확인 글 — ${fin.text}`
  )
  const now1 = await ctx.serverNow(ctx.api)
  ctx.check(
    Math.abs(Date.parse(fin.reservation.endAt) - now1) < 10_000,
    `KI-77 끝 시각이 지금이 아님 — ${fin.reservation.endAt}`
  )
  await freeAgain(page, "KI-77 지금 끝내기")

  // ── KI-56 취소(화면) ──
  const m2 = await book30(page)
  const can = await confirm(page, "cancel", "cancel", "KI-56 취소")
  ctx.check(
    can.text.includes("이 예약을 취소합니까?") &&
      can.text.includes("취소하면 되돌릴 수 없습니다") &&
      can.reservation.cancelled === true &&
      can.reservation.id === m2.id,
    `KI-56 취소 — ${can.text}`
  )
  await freeAgain(page, "KI-56 취소")
  const result = await page
    .locator('[data-part="result"]')
    .evaluate((e) => e.innerText.replace(/\s+/g, " ").trim())
  ctx.check(result.endsWith("예약을 취소했습니다"), `KI-56 결과 글 — ${result}`)

  // ── 다른 단말이 만든 예약 — 화면에 취소 · 지금 끝내기 없음 · REST 403 · 그대로 ──
  const byOther = (
    await rest("POST", "/kiosk/reservations", other, { minutes: 30 })
  ).body.reservation
  await ctx.waitFor(
    "다른 단말 예약이 K-2에 보임",
    async () => (await ctx.doorView(page)).band !== "free"
  )
  const v2 = await ctx.doorView(page)
  ctx.check(
    !v2.actions.some((a) => a.part === "cancel" || a.part === "end"),
    `KI-56 · KI-77 다른 단말 예약에 단추 — ${v2.actions.map((a) => a.part).join(",")}`
  )
  const cToken = await tokenFor("room-c", {
    instant: true,
    extend: true,
    cancel: true,
  })
  const s0 = await stored(byOther.id)
  expect(
    await rest("POST", `/reservations/${byOther.id}/cancel`, cToken),
    403,
    undefined,
    "KI-56 다른 단말 예약 취소"
  )
  expect(
    await rest("POST", `/reservations/${byOther.id}/finish`, cToken),
    403,
    undefined,
    "KI-77 다른 단말 예약 지금 끝내기"
  )
  // 만든 단말은 끝낼 수 있음(거절이 범위 때문임을 가름)
  expect(
    await rest("POST", `/reservations/${byOther.id}/finish`, other),
    200,
    undefined,
    "만든 단말의 지금 끝내기"
  )
  // 끝난 예약 → 409 ENDED
  expect(
    await rest("POST", `/reservations/${byOther.id}/cancel`, other),
    409,
    "ENDED",
    "KI-56 끝난 예약 취소"
  )
  // 취소를 끈 단말은 제가 만든 예약도 못 끝냄
  const nc = (
    await rest("POST", "/kiosk/reservations", noCancel, { minutes: 30 })
  ).body.reservation
  const nc0 = await stored(nc.id)
  expect(
    await rest("POST", `/reservations/${nc.id}/finish`, noCancel),
    403,
    undefined,
    "KI-77 취소를 끈 단말의 지금 끝내기"
  )
  expect(
    await rest("POST", `/reservations/${nc.id}/cancel`, noCancel),
    403,
    undefined,
    "KI-56 취소를 끈 단말의 취소"
  )
  const nc1 = await stored(nc.id)
  ctx.check(
    nc1.revision === nc0.revision && nc1.endAt === nc0.endAt && !nc1.cancelled,
    `KI-77 거절 뒤 예약이 바뀜 — ${JSON.stringify({ nc0, nc1 })}`
  )
  const s1 = await stored(byOther.id)
  ctx.check(
    s0.revision + 1 === s1.revision,
    `KI-77 다른 단말 거절 뒤 버전 — ${s0.revision} → ${s1.revision}(만든 단말이 끝낸 한 번만 오름)`
  )
  // 관리자가 비움
  expect(
    await rest("POST", `/reservations/${nc.id}/finish`, admin),
    200,
    undefined,
    "관리자 지금 끝내기"
  )

  // ── web에서 만든 예약 — 취소 · 지금 끝내기 403 ──
  const slot = ctx.nextSlot((await ctx.serverNow(ctx.api)) + MIN)
  const web = (
    await ctx.api.reserve(user, {
      roomId: "room-c",
      title: "웹 회의",
      startAt: ctx.seoulIso(slot),
      endAt: ctx.seoulIso(slot + 15 * MIN),
    })
  ).reservation
  expect(
    await rest("POST", `/reservations/${web.id}/cancel`, cToken),
    403,
    undefined,
    "KI-56 web 예약 취소"
  )
  expect(
    await rest("POST", `/reservations/${web.id}/finish`, cToken),
    403,
    undefined,
    "KI-77 web 예약 지금 끝내기"
  )
  await ctx.waitFor("web 예약이 K-2 다음 예약으로", async () =>
    (await ctx.doorView(page)).now.includes(
      `${ctx.seoulHm(slot)}까지 비어 있음`
    )
  )
  ctx.check(
    !(await ctx.doorView(page)).actions.some((a) => a.part === "cancel"),
    "KI-56 web 예약에 취소 단추"
  )

  ctx.note(
    "KI-56 · KI-77 다른 단말 · web · 취소를 끈 단말 403 · 끝난 예약 409 ENDED"
  )

  // ── KI-76 체크인 — 회의실 D(사람 0명) · 모두 끈 단말 화면 ──
  await ctx.api.setPeople("room-d", 0)
  const ds = ctx.nextSlot((await ctx.serverNow(ctx.api)) + 1_000)
  const webD = (
    await ctx.api.reserve(user, {
      roomId: "room-d",
      title: "체크인 회의",
      startAt: ctx.seoulIso(ds),
      endAt: ctx.seoulIso(ds + 30 * MIN),
    })
  ).reservation
  // 단말은 시계를 시작 30초 앞으로 옮긴 뒤 내주고 등록한다 — 등록 뒤 15분 가까이 옮기면 단말 토큰이 거의 끝나
  // 누르는 때 갱신 · 다시 붙기(잠금)와 겹친다(firefox 부하 10번에 1번 「체크인」 POST 없음 — 끝나는 때에 맞춰 시계를 옮기는 주입으로 다시 남).
  // 등록 코드(10분)도 옮긴 뒤에 받는다
  await ctx.shiftTo(ctx.api, ds - 30_000)
  const d = await ctx.issueTerminal(ctx, "room-d", {
    abilities: { instant: false, extend: false, cancel: false },
    name: "E2E 끈 단말",
  })
  const pd = (await ctx.kioskOpen(ctx, "door")).page
  await ctx.registerCode(pd, ctx.base, d.code)
  await ctx.shiftTo(ctx.api, ds + 30_000)
  admin = await ctx.adminTokenFor(ctx.api)
  await ctx.waitFor(
    "KI-76 체크인 전 띠 · 체크인 단추",
    async () => {
      const v = await ctx.doorView(pd)
      return (
        v.band === "awaiting" &&
        /^체크인 전 — \d+분 뒤 자동 해제$/.test(v.bandText) &&
        v.actions.map((a) => a.part).join(",") === "check-in"
      )
    },
    { timeout: 15_000 }
  )
  await ctx.fixedSize(ctx, pd, "KI-76 체크인 전", "door", { oneScreen: true })
  const ci = await confirm(pd, "check-in", "check-in", "KI-76 web 예약 체크인")
  // 키오스크 응답은 체크인 주체 없이 checkedIn만(A-23) — 주체는 관리자 목록에서
  const ciStored = await stored(webD.id)
  ctx.check(
    ci.reservation.id === webD.id &&
      ci.reservation.checkedIn === true &&
      ciStored.checkIn?.by === "terminal",
    `KI-76 web 예약 체크인 — ${JSON.stringify({ k: ci.reservation.checkedIn, s: ciStored.checkIn })}`
  )
  await ctx.waitFor(
    "KI-76 체크인 뒤 사용 중",
    async () => (await ctx.doorView(pd)).band === "busy"
  )
  expect(
    await rest("POST", `/reservations/${webD.id}/finish`, admin),
    200,
    undefined,
    "관리자 지금 끝내기"
  )
  // 다른 단말이 만든 예약 — 그 방 다른 단말이 즉시 예약 → 화면(모두 끈 단말)이 체크인
  const dOther = await tokenFor("room-d", {
    instant: true,
    extend: true,
    cancel: true,
  })
  const od = (
    await rest("POST", "/kiosk/reservations", dOther, { minutes: 30 })
  ).body.reservation
  await ctx.waitFor("KI-76 다른 단말 예약 체크인 단추", async () =>
    (await ctx.doorView(pd)).actions.some((a) => a.part === "check-in")
  )
  const ci2 = await confirm(
    pd,
    "check-in",
    "check-in",
    "KI-76 다른 단말 예약 체크인"
  )
  ctx.check(
    ci2.reservation.id === od.id,
    "KI-76 다른 단말 예약을 체크인하지 않음"
  )
  ctx.note(
    "KI-76 web 예약 · 다른 단말 예약 모두 체크인 200(허용 기능을 모두 끈 단말)"
  )

  // ── KI-56 이미 취소 · 시작 전(시험 시계 5분 되돌림) ──
  // 회의실 D는 방금 체크인한 예약이 진행 중 — 관리자가 끝내고 그 방 다른 단말이 새로 만듦
  expect(
    await rest("POST", `/reservations/${od.id}/finish`, admin),
    200,
    undefined,
    "관리자 지금 끝내기"
  )
  const y = (await rest("POST", "/kiosk/reservations", dOther, { minutes: 30 }))
    .body.reservation
  const clock = await ctx.api.clock()
  await ctx.api.setClock({ shiftMs: clock.shiftMs - 5 * MIN })
  const before = await stored(y.id)
  const nowBack = await ctx.serverNow(ctx.api)
  ctx.check(
    Date.parse(before.startAt) > nowBack,
    `KI-56 시계를 되돌렸는데 시작 전이 아님 — ${before.startAt}`
  )
  expect(
    await rest("POST", `/reservations/${y.id}/cancel`, dOther),
    200,
    undefined,
    "KI-56 시작 전 예약 취소"
  )
  expect(
    await rest("POST", `/reservations/${y.id}/cancel`, dOther),
    409,
    "CANCELLED",
    "KI-56 이미 취소"
  )
  await ctx.api.setClock({ shiftMs: clock.shiftMs })
}
