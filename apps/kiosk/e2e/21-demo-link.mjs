// 업계 대조 H2 · 화면 정리 H-1 「바뀌는 다른 화면」 — 주소 `?demo=trial`(허브 역할 단추)이면 K-1 「문 앞 현황판으로 시작」과 같은 길로 바로(엔진 셋 +고정)
// 1 `/?demo=trial` → K-2 「체험 단말로 시작했습니다…」 · 체험 요청 하나(kind door) · 주소에 demo 없음 · 체험 단말 저장소 비어 있음(KI-23)
// 2 받지 않는 값 `?demo=floor` → 평소 K-1 · 체험 요청 없음
export const name = "H2 주소로 바로 체험 단말 시작"

export async function run(ctx) {
  const { page } = await ctx.kioskOpen(ctx, "door")
  const trials = []
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/terminal/trial")
      trials.push(r.postData())
  })
  await page.goto(`${ctx.base}/?demo=trial`)
  await ctx.waitKiosk(page)
  ctx.check(trials.length === 1, `H2 1 체험 요청 ${trials.length}번(기대 1)`)
  ctx.check(
    JSON.parse(trials[0] ?? "{}").kind === "door",
    `H2 1 체험 본문 ${trials[0]}`
  )
  const started = await page.locator('[data-part="trial-started"]').innerText()
  ctx.check(
    started.includes(
      `체험 단말로 시작했습니다. ${ctx.TRIAL_ROOM.name}만 예약할 수 있습니다`
    ),
    `H2 1 성공 + 경고 — ${started}`
  )
  ctx.check(
    new URL(page.url()).search === "",
    `H2 1 주소에 demo가 남음 — ${page.url()}`
  )
  const st = await ctx.kioskStorage(page)
  ctx.check(
    Object.keys(st.local).length === 0 && Object.keys(st.session).length === 0,
    `H2 1 KI-23 체험 단말 저장소가 비어 있지 않음 — ${JSON.stringify(st)}`
  )
  // 주소로 체험을 시작해도 들어간 첫 화면이라 데모 안내가 한 번 저절로 뜸(D-093) — 보고 닫은 뒤 화면을 잰다
  await ctx.closeAutoGuide(page)
  await ctx.fixedSize(ctx, page, "H2 K-2(주소로 체험 시작)", "door", {
    oneScreen: true,
  })

  const other = await ctx.kioskOpen(ctx, "door")
  const otherTrials = []
  other.page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/terminal/trial") otherTrials.push(1)
  })
  await other.page.goto(`${ctx.base}/?demo=floor`)
  await ctx.waitStart(other.page)
  await ctx.waitFor(
    "H2 2 주소에서 demo 지움",
    async () => new URL(other.page.url()).search === ""
  )
  ctx.check(
    otherTrials.length === 0,
    `H2 2 받지 않는 값인데 체험 요청 ${otherTrials.length}번`
  )
  ctx.note("H2 주소 체험 문 앞 → K-2 · 받지 않는 값은 평소 K-1")
}
