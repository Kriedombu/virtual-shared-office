// 판정 표 08 W2-53 — 1280에서 도면 가로 스크롤 없음(지적 2 · 엔진 셋 · 게이트 check:flow)
// 1280 × 800 · 펼친 사이드 · 빽빽(compact) · 기기 카드 닫힘에서: 맞춤 배율 1(control-plan data-fit) · 도면 칸 가로 스크롤 없음 ·
// 도면 아래 끝이 첫 화면 안(사람이 정할 것 12번) · 시연용 기기 넷에 장애 주입을 켜도 맞춤 배율 1 그대로 · 카드를 열고 닫아도 도면 너비 그대로
export const name = "W2-53 1280 × 800 도면 맞춤"

/** 도면 칸의 지금 — 맞춤 배율 · 가로 스크롤 · 아래 끝 · 캔버스 너비 · 사이드 · 빽빽 */
const measure = (page) =>
  page.evaluate(
    () =>
      new Promise((done) =>
        // 맞춤 배율은 크기 관찰 뒤 다음 그림에 반영 — 세 그림 뒤에 잰다
        requestAnimationFrame(() =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const plan = document.querySelector('[data-part="floor-plan"]')
              const canvas = document.querySelector(
                '[data-part="floor-plan-canvas"]'
              )
              const side = document
                .querySelector('[data-slot="side-nav"]')
                ?.getBoundingClientRect()
              done({
                fit: document
                  .querySelector('[data-part="control-plan"]')
                  ?.getAttribute("data-fit"),
                scroll: plan.scrollWidth - plan.clientWidth,
                bottom: plan.getBoundingClientRect().bottom + scrollY,
                canvas: canvas.getBoundingClientRect().width,
                viewport: innerHeight,
                side: side ? side.width : 0,
                density: document.documentElement.getAttribute("data-density"),
              })
            })
          )
        )
      )
  )

export async function run(ctx) {
  await ctx.calmValues(ctx.api)
  const { page } = await ctx.open({ viewport: { width: 1280, height: 800 } })
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openControl(page, ctx.base)
  const admin = await ctx.tokenOf(ctx.api, "admin")

  const where = (m) => JSON.stringify(m)
  const fits = (m, label) => {
    ctx.check(
      m.fit === "1",
      `W2-53 ${label} 맞춤 배율 ${m.fit}(1이어야 함) — ${where(m)}`
    )
    ctx.check(m.scroll <= 0, `W2-53 ${label} 도면 칸 가로 스크롤 ${m.scroll}px`)
  }
  const m0 = await measure(page)
  ctx.check(
    m0.side >= 200 && m0.density === "compact",
    `W2-53 조건 — 사이드 펼침 · 빽빽이 아님 ${where(m0)}`
  )
  fits(m0, "처음")
  ctx.check(
    m0.bottom <= m0.viewport,
    `W2-53 도면 아래 끝 ${Math.round(m0.bottom)}px가 첫 화면(${m0.viewport}px) 밖`
  )

  // 시연용 기기 넷에 장애 주입 — 기기 표시 안 덧표시 칸(폭 그대로) · 맞춤 배율 1 그대로
  const state = await ctx.api.state(admin)
  const demo = state.devices.filter((d) => d.demo).map((d) => d.id)
  ctx.check(demo.length === 4, `W2-53 시연용 기기 ${demo.length}/4`)
  for (const id of demo) await ctx.injectFault(ctx.api, id, "slow-response")
  await ctx.waitFor(
    "W2-53 장애 표시 넷",
    async () =>
      (await page
        .locator('[data-part="plan-device"][data-fault] [data-extra]')
        .count()) === 4,
    { timeout: 10_000 }
  )
  const m1 = await measure(page)
  fits(m1, "장애 넷")
  ctx.check(
    Math.abs(m1.canvas - m0.canvas) < 1,
    `W2-53 장애 표시로 도면 너비가 바뀜 ${m0.canvas} → ${m1.canvas}`
  )

  // 카드를 열고 닫아도 도면 너비 그대로(옛 상세 칸처럼 도면 옆 자리를 차지하지 않음)
  await ctx.openDevice(page, demo[0])
  const m2 = await measure(page)
  ctx.check(
    Math.abs(m2.canvas - m0.canvas) < 1 && m2.fit === "1",
    `W2-53 카드를 열자 도면 너비가 바뀜 ${m0.canvas} → ${m2.canvas} · 배율 ${m2.fit}`
  )
  await ctx.closeCard(page)
  const m3 = await measure(page)
  fits(m3, "카드 닫은 뒤")
  ctx.check(
    Math.abs(m3.canvas - m0.canvas) < 1,
    `W2-53 카드를 닫은 뒤 도면 너비가 바뀜 ${m0.canvas} → ${m3.canvas}`
  )
  ctx.note(
    `W2-53 1280 × 800 배율 ${m0.fit} · 도면 너비 ${Math.round(m0.canvas)}px · 아래 끝 ${Math.round(m0.bottom)}/${m0.viewport}px · 장애 넷 ${m1.fit}`
  )
}
