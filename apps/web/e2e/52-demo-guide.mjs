// 판정 표 07 W1-52 — 데모 시나리오 안내(W1-11 「데모 안내」 서랍 안 · D-037 · 엔진 셋 +3폭)
// 시나리오 셋(① 실시간 관제 ② 명령과 실제 상태 ③ 사용자 웹 → 관리자 웹 → 키오스크 반영) · 시나리오마다 해 볼 것 3-5줄 · 줄마다 「확인할 것」 ·
// 판정 표 줄 링크(공개 레포 docs/judgement 파일 + 줄 ID · 새 탭) · 웹 안 화면 줄은 앱 안 이동(페이지를 새로 부르지 않음) · 관리자 웹 · 키오스크 줄은 새 탭 ·
// 「다 봄」은 이 브라우저에만(localStorage — 새로고침 · 새 탭에 남고 새 브라우저 문맥에는 없음) · 일반 사용자에게 관리자 줄 안내 · 되돌리는 법 한 줄
// 서랍은 모달 — 웹 안 화면 줄을 누르면 앱 안 이동과 함께 서랍이 닫혀 옮겨 간 화면을 바로 쓸 수 있다(메뉴를 누르려고 서랍을 닫지 않음)
export const name = "W1-52 데모 시나리오 안내"

const LINK =
  /^https:\/\/github\.com\/[^/]+\/virtual-shared-office\/blob\/main\/docs\/judgement\/\d{2}-[^/#]+\.md#:~:text=(W1|W2|W3|AD|KI)-\d+$/

const card = (page) => page.getByRole("dialog", { name: "데모 안내" })
const step = (page, id) => card(page).locator(`[data-step="${id}"]`)
const seenBox = (page, id) => step(page, id).getByRole("checkbox")
/** 「다 봄」 누르기 — 체크 상자 input은 숨긴 채 겉 라벨이 누름을 받는다(라벨을 누름) */
const markSeen = (page, id) =>
  step(page, id).locator('[data-part="guide-seen"]').click()

export async function run(ctx) {
  const { page, context } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  const expand = (p) => ctx.openDemoGuide(p)
  await expand(page)

  // ── 시나리오 셋 · 줄 수 · 확인할 것 ──
  const scenarios = await card(page)
    .locator("[data-scenario]")
    .evaluateAll((els) =>
      els.map((e) => ({
        id: e.getAttribute("data-scenario"),
        steps: e.querySelectorAll("[data-step]").length,
        checks: [...e.querySelectorAll("[data-step]")].filter((s) =>
          s.textContent.includes("확인할 것:")
        ).length,
      }))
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
    ctx.check(s.checks === s.steps, `W1-52 ${s.id} 확인할 것이 빠진 줄`)
  }
  const cardText = await card(page).innerText()
  for (const want of [
    "① 실시간 관제",
    "② 명령과 실제 상태",
    "③ 사용자 웹 → 관리자 웹 → 키오스크 반영",
    "되돌리는 법",
  ])
    ctx.check(cardText.includes(want), `W1-52 서랍에 「${want}」 없음`)

  // ── 판정 표 링크 — 주소 꼴 · 새 탭 ──
  const links = await card(page)
    .locator('[data-part="guide-judgement"]')
    .evaluateAll((els) =>
      els.map((a) => ({
        href: decodeURIComponent(a.getAttribute("href") ?? ""),
        target: a.getAttribute("target"),
      }))
    )
  ctx.check(links.length >= 10, `W1-52 판정 표 링크 ${links.length}개`)
  for (const l of links) {
    ctx.check(LINK.test(l.href), `W1-52 판정 표 링크 꼴 ${l.href}`)
    ctx.check(
      l.target === "_blank",
      `W1-52 판정 표 링크가 새 탭이 아님 ${l.href}`
    )
  }
  // 관리자 웹 · 키오스크 줄 — 새 탭
  for (const id of ["flow-admin", "flow-kiosk"]) {
    const a = step(page, id).locator("a").first()
    ctx.check(
      (await a.getAttribute("target")) === "_blank",
      `W1-52 ${id} 줄이 새 탭이 아님`
    )
  }
  await ctx.wide(ctx, page, "W1-52 서랍 열림")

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
    // 앱 안 이동이면 서랍이 닫힌다(모달이 옮겨 간 화면을 덮지 않음)
    await ctx.waitFor(
      `W1-52 ${id} 줄로 옮긴 뒤 서랍 닫힘`,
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

  // ── 「다 봄」 — 이 브라우저에만 ──
  await expand(page)
  await markSeen(page, "live-refresh")
  await ctx.waitFor("W1-52 「다 봄」 표시", () =>
    seenBox(page, "live-refresh").isChecked()
  )
  await page.reload()
  await ctx.waitLive(page)
  await expand(page)
  ctx.check(
    await seenBox(page, "live-refresh").isChecked(),
    "W1-52 「다 봄」이 새로고침 뒤 사라졌다"
  )
  const tab = await context.newPage()
  await tab.goto(`${ctx.base}/dashboard`)
  // 새 탭은 세션(sessionStorage)이 없어 로그인부터 — 같은 브라우저 문맥의 저장소(localStorage)는 함께 씀
  await ctx.signIn(tab, ctx.base, "admin")
  await expand(tab)
  ctx.check(
    await seenBox(tab, "live-refresh").isChecked(),
    "W1-52 「다 봄」이 새 탭에 없다"
  )
  const { page: fresh } = await ctx.open()
  await ctx.signIn(fresh, ctx.base, "admin")
  await expand(fresh)
  ctx.check(
    !(await seenBox(fresh, "live-refresh").isChecked()),
    "W1-52 「다 봄」이 새 브라우저 문맥에 있다(서버나 다른 저장소에 남음)"
  )
  // 다 쓴 문맥은 닫는다 — 무거운 실시간 화면 셋 이하(실행기 HEAVY_MAX · 검증기록 13 §11-11)
  await fresh.context().close()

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
  ctx.check(
    !(await step(page, "flow-admin").innerText()).includes("관리자로 들어가면"),
    "W1-52 관리자에게 관리자 줄 안내가 보인다"
  )
  await ctx.wide(ctx, user, "W1-52 일반 사용자 안내")
  ctx.note(
    `W1-52 시나리오 ${scenarios.map((s) => `${s.id} ${s.steps}줄`).join(" · ")} · 판정 표 링크 ${links.length}개 · 앱 안 이동 2 · 「다 봄」 새로고침 · 새 탭 남음 · 새 문맥 없음`
  )
}
