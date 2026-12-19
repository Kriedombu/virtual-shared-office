// 판정 표 11 KI-14 · KI-15 · KI-18 — 폐기 · 다시 내주기 · 처음 상태로(시드에 없는 단말)(엔진 셋 +고정)
// KI-14 관리자 폐기(AD-46과 같은 연산) → 서버 DISCONNECT 0x98로 곧바로 끊김 · 갱신 401 TERMINAL_NOT_REGISTERED · 옛 토큰 REST 401 →
//   K-1 「이 단말의 등록이 폐기되었습니다 …」 · 입력하던 것(대화상자 제목) 지움 · sessionStorage 갱신 자격 지움
// KI-15 다시 내주기 → 옛 갱신 자격 401 · K-1 → 새 코드로 다시 등록하면 같은 단말 · 같은 방 K-2
// KI-18 관리자가 만든 단말 → 「처음 상태로」 → K-1 「단말 등록이 없습니다」 · 그 단말이 관리자 목록에 없음
export const name = "KI-14 · KI-15 · KI-18 폐기 · 다시 내주기 · 처음 상태로"

export async function run(ctx) {
  // ── KI-14 폐기 ──
  const a = await ctx.issueTerminal(ctx, "room-c", { name: "E2E 폐기" })
  const { page, context } = await ctx.kioskOpen(ctx, "door")
  const sock = await ctx.kioskSocket(context)
  await ctx.registerCode(page, ctx.base, a.code)
  const credential = (await ctx.kioskStorage(page)).session[
    ctx.KIOSK_REFRESH_KEY
  ]
  const token = sock.passwords.at(-1)
  ctx.check(
    typeof token === "string" && token.length > 20,
    "KI-14 연결 토큰을 읽지 못함"
  )
  // 입력하던 것 — 즉시 예약 대화상자에 제목을 쓰던 채
  await page.locator('[data-part="book"][data-minutes="30"]').click()
  const dialog = ctx.kioskDialog(page)
  await dialog.waitFor()
  await dialog.getByLabel("예약 제목").fill("폐기 전에 쓰던 제목")
  await ctx.revokeTerminal(ctx, a.terminal.terminalId)
  const rejection = page.locator('[data-part="start-rejection"]')
  await ctx.waitFor(
    "KI-14 K-1 폐기 글",
    async () =>
      (await rejection.count()) === 1 &&
      (await rejection.innerText()).includes(
        "이 단말의 등록이 폐기되었습니다. 관리자 웹에서 새 등록 코드를 받아야 합니다"
      )
  )
  ctx.check(
    sock.disconnects.includes(0x98),
    `KI-14 서버 DISCONNECT 0x98을 받지 않음 — ${sock.disconnects.join(",")}`
  )
  ctx.check(
    (await page.locator('[role="dialog"]').count()) === 0,
    "KI-14 대화상자가 남음(입력하던 것을 지우지 않음)"
  )
  const st = await ctx.kioskStorage(page)
  ctx.check(
    Object.keys(st.session).length === 0,
    `KI-14 갱신 자격이 남음 — ${Object.keys(st.session).join(",")}`
  )
  const refresh = await ctx.kioskCall(ctx, "POST", "/terminal/refresh", {
    body: { refreshCredential: credential },
  })
  ctx.check(
    refresh.status === 401 && refresh.body?.code === "TERMINAL_NOT_REGISTERED",
    `KI-14 폐기 뒤 갱신 → ${refresh.status} ${refresh.body?.code}`
  )
  const direct = await ctx.kioskCall(ctx, "GET", "/state", { token })
  ctx.check(direct.status === 401, `KI-14 폐기된 토큰 REST → ${direct.status}`)
  await ctx.fixedSize(ctx, page, "KI-14 K-1 폐기", "door")

  // ── KI-15 다시 내주기 ──
  const b = await ctx.issueTerminal(ctx, "room-d", { name: "E2E 다시 내주기" })
  const second = await ctx.kioskOpen(ctx, "door")
  await ctx.registerCode(second.page, ctx.base, b.code)
  const oldCredential = (await ctx.kioskStorage(second.page)).session[
    ctx.KIOSK_REFRESH_KEY
  ]
  const re = await ctx.reissueTerminal(ctx, b.terminal.terminalId)
  await ctx.waitStart(second.page)
  const old = await ctx.kioskCall(ctx, "POST", "/terminal/refresh", {
    body: { refreshCredential: oldCredential },
  })
  ctx.check(old.status === 401, `KI-15 옛 갱신 자격 → ${old.status}`)
  const again = second.page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/terminal/register"
  )
  await ctx.registerCode(second.page, ctx.base, re.code)
  const ag = await (await again).json()
  ctx.check(
    ag.terminal.terminalId === b.terminal.terminalId,
    `KI-15 다시 등록한 단말이 다름 — ${ag.terminal.terminalId}`
  )
  ctx.check(
    (await ctx.doorView(second.page)).room === "회의실 D",
    "KI-15 다시 등록 뒤 같은 방이 아님"
  )

  // ── KI-18 처음 상태로 — 시드에 없는 단말 ──
  const resets = await ctx.adminTokenFor(ctx.api)
  await ctx.api.adminReset(resets)
  const r18 = second.page.locator('[data-part="start-rejection"]')
  await ctx.waitFor(
    "KI-18 K-1 「단말 등록이 없습니다」",
    async () =>
      (await r18.count()) === 1 &&
      (await r18.getAttribute("data-rejection")) === "notRegistered" &&
      (await r18.innerText()).includes("단말 등록이 없습니다"),
    { timeout: 30_000 }
  )
  const list = await ctx.kioskCall(ctx, "GET", "/admin/terminals", {
    token: await ctx.adminTokenFor(ctx.api),
  })
  ctx.check(
    !list.body.terminals.some((t) => t.terminalId === b.terminal.terminalId),
    "KI-18 처음 상태로 뒤 관리자 목록에 그 단말이 남음"
  )
  await ctx.fixedSize(ctx, second.page, "KI-18 K-1 등록 없음", "door")
  ctx.note(
    `KI-14 DISCONNECT ${sock.disconnects.map((c) => `0x${c.toString(16)}`).join(",")} · KI-15 ${b.terminal.terminalId} 다시 등록 · KI-18 처음 상태로 뒤 K-1`
  )
}
