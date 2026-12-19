// 판정 표 08 W2-23 — 내 명령과 같은 값으로 다른 사람이 바꿈(승인된 반영 확인 방식 — appliedSeq ≥ 내 순번 · D-010 1번)(크롬)
// 두 브라우저 문맥: 운영자 A · 관리자 B · 시연용 조명
// (1) B 「켜기」(순번 n) → 그 명령이 기기 줄을 붙잡는 동안(slow-response 3초) 다시 slow-response를 걸고 A 「켜기」(n+1) →
//     B가 반영된 보고(값 켜짐 · appliedSeq n)가 와도 A는 반영 확인이 아님(값은 같지만 순번이 낮음) → appliedSeq n+1 보고에서 A 반영 확인
// (2) 거꾸로 A 「끄기」(n) · B 「끄기」(n+1)에 reorder — 기기가 B를 먼저 적용 · 보고(n+1) → 그 보고로 A도 반영 확인(덮음 경고)
export const name = "W2-23 같은 값으로 다른 사람이 바꿈"
export const only = "chromium"

const LIGHT = "room-a-light-1"

async function faultGone(ctx, deviceId) {
  const token = await ctx.tokenOf(ctx.api, "admin")
  return ctx.waitFor(`${deviceId} 장애 단계 소비`, async () => {
    const r = await fetch(`${ctx.sim.simUrl}/api/faults`, {
      headers: { authorization: `Bearer ${token}` },
    })
    const b = await r.json()
    return b.active.find((a) => a.deviceId === deviceId)?.fault === null
  })
}

async function status(ctx, page, where, want) {
  return ctx.waitFor(where, async () => {
    const c = await ctx.latestCommand(page)
    return c && c.status === want ? c : false
  })
}

export async function run(ctx) {
  const a = (await ctx.open()).page
  await ctx.signIn(a, ctx.base, "operator")
  const b = (await ctx.open()).page
  await ctx.signIn(b, ctx.base, "admin")
  await ctx.openControl(a, ctx.base, LIGHT)
  await ctx.openControl(b, ctx.base, LIGHT)
  const n0 = (await ctx.deviceNow(ctx.api, LIGHT)).state.appliedSeq

  // ── (1) B n · A n+1 ──
  await ctx.injectFault(ctx.api, LIGHT, "slow-response")
  await b.locator('[data-part="turn-on"]').click()
  const bAcc = await status(ctx, b, "W2-23 B 접수됨", "accepted")
  await faultGone(ctx, LIGHT)
  await ctx.injectFault(ctx.api, LIGHT, "slow-response")
  await a.locator('[data-part="turn-on"]').click()
  const aAcc = await status(ctx, a, "W2-23 A 접수됨", "accepted")
  // B가 반영된 보고(값 켜짐 · appliedSeq n)
  const atB = await ctx.waitFor("W2-23 B 반영 보고", async () => {
    const d = await ctx.deviceNow(ctx.api, LIGHT)
    return d.state.appliedSeq === n0 + 1 && d.state.values.power === "on"
      ? d
      : false
  })
  await ctx.waitFor(
    "W2-23 A 화면도 기기 표시 켜짐(같은 값)",
    async () => (await ctx.shownPower(a, LIGHT)).detail === "on"
  )
  const aMid = await ctx.latestCommand(a)
  const stillN = (await ctx.deviceNow(ctx.api, LIGHT)).state.appliedSeq
  ctx.check(
    aMid.commandId === aAcc.commandId && aMid.status === "accepted",
    `W2-23 B의 보고(순번 ${atB.state.appliedSeq})로 A가 ${aMid.status}`
  )
  ctx.check(
    stillN === n0 + 1,
    `W2-23 A 판정 때 서버 순번 ${stillN}(기대 ${n0 + 1})`
  )
  const bDone = await status(ctx, b, "W2-23 B 반영 확인", "applied")
  const aDone = await status(ctx, a, "W2-23 A 반영 확인(n+1 보고)", "applied")
  const n2 = (await ctx.deviceNow(ctx.api, LIGHT)).state.appliedSeq
  ctx.check(n2 === n0 + 2, `W2-23 A 반영 때 순번 ${n2}(기대 ${n0 + 2})`)
  ctx.check(
    aDone.note === null && bDone.commandId === bAcc.commandId,
    `W2-23 A 반영 확인 경고 — ${aDone.note}`
  )

  // ── (2) A n · B n+1 · reorder ──
  await ctx.injectFault(ctx.api, LIGHT, "reorder")
  const aBefore = aDone.commandId
  await a.locator('[data-part="turn-off"]').click()
  await ctx.waitFor("W2-23 A 끄기 보냄", async () => {
    const c = await ctx.latestCommand(a)
    return c && c.commandId !== aBefore ? c : false
  })
  const bBefore = bDone.commandId
  await b.locator('[data-part="turn-off"]').click()
  const b2 = await ctx.newCommand(b, bBefore, "applied")
  const a2 = await ctx.newCommand(a, aBefore, "applied")
  ctx.check(
    a2.note === "superseded",
    `W2-23(거꾸로) A가 B의 보고로 반영 확인 · 덮음 경고 — ${a2.note}`
  )
  const n4 = (await ctx.deviceNow(ctx.api, LIGHT)).state
  ctx.check(
    n4.appliedSeq === n0 + 4 && n4.values.power === "off",
    `W2-23(거꾸로) 끝 순번 ${n4.appliedSeq} · ${n4.values.power}`
  )
  ctx.note(
    `W2-23 (1) B ${bAcc.commandId} · A ${aAcc.commandId} — B 보고 순번 ${n0 + 1}에서 A ${aMid.status} · 순번 ${n2}에서 A 반영 확인 · (2) reorder A ${a2.commandId}(덮음) · B ${b2.commandId}`
  )
}
