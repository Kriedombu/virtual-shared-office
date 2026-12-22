// 판정 표 19 SG-1 · SG-2 · SG-8 · SG-10 · SG-12 · SG-14 · SG-16 · SG-20 · SG-23 · SG-25 · SG-26 — 화면 A-6 승인형 제안 기본 흐름(엔진 셋 +3폭 · 다크 axe는 크롬)
// SG-1 사이드 메뉴 「제안」 → A-6
// SG-2 목록 머리 안내 · 서랍마다 「모의 분석 결과」 · 근거 수치 옆 「가상 운영 데이터」 · 화면 어디에도 「AI」 없음
// SG-20 표(제안 · 근거 기간 · 바꿀 규칙 · 상태) = /api/suggestions · 상태 탭 건수 · 서랍의 전후 비교 = 규칙 목록 응답의 지금 값 ↔ 제안의 후 값 · 넘침 없음(3폭)
// SG-8 승인 전에는 규칙 버전 · 값이 그대로(화면을 보고 Drawer를 열어도)
// SG-10 승인(확인 대화상자) → 「승인했습니다. 규칙에 적용했습니다」 · 서버 규칙 값 · 수정 순번 +1 · 처리됨 줄(결과 · 누가 · 언제) · 화면 A-4에도 같은 값
// SG-16 같은 규칙의 다른 제안은 낡음 — 「규칙이 바뀜」 · 서랍 경고 · 승인 잠김 · 거절은 됨
// SG-12 거절 → 「제안을 거절했습니다. 규칙은 그대로입니다」 · 서버 규칙 그대로
// SG-23 같은 방에 같은 동작의 다른 켜진 규칙 → 「적용했습니다. 회의실 C의 다른 규칙과 시간이 겹칩니다」
// SG-14 확인 단추 두 번 → 승인 요청 하나
// SG-25 1 뒤로 · 앞으로 · 2 새로고침(고른 제안이 주소에) · 7 키보드만으로(Tab → Enter) · 15 엔진 셋
// SG-26 A-6 다크 axe 0(크롬 — 목록 · 서랍)
export const name =
  "SG-1 · SG-2 · SG-8 · SG-10 · SG-12 · SG-14 · SG-16 · SG-20 · SG-23 · SG-25 · SG-26 A-6 승인형 제안"
// 시드 「영업 시작 09:00」 규칙을 수정 순번 1 그대로 둔다(리셋이 끄면 영업 시작 제안이 낡은 제안이 됨)
export const openingRule = true

const COLS_NEW = ["제안", "근거 기간", "바꿀 규칙", "상태"]
const COLS_DONE = ["제안", "결과", "처리한 사람", "처리한 때"]
const STATUS = { proposed: "제안됨", applied: "적용됨", rejected: "거절됨" }

async function serverOf(ctx) {
  const token = await ctx.tokenOf(ctx.api, "admin")
  const s = await ctx.adminCall(ctx.sim.simUrl, "GET", "/suggestions", {
    token,
  })
  const r = await ctx.adminCall(ctx.sim.simUrl, "GET", "/rules", { token })
  ctx.check(
    s.status === 200 && r.status === 200,
    `GET /suggestions → ${s.status} · /rules → ${r.status}`
  )
  return { suggestions: s.body.suggestions, rules: r.body.rules, token }
}

const drawer = (page) => page.locator('[data-part="suggestion-drawer"]')
const approveBtn = (page) =>
  drawer(page).getByRole("button", { name: "승인", exact: true })
const rejectBtn = (page) =>
  drawer(page).getByRole("button", { name: "거절", exact: true })

/** Drawer의 전후 비교 줄 — [이름, 왼쪽, 오른쪽, 같음 · 다름]. 보이는 꼴을 읽는다 — 넓으면 표, 부모 480 아래면 항목 목록
 *  (v0.13.0 ValueCompare narrow list — 장부 K-22 · 숨은 꼴을 읽으면 사람이 보는 값과 다를 수 있음) */
const compareRows = (page) =>
  page.locator('[data-part="suggestion-compare"]').evaluate((el) => {
    const t = (c) => (c?.textContent ?? "").replace(/\s+/g, " ").trim()
    const table = el.querySelector("table")
    if (table?.checkVisibility())
      return [...table.querySelectorAll("tbody tr")].map((tr) =>
        [...tr.querySelectorAll("th, td")].map(t)
      )
    return [...el.querySelectorAll("ul > li")]
      .filter((li) => li.checkVisibility())
      .map((li) => {
        const head = li.firstElementChild
        const name = head?.firstElementChild
        const dd = [...li.querySelectorAll("dd")]
        return [
          t(name),
          t(dd[0]),
          t(dd[1]),
          t(head).slice(t(name).length).trim(),
        ]
      })
  })

/** 표 줄마다 칸 = 서버(SG-20) — 지금 탭의 줄만 */
async function tableMatch(ctx, page, tab, where) {
  let last
  await ctx.waitFor(`${where} 제안 표 = /api/suggestions`, async () => {
    last = await serverOf(ctx)
    const want = last.suggestions.filter((s) =>
      tab === "new" ? s.status === "proposed" : s.status !== "proposed"
    )
    const rows = await ctx.adminRows(page, "suggestions-table")
    if (rows.length !== want.length)
      throw new Error(`줄 ${rows.length} · 서버 ${want.length}`)
    for (const [i, s] of want.entries()) {
      const row = rows[i]
      if (row?.cells == null) throw new Error(`${s.id} 넓은 표 줄이 아님`)
      const heads = Object.keys(row.cells)
      const cols = tab === "new" ? COLS_NEW : COLS_DONE
      if (cols.some((c) => !heads.includes(c)))
        throw new Error(`머리 ${heads.join(" · ")}`)
      if (row.cells["제안"] !== s.title)
        throw new Error(`${s.id} 제목 칸 「${row.cells["제안"]}」`)
      const status = s.stale ? "규칙이 바뀜" : STATUS[s.status]
      if (tab === "new") {
        const rule = last.rules.find((r) => r.id === s.ruleId)
        for (const [col, w] of [
          ["근거 기간", `지난 ${s.periodDays}일(가상)`],
          ["바꿀 규칙", rule?.name],
          ["상태", status],
        ])
          if (row.cells[col] !== w)
            throw new Error(
              `${s.id} ${col} 칸 「${row.cells[col]}」 · 기대 「${w}」`
            )
      } else {
        const lastEv = s.history.at(-1)
        if (row.cells["결과"] !== status)
          throw new Error(`${s.id} 결과 칸 「${row.cells["결과"]}」`)
        if (row.cells["처리한 사람"] !== lastEv.by?.name)
          throw new Error(`${s.id} 처리한 사람 「${row.cells["처리한 사람"]}」`)
        if (!/\d+월 \d+일 (오전|오후) \d+:\d{2}/.test(row.cells["처리한 때"]))
          throw new Error(`${s.id} 처리한 때 「${row.cells["처리한 때"]}」`)
      }
    }
    return true
  })
  return last
}

/** 상태 탭 글 — 「새 제안 3」 · 「처리됨 0」(건수는 글 안) */
const tabTexts = (page) =>
  page
    .locator('[data-part="suggestion-tabs"]')
    .getByRole("link")
    .evaluateAll((as) =>
      as.map((a) => (a.textContent ?? "").replace(/\s+/g, " ").trim())
    )

/** 제목 링크로 서랍 열기 — 주소에 고른 제안 */
async function openDrawer(ctx, page, s) {
  await page
    .locator('[data-part="suggestions-table"]')
    .getByRole("link", { name: s.title, exact: true })
    .filter({ visible: true })
    .first()
    .click()
  await page.waitForURL(
    (u) => new URL(u).searchParams.get("suggestion") === s.id
  )
  await drawer(page).waitFor()
  ctx.check(
    (await drawer(page).getAttribute("data-suggestion")) === s.id,
    `${s.id} 서랍이 다른 제안`
  )
}

/** 서랍 닫기 — 그 앞에 초점이 서랍 안인가(처리 뒤 단추가 사라져도 서랍 밖으로 떨어지지 않음 · firefox · webkit에서 Escape가 닿지 않던 결함) · 닫은 뒤 초점이 목록 · 탭인가 */
async function closeDrawer(ctx, page) {
  await ctx.waitFor("초점이 서랍 안", () =>
    drawer(page).evaluate((el) => el.contains(document.activeElement))
  )
  await page.keyboard.press("Escape")
  await drawer(page).waitFor({ state: "detached" })
  // 닫은 뒤 초점은 그 제안의 줄 · 없으면(처리로 다른 탭에 옮김) 지금 탭 — 사이드 메뉴 첫 링크로 튀지 않음
  await ctx.waitFor("닫은 뒤 초점이 목록 · 탭", () =>
    page.evaluate(() =>
      Boolean(
        document.activeElement?.closest(
          '[data-part="suggestions-table"],[data-part="suggestion-tabs"]'
        )
      )
    )
  )
}

/** 확인 대화상자의 실행 단추 누르기 */
async function confirm(page, part, action) {
  const dialog = page.locator(`[data-part="${part}"]`)
  await dialog.waitFor()
  await dialog.getByRole("button", { name: action, exact: true }).click()
  await dialog.waitFor({ state: "detached", timeout: 15_000 })
}

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.adminSignIn(page, ctx.base, "admin")
  ctx.check(
    (await page.getByRole("link", { name: "제안", exact: true }).count()) > 0,
    "SG-1 관리자 사이드 메뉴에 「제안」 없음"
  )
  await ctx.goAdmin(page, "/suggestions")
  ctx.check(
    (await page.getByRole("heading", { level: 1 }).innerText()).includes(
      "제안"
    ),
    "SG-1 A-6 제목"
  )

  // ── SG-8 · SG-20 처음 — 제안 셋 · 규칙 버전 1 ──
  let s = await tableMatch(ctx, page, "new", "SG-20 처음")
  // 핵심 줄 SG-8을 먼저 — 시드에서 바로 적용하면 제안이 낡음(SG-20)으로도 보여 뒤에 두면 SG-8 위반이 가려진다
  const revisions = () =>
    s.rules.map((r) => `${r.id}:${r.revision}`).join(" · ")
  ctx.check(
    s.rules.every((r) => r.revision === 1),
    `SG-8 승인 전에 규칙 버전이 1이 아님 — ${revisions()}`
  )
  ctx.check(
    s.suggestions.length === 3 &&
      s.suggestions.every((x) => x.status === "proposed" && !x.stale),
    `SG-20 시드 제안 셋이 아님 — ${s.suggestions.map((x) => `${x.id}:${x.status}`).join(" · ")}`
  )
  ctx.check(
    JSON.stringify(await tabTexts(page)) ===
      JSON.stringify(["새 제안 3", "처리됨 0"]),
    `SG-20 상태 탭 글 ${JSON.stringify(await tabTexts(page))}`
  )
  // SG-2 모의 표시 · 「AI」 없음
  {
    const text = await ctx.bodyText(page)
    ctx.check(
      text.includes("모의 분석 결과입니다") &&
        text.includes("가상 운영 데이터입니다") &&
        text.includes("여기서 승인한 제안은 다른 방문자에게도 적용됩니다"),
      "SG-2 · SG-19 목록 머리 안내 없음"
    )
    ctx.check(!/\bAI\b/.test(text), "SG-2 화면에 「AI」가 있음")
  }
  await ctx.wide(ctx, page, "SG-20 A-6 기본")
  await ctx.layout3(page, "SG-20 A-6 목록")

  // ── SG-20 서랍 — 모의 · 근거 수치 · 전후 비교 = 지금 규칙 값 ↔ 후 값 ──
  const minutes = s.suggestions.find((x) => x.id === "sg-empty-minutes")
  const outlet = s.suggestions.find((x) => x.id === "sg-empty-outlet")
  const opening = s.suggestions.find((x) => x.id === "sg-opening-time")
  const emptyRule = s.rules.find((r) => r.id === "rule-empty")
  await openDrawer(ctx, page, minutes)
  {
    const text = await drawer(page).innerText()
    ctx.check(
      text.includes("모의 분석 결과") && text.includes(minutes.title),
      "SG-2 서랍에 「모의 분석 결과」 · 제목 없음"
    )
    ctx.check(
      text.includes("근거 수치 · 가상 운영 데이터") &&
        minutes.evidence.every(
          (e) => text.includes(e.label) && text.includes(`${e.value}${e.unit}`)
        ),
      "SG-2 · SG-20 근거 수치 · 「가상 운영 데이터」 없음"
    )
    ctx.check(!/\bAI\b/.test(text), "SG-2 서랍에 「AI」가 있음")
    // 1280 Drawer 안 전후 비교가 옆으로 밀리지 않음 — 넷째 칸(같음 · 다름)까지 보임(장부 K-22 · K-23 wide)
    const over = await ctx.sideScroll(page, '[data-part="suggestion-compare"]')
    ctx.check(over === "", `SG-20 1280 전후 비교 가로 넘침 ${over}`)
    // 넓은 Drawer(wide 640)라 1280에서는 전후 비교가 표 꼴 — panel(384)이면 부모 480 아래라 항목 목록으로 접힘(장부 K-23 길 A)
    ctx.check(
      await page
        .locator('[data-part="suggestion-compare"] table')
        .evaluate((t) => t.checkVisibility()),
      "SG-20 1280 전후 비교가 표 꼴이 아님(Drawer가 넓은 크기가 아님)"
    )
    const rows = await compareRows(page)
    ctx.check(
      JSON.stringify(rows) ===
        JSON.stringify([
          ["규칙", emptyRule.name, emptyRule.name, "같음"],
          [
            "재실 0명 시간",
            `${emptyRule.condition.minutes}분`,
            `${minutes.change.after}분`,
            "다름",
          ],
        ]),
      `SG-20 전후 비교 ${JSON.stringify(rows)}`
    )
  }
  await ctx.wide(ctx, page, "SG-20 A-6 서랍")
  await ctx.layout3(page, "SG-20 A-6 서랍")
  // SG-25 2 새로고침 — 고른 제안이 주소에 남아 서랍이 다시 열림
  await page.reload()
  await ctx.waitAdmin(page)
  await drawer(page).waitFor()
  ctx.check(
    (await drawer(page).getAttribute("data-suggestion")) === minutes.id,
    "SG-25 2 새로고침 뒤 서랍이 그 제안이 아님"
  )
  // SG-26 다크 axe(목록 · 서랍)
  // 서랍은 모달이라 열린 동안 모드 메뉴를 누를 수 없다 — 닫고 다크로 바꾼 뒤 목록 · 서랍을 차례로
  if (ctx.engine === "chromium") {
    await closeDrawer(ctx, page)
    await ctx.chooseMode(page, "dark")
    await ctx.axe(ctx, page, "SG-26 A-6 목록 다크")
    await openDrawer(ctx, page, minutes)
    await ctx.axe(ctx, page, "SG-26 A-6 서랍 다크")
    await closeDrawer(ctx, page)
    await ctx.chooseMode(page, "light")
    await openDrawer(ctx, page, minutes)
  }
  s = await serverOf(ctx)
  ctx.check(
    s.rules.every((r) => r.revision === 1),
    `SG-8 서랍을 열어 본 뒤에도 규칙이 바뀌면 안 됨 — ${revisions()}`
  )

  // ── SG-10 · SG-14 승인 — 확인 단추 두 번 눌러도 요청 하나 ──
  const posts = []
  page.on("request", (r) => {
    if (r.method() === "POST" && /\/api\/suggestions\//.test(r.url()))
      posts.push(new URL(r.url()).pathname)
  })
  await approveBtn(page).click()
  {
    const dialog = page.locator('[data-part="approve-dialog"]')
    await dialog.waitFor()
    ctx.check(
      (await dialog.innerText()).includes(
        "여기서 승인한 제안은 다른 방문자에게도 적용됩니다"
      ),
      "SG-19 확인 대화상자에 함께 씀 안내 없음"
    )
    await dialog
      .getByRole("button", { name: "승인하고 적용", exact: true })
      .dblclick()
    await dialog.waitFor({ state: "detached", timeout: 15_000 })
  }
  const applied = page.locator('[data-part="suggestion-applied"]')
  await applied.waitFor({ timeout: 15_000 })
  ctx.check(
    (await applied.innerText()).includes("승인했습니다. 규칙에 적용했습니다"),
    "SG-23 성공 글 없음"
  )
  ctx.check(
    posts.length === 1,
    `SG-14 승인 요청 ${posts.length}번 — ${posts.join(" · ")}`
  )
  s = await serverOf(ctx)
  {
    const rule = s.rules.find((r) => r.id === "rule-empty")
    const got = s.suggestions.find((x) => x.id === minutes.id)
    ctx.check(
      rule.revision === 2 && rule.condition.minutes === minutes.change.after,
      `SG-10 서버 규칙 버전 ${rule.revision} · ${rule.condition.minutes}분`
    )
    ctx.check(
      got.status === "applied" &&
        got.history.map((e) => e.kind).join(",") ===
          "proposed,approved,applied",
      `SG-10 제안 상태 · 이력 ${got.status} · ${got.history.map((e) => e.kind).join(",")}`
    )
    const rows = await compareRows(page)
    ctx.check(
      rows[1]?.join("|") ===
        `재실 0명 시간|${minutes.change.before}분|${minutes.change.after}분|다름`,
      `SG-10 적용 뒤 서랍 전후 비교 ${JSON.stringify(rows)}`
    )
    const done = await page.locator('[data-part="suggestion-done"]').innerText()
    ctx.check(
      done.includes("적용됨") &&
        done.includes(got.history.at(-1).by.name) &&
        done.includes("적용한 규칙은 아직 돌지 않았습니다"),
      `SG-10 · SG-17 서랍 처리 줄 「${done.replace(/\s+/g, " ")}」`
    )
    ctx.check(
      (await approveBtn(page).count()) === 0,
      "SG-5 끝난 제안에 승인 단추가 남음"
    )
  }
  await ctx.wide(ctx, page, "SG-10 승인 뒤 서랍")
  await closeDrawer(ctx, page)

  // ── SG-16 같은 규칙의 다른 제안은 낡음 → SG-12 거절 ──
  s = await tableMatch(ctx, page, "new", "SG-16 승인 뒤")
  ctx.check(
    s.suggestions.find((x) => x.id === outlet.id)?.stale === true,
    "SG-16 서버가 콘센트 제안을 낡은 제안으로 보지 않음"
  )
  await openDrawer(ctx, page, outlet)
  ctx.check(
    (await page.locator('[data-part="suggestion-stale"]').innerText()).includes(
      "규칙이 이 제안 뒤에 바뀌었습니다"
    ),
    "SG-16 낡은 제안 경고 없음"
  )
  ctx.check(
    await ctx.isLocked(approveBtn(page)),
    "SG-16 낡은 제안인데 승인이 열림"
  )
  ctx.check(
    !(await ctx.isLocked(rejectBtn(page))),
    "SG-16 낡은 제안인데 거절이 잠김"
  )
  // SG-25 7 키보드만으로 — 거절 단추에 초점 → Enter → 대화상자 실행 단추 Enter
  await rejectBtn(page).focus()
  await page.keyboard.press("Enter")
  {
    const dialog = page.locator('[data-part="reject-dialog"]')
    await dialog.waitFor()
    await dialog.getByRole("button", { name: "거절하기", exact: true }).focus()
    await page.keyboard.press("Enter")
    await dialog.waitFor({ state: "detached", timeout: 15_000 })
  }
  await page.locator('[data-part="suggestion-rejected"]').waitFor()
  {
    const after = await serverOf(ctx)
    const rule = after.rules.find((r) => r.id === "rule-empty")
    ctx.check(
      rule.revision === 2 && !rule.kinds.includes("outlet"),
      `SG-12 거절했는데 규칙이 바뀜 — 수정 순번 ${rule.revision} · ${rule.kinds.join(",")}`
    )
    ctx.check(
      after.suggestions.find((x) => x.id === outlet.id)?.status === "rejected",
      "SG-12 서버 제안이 거절됨이 아님"
    )
  }
  await closeDrawer(ctx, page)

  // ── SG-23 겹침 경고 — 회의실 C에 다른 켜기 규칙 → 영업 시작 제안 승인 ──
  {
    const made = await ctx.adminCall(ctx.sim.simUrl, "POST", "/rules", {
      token: s.token,
      key: crypto.randomUUID(),
      body: {
        name: "회의실 C 이른 조명",
        condition: { kind: "openingTime", time: "07:30" },
        roomIds: ["room-c"],
        kinds: ["light"],
      },
    })
    ctx.check(made.status === 201, `SG-23 준비 — 규칙 만들기 → ${made.status}`)
    await tableMatch(ctx, page, "new", "SG-23 준비 뒤")
    await openDrawer(ctx, page, opening)
    await approveBtn(page).click()
    await confirm(page, "approve-dialog", "승인하고 적용")
    const warn = page.locator('[data-part="suggestion-applied-overlap"]')
    await warn.waitFor({ timeout: 15_000 })
    ctx.check(
      (await warn.innerText()).includes(
        "적용했습니다. 회의실 C의 다른 규칙과 시간이 겹칩니다"
      ),
      `SG-23 겹침 글 「${(await warn.innerText()).replace(/\s+/g, " ")}」`
    )
    await ctx.wide(ctx, page, "SG-23 성공 + 경고")
    await closeDrawer(ctx, page)
  }

  // ── SG-20 · 8A 처리됨 탭 — 결과 · 누가 · 언제 ──
  await page
    .locator('[data-part="suggestion-tabs"]')
    .getByRole("link", { name: /^처리됨/ })
    .click()
  await page.waitForURL((u) => new URL(u).searchParams.get("tab") === "done")
  s = await tableMatch(ctx, page, "done", "SG-20 처리됨 탭")
  ctx.check(
    JSON.stringify(await tabTexts(page)) ===
      JSON.stringify(["새 제안 0", "처리됨 3"]),
    `SG-20 처리 뒤 상태 탭 ${JSON.stringify(await tabTexts(page))}`
  )
  await ctx.wide(ctx, page, "SG-20 처리됨 탭")
  await ctx.layout3(page, "SG-20 처리됨 탭")
  // SG-25 1 뒤로 · 앞으로 — 탭 · 고른 제안은 주소를 바꿔 씀(기록을 쌓지 않음) → 뒤로는 A-6 앞 화면 · 앞으로는 같은 주소
  {
    const here = page.url()
    await page.goBack()
    await page.waitForURL((u) => new URL(u).pathname !== "/suggestions")
    await ctx.waitAdmin(page)
    await page.goForward()
    await page.waitForURL(here)
    await ctx.waitAdmin(page)
    await tableMatch(ctx, page, "done", "SG-25 1 앞으로")
  }

  // ── SG-10 화면 A-4에도 같은 값 ──
  await ctx.goAdmin(page, "/rules")
  await ctx.waitFor("SG-10 A-4 규칙 값", async () => {
    const rows = await ctx.adminRows(page, "rules-table")
    const empty = rows.find((r) => r.id === "rule-empty")
    const open = rows.find((r) => r.id === "rule-opening")
    return (
      empty?.cells?.["조건"] === `재실 0명 ${minutes.change.after}분` &&
      open?.cells?.["조건"] === `영업 시작 매일 ${opening.change.after}`
    )
  })
  ctx.note(
    "SG-14 확인 단추 dblclick → 승인 요청 하나 · SG-23 겹침은 회의실 C에 켜기 규칙을 만들어 · SG-25 탭 · 고른 제안은 주소를 바꿔 씀(replace)"
  )
}
