// 판정 표 11 KI-17 — 서버 세대가 바뀜 · 시드에 있는 단말(크롬)
// 다시 내주기 코드로 붙은 시드 단말 kiosk-room-a → 「처음 상태로」 → 단말 토큰 · 갱신 자격 모두 앞 세대 → 갱신 401 →
// K-1에 시드 단말용 글(사람이 정할 것 3번 권고 — 화면이 가진 terminal.seed로 가름) → 새 세대에서 다시 내주기 코드로 다시 등록하면 K-2
export const name = "KI-17 처음 상태로 — 시드 단말"
export const only = "chromium"

export async function run(ctx) {
  const first = await ctx.reissueTerminal(ctx, "kiosk-room-a")
  const { page } = await ctx.kioskOpen(ctx, "door")
  const refreshes = []
  page.on("response", (r) => {
    if (new URL(r.url()).pathname === "/api/terminal/refresh")
      refreshes.push(r.status())
  })
  await ctx.registerCode(page, ctx.base, first.code)
  ctx.check(
    (await ctx.doorView(page)).room === "회의실 A",
    "KI-17 시드 단말 K-2가 회의실 A가 아님"
  )
  await ctx.api.adminReset(await ctx.adminTokenFor(ctx.api))
  const rejection = page.locator('[data-part="start-rejection"]')
  await ctx.waitFor(
    "KI-17 K-1 시드 단말 글",
    async () =>
      (await rejection.count()) === 1 &&
      (await rejection.getAttribute("data-rejection")) === "seedReset" &&
      (await rejection.innerText()).includes(
        "서버가 처음 상태로 돌아가 이 단말을 다시 등록해야 합니다. 관리자 웹의 『다시 내주기』로 코드를 받습니다"
      ),
    { timeout: 30_000 }
  )
  ctx.check(
    refreshes.includes(401),
    `KI-17 갱신 401을 거치지 않음 — ${refreshes.join(",")}`
  )
  ctx.check(
    Object.keys((await ctx.kioskStorage(page)).session).length === 0,
    "KI-17 앞 세대 갱신 자격이 남음"
  )
  await ctx.fixedSize(ctx, page, "KI-17 K-1 시드 단말", "door")
  const again = await ctx.reissueTerminal(ctx, "kiosk-room-a")
  await ctx.registerCode(page, ctx.base, again.code)
  ctx.check(
    (await ctx.doorView(page)).room === "회의실 A",
    "KI-17 다시 등록 뒤 K-2가 회의실 A가 아님"
  )
  ctx.note(
    `KI-17 처음 상태로 → 갱신 ${refreshes.join(",")} → K-1 → 다시 내주기 코드로 K-2`
  )
}
