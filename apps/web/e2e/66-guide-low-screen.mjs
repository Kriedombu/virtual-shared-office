// 판정 표 07 W1-52 — 높이가 낮은 화면에서 데모 안내가 기기 카드 안을 짚는 단계(D-102)
// 사용자가 지나간 길(갤럭시 Chrome · 맥 Chromium 360×585 · 390×585에서 매번): 「데모 안내」 → 「② 명령 · 끊김과 실제 상태」 →
//   command-on에서 기기 카드가 열렸다가 곧 닫혀 짚을 곳이 없어짐. 높이 640 이상은 정상이라 52(360 × 기본 높이)는 놓쳤다.
// 원인: 짚은 곳(카드 안 스위치 · 진행 칸)을 안내 카드 위로 끌어오려고 창을 스크롤 → 비모달 팝오버(React Aria)는 바탕이 스크롤되면 닫힘.
// 단언: 카드 안을 짚는 단계마다 자리를 잡은 뒤 ① 기기 카드가 열려 있음 ② 주소에 device가 남음 ③ 짚은 곳 가운데가 안내 카드에 가리지 않음 ④ 창이 스크롤되지 않음
export const name =
  "W1-52 낮은 화면 — 안내가 기기 카드 안을 짚어도 카드가 닫히지 않음"

const SIZES = [
  { width: 360, height: 585 },
  { width: 390, height: 585 },
]
// guide.ts 「command」 시나리오에서 기기 카드 안을 짚는 단계(차례대로)
const CARD_STEPS = [
  "command-on",
  "command-timeout",
  "command-retry",
  "live-drop",
]

const card = (page) => page.locator('[data-part="tour-card"]')
const stepOf = (page) =>
  page.locator('[data-part="tour"]').getAttribute("data-tour-step")

async function still(ctx, page, what) {
  await page
    .locator('[data-part="tour"][data-still="true"]')
    .waitFor({ state: "attached" })
  await ctx.motionDone(
    page,
    '[data-part="tour"]',
    `W1-52 낮은 화면 ${what} 옮김 끝`
  )
}

export async function run(ctx) {
  for (const size of SIZES) {
    const where = `${size.width}×${size.height}`
    const { page } = await ctx.open({ viewport: size })
    await ctx.signIn(page, ctx.base, "admin")
    await ctx.waitLive(page)
    // 창 스크롤을 처음부터 셈(안내가 창을 움직이면 비모달 팝오버가 닫힘)
    await page.evaluate(() => {
      window.__vsoScrolls = 0
      addEventListener("scroll", (e) => {
        if (e.target === document) window.__vsoScrolls += 1
      })
    })
    await ctx.openDemoGuide(page)
    await page
      .locator('[data-part="tour-scenario"]', { hasText: "② 명령" })
      .first()
      .click()
    for (const [i, id] of CARD_STEPS.entries()) {
      if (i > 0) {
        await still(ctx, page, `${id} 앞`)
        const from = await stepOf(page)
        await card(page).locator('[data-part="tour-next"]').click()
        await ctx.waitFor(
          `W1-52 낮은 화면 ${where} ${from}에서 다음`,
          async () => (await stepOf(page)) !== from
        )
      }
      await ctx.waitFor(
        `W1-52 낮은 화면 ${where} ${id} 단계`,
        async () => (await stepOf(page)) === id
      )
      await still(ctx, page, `${where} ${id}`)
      const g = await page.evaluate((step) => {
        const targets = [
          ...document.querySelectorAll(`[data-tour~="${step}"]`),
        ].filter((e) => e.getClientRects().length > 0)
        const t = targets[0]?.getBoundingClientRect()
        const hit =
          t === undefined
            ? null
            : document.elementFromPoint(
                (t.left + t.right) / 2,
                Math.min((t.top + t.bottom) / 2, t.top + 12)
              )
        return {
          open:
            document.querySelector('[data-part="device-detail"]') !== null &&
            targets.length > 0,
          url: location.pathname + location.search,
          covered:
            hit !== null && hit.closest('[data-part="tour-card"]') !== null,
          inView: t !== undefined && t.top >= 0 && t.top + 12 <= innerHeight,
          scrolls: window.__vsoScrolls,
        }
      }, id)
      ctx.check(
        g.open && g.url.includes("device=room-a-light-1"),
        `W1-52 낮은 화면 ${where} ${id} 기기 카드가 닫힘(주소 ${g.url}) — 창 스크롤 ${g.scrolls}번`
      )
      ctx.check(
        !g.covered && g.inView,
        `W1-52 낮은 화면 ${where} ${id} 짚은 곳이 안내 카드에 가리거나 화면 밖(가림 ${g.covered} · 화면 안 ${g.inView})`
      )
      ctx.check(
        g.scrolls === 0,
        `W1-52 낮은 화면 ${where} ${id} 기기 카드를 연 채 창이 스크롤됨(${g.scrolls}번) — 비모달 팝오버는 닫힌다`
      )
    }
    await ctx.closeDemoGuide(page)
  }
}
