// 판정 표 11 KI-46 — 일정 시간 손대지 않으면 처음 화면 · 입력 지움(엔진 셋 · page.clock)
// K-3 즉시 예약 대화상자에 제목을 입력하던 채 59초 → 그대로(입력도) · 60초 → 대화상자가 닫히고 결과 글이 지워지고 K-2 기본 · 다시 열면 입력이 지워져 있음 ·
// 손댄 때부터 다시 셈(30초에 키 하나 → 그 뒤 59초 그대로 · 60초 닫힘)
// 페이지 시계를 멈춘 채(pauseAt) runFor로 정확히 옮긴다 — 실제 시간이 흐르며 생기는 어긋남 없이. 멈춘 동안 Keep Alive는 runFor 안에서 돈다
export const name = "KI-46 60초 손대지 않음 — 처음 화면 · 입력 지움"

export async function run(ctx) {
  const { code } = await ctx.issueTerminal(ctx, "room-c")
  const { page } = await ctx.kioskOpen(ctx, "door")
  await page.clock.install()
  await ctx.registerCode(page, ctx.base, code)
  const dialog = ctx.kioskDialog(page)
  const openBook = async () => {
    await page
      .locator(
        '[data-part="door-actions"] [data-part="book"][data-minutes="30"]'
      )
      .click()
    await dialog.waitFor()
    return dialog.getByRole("textbox", { name: "예약 제목" })
  }
  const dialogs = () => ctx.kioskDialog(page).count()

  const title = await openBook()
  await title.fill("")
  await title.focus()
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000)
  await page.keyboard.type("입력 중인 제목")
  ctx.check(
    (await title.inputValue()) === "입력 중인 제목",
    `KI-46 입력 — ${await title.inputValue()}`
  )

  // ── 59초 그대로 · 60초 닫힘 ──
  await page.clock.runFor(59_000)
  ctx.check(
    (await dialogs()) === 1 && (await title.inputValue()) === "입력 중인 제목",
    "KI-46 59초에 대화상자가 닫히거나 입력이 지워짐"
  )
  await page.clock.runFor(1_000)
  await ctx.waitFor(
    "KI-46 60초에 대화상자 닫힘",
    async () => (await dialogs()) === 0
  )
  const base = await ctx.doorView(page)
  ctx.check(
    base.band === "free" &&
      (await page.locator('[data-part="result"]').count()) === 0,
    `KI-46 K-2 기본이 아님 — ${JSON.stringify(base)}`
  )
  // 누름 도우미는 자리가 멈추기를 rAF로 기다린다 — 멈춘 시계에서는 rAF가 돌지 않아 시계를 다시 흐르게 한 뒤 누른다
  await page.clock.resume()
  const again = await openBook()
  ctx.check(
    (await again.inputValue()) === "현장 예약",
    `KI-46 다시 열었는데 입력이 남음 — ${await again.inputValue()}`
  )

  // ── 손댄 때부터 다시 셈 ──
  await again.focus()
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000)
  await page.keyboard.type("가")
  await page.clock.runFor(30_000)
  await page.keyboard.type("나")
  await page.clock.runFor(59_000)
  ctx.check(
    (await dialogs()) === 1,
    "KI-46 30초에 손댔는데 그 뒤 59초에 닫힘(손댄 때부터 다시 세지 않음)"
  )
  await page.clock.runFor(1_000)
  await ctx.waitFor(
    "KI-46 손댄 뒤 60초에 닫힘",
    async () => (await dialogs()) === 0
  )
  await page.clock.resume()
  ctx.note(
    "KI-46 59초 그대로 · 60초 닫힘 · 다시 열면 「현장 예약」 · 30초에 손대면 그 뒤 60초"
  )
}
