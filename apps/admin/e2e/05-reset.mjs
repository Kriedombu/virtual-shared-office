// 판정 표 10 AD-15 · AD-16 · AD-17 · AD-24(처음 상태로 500) · AD-25 — 「초기화」(엔진 셋 +3폭 · AD-16 · AD-17 · AD-25는 크롬)
// AD-15 확인 대화상자 → POST /api/admin/reset 한 번 → 「동기화하는 중」을 거쳐 새 세대 타일 · 「데모를 초기화했습니다. 새 초기화 회차 7c1d…」 ·
//   다른 브라우저 문맥 web W-1이 「데모가 초기화되었습니다…」 · web W-2의 끝나지 않은 명령은 「알 수 없음」
// AD-25 web 문맥 둘이 붙은 채 → 「붙어 있던 화면 n개가 다시 맞추고 있습니다」 · n = 누를 때 「활성 연결」 타일(AD-21과 같은 값)
// AD-16 확인 단추 두 번 → 요청 하나 · 세대 한 번 / 응답만 끊김 → 다시 시도 → 앞 세대 토큰은 401 → 새 토큰 · 세대가 바뀐 것을 보고 성공(오류로 끝나지 않음 — 사람이 정할 것 7)
// AD-17 운영자 — 단추는 보이되 잠김 + 「초기화는 관리자만 할 수 있습니다」 · R-16 단추는 보조 동작(outline · 위험 글 — D-123)
// AD-24 POST /api/admin/reset 500 → 「초기화하지 못했습니다」 · 세대 그대로
export const name = "AD-15 - AD-17 · AD-24 · AD-25 처음 상태로"

const LIGHT = "room-a-light-1"

/** 「초기화」 → 확인 대화상자의 실행 단추 */
async function openReset(ctx, page) {
  await ctx.resetButton(page).click()
  // 확인 대화상자는 alertdialog(kriedombu-ui ConfirmDialog — Esc로 닫히지 않음 · 「닫기」로)
  const dialog = page.locator('[data-part="reset-dialog"]')
  await dialog.waitFor()
  return dialog
}

async function generationOf(ctx) {
  return (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin"))).generation
}

export async function run(ctx) {
  const { page } = await ctx.open()
  const posts = []
  page.on("request", (r) => {
    if (r.url().endsWith("/api/admin/reset") && r.method() === "POST")
      posts.push(r.headers()["idempotency-key"])
  })
  await ctx.adminSignIn(page, ctx.base, "admin")

  // ── AD-24 500 → 실패 글 · 세대 그대로 ──
  {
    const gen0 = await generationOf(ctx)
    await page.route("**/api/admin/reset", (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/problem+json",
        body: JSON.stringify({
          type: "/problems/internal",
          title: "서버 오류",
          status: 500,
          code: "INTERNAL",
        }),
      })
    )
    const dialog = await openReset(ctx, page)
    await dialog.getByRole("button", { name: "초기화하기" }).click() // 세대 그대로: 요청을 500으로 막음
    await ctx.waitFor("AD-24 실패 글", async () =>
      (await dialog.innerText()).includes("초기화하지 못했습니다")
    )
    ctx.check(
      (await dialog.innerText()).includes("초기화 회차는 그대로입니다"),
      "AD-24 「초기화 회차는 그대로입니다」 없음"
    )
    ctx.check((await generationOf(ctx)) === gen0, "AD-24 500인데 세대가 바뀜")
    await ctx.wide(ctx, page, "AD-24 처음 상태로 실패")
    await page.unroute("**/api/admin/reset")
    await dialog.getByRole("button", { name: "닫기", exact: true }).click()
    await dialog.waitFor({ state: "detached" })
    posts.length = 0
  }

  // ── 다른 문맥 둘: web W-1(일반 사용자) · web W-2(관리자 — 끝나지 않은 명령 하나) ──
  const { page: w1 } = await ctx.open()
  await ctx.signIn(w1, ctx.bases.web, "user")
  const { page: w2 } = await ctx.open()
  await ctx.signIn(w2, ctx.bases.web, "admin")
  await ctx.openControl(w2, ctx.bases.web, LIGHT)

  // ── AD-15 · AD-25 ──
  const admin = await ctx.tokenOf(ctx.api, "admin")
  const n = (await ctx.adminStatus(ctx.sim.simUrl, admin)).connections
  await ctx.waitFor("AD-25 활성 연결 타일 = 서버 목록", async () =>
    (await ctx.statusTile(page, "활성 연결"))?.includes(`${n}`)
  )
  const gen0 = await generationOf(ctx)
  const hold = await ctx.holdRoute(page, "**/api/state")
  const dialog = await openReset(ctx, page)
  await ctx.wide(ctx, page, "AD-15 확인 대화상자")
  // 끝나지 않은 명령은 「초기화하기」 바로 앞에 만든다 — slow-response(3초) 반영이 초기화보다 먼저 오면 「알 수 없음」이 아니라 반영 확인으로
  // 끝난다. 앞에 두면 사이의 대화상자 폭 셋 검사가 3초를 넘길 수 있었다(검증기록 13 §11-15 — 늦춤을 주입해 빨강 확인)
  await ctx.injectFault(ctx.api, LIGHT, "slow-response")
  const pending = await ctx.powerFor(w2, "on", "accepted")
  await dialog.getByRole("button", { name: "초기화하기" }).click()
  await page
    .locator('[data-part="syncing"]')
    .waitFor({ timeout: 20_000 })
    .catch(() => {
      throw new Error("AD-15 다시 맞추는 중을 거치지 않음")
    })
  ctx.check(
    await ctx.isLocked(ctx.resetButton(page)),
    "AD-15 동기화하는 동안 「초기화」가 열림"
  )
  await hold.release()
  const done = page.locator('[data-part="reset-done"]')
  await done.waitFor({ timeout: 20_000 })
  const gen1 = await generationOf(ctx)
  ctx.check(gen1 !== gen0, "AD-15 세대가 그대로")
  // 페이지가 낸 초기화 — 새 세대의 시드 영업 시작 규칙을 끈다(모듈 앞 리셋과 같은 처음 상태 · D-069)
  await ctx.api.openingRuleOff()
  ctx.check(
    posts.length === 1,
    `AD-15 처음 상태로 요청 ${posts.length}번(기대 1)`
  )
  ctx.check(
    (await done.innerText()).includes(
      `데모를 초기화했습니다. 새 초기화 회차 ${gen1.slice(0, 4)}…`
    ),
    `AD-15 결과 글 — ${await done.innerText()}`
  )
  await ctx.waitAdmin(page)
  ctx.check(
    (await ctx.statusTile(page, "초기화 회차")) ===
      `초기화 회차 ${gen1.slice(0, 4)}…`,
    "AD-15 새 세대 타일 아님"
  )
  // 다른 문맥 — web W-1 안내 · web W-2 끝나지 않은 명령은 알 수 없음
  const w1Notice = w1.locator('[data-part="generation-changed"]')
  await w1Notice.waitFor({ timeout: 20_000 })
  ctx.check(
    (await w1Notice.innerText()).includes("데모가 초기화되었습니다"),
    "AD-15 web W-1 안내 글"
  )
  const unknown = await ctx.waitFor(
    "AD-15 web W-2 끝나지 않은 명령 알 수 없음",
    async () => {
      const l = await ctx.latestCommand(w2)
      return l?.commandId === pending.commandId && l.status === "unknown"
        ? l
        : false
    },
    { timeout: 30_000 }
  )
  if (ctx.engine === "chromium") {
    const warn = page.locator('[data-part="reset-warn"]')
    await warn.waitFor()
    ctx.check(
      (await warn.innerText()).includes(
        `초기화했습니다. 연결되어 있던 화면 ${n}개가 동기화하고 있습니다`
      ),
      `AD-25 n = ${n} 글 — ${await warn.innerText()}`
    )
  }
  await ctx.wide(ctx, page, "AD-15 처음 상태로 뒤")
  ctx.note(
    `AD-15 세대 ${gen0.slice(0, 8)} → ${gen1.slice(0, 8)} · 요청 ${posts.length}번 · /api/state를 붙잡아 다시 맞추는 중을 봄 · web W-2 ${unknown.text} · AD-25 누를 때 활성 연결 ${n}`
  )
  // 다 쓴 web 문맥 둘을 닫는다 — 무거운 실시간 화면은 한 모듈에 셋까지(검증기록 13 §11-11 · AD-17 운영자 문맥이 넷째가 됨)
  await w1.context().close()
  await w2.context().close()

  if (ctx.engine !== "chromium") return

  // ── AD-16 확인 단추 두 번 → 요청 하나 · 세대 한 번 ──
  {
    posts.length = 0
    const before = await generationOf(ctx)
    const d = await openReset(ctx, page)
    await d.getByRole("button", { name: "초기화하기" }).dblclick()
    // 결과 얼럿은 앞 되돌림(AD-15)의 것이 남아 있다 — 서버 세대가 바뀐 뒤 그 세대를 보일 때까지
    const after = await ctx.waitFor("AD-16 세대 바뀜", async () => {
      const g = await generationOf(ctx)
      return g !== before ? g : false
    })
    // 페이지가 낸 초기화 — 새 세대의 시드 영업 시작 규칙을 끈다(모듈 앞 리셋과 같은 처음 상태 · D-069)
    await ctx.api.openingRuleOff()
    await ctx.waitFor("AD-16 결과 글이 새 세대", async () =>
      (await page.locator('[data-part="reset-done"]').innerText()).includes(
        `새 초기화 회차 ${after.slice(0, 4)}…`
      )
    )
    await ctx.waitAdmin(page)
    ctx.check(
      posts.length === 1,
      `AD-16 두 번 눌러 요청 ${posts.length}번(기대 1)`
    )
    ctx.check((await generationOf(ctx)) === after, "AD-16 세대가 두 번 바뀜")
  }

  // ── AD-16 응답만 끊김 → 다시 시도 → 성공으로(오류로 끝나지 않음) ──
  {
    posts.length = 0
    const before = await generationOf(ctx)
    let cut = 0
    await page.route("**/api/admin/reset", async (route) => {
      cut += 1
      if (cut === 1) {
        await route.fetch() // 서버는 처리함
        await route.abort("connectionreset") // 응답만 끊김
      } else await route.fallback()
    })
    const states = []
    page.on("response", (r) => {
      if (/\/api\/state$/.test(new URL(r.url()).pathname))
        states.push(r.status())
    })
    const d = await openReset(ctx, page)
    await d.getByRole("button", { name: "초기화하기" }).click()
    await ctx.waitFor("AD-16 끊긴 응답 → 실패 글 · 다시 시도", async () =>
      (await d.innerText()).includes("초기화하지 못했습니다")
    )
    const changed = await generationOf(ctx)
    ctx.check(changed !== before, "AD-16 서버가 처리하지 않음(주입 실패)")
    // 페이지가 낸 초기화 — 새 세대의 시드 영업 시작 규칙을 끈다(모듈 앞 리셋과 같은 처음 상태 · D-069)
    await ctx.api.openingRuleOff()
    // 실시간 연결이 새 세대 토큰을 받아 둔 뒤에 다시 시도한다(reset.ts 머리의 위험한 차례) — 앞 세대 토큰이 남은 채 누르면
    // 401 길로 성공해 「세대를 먼저 보는 다시 시도」를 빼도 초록이었다(위반 주입 2026-12-19)
    await ctx.waitFor("AD-16 다시 시도 전 세션이 새 세대 토큰", async () =>
      page.evaluate(
        ([key, g]) =>
          JSON.parse(sessionStorage.getItem(key) ?? "{}").generation === g,
        [ctx.ADMIN_KEYS.session, changed]
      )
    )
    await d.getByRole("button", { name: "다시 시도" }).click()
    const ok = page.locator('[data-part="reset-done"]')
    // 결과 얼럿은 앞 되돌림(두 번 누름)의 것이 남아 있다 — 그 세대 글이 바뀔 때까지 기다린 뒤 어느 세대인지 가른다
    await ctx.waitFor("AD-16 다시 시도 → 결과 글", async () => {
      const t = await ok.innerText()
      return (
        t.includes("새 초기화 회차") &&
        !t.includes(`새 초기화 회차 ${before.slice(0, 4)}…`)
      )
    })
    ctx.check(
      (await generationOf(ctx)) === changed,
      "AD-16 다시 시도가 한 번 더 되돌림(세대가 또 바뀜)"
    )
    ctx.check(
      (await ok.innerText()).includes(`새 초기화 회차 ${changed.slice(0, 4)}…`),
      `AD-16 다시 시도 결과 글이 처리된 세대가 아님 — ${await ok.innerText()}`
    )
    await page.unroute("**/api/admin/reset")
    ctx.note(
      `AD-16 응답만 끊음 → 다시 시도: 처음 상태로 요청 ${posts.length}번 · /api/state 응답 ${states.join(" · ")}(앞 세대 토큰 401 → 새 토큰) → 세대 ${changed.slice(0, 8)} 한 번만 바뀜`
    )
  }

  // ── AD-17 운영자 — 단추 잠김 + 까닭 ──
  {
    const { page: op } = await ctx.open()
    await ctx.adminSignIn(op, ctx.base, "operator")
    const b = ctx.resetButton(op)
    ctx.check(await b.isVisible(), "AD-17 운영자에게 단추가 보이지 않음")
    // R-16 되돌릴 수 없는 「초기화」는 보조 동작(outline · 위험 글) — 화면에서 가장 눈에 띄는 채운 단추가 아니다
    const look = [
      await b.getAttribute("data-variant"),
      await b.getAttribute("data-tone"),
    ].join(" ")
    ctx.check(look === "outline danger", `R-16 「초기화」 단추 꼴 ${look}`)
    ctx.check(await ctx.isLocked(b), "AD-17 운영자 단추가 열림")
    ctx.check(
      (await ctx.bodyText(op)).includes("초기화는 관리자만 할 수 있습니다"),
      "AD-17 까닭 글 없음"
    )
  }
}
