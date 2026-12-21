// 판정 표 07 W1-52 — 데모 시나리오 안내(W1-11 「데모 안내」 Drawer 안 · D-037 · D-065 · 엔진 셋 +3폭)
// 시나리오 셋(① 실시간 관제 ② 명령과 실제 상태 ③ 사용자 웹 → 관리자 웹 → 키오스크 반영) · 시나리오마다 해 볼 것 3-5줄 · 줄마다 설명 한 줄 ·
// 웹 안 화면 줄은 앱 안 이동(페이지를 새로 부르지 않음) · 관리자 웹 · 키오스크 줄은 새 탭 · 일반 사용자에게 관리자 줄 안내 · 되돌리는 법 한 줄
// 개발 기록은 싣지 않음(D-065): 판정 표 링크 · 판정 ID · 「확인할 것」 머리말 · 「다 봄」 체크 상자가 Drawer에 없다
// Drawer는 모달 — 웹 안 화면 줄을 누르면 앱 안 이동과 함께 Drawer가 닫혀 옮겨 간 화면을 바로 쓸 수 있다(메뉴를 누르려고 Drawer를 닫지 않음)
export const name = "W1-52 데모 시나리오 안내"

const card = (page) => page.getByRole("dialog", { name: "데모 안내" })
const step = (page, id) => card(page).locator(`[data-step="${id}"]`)

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  const expand = (p) => ctx.openDemoGuide(p)
  await expand(page)

  // ── 시나리오 셋 · 줄 수 · 줄마다 설명 한 줄(줄 글 뒤에 설명이 붙음) ──
  const scenarios = await card(page)
    .locator("[data-scenario]")
    .evaluateAll((els) =>
      els.map((e) => {
        const rows = [...e.querySelectorAll("[data-step]")]
        return {
          id: e.getAttribute("data-scenario"),
          steps: rows.length,
          described: rows.filter((r) => {
            const title = r.querySelector("a")?.textContent ?? ""
            return r.textContent.replace(title, "").trim().length > 0
          }).length,
        }
      })
    )
  ctx.check(
    scenarios.map((s) => s.id).join() === "live,command,flow",
    `W1-52 시나리오 ${scenarios.map((s) => s.id).join(" · ")}`
  )
  for (const s of scenarios) {
    ctx.check(
      s.steps >= 3 && s.steps <= 5,
      `W1-52 ${s.id} 해 볼 것 ${s.steps}줄`
    )
    ctx.check(s.described === s.steps, `W1-52 ${s.id} 설명이 빠진 줄`)
  }
  const cardText = await card(page).innerText()
  for (const want of [
    "① 실시간 관제",
    "② 명령과 실제 상태",
    "③ 사용자 웹 → 관리자 웹 → 키오스크 반영",
    "되돌리는 법",
  ])
    ctx.check(cardText.includes(want), `W1-52 Drawer에 「${want}」 없음`)

  // ── 개발 기록 없음(D-065) — 판정 표 글 · 판정 ID · 「확인할 것」 · 「다 봄」 · 체크 상자 · 판정 표 파일 링크 ──
  for (const [what, re] of [
    ["판정 표", /판정 표/],
    ["판정 ID", /\b[A-Z]{1,2}\d?-\d+\b/],
    ["확인할 것", /확인할 것/],
    ["다 봄", /다 봄/],
  ])
    ctx.check(!re.test(cardText), `W1-52 Drawer에 개발 기록 「${what}」`)
  ctx.check(
    (await card(page).getByRole("checkbox").count()) === 0,
    "W1-52 Drawer에 체크 상자가 남음"
  )
  const links = await card(page)
    .locator("a")
    .evaluateAll((els) => els.map((a) => a.getAttribute("href") ?? ""))
  ctx.check(
    links.length > 0 &&
      !links.some((h) => /docs\/judgement|github\.com/.test(h)),
    `W1-52 Drawer 링크 ${links.length}개 — 판정 표 링크가 남음 ${links.filter((h) => /judgement/.test(h)).join(" ")}`
  )
  // 관리자 웹 · 키오스크 줄 — 새 탭
  for (const id of ["flow-admin", "flow-kiosk"]) {
    const a = step(page, id).locator("a").first()
    ctx.check(
      (await a.getAttribute("target")) === "_blank",
      `W1-52 ${id} 줄이 새 탭이 아님`
    )
  }
  await ctx.wide(ctx, page, "W1-52 Drawer 열림")

  // ── 웹 안 화면 줄 → 앱 안 이동(페이지를 새로 부르지 않음) ──
  await page.evaluate(() => {
    window.__vsoNoReload = true
  })
  for (const [id, path] of [
    ["live-drop", "/control"],
    ["flow-book", "/rooms"],
  ]) {
    await expand(page)
    await step(page, id).locator("a").first().click()
    await page.waitForURL(new RegExp(`${path}(\\?|$)`))
    await ctx.waitScreen(page, path)
    ctx.check(
      await page.evaluate(() => window.__vsoNoReload === true),
      `W1-52 ${id} 줄이 페이지를 새로 불렀다`
    )
    // 앱 안 이동이면 Drawer가 닫힌다(모달이 옮겨 간 화면을 덮지 않음)
    await ctx.waitFor(
      `W1-52 ${id} 줄로 옮긴 뒤 Drawer 닫힘`,
      async () => (await card(page).count()) === 0
    )
    // 「실시간 끊김」 줄은 시연용 조명 카드를 연 채로 도면 제어에 닿는다 — 기기 카드는 비모달 팝오버(D-038)라 연 채 메뉴를 한 번에 누른다
    if (path === "/control")
      await page.locator('[data-part="device-detail"]').waitFor()
    await page
      .getByRole("link", { name: "관제 대시보드", exact: true })
      .first()
      .click()
    await ctx.waitLive(page)
  }

  // ── 일반 사용자 — 관리자 줄 안내 ──
  const { page: user } = await ctx.open()
  await ctx.signIn(user, ctx.base, "user")
  await expand(user)
  for (const id of ["flow-admin", "live-ack"])
    ctx.check(
      (await step(user, id).innerText()).includes(
        "관리자로 들어가면 해 볼 수 있습니다"
      ),
      `W1-52 일반 사용자 ${id} 줄에 안내가 없다`
    )
  // 관리자 창의 Drawer는 앱 안 이동 뒤 닫혀 있다 — 다시 열어 견줌
  await expand(page)
  ctx.check(
    !(await step(page, "flow-admin").innerText()).includes("관리자로 들어가면"),
    "W1-52 관리자에게 관리자 줄 안내가 보인다"
  )
  await ctx.wide(ctx, user, "W1-52 일반 사용자 안내")
  ctx.note(
    `W1-52 시나리오 ${scenarios.map((s) => `${s.id} ${s.steps}줄`).join(" · ")} · 링크 ${links.length}개(판정 표 0) · 앱 안 이동 2 · 개발 기록 없음`
  )
}
