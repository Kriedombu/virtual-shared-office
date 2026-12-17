// 판정 표 07 W1-11 · W1-12 · W1-13 · W1-15 — web 셸(엔진 셋 +3폭 · 다크 axe와 렌더 검사는 크롬)
// W1-11 위 밴드(넓으면 text · 좁으면 shortText) · 푸터 「지원자 개인 데모」 — W-1 · 도면 제어 · 회의실 예약 자리 모두
// W1-12 메뉴 셋 · 모드 버튼(라이트 기본) · 계정 메뉴(역할 이름 · 로그아웃) · 시드 파랑 테마 · compact · radius up(D-024)
// W1-13 모드 버튼으로 다크 → S-1 · W-1 axe 위반 0(크롬)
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
const TOP_LONG =
  "이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다"
const TOP_SHORT = "지원자 개인 데모 · 함께 쓰는 공간"
const FOOTER = "지원자 개인 데모 · 가상 공유오피스 IoT 기기 관제"

async function render(ctx, page, where) {
  if (ctx.engine !== "chromium") return
  const r = await ctx.checkRender(page)
  ctx.check(
    r.violations.length === 0,
    `W1-15 ${where} 렌더 검사 ${r.violations.join(" · ")}`
  )
}

async function shellAt(ctx, page, where) {
  const body = await page.locator("body").innerText()
  ctx.check(body.includes(TOP_LONG), `W1-11 ${where} 위 밴드 글이 없다`)
  ctx.check(body.includes(FOOTER), `W1-11 ${where} 푸터 글이 없다`)
  const { height } = page.viewportSize()
  await page.setViewportSize({ width: 360, height })
  await ctx.waitFor(`W1-11 ${where} 좁은 폭 shortText`, async () =>
    (await page.locator("body").innerText()).includes(TOP_SHORT)
  )
  await page.setViewportSize({ width: 1280, height })
  await ctx.wide(ctx, page, `W1-11 ${where}`)
  await render(ctx, page, where)
}

export async function run(ctx) {
  const { page } = await ctx.open()
  await page.goto(`${ctx.base}/`)
  await page.getByRole("button", { name: "관리자로 들어가기" }).waitFor()
  await render(ctx, page, "S-1")
  await ctx.signIn(page, ctx.base, "admin")

  // ── W1-12 헤더 ──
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
    html.density === "compact" && html.radius === "up",
    `W1-12 밀도 · 모서리 ${html.density} · ${html.radius}`
  )
  ctx.check(
    html.accent === LIGHT_ACCENT,
    `W1-12 테마 강조색 ${html.accent} · 기대 ${LIGHT_ACCENT}(theme.css 라이트)`
  )
  const account = page.getByRole("button", { name: /^사용자 메뉴/ })
  ctx.check(
    (await account.innerText()).includes("관리자"),
    "W1-12 계정 메뉴에 역할 이름 없음"
  )
  await account.click()
  ctx.check(
    (await page.getByRole("menuitem", { name: "로그아웃" }).count()) === 1,
    "W1-12 계정 메뉴에 로그아웃 없음"
  )
  await page.keyboard.press("Escape")

  // ── W1-11 위 밴드 · 푸터 — W-1 · 자리 둘 ──
  await shellAt(ctx, page, "W-1")
  for (const [label, path] of [
    ["도면 제어", "/control"],
    ["회의실 예약", "/rooms"],
  ]) {
    await page.getByRole("link", { name: label, exact: true }).first().click()
    await page.waitForURL(new RegExp(`${path}$`))
    await page.locator('[data-part="pending-screen"]').waitFor()
    await shellAt(ctx, page, label)
  }
  await page
    .getByRole("link", { name: "관제 대시보드", exact: true })
    .first()
    .click()
  await ctx.waitLive(page)

  // ── W1-13 다크 → axe 0(W-1 · S-1) ──
  if (ctx.engine === "chromium") {
    await page.getByRole("button", { name: "다크 모드로 변경" }).click()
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
