// 판정 표 18 AR-34 - AR-36 · AR-39 · AR-40(양식 몫) · AR-41(A-5) — 화면 A-5 자동화 규칙 만들기 · 고치기(엔진 셋 +3폭)
// AR-34 고치기: 이름 링크 → A-5(머리 「수정 순번 n」 = 서버) · 분을 바꿔 저장 → A-4로 · 그 줄 = /api/rules · 수정 순번이 한 번 오름
//       만들기: 「규칙 만들기」 → 이름 · 조건(재실 0명 · 분) · 대상 방 넷 · 기기 종류 → 저장 → A-4에 한 줄 더 · 값 = 서버
// AR-35 0분 · 빈 이름 · 대상 방 없음 → 칸 오류 「재실 0명 시간은 1분 이상이어야 합니다」 · ErrorSummary(항목을 누르면 그 칸으로) ·
//       서버 400 errors[](화면 검사를 지나 서버만 거절하는 값 — 보낸 본문의 방을 바꿔 없는 방으로)도 같은 칸 · 같은 요약에
// AR-36 만들기 「규칙을 저장했습니다」 · 고치기 「저장했습니다」 + 「서버가 재시작되면 이 규칙은 초기 데이터로 되돌아갑니다」
// AR-39 고친 값이 있는 채 다른 메뉴 → 이탈 확인 · 「계속 입력」이면 값 그대로 · 「떠나기」면 옮김 / 고친 값이 없으면 묻지 않음
// AR-40 2 새로고침(고치던 규칙이 주소에) · 9 15분 토큰이 끝난 뒤에도 저장(새 토큰으로 한 번 다시) · 12 320 · 640
// AR-41 A-5 다크 axe 0(크롬)
export const name =
  "AR-34 - AR-36 · AR-39 · AR-40 · AR-41 A-5 자동화 규칙 만들기 · 고치기"

const ROOM_NAMES = ["회의실 A", "회의실 B", "회의실 C", "회의실 D"]

async function rulesOf(ctx) {
  const token = await ctx.tokenOf(ctx.api, "admin")
  const r = await ctx.adminCall(ctx.sim.simUrl, "GET", "/rules", { token })
  ctx.check(r.status === 200, `GET /rules → ${r.status}`)
  return r.body.rules
}

const form = (page) => page.locator('[data-part="rule-form"]')
const nameInput = (page) => page.locator('[data-part="rule-name"] input')
const minutesInput = (page) => page.locator('[data-part="rule-minutes"] input')
const save = (page) =>
  form(page).getByRole("button", { name: "저장", exact: true })
/** 「언제」 조건 고르기 — 보기 글을 누른다(라디오 input은 label이 가림) */
const chooseCondition = (page, label) =>
  form(page).getByText(label, { exact: true }).click()
/** 체크박스 묶음의 보기 하나를 켜거나 끔 — 보기 글을 누른다 */
const toggleOption = (page, part, label) =>
  page
    .locator(`[data-part="${part}"]`)
    .getByText(label, { exact: true })
    .click()

/** 토스트 글에 모두 들었을 때까지 */
async function toastHas(ctx, page, where, ...texts) {
  await ctx.waitFor(where, async () =>
    (await ctx.toasts(page)).some((t) => texts.every((x) => t.text.includes(x)))
  )
}

/** 이탈 확인 대화상자(토스트도 alertdialog라 제목으로 고름) */
const leaveDialog = (page) =>
  page.getByRole("alertdialog", { name: "이 화면을 떠나시겠습니까?" })

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.adminSignIn(page, ctx.base, "admin", "/rules")

  // ── AR-34 고치기 ──
  let rules = await rulesOf(ctx)
  const empty = rules.find((r) => r.id === "rule-empty")
  await page
    .locator('[data-part="rules-table"]')
    .getByRole("link", { name: empty.name, exact: true })
    .filter({ visible: true })
    .first()
    .click()
  await page.waitForURL(/\/rules\/edit\?rule=rule-empty$/)
  await ctx.waitAdmin(page)
  ctx.check(
    (await ctx.bodyText(page)).includes(`버전 ${empty.revision}`),
    `AR-34 머리에 「버전 ${empty.revision}」 없음`
  )
  ctx.check(
    (await minutesInput(page).inputValue()) === String(empty.condition.minutes),
    "AR-34 분 칸 = 서버 값"
  )
  ctx.check(
    (await page.locator('[data-part="rule-action"]').innerText()).includes(
      "끄기 — 재실 0명은 끄는 조건입니다"
    ),
    "AR-34 재실 0명 → 동작 「끄기」(D-068)"
  )
  await ctx.wide(ctx, page, "AR-34 A-5 고치기")
  await ctx.layout3(page, "AR-40 12 A-5", [320, 640])

  // AR-40 2 — 새로고침해도 고치던 규칙
  await page.reload()
  await ctx.waitAdmin(page)
  ctx.check(
    (await nameInput(page).inputValue()) === empty.name,
    "AR-40 2 새로고침 뒤 그 규칙이 아님"
  )

  // AR-40 9 — 15분 토큰이 끝난 뒤 저장(새 토큰으로 한 번 다시)
  await ctx.api.shift(16 * 60_000)
  await ctx.waitAdmin(page, 45_000)
  await minutesInput(page).fill("15")
  await save(page).click()
  await toastHas(
    ctx,
    page,
    "AR-36 고치기 토스트",
    "저장했습니다",
    "서버가 재시작되면 이 규칙은 초기 데이터로 되돌아갑니다"
  )
  await page.waitForURL((u) => new URL(u).pathname === "/rules")
  await ctx.waitAdmin(page)
  rules = await rulesOf(ctx)
  const edited = rules.find((r) => r.id === "rule-empty")
  ctx.check(
    edited.condition.minutes === 15 && edited.revision === empty.revision + 1,
    `AR-34 저장 뒤 서버 ${JSON.stringify(edited.condition)} · 버전 ${empty.revision} → ${edited.revision}`
  )
  await ctx.waitFor("AR-34 A-4 줄 = 저장한 값", async () => {
    const row = (await ctx.adminRows(page, "rules-table")).find(
      (r) => r.id === "rule-empty"
    )
    return row?.cells?.["조건"] === "재실 0명 15분"
  })

  // ── AR-35 칸 오류 · 오류 요약 ──
  await page
    .getByRole("link", { name: "규칙 만들기", exact: true })
    .first()
    .click()
  await page.waitForURL((u) => new URL(u).pathname === "/rules/new")
  await ctx.waitAdmin(page)
  // AR-39 고친 값이 없으면 묻지 않음
  await page.getByRole("link", { name: "단말", exact: true }).first().click()
  await page.waitForURL((u) => new URL(u).pathname === "/terminals")
  ctx.check(
    (await leaveDialog(page).count()) === 0,
    "AR-39 고친 값이 없는데 이탈 확인이 뜸"
  )
  await page.goBack()
  await page.waitForURL((u) => new URL(u).pathname === "/rules/new")
  await ctx.waitAdmin(page)

  await chooseCondition(page, "재실 0명이 이어지면")
  await minutesInput(page).fill("0")
  await toggleOption(page, "rule-kinds", "조명")
  await save(page).click()
  const summary = page.locator('[data-part="rule-errors"]')
  await summary.waitFor()
  const sumText = (await summary.innerText()).replace(/\s+/g, " ")
  for (const want of [
    "재실 0명 시간은 1분 이상이어야 합니다",
    "규칙 이름이 비었습니다",
    "대상 방이 없습니다",
  ])
    ctx.check(sumText.includes(want), `AR-35 오류 요약에 「${want}」 없음`)
  ctx.check(
    !sumText.includes("기기 종류가 없습니다"),
    "AR-35 고른 기기 종류에 오류"
  )
  ctx.check(
    await summary.evaluate((el) => el.contains(document.activeElement)),
    "AR-35 저장 실패 뒤 초점이 오류 요약에 없음"
  )
  ctx.check(
    (await page.locator('[data-part="rule-minutes"]').innerText()).includes(
      "재실 0명 시간은 1분 이상이어야 합니다"
    ),
    "AR-35 분 칸 아래 오류 글 없음"
  )
  await summary.getByRole("link", { name: /규칙 이름/ }).click()
  await ctx.waitFor("AR-35 요약 항목 → 이름 칸 초점", () =>
    nameInput(page).evaluate((el) => el === document.activeElement)
  )
  await ctx.wide(ctx, page, "AR-35 A-5 오류")

  // 서버만 거절하는 값 — 보낸 본문의 방을 없는 방으로 바꿈 → 400 errors[]가 같은 칸 · 같은 요약에(AR-11 · AR-35)
  await nameInput(page).fill("서버 거절 확인")
  await minutesInput(page).fill("30")
  await toggleOption(page, "rule-rooms", "회의실 A")
  let sent = 0
  await page.route("**/api/rules", (route) => {
    if (route.request().method() !== "POST") return route.fallback()
    sent++
    return route.continue({
      postData: JSON.stringify({
        ...JSON.parse(route.request().postData() ?? "{}"),
        roomIds: ["room-none"],
      }),
    })
  })
  await save(page).click()
  await ctx.waitFor("AR-35 서버 400 칸 오류", async () =>
    (await summary.innerText()).includes("없는 방이 있습니다")
  )
  ctx.check(
    (await page.locator('[data-part="rule-rooms"]').innerText()).includes(
      "없는 방이 있습니다"
    ),
    "AR-35 서버 errors[]가 대상 방 칸에 없음"
  )
  ctx.check(sent === 1, `AR-35 서버로 보낸 만들기 ${sent}번`)
  await page.unroute("**/api/rules")
  ctx.check(
    (await rulesOf(ctx)).length === rules.length,
    "AR-35 거절된 규칙이 만들어짐"
  )

  // ── AR-39 이탈 확인 ──
  await page
    .getByRole("link", { name: "서버 상태", exact: true })
    .first()
    .click()
  const leave = leaveDialog(page)
  await leave.waitFor()
  ctx.check(
    (await leave.innerText()).includes("이 화면을 떠나시겠습니까?"),
    "AR-39 이탈 확인 제목"
  )
  await leave.getByRole("button", { name: "계속 입력" }).click()
  await leave.waitFor({ state: "hidden" })
  ctx.check(
    new URL(page.url()).pathname === "/rules/new" &&
      (await nameInput(page).inputValue()) === "서버 거절 확인" &&
      (await minutesInput(page).inputValue()) === "30",
    "AR-39 「계속 입력」 뒤 값이 바뀜"
  )

  // ── AR-34 · AR-36 만들기 ──
  for (const room of ROOM_NAMES.slice(1))
    await toggleOption(page, "rule-rooms", room)
  await toggleOption(page, "rule-kinds", "콘센트")
  await save(page).click()
  await toastHas(
    ctx,
    page,
    "AR-36 만들기 토스트",
    "규칙을 저장했습니다",
    "서버가 재시작되면 만든 규칙은 사라집니다"
  )
  await page.waitForURL((u) => new URL(u).pathname === "/rules")
  await ctx.waitAdmin(page)
  const after = await rulesOf(ctx)
  const made = after.find((r) => r.name === "서버 거절 확인")
  ctx.check(
    after.length === rules.length + 1 &&
      made?.condition.kind === "emptyFor" &&
      made.condition.minutes === 30 &&
      made.power === "off" &&
      made.roomIds.length === 4 &&
      made.kinds.join(",") === "light,outlet",
    `AR-34 만든 규칙 = 양식 값 — ${JSON.stringify(made)}`
  )
  await ctx.waitFor("AR-34 A-4에 만든 규칙", async () =>
    (await ctx.adminRows(page, "rules-table")).some((r) => r.id === made.id)
  )

  // ── AR-39 「떠나기」 ──
  await page.goto(`${ctx.base}/rules/edit?rule=${made.id}`)
  await ctx.waitAdmin(page)
  await nameInput(page).fill("떠나기 확인")
  await page
    .getByRole("link", { name: "서버 상태", exact: true })
    .first()
    .click()
  await leave.waitFor()
  await leave.getByRole("button", { name: "떠나기" }).click()
  await page.waitForURL((u) => new URL(u).pathname === "/status")
  ctx.check(
    (await rulesOf(ctx)).find((r) => r.id === made.id)?.name ===
      "서버 거절 확인",
    "AR-39 떠난 양식 값이 저장됨"
  )

  // ── AR-41 A-5 다크 axe ──
  await page.goto(`${ctx.base}/rules/new`)
  await ctx.waitAdmin(page)
  await ctx.chooseMode(page, "dark")
  await ctx.axe(ctx, page, "AR-41 A-5 다크")
  await ctx.chooseMode(page, "light")
  ctx.note(
    "AR-35 서버 거절은 page.route로 보낸 본문의 방을 없는 방으로 바꿈(화면 검사를 지난 값) · AR-40 9 시험 시계 16분 옮긴 뒤 저장"
  )
}
