// 판정 표 07 W1-39 — 세대가 바뀜: 관리자 「초기화」(엔진 셋)
// 다른 브라우저 문맥(관리자)이 POST /api/admin/reset → W-1이 다시 맞추는 중을 거쳐 「데모가 초기화되었습니다…」를 한 번 보이고 시드 값으로
export const name = "W1-39 세대 바뀜 — 처음 상태로"

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "user")
  // 시드와 다른 값을 넣어 두고(되돌림이 보이게)
  await ctx.api.setPeople("room-a", 2)
  await ctx.waitFor("W1-39 바꾼 값이 보임", async () =>
    (await ctx.roomText(page, "room-a"))?.includes("재실 있음")
  )
  // 다시 맞추는 중을 화면에서 보려고 세대가 바뀐 뒤의 /api/state를 붙잡는다 — 맞춤이 한 그림(frame) 안에 끝나면 화면은 그 단계를
  // 그리지 않는다(알림을 그림마다 한 번으로 모음 — 검증기록 1). 거치는지는 붙잡은 동안 보이는지로 본다(부하 10번 중 2번 못 봄 — 검증기록 9)
  const hold = await ctx.holdRoute(page, "**/api/state")

  const { page: adminPage } = await ctx.open()
  await ctx.signIn(adminPage, ctx.base, "admin")
  const adminToken = await adminPage.evaluate(
    () => JSON.parse(sessionStorage.getItem("vso-web-session")).token
  )
  const res = await adminPage.request.post(`${ctx.base}/api/admin/reset`, {
    headers: { authorization: `Bearer ${adminToken}` },
  })
  ctx.check(res.status() < 300, `W1-39 처음 상태로 응답 ${res.status()}`)
  // 관리자 문맥이 낸 초기화 — 새 세대의 시드 영업 시작 규칙을 끈다(모듈 앞 리셋과 같은 처음 상태 · D-069)
  await ctx.api.openingRuleOff()

  await page
    .locator('[data-part="syncing"]')
    .waitFor({ timeout: 20_000 })
    .catch(() => {
      throw new Error("W1-39 다시 맞추는 중을 거치지 않음")
    })
  ctx.check(
    (await page.locator('[data-part="generation-changed"]').count()) === 0,
    "W1-39 맞추기 전에 안내가 먼저 보임"
  )
  await hold.release()
  const notice = page.locator('[data-part="generation-changed"]')
  await notice.waitFor({ timeout: 20_000 })
  ctx.check(
    (await notice.innerText()).includes("데모가 초기화되었습니다"),
    "W1-39 안내 글"
  )
  ctx.check((await notice.count()) === 1, "W1-39 안내가 한 번이 아님")
  await ctx.waitLive(page)
  await ctx.waitFor("W1-39 시드 값(회의실 A 재실 없음)", async () =>
    (await ctx.roomText(page, "room-a"))?.includes("재실 없음")
  )
  ctx.note(
    "W1-39 관리자 문맥 POST /api/admin/reset → 다시 맞추는 중(/api/state를 붙잡아 봄) → 안내 한 번 · 시드 값"
  )
}
