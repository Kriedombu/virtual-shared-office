// 판정 표 10 AD-1 · AD-4 · AD-5 · AD-6 · AD-7 · AD-8 — admin 데모 로그인 · 셸(엔진 셋 +3폭 · 다크 axe는 크롬)
// AD-1 역할 단추 둘(관리자 · 운영자) · 비밀번호 칸 없음 · 단추마다 A-1 · top 앱 이름 + 「지원자 개인 데모」 · 패널 아래 함께 쓰는 데모 한 줄
// AD-4 A-1로 옮겨 감 · 계정 메뉴에 역할 이름 / 앞서 본 세대와 다르면 「서버가 방금 재시작되어 데모가 처음 상태입니다」
// AD-5 새로고침에 토큰 유지 · 단추 두 번에 로그인 요청 하나 · 키보드만으로 단추 둘 · 15분 토큰 → 새 토큰으로 다시 붙음 ·
//   로그아웃 뒤 뒤로 가기로 A-1이 보이지 않음 · 다른 탭 로그아웃(BroadcastChannel)
// AD-6 사이드(이름 · 메뉴 · 사람 행) → 상단 바(지금 위치 · 모드 메뉴 — 라이트 기본) → 본문 · 시드 청록 테마 · compact · 메뉴는 ADMIN_NAV 그대로(A-4는 순서 18 · A-6은 순서 19에서 더함 — 사람이 정할 것 5)
// AD-7 화면 셋 notice 자리에 「지원자 개인 데모 · 함께 쓰는 데모」 Alert(info) · 04:00 · 「처음 상태로」 안내 · 좁은 폭(360)은 짧은 글만 · 1280은 긴 글
// AD-8 모드 메뉴로 다크 → S-1 · A-1 · A-2 · A-3 axe 위반 0(크롬)
import { readFileSync } from "node:fs"

export const name = "AD-1 · AD-4 - AD-8 admin 데모 로그인 · 셸"

const LIGHT_ACCENT = /--accent:\s*(#[0-9a-fA-F]{6})/
  .exec(
    readFileSync(
      new URL("../../../packages/config/theme.css", import.meta.url),
      "utf8"
    )
  )[1]
  .toLowerCase()
const SHARED =
  "지원자 개인 데모 · 이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다"
// 좁은 폭(부모 640 이하 — kiosk 띠와 같은 기준)의 짧은 글(AD-7 「좁은 폭은 짧은 글」)
const SHARED_SHORT =
  "지원자 개인 데모 · 방문자가 함께 쓰는 공간이며 매일 04:00(한국 시간)에 처음 상태로 돌아갑니다"

/** 함께 쓰는 데모 얼럿의 보이는 글(innerText — 숨은 글은 들지 않음) */
async function sharedAlertText(page) {
  return (
    await page.locator('[data-part="shared-demo"]').first().innerText()
  ).replace(/\s+/g, " ")
}

/** AD-7 좁은 폭은 짧은 글 — 360이면 짧은 글만 보이고 긴 글(같이 쓰는 공간 · 처음 상태로 단추)이 숨는다 · 1280이면 긴 글 그대로 */
async function sharedByWidth(ctx, page, where) {
  const { height } = page.viewportSize()
  await page.setViewportSize({ width: 360, height })
  await ctx.waitFor(`AD-7 ${where} 360 짧은 글`, async () =>
    (await sharedAlertText(page)).includes(SHARED_SHORT)
  )
  const narrow = await sharedAlertText(page)
  ctx.check(
    !narrow.includes(SHARED) && !narrow.includes("처음 상태로 단추"),
    `AD-7 ${where} 360에 긴 글이 보임 — ${narrow}`
  )
  await page.setViewportSize({ width: 1280, height })
  await ctx.waitFor(`AD-7 ${where} 1280 긴 글`, async () =>
    (await sharedAlertText(page)).includes(SHARED)
  )
  const wide = await sharedAlertText(page)
  ctx.check(
    !wide.includes(SHARED_SHORT) &&
      wide.includes("매일 04:00(한국 시간)에 처음 상태로") &&
      wide.includes("처음 상태로 단추"),
    `AD-7 ${where} 1280에 짧은 글이 보이거나 04:00 · 「처음 상태로」 안내 없음 — ${wide}`
  )
}

/** notice 자리 함께 쓰는 데모 얼럿(AD-7) — 화면 하나 */
async function sharedNotice(ctx, page, where) {
  const text = await ctx.bodyText(page)
  ctx.check(text.includes(SHARED), `AD-7 ${where} 함께 쓰는 데모 글 없음`)
  ctx.check(
    text.includes("매일 04:00(한국 시간)에 처음 상태로") &&
      text.includes("처음 상태로 단추"),
    `AD-7 ${where} 04:00 · 「처음 상태로」 안내 없음`
  )
  await sharedByWidth(ctx, page, where)
}

export async function run(ctx) {
  const { page, context } = await ctx.open()
  const logins = []
  context.on("request", (r) => {
    if (r.url().endsWith("/api/login") && r.method() === "POST")
      logins.push(Date.now())
  })

  // ── AD-1 기본 ──
  await page.goto(`${ctx.base}/`)
  const buttons = page.getByRole("button", { name: /로 들어가기$/ })
  await ctx.waitFor(
    "AD-1 역할 단추 둘",
    async () => (await buttons.count()) === 2
  )
  const ys = []
  for (const label of ["관리자로 들어가기", "운영자로 들어가기"]) {
    const b = page.getByRole("button", { name: label, exact: true })
    ctx.check((await b.count()) === 1, `AD-1 단추 없음 — ${label}`)
    ys.push((await b.boundingBox())?.y ?? -1)
  }
  ctx.check(ys[0] < ys[1], `AD-1 단추 차례(관리자 → 운영자) ${ys.join(" · ")}`)
  ctx.check(
    (await page.locator('input[type="password"]').count()) === 0,
    "AD-1 비밀번호 칸이 있다"
  )
  const s1 = await ctx.bodyText(page)
  ctx.check(
    s1.includes("관리자 웹") && s1.includes("지원자 개인 데모"),
    "AD-1 top에 앱 이름 · 「지원자 개인 데모」 없음"
  )
  ctx.check(
    s1.includes("이 데모는 방문자가 함께 쓰는 한 공간입니다"),
    "AD-1 함께 쓰는 데모 한 줄 없음"
  )
  ctx.check(
    !/일반 사용자로 들어가기|로컬 시뮬레이션/.test(s1),
    "AD-1 admin S-1에 일반 사용자 단추 · 로컬로 들어가는 길이 있다"
  )
  await ctx.wide(ctx, page, "AD-1 S-1 기본")

  // ── AD-5 7 키보드만으로 단추 둘 · 초점 고리 ──
  const reached = new Set()
  for (let i = 0; i < 12 && reached.size < 2; i++) {
    await page.keyboard.press("Tab")
    const f = await page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      const s = getComputedStyle(el)
      return {
        user: el.getAttribute("data-user") ?? "",
        ring:
          (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2) ||
          s.boxShadow !== "none",
      }
    })
    if (f && /^demo-/.test(f.user)) {
      ctx.check(f.ring, `AD-5 7 초점 고리 없음 — ${f.user}`)
      reached.add(f.user)
    }
  }
  ctx.check(reached.size === 2, `AD-5 7 Tab으로 닿은 단추 ${reached.size}/2`)

  // ── AD-5 6 단추 두 번 → 로그인 요청 하나 · AD-4 A-1로 ──
  const before = logins.length
  await page.getByRole("button", { name: "관리자로 들어가기" }).dblclick()
  await page.waitForURL(/\/status$/)
  await ctx.waitAdmin(page)
  ctx.check(
    logins.length - before === 1,
    `AD-5 6 로그인 요청 ${logins.length - before}번(기대 1)`
  )
  const account = page.getByRole("button", { name: /^사용자 메뉴/ })
  ctx.check(
    (await account.innerText()).includes("관리자"),
    `AD-4 계정 메뉴에 역할 이름 없음 — ${await account.innerText()}`
  )
  ctx.check(
    (await page.locator('[data-part="restarted"]').count()) === 0,
    "AD-4 첫 로그인인데 「방금 재시작되어」가 보임"
  )

  // ── AD-6 셸 ──
  const shell = await page.evaluate(() => {
    const h = document.documentElement
    const side = document.querySelector('[data-slot="side-nav"]')
    const links = [...(side?.querySelectorAll("a[href]") ?? [])].map((a) =>
      a.textContent.trim()
    )
    const main = document.querySelector("main")
    const top = document.querySelector("header")
    const pos = (el) => el?.getBoundingClientRect() ?? null
    return {
      theme: h.getAttribute("data-theme"),
      density: h.getAttribute("data-density"),
      radius: h.getAttribute("data-radius"),
      accent: getComputedStyle(h)
        .getPropertyValue("--accent")
        .trim()
        .toLowerCase(),
      brand: side?.textContent?.includes("가상 공유오피스 관리") ?? false,
      links,
      sideRight: pos(side)?.right ?? null,
      topBottom: pos(top)?.bottom ?? null,
      mainLeft: pos(main)?.left ?? null,
      mainTop: pos(main)?.top ?? null,
      crumb: top?.textContent ?? "",
    }
  })
  ctx.check(shell.theme === "light", `AD-6 라이트 기본 아님 — ${shell.theme}`)
  ctx.check(
    shell.density === "compact",
    `AD-6 밀도 ${shell.density}(기대 compact)`
  )
  ctx.check(
    shell.accent === LIGHT_ACCENT,
    `AD-6 강조색 ${shell.accent} · 기대 ${LIGHT_ACCENT}(theme.css 라이트)`
  )
  ctx.check(shell.brand, "AD-6 사이드에 이름 없음")
  // 기대 메뉴는 ADMIN_NAV 한 곳(scripts/lib/flow-admin.mjs) — 화면이 늘면 거기만 고친다(순서 18 A-4가 메뉴를 더했는데 여기 박힌 글이 남아 CI 빨강)
  ctx.check(
    shell.links.join(" · ") === Object.values(ctx.ADMIN_NAV).join(" · "),
    `AD-6 사이드 메뉴가 ADMIN_NAV와 다름 — ${shell.links.join(" · ")}`
  )
  ctx.check(
    shell.sideRight !== null &&
      shell.mainLeft >= shell.sideRight - 1 &&
      shell.mainTop >= shell.topBottom - 1,
    `AD-6 사이드 → 상단 바 → 본문 차례 아님 — ${JSON.stringify(shell)}`
  )
  ctx.check(
    shell.crumb.includes("서버 상태"),
    `AD-6 상단 바 지금 위치 없음 — ${shell.crumb}`
  )
  ctx.check(
    (await page.getByRole("button", { name: "화면 모드: 라이트" }).count()) ===
      1,
    "AD-6 모드 메뉴(라이트) 없음"
  )
  await account.click()
  ctx.check(
    (await page.getByRole("menuitem", { name: "로그아웃" }).count()) === 1,
    "AD-6 사람 행 메뉴에 로그아웃 없음"
  )
  await page.keyboard.press("Escape")
  ctx.note(
    `AD-6 data-radius ${shell.radius}(D-031 이후 base — 판정 표 줄은 up) · 밀도 ${shell.density} · 강조색 ${shell.accent}`
  )

  // ── AD-7 화면 셋 notice ──
  await sharedNotice(ctx, page, "A-1")
  await ctx.wide(ctx, page, "AD-6 · AD-7 A-1")
  for (const path of ["/users", "/terminals"]) {
    await ctx.goAdmin(page, path)
    await sharedNotice(ctx, page, path)
  }
  await ctx.goAdmin(page, "/status")
  // 좁으면 사이드가 드로어 — 메뉴 열기 단추로 ADMIN_NAV 메뉴
  {
    const { height } = page.viewportSize()
    await page.setViewportSize({ width: 360, height })
    await page.getByRole("button", { name: "메뉴 열기" }).click()
    const drawer = page.getByRole("dialog", { name: "메뉴" })
    for (const label of Object.values(ctx.ADMIN_NAV))
      ctx.check(
        (await drawer
          .getByRole("link", { name: label, exact: true })
          .count()) === 1,
        `AD-6 360 드로어에 메뉴 ${label} 없음`
      )
    await page.keyboard.press("Escape")
    await drawer.waitFor({ state: "detached" })
    await page.setViewportSize({ width: 1280, height })
  }

  // ── AD-5 2 새로고침에도 A-1 ──
  await page.reload()
  await ctx.waitAdmin(page)
  ctx.check(page.url().endsWith("/status"), `AD-5 2 새로고침 뒤 ${page.url()}`)

  // ── AD-5 9 토큰 15분 → 새 토큰으로 다시 붙음 ──
  const calls0 = logins.length
  await ctx.api.shift(15 * 60_000 + 5_000)
  await ctx.waitFor(
    "AD-5 9 새 토큰(로그인 다시 부름)",
    () => logins.length > calls0,
    { timeout: 20_000 }
  )
  await ctx.waitAdmin(page, 30_000)
  ctx.note(
    `AD-5 9 시계 +15분 5초 → 로그인 다시 ${logins.length - calls0}번 · 다시 맞춤`
  )

  // ── AD-5 다른 탭 로그아웃(BroadcastChannel) — 같은 문맥의 둘째 탭이 로그아웃하면 이 탭도 S-1 ──
  const other = await context.newPage()
  await ctx.adminSignIn(other, ctx.base, "operator")
  await ctx.signOut(other)
  await page.waitForURL((u) => new URL(u).pathname === "/", { timeout: 10_000 })
  await page.getByRole("button", { name: "관리자로 들어가기" }).waitFor()
  await other.close()

  // ── AD-5 로그아웃 뒤 뒤로 가기 — A-1이 보이지 않음 ──
  // 메뉴로 옮겨 다녀 기록을 쌓은 뒤(사용자 · 권한 → 서버 상태) 로그아웃 → 뒤로 가기는 앞 주소(서버 상태 · 로그인이 필요)로
  await ctx.adminSignIn(page, ctx.base, "admin", "/users")
  await ctx.goAdmin(page, "/status")
  await ctx.signOut(page)
  await page.goBack()
  await ctx.waitFor(
    "AD-5 뒤로 가기 뒤 S-1",
    async () =>
      new URL(page.url()).pathname === "/" &&
      (await page
        .getByRole("button", { name: "관리자로 들어가기" })
        .count()) === 1
  )
  ctx.check(
    (await page.locator('[data-part="status-tiles"]').count()) === 0,
    "AD-5 로그아웃 뒤 뒤로 가기로 A-1이 보임"
  )

  // ── AD-4 성공 + 경고 — 이 탭이 앞서 본 세대와 다르면 ──
  const gen0 = (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin")))
    .generation
  await ctx.api.reset()
  const gen1 = (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin")))
    .generation
  ctx.check(gen0 !== gen1, "AD-4 시험 약속 리셋에 세대가 그대로")
  await ctx.adminSignIn(page, ctx.base, "admin")
  const restarted = page.locator('[data-part="restarted"]')
  await restarted.waitFor()
  ctx.check(
    (await restarted.innerText()).includes(
      "서버가 방금 재시작되어 데모가 처음 상태입니다"
    ),
    "AD-4 「방금 재시작되어」 글"
  )
  await ctx.wide(ctx, page, "AD-4 성공 + 경고")

  // ── AD-1 운영자 단추도 A-1에 닿음(역할 이름) ──
  {
    const { page: p } = await ctx.open()
    await ctx.adminSignIn(p, ctx.base, "operator")
    ctx.check(
      (
        await p.getByRole("button", { name: /^사용자 메뉴/ }).innerText()
      ).includes("운영자"),
      "AD-4 운영자 계정 메뉴에 역할 이름 없음"
    )
  }

  // ── AD-8 다크 → S-1 · A-1 · A-2 · A-3 axe 0(크롬) ──
  if (ctx.engine === "chromium") {
    await ctx.chooseMode(page, "dark")
    await ctx.axe(ctx, page, "AD-8 다크 A-1")
    for (const path of ["/users", "/terminals"]) {
      await ctx.goAdmin(page, path)
      await ctx.axe(ctx, page, `AD-8 다크 ${path}`)
    }
    await ctx.signOut(page)
    await page.getByRole("button", { name: "관리자로 들어가기" }).waitFor()
    ctx.check(
      (await page.evaluate(() =>
        document.documentElement.getAttribute("data-theme")
      )) === "dark",
      "AD-8 S-1에서 다크가 풀림"
    )
    await ctx.axe(ctx, page, "AD-8 다크 S-1")
  }
}
