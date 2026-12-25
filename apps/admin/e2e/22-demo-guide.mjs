// 판정 표 10 AD-76 — 관리자 웹 데모 안내 둘러보기(스포트라이트 투어 · 사용자 웹 D-077 · 모바일 D-081과 같은 꼴 · D-083)
// (엔진 셋 · 첫 안내 · 볼 곳 밝힘 · 360은 +3폭 axe — axe는 크롬)
// - 화면마다 머리 배지 「함께 쓰는 데모」 + 보조 단추 「데모 안내」(일곱 화면 · 둘러보기는 셸에 하나라 화면을 옮겨도 이어짐)
// - 첫 방문 A-1에서 저절로 한 번 열림(첫 안내 — 시나리오 셋 · 되돌리는 법) · 「나중에」 · 「그만 보기」 · 「마치기」로 닫으면 이 브라우저에 기억 → 새로고침에 다시 열지 않음
// - 줄 여덟: 그 화면으로 앱 안 이동(페이지를 새로 부르지 않음) · 볼 곳만 밝히고 어두운 곳은 누름을 막음 · 밝힌 곳 가운데를 누르면 짚은 요소 · 카드는 밝힌 곳을 가리지 않음 ·
//   초점은 카드 제목 · 「n / 8」 · 이전 · Esc · 개발 기록 없음(D-065) · 처음 상태(제어 기록 0건)에도 제어 기록 단계가 빈 상태를 밝힘
// - 운영자: 관리자만 해 볼 수 있는 줄(초기화 · 제어 기록 · 사용자 · 단말)에 「관리자로 들어가면 해 볼 수 있습니다」 · 볼 곳이 그 화면에 없으면 「그 화면으로 가기」
// - 360: 카드는 위나 아래에 붙고 화면 안 · 밝힌 곳을 가리지 않음
export const name = "AD-76 데모 안내 둘러보기"

// 카드의 접근 이름은 단계 글이라(D-094 ①) 표지로 잡는다
const card = (page) => page.locator('[data-part="tour-card"]')
const stepOf = (page) =>
  page.locator('[data-part="tour"]').getAttribute("data-tour-step")

/** 단계 · 가는 곳 · 짚을 곳(apps/admin/src/shell/guide.ts와 같은 차례 · 목록 화면은 표 또는 빈 상태 — 처음 상태의 제어 기록은 빈 상태) */
const sel = (...parts) => parts.map((p) => `[data-part="${p}"]`).join(", ")
const STEPS = [
  ["server-tiles", "/status", sel("status-tiles")],
  ["server-reset", "/status", sel("reset-open")],
  [
    "control-log",
    "/control-log",
    sel("control-log-table", "control-log-empty"),
  ],
  ["control-rules", "/rules", sel("rules-table", "rules-empty")],
  [
    "control-suggestions",
    "/suggestions",
    sel("suggestion-tabs", "suggestions-table", "suggestions-empty"),
  ],
  ["flow-usage", "/usage", sel("usage-table", "usage-empty")],
  ["flow-users", "/users", sel("users-table", "user-detail")],
  ["flow-terminal", "/terminals", sel("issue-open")],
]
/** 마지막 단계 — 짚을 곳 없이 키오스크 체험 단말에서 이어 보기(D-095 · guide.ts flow-kiosk) */
const KIOSK_STEP = "flow-kiosk"
const TOTAL = STEPS.length + 1
const ADMIN_ONLY = new Set([
  "server-reset",
  "control-log",
  "flow-users",
  "flow-terminal",
])
const SCREENS = [
  "/status",
  "/usage",
  "/users",
  "/terminals",
  "/control-log",
  "/rules",
  "/suggestions",
]

/** 둘러보기 그림 — 밝힌 칸 · 짚은 요소 · 카드 · 초점 · 누름이 닿는 곳(사용자 웹 52와 같은 잼 · 짚을 곳은 data-part) */
function geometry(page, part) {
  return page.evaluate((part) => {
    const tour = document.querySelector('[data-part="tour"]')
    const id = tour?.getAttribute("data-tour-step") ?? null
    const box = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { top: r.top, left: r.left, right: r.right, bottom: r.bottom }
    }
    const targets =
      part === undefined
        ? []
        : [...document.querySelectorAll(part)].filter((e) => {
            const r = e.getBoundingClientRect()
            return r.width > 0 && r.height > 0
          })
    const hole = box(document.querySelector('[data-part="tour-hole"]'))
    const cardEl = document.querySelector('[data-part="tour-card"]')
    const cardBox = box(cardEl)
    const target = box(targets[0])
    const inside = (p, b) =>
      b !== null &&
      p.x >= b.left &&
      p.x <= b.right &&
      p.y >= b.top &&
      p.y <= b.bottom
    // 밝힌 칸 안의 짚은 요소마다 그 몫 가운데를 누르면 그 요소에 닿음 — 짚을 곳이 둘(표 + 열린 상세)이면 칸은 둘을 덮어
    // 칸 가운데가 둘 사이 빈 곳일 수 있다(D-094 「하이라이트가 대화상자를 따라감」)
    let reach = null
    let reachWhat = null
    if (hole !== null && targets.length > 0) {
      reach = targets.every((t) => {
        const r = t.getBoundingClientRect()
        const l = Math.max(r.left, hole.left)
        const rt = Math.min(r.right, hole.right, innerWidth)
        const tp = Math.max(r.top, hole.top)
        const bt = Math.min(r.bottom, hole.bottom, innerHeight)
        if (rt <= l || bt <= tp) return false
        const el = document.elementFromPoint((l + rt) / 2, (tp + bt) / 2)
        const ok = el !== null && t.contains(el)
        if (!ok)
          reachWhat = `${t.getAttribute("data-part")} 가운데 → ${el === null ? "없음" : `${el.tagName.toLowerCase()} ${el.closest("[data-part]")?.getAttribute("data-part") ?? ""}`}`
        return ok
      })
    }
    const corners = [
      { x: 2, y: 2 },
      { x: innerWidth - 2, y: 2 },
      { x: 2, y: innerHeight - 2 },
      { x: innerWidth - 2, y: innerHeight - 2 },
    ].filter((p) => !inside(p, hole) && !inside(p, cardBox))
    const blocked = corners.every(
      (p) =>
        document.elementFromPoint(p.x, p.y)?.getAttribute("data-part") ===
        "tour-shade"
    )
    const active = document.activeElement
    return {
      id,
      side: tour?.getAttribute("data-side") ?? null,
      missing: tour?.getAttribute("data-missing") === "true",
      hole,
      target,
      card: cardBox,
      measured: cardEl?.getAttribute("data-measured") === "true",
      reach,
      reachWhat,
      blocked: corners.length > 0 && blocked,
      // 초점은 카드(role=dialog · 이름 = 단계 제목) — 제목에 두던 앞 판은 누를 수 없는 제목에 고리가 그려져 카드로 옮겼다(D-094 ①)
      focus: active !== null && cardEl !== null && active === cardEl,
      view: { width: innerWidth, height: innerHeight },
      path: location.pathname + location.search,
    }
  }, part)
}

/**
 * 밝힌 칸이 짚은 요소의 화면 안 몫을 감쌈. 짚은 요소가 커서 아래 붙은 카드에 닿으면 카드 위까지만(카드와 겹친 몫은 잘라 냄 —
 * clipHole · 카드 사이 띄움 32 안)
 */
const covers = (outer, inner, view, card) => {
  if (outer === null || inner === null) return false
  const below =
    card !== null && card.top > inner.top && card.top < inner.bottom
      ? card.top - 32
      : Infinity
  return (
    outer.top <= Math.max(0, inner.top) + 1 &&
    outer.left <= Math.max(0, inner.left) + 1 &&
    outer.bottom >= Math.min(view.height, inner.bottom, below) - 1 &&
    outer.right >= Math.min(view.width, inner.right) - 1
  )
}
const overlaps = (a, b) =>
  a !== null &&
  b !== null &&
  a.left < b.right - 1 &&
  b.left < a.right - 1 &&
  a.top < b.bottom - 1 &&
  b.top < a.bottom - 1

/** 밝힌 칸이 짚은 요소를 감싸고 카드가 제자리를 잡을 때까지 */
async function settled(ctx, page, id, part, what) {
  // 둘러보기가 볼 곳이 멈췄다고 판정할 때까지(Tour data-still) — 그 전에는 앞 단계 칸 · 카드 자리에 머물러, 앞 칸이 짚은 곳을 우연히 감싸도 자리 잡음이 아니다
  await page
    .locator('[data-part="tour"][data-still="true"]')
    .waitFor({ state: "attached" })
  let last = null
  await ctx
    .waitFor(`AD-76 ${what} ${id} 볼 곳 밝힘`, async () => {
      const g = await geometry(page, part)
      last = g
      return (
        g.id === id && g.measured && covers(g.hole, g.target, g.view, g.card)
      )
    })
    .catch((e) => {
      // 무엇이 어긋났는지(단계 · 잼 · 칸 · 짚은 곳 · 화면)를 붙여 다시 던짐
      throw new Error(
        `${e.message} — 단계 ${last?.id} · 잼 ${last?.measured} · 칸 ${JSON.stringify(last?.hole)} · 짚은 곳 ${JSON.stringify(last?.target)} · 화면 ${JSON.stringify(last?.view)}`
      )
    })
  // 카드 · 밝힌 칸 · 어두운 막의 옮김(app.css transition 0.2초)이 끝날 때까지 — 옮기는 도중 잠깐 멈춘 그림을 끝으로 보지 않게(web 52와 같음 · 검증기록 13 §11-15)
  await ctx.motionDone(
    page,
    '[data-part="tour"]',
    `AD-76 ${what} ${id} 옮김 끝`
  )
  let prev = ""
  await ctx.waitFor(`AD-76 ${what} ${id} 자리 멈춤`, async () => {
    const g = JSON.stringify(await geometry(page, part))
    const same = g === prev
    prev = g
    return same
  })
  return geometry(page, part)
}

/** 다음을 눌러 그 단계까지 */
async function stepTo(ctx, page, id) {
  for (let i = 0; i < STEPS.length + 1; i += 1) {
    const now = await stepOf(page)
    if (now === id) return
    // 옮겨 가는 도중의 카드를 누르면 포인터를 뗀 곳이 단추 밖이 되어 누름이 취소된다
    await page
      .locator('[data-part="tour"][data-still="true"]')
      .waitFor({ state: "attached" })
    await ctx.motionDone(
      page,
      '[data-part="tour"]',
      `AD-76 ${now} 다음 누르기 전 옮김 끝`
    )
    await card(page)
      .locator('[data-part="tour-next"],[data-part="tour-start"]')
      .click()
    await ctx.waitFor(
      `AD-76 ${now} 다음 단계로`,
      async () => (await stepOf(page)) !== now
    )
  }
  throw new Error(`AD-76 ${id} 단계에 닿지 못함`)
}

const closedKey = (page) =>
  page.evaluate((k) => localStorage.getItem(k), "vso-admin-demo-card")

export async function run(ctx) {
  // ── 첫 방문 — A-1에서 저절로 열림 ──
  const { page } = await ctx.open({ demoGuide: "first" })
  await page.goto(`${ctx.base}/`)
  await page.getByRole("button", { name: "관리자로 들어가기" }).click()
  await page.waitForURL(/\/status$/)
  await page.locator('[data-part="tour-card"][data-measured="true"]').waitFor()
  await page.evaluate(() => {
    window.__vsoNoReload = true
  })
  const intro = await geometry(page, undefined)
  ctx.check(
    intro.id === "intro" && intro.side === "center" && intro.hole === null,
    `AD-76 첫 안내 — 단계 ${intro.id} · 자리 ${intro.side} · 밝힌 칸 ${JSON.stringify(intro.hole)}`
  )
  ctx.check(intro.focus, "AD-76 첫 안내 — 초점이 카드에 없음")
  ctx.check(
    intro.blocked,
    `AD-76 첫 안내 — 어두운 곳이 누름을 막지 않음${intro.blocked ? "" : ` · 증거 ${await ctx.shadeEvidence(page)}`}`
  )
  const introText = await card(page).innerText()
  for (const want of [
    "① 함께 쓰는 서버 상태",
    "② 명령과 실제 상태 · 자동화",
    "③ 입주자 웹 → 관리자 웹 → 키오스크 반영",
    "되돌리는 법",
  ])
    ctx.check(introText.includes(want), `AD-76 첫 안내에 「${want}」 없음`)
  await ctx.wide(ctx, page, "AD-76 첫 안내")
  // 「나중에」 → 닫고 기억 · 새로고침에 다시 열지 않음
  await card(page).locator('[data-part="tour-close"]').click()
  // 처음 닫으면 「데모 안내」 단추 자리를 짚는 한 장 → 확인(D-094 — 짚기는 한 번)
  await page.locator('[data-part="tour-pointer-ok"]').click()
  await card(page).waitFor({ state: "detached" })
  // 「나중에」는 오늘 하루 보지 않기가 아님 — 이 탭에서 다시 저절로 열지 않을 뿐(D-092 · D-093 — 계정마다 탭 하나에 한 번)
  ctx.check(
    (await closedKey(page)) === null,
    `AD-76 「나중에」가 오늘 하루 보지 않기로 남음 — ${await closedKey(page)}`
  )
  await page.reload()
  await ctx.waitAdmin(page)
  ctx.check(
    (await card(page).count()) === 0,
    "AD-76 닫은 뒤 새로고침에 다시 열림"
  )
  await page.evaluate(() => {
    window.__vsoNoReload = true
  })

  // ── 일곱 화면 머리 — 배지 「함께 쓰는 데모」 + 「데모 안내」 단추 ──
  for (const p of SCREENS) {
    await ctx.goAdmin(page, p)
    const head = await page.evaluate(() => {
      const h = document.querySelector("main h1")?.closest("header")
      return (h?.textContent ?? document.body.textContent ?? "").replace(
        /\s+/g,
        " "
      )
    })
    ctx.check(
      head.includes("함께 쓰는 데모"),
      `AD-76 ${p} 머리에 배지 「함께 쓰는 데모」 없음`
    )
    ctx.check(
      (await page.locator('[data-part="demo-guide-open"]').count()) >= 1,
      `AD-76 ${p} 「데모 안내」 단추 없음`
    )
  }

  // ── 줄 여덟 — 다음으로 끝까지(관리자) ──
  await ctx.goAdmin(page, "/status")
  await ctx.recordTourMotion(page)
  await ctx.openDemoGuide(page)
  await ctx.motionDone(page, '[data-part="tour"]', "AD-76 첫 안내 나타남 끝")
  {
    // 처음 열 때 제자리에서 나타남 · 단계를 옮기면 앞 자리에서 한 번에(사용자 웹과 같은 고침 — 사용자 2026-12-24)
    const bad = await ctx.tourMotionProblems(page, "intro")
    ctx.check(bad.length === 0, `AD-76 ${bad.join(" · ")}`)
  }
  const seen = []
  const texts = [introText]
  for (const [i, [id, path, part]] of STEPS.entries()) {
    await stepTo(ctx, page, id)
    await ctx.waitFor(
      `AD-76 ${id} ${path}로 앱 안 이동`,
      async () => (await page.evaluate(() => location.pathname)) === path
    )
    const text = await card(page).innerText()
    texts.push(text)
    ctx.check(
      text.includes(`${i + 1} / ${TOTAL}`),
      `AD-76 ${id} 카드에 「${i + 1} / ${TOTAL}」 없음`
    )
    ctx.check(
      !text.includes("관리자로 들어가면"),
      `AD-76 관리자에게 ${id} 줄 안내가 보인다`
    )
    const g = await settled(ctx, page, id, part, "1280")
    ctx.check(!g.missing, `AD-76 ${id} 볼 곳을 찾지 못함`)
    ctx.check(
      g.reach,
      `AD-76 ${id} 밝힌 칸 가운데가 짚은 요소에 닿지 않음 — 닿은 것 ${g.reachWhat} · 칸 ${JSON.stringify(g.hole)} · 짚은 곳 ${JSON.stringify(g.target)}`
    )
    ctx.check(
      g.blocked,
      `AD-76 ${id} 어두운 곳이 누름을 막지 않음${g.blocked ? "" : ` · 증거 ${await ctx.shadeEvidence(page)}`}`
    )
    ctx.check(
      !overlaps(g.card, g.hole),
      `AD-76 ${id} 카드(${g.side})가 밝힌 곳을 가림 — 카드 ${JSON.stringify(g.card)} · 칸 ${JSON.stringify(g.hole)}`
    )
    ctx.check(g.focus, `AD-76 ${id} 초점이 카드에 없음`)
    {
      const bad = await ctx.tourMotionProblems(page, id)
      ctx.check(bad.length === 0, `AD-76 ${bad.join(" · ")}`)
    }
    seen.push(`${id} ${g.side}`)
    if (id === "server-tiles") await ctx.wide(ctx, page, "AD-76 볼 곳 밝힘")
  }
  for (const [what, re] of [
    ["판정 표", /판정 표/],
    ["판정 ID", /\b[A-Z]{1,2}\d?-\d+\b/],
    ["확인할 것", /확인할 것/],
    ["다 봄", /다 봄/],
  ])
    ctx.check(
      !re.test(texts.join("\n")),
      `AD-76 둘러보기에 개발 기록 「${what}」`
    )
  // 마지막 — 키오스크에서 이어 보기(짚을 곳 없음 · 카드 가운데)
  await stepTo(ctx, page, KIOSK_STEP)
  {
    const text = await card(page).innerText()
    ctx.check(
      text.includes(`${TOTAL} / ${TOTAL}`),
      `AD-76 ${KIOSK_STEP} 카드에 「${TOTAL} / ${TOTAL}」 없음`
    )
    const link = card(page).locator('a[href*="demo=trial"]')
    ctx.check(
      (await link.count()) === 1 &&
        /[?&]tour=1/.test((await link.getAttribute("href")) ?? ""),
      `AD-76 ${KIOSK_STEP} 키오스크 체험 단말 이어 보기 링크 없음`
    )
  }
  const finish = card(page).locator('[data-part="tour-next"]')
  ctx.check(
    (await finish.innerText()).trim() === "마치기",
    `AD-76 마지막 단계 단추 「${(await finish.innerText()).trim()}」`
  )
  await ctx.motionDone(
    page,
    '[data-part="tour"]',
    "AD-76 마치기 누르기 전 옮김 끝"
  )
  await finish.click()
  await card(page).waitFor({ state: "detached" })
  ctx.check(
    (await page.evaluate(() => window.__vsoNoReload === true)) === true,
    "AD-76 둘러보는 동안 페이지를 새로 불렀다"
  )

  // ── 이전 · Esc ──
  await ctx.openDemoGuide(page)
  await stepTo(ctx, page, "server-reset")
  await card(page).locator('[data-part="tour-prev"]').click()
  await ctx.waitFor(
    "AD-76 이전 — 앞 단계로",
    async () => (await stepOf(page)) === "server-tiles"
  )
  await settled(ctx, page, "server-tiles", sel("status-tiles"), "이전")
  await page.keyboard.press("Escape")
  await card(page).waitFor({ state: "detached" })

  // ── 밝힌 표 안의 링크로 다른 화면에 가면 앞 칸을 곧바로 거둠(D-099 ③ — 규칙 이름을 누르면 규칙 편집으로 넘어가도
  //    앞 화면의 칸이 4초 남아 엉뚱한 곳을 밝혔다) ──
  await ctx.openDemoGuide(page)
  await stepTo(ctx, page, "control-rules")
  await settled(
    ctx,
    page,
    "control-rules",
    sel("rules-table", "rules-empty"),
    "링크 전"
  )
  const ruleLink = page.locator('[data-part="rules-table"] tbody a').first()
  if ((await ruleLink.count()) > 0) {
    await ruleLink.click()
    await page.waitForURL(/\/rules\/edit/)
    const movedAt = Date.now()
    await ctx.waitFor(
      "AD-76 다른 화면으로 가면 앞 칸을 곧바로 거둠",
      async () => (await page.locator('[data-part="tour-hole"]').count()) === 0,
      { timeout: 1_000 }
    )
    ctx.note(`AD-76 링크로 옮긴 뒤 칸 거둠 ${Date.now() - movedAt}ms`)
    // 다른 화면에 간 것이지 볼 곳이 사라진 것이 아님 — 오류처럼 읽히지 않게 「돌아가기」 글(D-104 · 사용자 2026-12-26)
    await ctx.waitFor(
      "AD-76 다른 화면에서는 「그 화면으로 돌아가기」 안내",
      async () =>
        (await card(page)
          .locator('[data-part="tour-missing"][data-why="away"]')
          .count()) === 1 &&
        (await card(page)
          .getByRole("button", { name: "그 화면으로 돌아가기" })
          .count()) === 1,
      { timeout: 6_000 }
    )
  } else
    ctx.check(false, "AD-76 규칙 표에 누를 규칙 이름 링크가 없음(시드 규칙)")
  // 링크로 옮긴 뒤 초점은 새 화면에 있어 Esc가 카드에 닿지 않는다 — 카드의 닫기로
  await ctx.closeDemoGuide(page)

  // ── 360 — 위나 아래에 붙음 · 화면 안 · 밝힌 곳을 가리지 않음 ──
  const { height } = page.viewportSize()
  await page.setViewportSize({ width: 360, height })
  await ctx.openDemoGuide(page)
  for (const [id, , part] of STEPS.filter(([id]) =>
    ["server-tiles", "control-log", "flow-usage"].includes(id)
  )) {
    await stepTo(ctx, page, id)
    const g = await settled(ctx, page, id, part, "360")
    ctx.check(
      g.side === "dock" &&
        g.card.left >= 0 &&
        g.card.right <= g.view.width &&
        g.card.bottom <= g.view.height,
      `AD-76 360 ${id} 카드 ${g.side} ${JSON.stringify(g.card)}(위나 아래에 붙어 화면 안이어야 함)`
    )
    ctx.check(
      !overlaps(g.card, g.hole),
      `AD-76 360 ${id} 카드가 밝힌 곳을 가림 — 칸 ${JSON.stringify(g.hole)} · 카드 ${JSON.stringify(g.card)}`
    )
    if (id === "server-tiles") {
      // layout3은 끝에 1280으로 되돌린다 — 뒤 단계를 360에서 재려면 다시 맞춤
      await ctx.wide(ctx, page, "AD-76 360 밝힘")
      await page.setViewportSize({ width: 360, height })
    }
  }
  await ctx.closeDemoGuide(page)
  await page.setViewportSize({ width: 1280, height })
  await page.context().close()

  // ── 운영자 — 관리자만 하는 줄은 빼고 그 역할 차례로(D-095 scenariosFor — 앞 판은 관리자 줄도 보이고 「관리자 안내」를 달았다) ──
  const OP_STEPS = STEPS.filter(([id]) => !ADMIN_ONLY.has(id))
  const opTotal = OP_STEPS.length + 1
  const { page: op } = await ctx.open()
  await ctx.adminSignIn(op, ctx.base, "operator")
  await ctx.openDemoGuide(op)
  const opSeen = []
  for (const [i, [id, path, part]] of OP_STEPS.entries()) {
    await stepTo(ctx, op, id)
    opSeen.push(id)
    const text = await card(op).innerText()
    ctx.check(
      text.includes(`${i + 1} / ${opTotal}`),
      `AD-76 운영자 ${id} 카드에 「${i + 1} / ${opTotal}」 없음`
    )
    ctx.check(
      (await card(op).locator('[data-part="tour-needs-admin"]').count()) === 0,
      `AD-76 운영자 ${id}에 관리자 안내가 붙음`
    )
    await ctx.waitFor(
      `AD-76 운영자 ${id} ${path}로 앱 안 이동`,
      async () => (await op.evaluate(() => location.pathname)) === path
    )
    const g = await settled(ctx, op, id, part, "운영자")
    ctx.check(!g.missing, `AD-76 운영자 ${id} 볼 곳을 찾지 못함`)
    if (i === 0) await ctx.wide(ctx, op, "AD-76 운영자 둘러보기")
  }
  await stepTo(ctx, op, KIOSK_STEP)
  ctx.check(
    (await card(op).innerText()).includes(`${opTotal} / ${opTotal}`),
    `AD-76 운영자 ${KIOSK_STEP} 카드에 「${opTotal} / ${opTotal}」 없음`
  )
  await op.context().close()
  ctx.note(
    `AD-76 둘러보기 ${TOTAL}단계 — ${seen.join(" · ")} · ${KIOSK_STEP} · 첫 방문 저절로 · 나중에 · 화면 일곱 배지 · 이전 · Esc · 링크로 옮기면 칸 거둠 · 360 붙임 · 운영자 ${opTotal}단계(${opSeen.join(" · ")})`
  )
}
