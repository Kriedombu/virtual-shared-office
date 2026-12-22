// 판정 표 18 AR-1 · AR-28 · AR-29 · AR-32 · AR-40(목록 몫) · AR-41(A-4) — 화면 A-4 자동화 규칙 목록(엔진 셋 +3폭)
// AR-1 사이드 메뉴 「자동화 규칙」 → A-4 · 관리자 · 운영자 모두 보임
// AR-29 표(이름 · 조건 · 동작 · 대상 · 마지막 실행 · 켜짐) = /api/rules(칸마다 — 기대는 이 모듈이 계약 값에서 따로 만듦) · 긴 이름 · 방 넷 규칙에서 넘침 없음(3폭)
// AR-28 「마지막 실행」은 서버 실행 기록에서만 — 기록이 없으면 「아직 돌지 않았습니다」 · 시험 시계로 09:00(한국 시간)을 지나면 그 실행이 칸에
// AR-32 스위치를 누르면 곧 서버에 · 응답 전에는 그대로(낙관적으로 먼저 그리지 않음) · 끄면 「규칙을 껐습니다」 · 켜면 「규칙을 켰습니다」 + 「서버가 잠든 동안에는 돌지 않습니다」
// AR-40 1 뒤로 · 앞으로 · 4 규칙 이름 링크(새 탭으로 열어도 그 규칙) · 7 키보드만으로 켜고 끔(Space) · 10 브라우저 시간대 America/Los_Angeles에서도 한국 시각 ·
//   12 320 · 640 · 15 엔진 셋
// AR-41 A-4 다크 axe 0(크롬)
export const name =
  "AR-1 · AR-28 · AR-29 · AR-32 · AR-40 · AR-41 A-4 자동화 규칙 목록"
// 시드 「영업 시작 09:00」 규칙을 켠 채 시작한다(리셋이 끄지 않음 — 이 모듈은 그 규칙이 도는 것을 본다)
export const openingRule = true

const SEOUL = 9 * 3_600_000
const KIND = { light: "조명", hvac: "냉난방", outlet: "콘센트" }
const ORDER = ["light", "hvac", "outlet"]
const COLS = ["이름", "조건", "동작", "대상", "마지막 실행", "켜짐"]

const condText = (c) =>
  c.kind === "openingTime"
    ? `영업 시작 매일 ${c.time}`
    : `재실 0명 ${c.minutes}분`
const actText = (r) =>
  `${ORDER.filter((k) => r.kinds.includes(k))
    .map((k) => KIND[k])
    .join(" · ")} ${r.power === "on" ? "켜기" : "끄기"}`
const targetText = (r, rooms) =>
  rooms
    .filter((x) => r.roomIds.includes(x.id))
    .map((x) => x.name)
    .join(" · ")

/** 서울 날짜 · 시각 수 — 앱 함수가 아니라 ISO 글에서 따로 뽑은 기대 [월, 일, 시, 분] */
const seoulNums = (iso) =>
  new Date(Date.parse(iso) + SEOUL)
    .toISOString()
    .match(/^\d{4}-(\d{2})-(\d{2})T(\d{2}):(\d{2})/)
    .slice(1)
    .map(Number)

/** 「마지막 실행」 칸이 서버 기록과 맞는가 — 맞지 않으면 까닭 글 */
function runMismatch(cell, rule) {
  if (rule.lastRun === null)
    return cell === "아직 돌지 않았습니다"
      ? undefined
      : `기록 없음인데 「${cell}」`
  // 칸의 날짜 · 시각을 수로 읽어 서버 기록(서울)과 견줌 — 「12월 22일 오전 9:00」
  const [m, d, h, mi] = seoulNums(rule.lastRun.at)
  const got = cell.match(/(\d+)월 (\d+)일 (오전|오후) (\d+):(\d{2})/)
  const got24 =
    got === null
      ? undefined
      : [
          +got[1],
          +got[2],
          (+got[4] % 12) + (got[3] === "오후" ? 12 : 0),
          +got[5],
        ]
  if (JSON.stringify(got24) !== JSON.stringify([m, d, h, mi]))
    return `「${cell}」의 날짜 · 시각이 서버 기록(서울 ${m}/${d} ${h}:${mi})과 다름`
  const changed = rule.lastRun.rooms.filter((x) => x.commands.length > 0).length
  const want = [
    changed === 0
      ? "바꾼 기기 없음"
      : `방 ${changed}곳 ${rule.power === "on" ? "켬" : "끔"}`,
  ]
  const miss = want.filter((w) => !cell.includes(w))
  return miss.length === 0
    ? undefined
    : `「${cell}」에 ${miss.join(" · ")} 없음`
}

/** 서버 규칙 목록 · 방 차례(관리자 토큰 — 부를 때마다 새로 받음: 시계를 옮기면 토큰이 끝남) */
async function server(ctx) {
  const token = await ctx.tokenOf(ctx.api, "admin")
  const list = await ctx.adminCall(ctx.sim.simUrl, "GET", "/rules", { token })
  ctx.check(list.status === 200, `GET /rules → ${list.status}`)
  const state = await ctx.api.state(token)
  return { rules: list.body.rules, rooms: state.rooms, token }
}

/** 표 줄마다 칸 = 서버(AR-29) — 서버 값은 기다리는 동안 매번 다시 읽는다(마지막 실행은 2초마다 다시 받음) */
async function rulesMatch(ctx, page, where) {
  let last
  await ctx.waitFor(`${where} 규칙 표 = /api/rules`, async () => {
    last = await server(ctx)
    const rows = await ctx.adminRows(page, "rules-table")
    if (rows.length !== last.rules.length)
      throw new Error(`줄 ${rows.length} · 서버 ${last.rules.length}`)
    for (const r of last.rules) {
      const row = rows.find((x) => x.id === r.id)
      if (row?.cells == null)
        throw new Error(`${r.id} 넓은 표 줄이 아님 — ${row?.text}`)
      const heads = Object.keys(row.cells)
      if (COLS.some((c) => !heads.includes(c)))
        throw new Error(`머리 ${heads.join(" · ")}`)
      for (const [col, want] of [
        ["이름", r.name],
        ["조건", condText(r.condition)],
        ["동작", actText(r)],
        ["대상", targetText(r, last.rooms)],
      ])
        if (row.cells[col] !== want)
          throw new Error(
            `${r.id} ${col} 칸 「${row.cells[col]}」 · 기대 「${want}」`
          )
      // 켜짐 칸은 스위치만 — 보이는 글 없음(이름은 aria-label · 열 머리가 보이는 이름 — 장부 C-61)
      if (row.cells["켜짐"] !== "")
        throw new Error(`${r.id} 켜짐 칸에 글 「${row.cells["켜짐"]}」`)
      const run = runMismatch(row.cells["마지막 실행"], r)
      if (run !== undefined) throw new Error(`${r.id} 마지막 실행 ${run}`)
      const on = await switchOf(page, r.id).isChecked()
      if (on !== r.enabled)
        throw new Error(`${r.id} 스위치 ${on} · 서버 ${r.enabled}`)
    }
    return true
  })
  return last
}

/** 규칙 줄의 스위치 뿌리(누르는 곳 — label) */
const switchRoot = (page, id) =>
  page
    .locator(
      `[data-part="rules-table"] [data-part="rule-switch"][data-rule="${id}"]`
    )
    .filter({ visible: true })
    .first()
/** 규칙 줄의 스위치(input — 켜짐 · 잠김 · 초점) */
const switchOf = (page, id) => switchRoot(page, id).getByRole("switch")

/** 서버 시각 ms 뒤의 다음 「HH:MM」(한국 시간) */
function nextSeoul(now, hh, mm) {
  const day = Math.floor((now + SEOUL) / 86_400_000) * 86_400_000 - SEOUL
  let at = day + hh * 3_600_000 + mm * 60_000
  if (at <= now) at += 86_400_000
  return at
}

export async function run(ctx) {
  // 다음 09:00 사이에 매일 04:00 되돌림이 끼면 먼저 지나 둔다(세대가 바뀌어 규칙이 시드로 — 페이지를 열기 전에)
  {
    const now = await ctx.serverNow(ctx.api)
    const nine = nextSeoul(now, 9, 0)
    await ctx.clearDailyReset(ctx.api, Math.ceil((nine - now) / 60_000) + 2)
  }

  // ── AR-1 메뉴 · AR-29 표(관리자) ──
  const { page, context } = await ctx.open()
  await ctx.adminSignIn(page, ctx.base, "admin")
  const nav = page.getByRole("link", { name: "자동화 규칙", exact: true })
  ctx.check(
    (await nav.count()) > 0,
    "AR-1 관리자 사이드 메뉴에 「자동화 규칙」 없음"
  )
  await ctx.goAdmin(page, "/rules")
  ctx.check(
    (await page.getByRole("heading", { level: 1 }).innerText()).includes(
      "자동화 규칙"
    ),
    "AR-1 A-4 제목"
  )
  let s = await rulesMatch(ctx, page, "AR-29 처음")
  ctx.check(
    s.rules.length === 2 &&
      s.rules.every((r) => r.roomIds.length === s.rooms.length),
    `AR-29 시드 규칙 둘 · 방 넷 — ${s.rules.map((r) => r.id).join(" · ")}`
  )
  ctx.check(
    (await ctx.bodyText(page)).includes(
      "여기서 바꾼 규칙은 다른 방문자에게도 적용됩니다"
    ),
    "AR-26 A-4 「다른 방문자에게도 적용됩니다」 없음"
  )
  await ctx.wide(ctx, page, "AR-29 A-4 기본")
  // AR-40 12 — 320 · 640
  await ctx.layout3(page, "AR-40 12 A-4", [320, 640])

  // ── AR-28 돌기 전에는 「아직 돌지 않았습니다」 → 09:00을 지나면 그 실행 ──
  const opening = s.rules.find((r) => r.id === "rule-opening")
  ctx.check(
    opening?.lastRun === null,
    `AR-28 시작 때 영업 시작 규칙 실행 기록이 있음 — ${JSON.stringify(opening?.lastRun)}`
  )
  {
    const now = await ctx.serverNow(ctx.api)
    await ctx.shiftTo(ctx.api, nextSeoul(now, 9, 0) + 30_000)
  }
  await ctx.waitFor("AR-28 영업 시작 실행 기록", async () => {
    const { rules } = await server(ctx)
    return rules.find((r) => r.id === "rule-opening")?.lastRun != null
  })
  s = await rulesMatch(ctx, page, "AR-28 09:00 뒤")
  ctx.note(
    `AR-28 09:00 뒤 마지막 실행 — ${(await ctx.adminRows(page, "rules-table")).find((r) => r.id === "rule-opening")?.cells?.["마지막 실행"]}`
  )

  // ── AR-32 켜고 끔 — 응답 전에는 그대로 · 응답 뒤 그림 · 토스트 ──
  const empty = () => switchOf(page, "rule-empty")
  const before = s.rules.find((r) => r.id === "rule-empty")
  ctx.check(before?.enabled === true, "AR-32 시드 0명 규칙이 켜져 있지 않음")
  const held = await ctx.holdRoute(page, "**/api/rules/rule-empty/enabled")
  await switchRoot(page, "rule-empty").click()
  await ctx.waitFor("AR-32 스위치 기다림", () =>
    switchRoot(page, "rule-empty").evaluate((el) =>
      el.hasAttribute("data-pending-field")
    )
  )
  ctx.check(
    await empty().isChecked(),
    "AR-32 응답 전에 스위치가 꺼짐으로 그려짐(낙관적 그림)"
  )
  await held.release()
  await ctx.waitFor("AR-32 꺼짐", async () => !(await empty().isChecked()))
  await ctx.waitFor("AR-32 끈 토스트", async () =>
    (await ctx.toasts(page)).some((t) => t.text.includes("규칙을 껐습니다"))
  )
  s = await rulesMatch(ctx, page, "AR-32 끈 뒤")
  const off = s.rules.find((r) => r.id === "rule-empty")
  ctx.check(
    off.enabled === false && off.revision === before.revision + 1,
    `AR-32 서버 enabled ${off.enabled} · 버전 ${before.revision} → ${off.revision}`
  )
  // AR-40 7 — 키보드만으로(초점 → Space) 다시 켬
  await empty().focus()
  await page.keyboard.press("Space")
  await ctx.waitFor("AR-32 켠 토스트", async () =>
    (await ctx.toasts(page)).some(
      (t) =>
        t.text.includes("규칙을 켰습니다") &&
        t.text.includes("서버가 잠든 동안에는 돌지 않습니다")
    )
  )
  s = await rulesMatch(ctx, page, "AR-32 · AR-40 7 키보드로 켠 뒤")
  ctx.check(
    s.rules.find((r) => r.id === "rule-empty").enabled === true,
    "AR-40 7 Space로 켜지지 않음"
  )

  // ── AR-40 4 규칙 이름 링크(새 탭) · 1 뒤로 · 앞으로 ──
  const link = page
    .locator('[data-part="rules-table"]')
    .getByRole("link", { name: opening.name, exact: true })
    .filter({ visible: true })
    .first()
  const href = await link.getAttribute("href")
  ctx.check(
    href === "/rules/edit?rule=rule-opening",
    `AR-40 4 이름 링크 주소 ${href}`
  )
  {
    // 브라우저는 링크를 새 탭으로 열 때 세션 저장소를 옮겨 준다 — Playwright 새 페이지는 옮기지 않아 같은 세션 값을 넣고 연다
    const stored = await page.evaluate(
      (key) => sessionStorage.getItem(key),
      ctx.ADMIN_KEYS.session
    )
    const tab = await context.newPage()
    await ctx.openWithSession(tab, ctx.base, stored, href)
    await ctx.waitAdmin(tab)
    ctx.check(
      (await tab.locator('[data-part="rule-name"] input').inputValue()) ===
        opening.name,
      "AR-40 4 새 탭에서 그 규칙이 아님"
    )
    await tab.close()
  }
  await link.click()
  await page.waitForURL(/\/rules\/edit\?rule=rule-opening$/)
  await ctx.waitAdmin(page)
  await page.goBack()
  await page.waitForURL((u) => new URL(u).pathname === "/rules")
  await ctx.waitAdmin(page)
  await rulesMatch(ctx, page, "AR-40 1 뒤로")
  await page.goForward()
  await page.waitForURL(/\/rules\/edit\?rule=rule-opening$/)
  await ctx.waitAdmin(page)
  ctx.check(
    (await page.locator('[data-part="rule-name"] input').inputValue()) ===
      opening.name,
    "AR-40 1 앞으로 뒤 그 규칙이 아님"
  )
  await page.goBack()
  await page.waitForURL((u) => new URL(u).pathname === "/rules")
  await ctx.waitAdmin(page)

  // ── AR-29 긴 이름 · 방 넷 규칙 — 넘침 · 잘림 없음(3폭) ──
  const longName =
    "회의실 넷 모두를 끄는 아주 긴 이름의 자동화 규칙 — 넘침 확인용 이름".slice(
      0,
      40
    )
  const made = await ctx.adminCall(ctx.sim.simUrl, "POST", "/rules", {
    token: s.token,
    key: crypto.randomUUID(),
    body: {
      name: longName,
      condition: { kind: "emptyFor", minutes: 240 },
      roomIds: s.rooms.map((r) => r.id),
      kinds: ["light", "hvac", "outlet"],
    },
  })
  ctx.check(made.status === 201, `AR-29 긴 이름 규칙 만들기 → ${made.status}`)
  await rulesMatch(ctx, page, "AR-29 긴 이름")
  await ctx.wide(ctx, page, "AR-29 긴 이름 · 방 넷")
  const clipped = await page
    .locator('[data-part="rules-table"] [data-row-id] :is(td, th)')
    .evaluateAll((cells) =>
      cells
        .filter((c) => c.checkVisibility())
        .filter((c) => c.scrollWidth > c.clientWidth + 1)
        .map((c) => c.textContent?.trim().slice(0, 20))
    )
  ctx.check(clipped.length === 0, `AR-29 잘린 칸 — ${clipped.join(" · ")}`)

  // ── AR-41 A-4 다크 axe ──
  await ctx.chooseMode(page, "dark")
  await ctx.axe(ctx, page, "AR-41 A-4 다크")
  await ctx.chooseMode(page, "light")

  // ── AR-40 10 브라우저 시간대 America/Los_Angeles — 마지막 실행 · 시각은 한국 시간 ──
  {
    const la = await ctx.open({ timezoneId: "America/Los_Angeles" })
    await ctx.adminSignIn(la.page, ctx.base, "admin", "/rules")
    await rulesMatch(ctx, la.page, "AR-40 10 LA")
    await la.page.goto(`${ctx.base}/rules/edit?rule=rule-opening`)
    await ctx.waitAdmin(la.page)
    const shown = (
      await la.page.locator('[data-part="rule-time"]').innerText()
    ).replace(/\s+/g, "")
    ctx.check(
      shown.includes("09:00"),
      `AR-40 10 LA 시간대에서 시각 칸 「${shown}」(한국 시간 09:00이어야)`
    )
    await la.context.close()
  }

  // ── AR-1 운영자 — 메뉴 · 표 · 켜고 끔이 열림 ──
  {
    const op = await ctx.open()
    await ctx.adminSignIn(op.page, ctx.base, "operator")
    ctx.check(
      (await op.page
        .getByRole("link", { name: "자동화 규칙", exact: true })
        .count()) > 0,
      "AR-1 운영자 사이드 메뉴에 「자동화 규칙」 없음"
    )
    await ctx.goAdmin(op.page, "/rules")
    await rulesMatch(ctx, op.page, "AR-1 운영자")
    ctx.check(
      !(await switchOf(op.page, "rule-empty").isDisabled()),
      "AR-1 · AR-5 운영자에게 스위치가 잠김"
    )
    await op.context.close()
  }
  ctx.note(
    "AR-28 시험 시계로 09:00(한국 시간)을 지나 실행 기록 · AR-32 응답 붙잡음 → 그대로 → 풀면 꺼짐 · AR-29 긴 이름 · 방 넷 3폭"
  )
}
