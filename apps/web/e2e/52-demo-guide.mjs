// 판정 표 07 W1-52 — 데모 시나리오 안내(W1-11 「데모 안내」 Drawer 안 · D-037 · D-065 · 엔진 셋 +3폭)
// 시나리오 셋(① 실시간 관제 ② 명령과 실제 상태 ③ 사용자 웹 → 관리자 웹 → 키오스크 반영) · 시나리오마다 해 볼 것 3-5줄 · 줄마다 설명 한 줄 ·
// 웹 안 화면 줄은 앱 안 이동(페이지를 새로 부르지 않음) · 관리자 웹 · 키오스크 줄은 새 탭 · 일반 사용자에게 관리자 줄 안내 · 되돌리는 법 한 줄
// 개발 기록은 싣지 않음(D-065): 판정 표 링크 · 판정 ID · 「확인할 것」 머리말 · 「다 봄」 체크 상자가 Drawer에 없다
// W1-62(D-071): 「회의실 예약」 줄 하나에만 「예시 보기」 → 예시 대화상자(GIF · 멈춤 ↔ 재생 · 움직임 줄이기면 멈춘 채 · Esc로 닫으면 Drawer가 남음)
// Drawer는 모달 — 웹 안 화면 줄을 누르면 앱 안 이동과 함께 Drawer가 닫혀 옮겨 간 화면을 바로 쓸 수 있다(메뉴를 누르려고 Drawer를 닫지 않음)
export const name = "W1-52 데모 시나리오 안내"

const card = (page) => page.getByRole("dialog", { name: "데모 안내" })
const step = (page, id) => card(page).locator(`[data-step="${id}"]`)

const example = (page) =>
  page.getByRole("dialog", { name: "예시: 회의실 예약" })

/** 예시 대화상자 — 연 때 재생(움직임 줄이기면 멈춘 채) · 그림을 받음 · 멈춤 ↔ 재생 · Esc로 닫으면 Drawer가 남음 */
async function checkExample(ctx, page, { reduced }) {
  await step(page, "flow-book")
    .getByRole("button", { name: "예시 보기" })
    .click()
  await example(page).waitFor()
  const img = example(page).locator("img")
  const media = async () =>
    img.evaluate((el) => ({
      src: new URL(el.currentSrc || el.src).pathname,
      alt: el.alt,
      loaded: el.complete && el.naturalWidth > 0,
    }))
  const toggle = example(page).locator('[data-part="guide-example-toggle"]')
  const want = (playing) => ({
    file: playing ? "/guide/flow-book.gif" : "/guide/flow-book.png",
    label: playing ? "멈춤" : "재생",
  })
  const expectState = async (playing, what) => {
    const w = want(playing)
    await ctx.waitFor(`W1-62 ${what} — ${w.file} 받음`, async () => {
      const m = await media()
      return m.src === w.file && m.loaded
    })
    const m = await media()
    ctx.check(m.alt.length > 0, `W1-62 ${what} 그림 대체 글이 비어 있음`)
    ctx.check(
      (await toggle.innerText()).trim() === w.label,
      `W1-62 ${what} 단추 글 「${(await toggle.innerText()).trim()}」(기대 「${w.label}」)`
    )
  }
  await expectState(
    !reduced,
    reduced ? "움직임 줄이기 — 멈춘 채 엶" : "연 때 재생"
  )
  if (!reduced) await ctx.wide(ctx, page, "W1-62 예시 대화상자")
  await toggle.click()
  await expectState(reduced, reduced ? "재생을 누름" : "멈춤을 누름")
  await toggle.click()
  await expectState(!reduced, "한 번 더 누름")
  await page.keyboard.press("Escape")
  await ctx.waitFor(
    "W1-62 Esc로 예시 대화상자 닫힘",
    async () => (await example(page).count()) === 0
  )
}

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

  // ── W1-62 예시 GIF(D-071) — 「회의실 예약」 줄 하나에만 「예시 보기」 · 대화상자 · 멈춤 · 재생 · 닫으면 Drawer로 ──
  const exampleOpeners = card(page).getByRole("button", { name: "예시 보기" })
  ctx.check(
    (await exampleOpeners.count()) === 1 &&
      (await step(page, "flow-book")
        .getByRole("button", { name: "예시 보기" })
        .count()) === 1,
    `W1-62 「예시 보기」 ${await exampleOpeners.count()}개(회의실 예약 줄 하나여야 함)`
  )
  await checkExample(ctx, page, { reduced: false })
  ctx.check(
    (await card(page).count()) === 1,
    "W1-62 예시 대화상자를 닫은 뒤 Drawer가 닫힘"
  )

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

  // ── W1-62 움직임 줄이기 — 예시를 멈춘 채로 엶 ──
  const { page: calm } = await ctx.open({ reducedMotion: "reduce" })
  await ctx.signIn(calm, ctx.base, "user")
  await expand(calm)
  await checkExample(ctx, calm, { reduced: true })
  await calm.context().close()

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
    `W1-52 시나리오 ${scenarios.map((s) => `${s.id} ${s.steps}줄`).join(" · ")} · 링크 ${links.length}개(판정 표 0) · 앱 안 이동 2 · 개발 기록 없음 · 예시 GIF 1(멈춤 · 재생 · 움직임 줄이기)`
  )
}
