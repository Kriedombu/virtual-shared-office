// 판정 표 07 W1-11 · W1-12 · W1-13 · W1-15 — web 셸(엔진 셋 +3폭 · 다크 axe와 렌더 검사는 크롬)
// W1-11 데모 안내(D-033 · D-034 2번 · D-037 머리로 옮김) — 화면마다 페이지 머리에 제목 옆 배지 「함께 쓰는 데모」(늘 보임 · tone 세 화면 같음) +
//   보조 단추 「데모 안내」 → 둘러보기 첫 안내(함께 쓰는 데모 글 · 시나리오 셋(W1-52) · 되돌리는 법 — 화면 전체를 덮는 설명 카드 · D-077) ·
//   본문에 안내 카드 없음 · 위 밴드 · 푸터 없음 · W-1 첫 방문에만 둘러보기가 저절로 한 번 열림 · 닫으면 이 브라우저에 기억 ·
//   W-2 · W-3은 첫 방문이어도 닫힌 채 · 360도 단추 그대로(장부 K-6)
// W1-12 AdminFrame — 사이드 메뉴 셋 · 모드 메뉴(라이트 기본) · 사람 행 메뉴(역할 이름 · 로그아웃) · 시드 청록 테마 · compact · radius base · 좁으면 드로어
// W1-13 모드 메뉴로 다크 → S-1 · W-1 axe 위반 0(크롬)
// W1-15 kriedombu-ui 렌더 검사(checkRender — 빌드 결과를 띄워서) S-1 · W-1 · 자리 화면 위반 0(크롬)
import { readFileSync } from "node:fs"

export const name = "W1-11 · W1-12 · W1-13 · W1-15 web 셸"

// 라이트 강조색 = 시드로 뽑은 테마 CSS(packages/config/theme.css)의 첫 블록(라이트) --accent.
// 시드 색 그대로가 아니다 — 생성기가 글자 대비를 맞추려 고칠 수 있다(D-027 시드 #28b8c5 → #00818b). 시드 → CSS 고리는 check:theme가 본다
const LIGHT_ACCENT = /--accent:\s*(#[0-9a-fA-F]{6})/
  .exec(
    readFileSync(
      new URL("../../../packages/config/theme.css", import.meta.url),
      "utf8"
    )
  )[1]
  .toLowerCase()
const TEXT =
  "지원자 개인 데모 · 이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다"
const BADGE = "함께 쓰는 데모"
const OLD_FOOTER = "지원자 개인 데모 · 가상 공유오피스 IoT 기기 관제"
const RESET = "되돌리는 법: 매일 04:00(한국 시간)"
const SCENARIOS = [
  "① 실시간 관제",
  "② 명령 · 끊김과 실제 상태",
  "③ 입주자 웹 → 관리자 웹 → 키오스크 반영",
]

async function render(ctx, page, where) {
  if (ctx.engine !== "chromium") return
  const r = await ctx.checkRender(page)
  ctx.check(
    r.violations.length === 0,
    `W1-15 ${where} 렌더 검사 ${r.violations.join(" · ")}`
  )
}

/** 머리 — 제목 옆 배지(글 · tone) · 「데모 안내」 단추가 보이는지 · 본문(서랍 밖)의 안내 카드 · 시나리오 안내 수 */
function headOf(page) {
  return page.evaluate((badge) => {
    const h1 = document.querySelector("main h1")
    const line = h1?.parentElement
    const b = [...(line?.children ?? [])].find(
      (e) => e !== h1 && e.textContent?.trim() === badge
    )
    const tone =
      b?.getAttribute("data-tone") ??
      b?.querySelector("[data-tone]")?.getAttribute("data-tone") ??
      null
    const open = document.querySelector('[data-part="demo-guide-open"]')
    const outside = (sel) =>
      [...document.querySelectorAll(sel)].filter(
        (e) => !e.closest('[role="dialog"]')
      ).length
    return {
      title: h1?.textContent ?? null,
      badge: b !== undefined,
      tone,
      button: open !== null && open.checkVisibility(),
      cards: outside('[data-part="shared-demo"]'),
      guides: outside('[data-part="demo-guide"]'),
      footer: document.body.innerText.includes(
        "지원자 개인 데모 · 가상 공유오피스 IoT 기기 관제"
      ),
    }
  }, BADGE)
}

/** 둘러보기 첫 안내 — 함께 쓰는 데모 글 · 시나리오 셋 · 되돌리는 법 · 설명 카드가 하나 · 짚을 곳 없이 화면 전체를 덮음(D-077) */
async function drawerHas(ctx, page, where) {
  const card = ctx.demoDrawer(page)
  const text = (await card.innerText()) ?? ""
  ctx.check(
    (await card.count()) === 1,
    `W1-11 ${where} 데모 안내 카드가 하나가 아니다`
  )
  ctx.check(
    text.includes(TEXT),
    `W1-11 ${where} 첫 안내에 함께 쓰는 데모 글 없음`
  )
  for (const sc of SCENARIOS)
    ctx.check(
      text.includes(sc),
      `W1-11 ${where} 첫 안내에 시나리오 「${sc}」 없음`
    )
  ctx.check(text.includes(RESET), `W1-11 ${where} 첫 안내에 되돌리는 법이 없다`)
  ctx.check(
    (await page.locator('[data-part="tour-hole"]').count()) === 0 &&
      (await page.locator('[data-part="tour-shade"]').count()) === 1,
    `W1-11 ${where} 첫 안내가 화면 전체를 덮지 않는다`
  )
}

/** W1-11 한 화면 — 머리 배지 · 단추 · 본문 카드 없음 · 서랍(360에서도 단추 그대로 — 장부 K-6) · 좁으면 사이드 드로어(W1-12) */
async function shellAt(ctx, page, where, tones) {
  await page
    .locator('[data-part="demo-guide-open"]')
    .waitFor({ state: "attached" })
  const h = await headOf(page)
  ctx.check(
    h.badge,
    `W1-11 ${where} 제목 옆 배지 「${BADGE}」 없음 — ${JSON.stringify(h)}`
  )
  ctx.check(h.button, `W1-11 ${where} 머리에 「데모 안내」 단추 없음`)
  ctx.check(
    h.cards === 0 && h.guides === 0,
    `W1-11 안내 둘 — ${where} 서랍 밖에 안내 카드 ${h.cards} · 시나리오 안내 ${h.guides}`
  )
  ctx.check(!h.footer, `W1-11 ${where} 푸터가 남았다`)
  ctx.check(
    !(await page.locator("body").innerText()).includes(OLD_FOOTER),
    `W1-11 ${where} 푸터가 남았다`
  )
  tones.push(`${where}:${h.tone}`)
  await ctx.openDemoGuide(page)
  await drawerHas(ctx, page, where)
  await ctx.closeDemoGuide(page)

  const { height } = page.viewportSize()
  await page.setViewportSize({ width: 360, height })
  // 360 — 보조 단추가 하나라 「더보기」로 접지 않음(kriedombu-ui v0.10.1 · 장부 K-6) · 배지도 그대로 · 같은 서랍
  await ctx.waitFor(`W1-11 ${where} 360 단추 그대로`, async () => {
    const n = await headOf(page)
    return n.button && n.badge
  })
  await ctx.openDemoGuide(page)
  await drawerHas(ctx, page, `${where} 360`)
  await ctx.closeDemoGuide(page)
  // W1-12 좁으면 사이드가 드로어 — 메뉴 열기 단추로 메뉴 셋
  const open = page.getByRole("button", { name: "메뉴 열기" })
  await open.click()
  const drawer = page.getByRole("dialog", { name: "메뉴" })
  for (const label of ["관제 대시보드", "도면 제어", "회의실 예약"])
    ctx.check(
      (await drawer.getByRole("link", { name: label, exact: true }).count()) ===
        1,
      `W1-12 ${where} 드로어에 메뉴 ${label} 없음`
    )
  // 창을 줄이면 마우스 아래로 도면 기기 점이 와 툴팁이 열릴 수 있고, 열린 툴팁은 첫 Esc를 먼저 받아 자기만 닫는다(React Aria · WCAG 1.4.13 —
  // 닫힘 지연 0.5초 안에 누르면 Drawer가 남음 · kriedombu-ui 요청 K-39). 사람처럼 툴팁이 닫힌 뒤 Esc로 Drawer를 닫는지 본다
  await ctx.waitFor(`W1-12 ${where} 툴팁 닫힘 · 초점이 드로어 안`, () =>
    page.evaluate(
      () =>
        document.querySelector('[role="tooltip"]') === null &&
        document.activeElement?.closest('[role="dialog"][aria-label="메뉴"]') !=
          null
    )
  )
  await page.keyboard.press("Escape")
  await drawer.waitFor({ state: "detached" })
  await page.setViewportSize({ width: 1280, height })
  await ctx.wide(ctx, page, `W1-11 ${where}`)
  await render(ctx, page, where)
}

/** 저장 키(오늘 하루 보지 않기 — hide:<한국 날짜>)의 값 */
const remembered = (ctx, page) =>
  page.evaluate((k) => localStorage.getItem(k), ctx.DEMO_GUIDE_CLOSED.key)

export async function run(ctx) {
  // 첫 방문 그대로(데모 안내 서랍을 닫아 본 적 없는 브라우저)
  const { page } = await ctx.open({ demoGuide: "first" })
  await page.goto(`${ctx.base}/`)
  await page.getByRole("button", { name: "관리자로 들어가기" }).waitFor()
  await render(ctx, page, "S-1")
  await ctx.signIn(page, ctx.base, "admin")

  // ── W1-11 W-1 첫 방문 — 첫 안내가 저절로 열림 · 「닫기」는 이 탭에서만(D-092 — 들어올 때마다 탭 하나에 한 번 · 「오늘 하루 보지 않기」면 그날은 새 탭에서도 안 뜸) ──
  await ctx.waitFor(
    "W1-11 W-1 첫 방문 서랍 열림",
    async () => (await ctx.demoDrawer(page).count()) === 1
  )
  await drawerHas(ctx, page, "W-1 첫 방문")
  ctx.check(
    (await remembered(ctx, page)) === null,
    "W1-11 W-1 닫기 전에 닫음을 기억했다"
  )
  await ctx.closeDemoGuide(page)
  ctx.check(
    (await remembered(ctx, page)) === null,
    `W1-11 W-1 「닫기」가 오늘 하루 보지 않기로 남음 — ${await remembered(ctx, page)}`
  )
  // 같은 브라우저 새 탭 — 다시 저절로 뜸 → 「오늘 하루 보지 않기」 → 또 새 탭에서는 안 뜸
  {
    const tab = await page.context().newPage()
    await ctx.signIn(tab, ctx.base, "admin")
    await ctx.waitFor(
      "W1-11 W-1 새 탭에서 첫 안내가 다시 저절로 열림",
      async () => (await ctx.demoDrawer(tab).count()) === 1
    )
    await ctx.demoDrawer(tab).locator('[data-part="tour-hide-today"]').click()
    await ctx.demoDrawer(tab).waitFor({ state: "detached" })
    const hidden = await remembered(ctx, tab)
    ctx.check(
      hidden?.startsWith(ctx.DEMO_GUIDE_CLOSED.prefix) === true,
      `W1-11 W-1 「오늘 하루 보지 않기」를 기억하지 않음 — ${hidden}`
    )
    await tab.close()
    const again = await page.context().newPage()
    await ctx.signIn(again, ctx.base, "admin")
    await ctx.waitLive(again)
    await again.waitForTimeout(1_500)
    ctx.check(
      (await ctx.demoDrawer(again).count()) === 0,
      "W1-11 W-1 「오늘 하루 보지 않기」 뒤 새 탭에서 첫 안내가 또 열림"
    )
    await again.close()
  }

  // ── W1-12 사이드 · 상단 바 ──
  for (const label of ["관제 대시보드", "도면 제어", "회의실 예약"])
    ctx.check(
      (await page.getByRole("link", { name: label, exact: true }).count()) >= 1,
      `W1-12 메뉴 ${label} 없음`
    )
  const html = await page.evaluate(() => {
    const h = document.documentElement
    return {
      theme: h.getAttribute("data-theme"),
      density: h.getAttribute("data-density"),
      radius: h.getAttribute("data-radius"),
      accent: getComputedStyle(h)
        .getPropertyValue("--accent")
        .trim()
        .toLowerCase(),
    }
  })
  ctx.check(html.theme === "light", `W1-12 라이트 기본 아님 — ${html.theme}`)
  ctx.check(
    html.density === "compact" && html.radius === "base",
    `W1-12 밀도 · 모서리 ${html.density} · ${html.radius}`
  )
  ctx.check(
    html.accent === LIGHT_ACCENT,
    `W1-12 테마 강조색 ${html.accent} · 기대 ${LIGHT_ACCENT}(theme.css 라이트)`
  )
  ctx.check(
    (await page.getByRole("button", { name: "화면 모드: 라이트" }).count()) ===
      1,
    "W1-12 상단 바 모드 메뉴(라이트)가 없다"
  )
  const account = page.getByRole("button", { name: /^사용자 메뉴/ })
  ctx.check(
    (await account.innerText()).includes("관리자"),
    "W1-12 사람 행에 역할 이름 없음"
  )
  await account.click()
  ctx.check(
    (await page.getByRole("menuitem", { name: "로그아웃" }).count()) === 1,
    "W1-12 사람 행 메뉴에 로그아웃 없음"
  )
  await page.keyboard.press("Escape")

  // ── W1-11 머리 배지 · 단추 · 서랍 — W-1(이 탭에서 닫음 — 다시 읽어도 저절로 안 열림) · 도면 제어 · 회의실 예약 ──
  const tones = []
  await shellAt(ctx, page, "W-1", tones)
  await page.reload()
  await ctx.waitLive(page)
  ctx.check(
    (await ctx.demoDrawer(page).count()) === 0,
    "W1-11 W-1 닫은 뒤 다시 열었는데 서랍이 또 저절로 열렸다"
  )
  for (const [label, path] of [
    ["도면 제어", "/control"],
    ["회의실 예약", "/rooms"],
  ]) {
    await page.getByRole("link", { name: label, exact: true }).first().click()
    await page.waitForURL(new RegExp(`${path}$`))
    await ctx.waitScreen(page, path)
    await shellAt(ctx, page, label, tones)
  }
  ctx.check(
    new Set(tones.map((t) => t.split(":")[1])).size === 1 &&
      !tones.some((t) => t.endsWith(":null")),
    `W1-11 배지 tone이 세 화면에서 같지 않다 — ${tones.join(" · ")}`
  )
  await page
    .getByRole("link", { name: "관제 대시보드", exact: true })
    .first()
    .click()
  await ctx.waitLive(page)

  // ── W1-11 W-2 · W-3은 첫 방문이어도 닫힌 채(W-1에서 서랍을 닫지 않은 새 브라우저) ──
  {
    const { page: fresh } = await ctx.open({ demoGuide: "first" })
    await ctx.signIn(fresh, ctx.base, "user")
    await ctx.waitFor(
      "W1-11 새 브라우저 W-1 첫 방문 서랍 열림",
      async () => (await ctx.demoDrawer(fresh).count()) === 1
    )
    await ctx.openControl(fresh, ctx.base)
    ctx.check(
      (await ctx.demoDrawer(fresh).count()) === 0,
      "W1-11 W-2 첫 방문에 서랍이 열려 있다"
    )
    await ctx.openRooms(fresh, ctx.base)
    ctx.check(
      (await ctx.demoDrawer(fresh).count()) === 0,
      "W1-11 W-3 첫 방문에 서랍이 열려 있다"
    )
    await fresh.context().close()
  }
  ctx.note(`W1-11 배지 tone ${tones.join(" · ")}`)

  // ── W1-13 다크 → axe 0(W-1 · S-1) ──
  if (ctx.engine === "chromium") {
    await page.getByRole("button", { name: "화면 모드: 라이트" }).click()
    await page.getByRole("menuitemradio", { name: "다크" }).click()
    await ctx.waitFor("W1-13 다크로 바뀜", () =>
      page.evaluate(
        () => document.documentElement.getAttribute("data-theme") === "dark"
      )
    )
    await ctx.axe(ctx, page, "W1-13 다크 W-1")
    await ctx.signOut(page)
    await page.getByRole("button", { name: "관리자로 들어가기" }).waitFor()
    ctx.check(
      (await page.evaluate(() =>
        document.documentElement.getAttribute("data-theme")
      )) === "dark",
      "W1-13 S-1에서 다크가 풀렸다"
    )
    await ctx.axe(ctx, page, "W1-13 다크 S-1")
  }
}
