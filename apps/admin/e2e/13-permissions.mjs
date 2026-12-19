// 판정 표 10 AD-54 · AD-55(E2E 몫) — 세 층 중 화면 층과 packages/api 클라이언트(크롬)
// AD-54 주체 넷(관리자 · 운영자 · 일반 사용자 · 키오스크 단말)으로 admin을 엶 → 일반 사용자 · 키오스크는 S-1 거절(AD-3) ·
//   운영자는 「처음 상태로」 잠김 · A-2 · A-3은 페이지가 막힘(사람이 정할 것 4번 — 권한 저장 · 코드 내주기 · 폐기 · 다시 내주기 단추 자체가 없음) ·
//   관리자는 모두 열림. 표 꼴로 시험 기록에 남긴다
// AD-55 화면을 거치지 않고 packages/api 클라이언트(createApiClient — 앱이 쓰는 것 그대로)로 운영자 토큰 adminReset · adminUpdateAccount → 403 ·
//   상태 그대로(/api/state 세대 · 계정 목록). 일곱 연산 × 일곱 주체 행렬 전체는 simulator 통합+ 몫(판정 표 열 「통합+」)
// AD-57 두 층은 서로 기대지 않는다 — 한 층이 빨강이어도 다른 층을 끝까지 돌려 층마다 초록 · 빨강을 실패 글과 시험 기록에 남긴다
//   (앞 층의 첫 실패에서 멈추면 「화면 잠금을 풀어도 REST 층은 초록」을 한 번에 볼 수 없었다 — 위반 주입 2026-12-19)
import { createApiClient, isApiError } from "../../../packages/api/src/index.ts"

export const name = "AD-54 · AD-55 화면 · 클라이언트 권한"
export const only = "chromium"

const COLUMNS = [
  "처음 상태로",
  "권한 저장",
  "코드 내주기",
  "폐기",
  "다시 내주기",
]

/** 단추 하나 → 열림 · 잠김 · 없음 */
async function stateOf(ctx, locator) {
  if ((await locator.count()) === 0) return "없음"
  return (await ctx.isLocked(locator.first())) ? "잠김" : "열림"
}

/** 관리자 · 운영자 한 주체의 다섯 칸 */
async function rowOf(ctx, page, role) {
  const row = {}
  await ctx.goAdmin(page, "/status")
  row["처음 상태로"] = await stateOf(ctx, ctx.resetButton(page))
  await ctx.goAdmin(page, "/users", "?user=demo-user")
  const blockedUsers =
    (await page.locator('[data-part="admin-only"]').count()) > 0
  row["권한 저장"] = blockedUsers
    ? "페이지 막힘"
    : await stateOf(
        ctx,
        page
          .locator('[data-part="role-section"]')
          .getByRole("button", { name: "역할 · 맡은 구역 수정" })
      )
  await ctx.goAdmin(page, "/terminals", "?terminal=kiosk-room-a")
  const blockedTerminals =
    (await page.locator('[data-part="admin-only"]').count()) > 0
  for (const [col, part] of [
    ["코드 내주기", "issue-open"],
    ["폐기", "revoke-open"],
    ["다시 내주기", "reissue-open"],
  ])
    row[col] = blockedTerminals
      ? "페이지 막힘"
      : await stateOf(ctx, page.locator(`[data-part="${part}"]`))
  await ctx.wide(ctx, page, `AD-54 ${role}`)
  return row
}

/** 거절되는 주체 — 저장 세션 값을 admin 출처에 넣고 엶 */
async function rejectedRow(ctx, value, who) {
  const { page } = await ctx.open()
  await ctx.openWithSession(page, ctx.base, value)
  const alert = page.locator('[data-part="login-rejected"]')
  await alert.waitFor()
  ctx.check(
    (await alert.innerText()).includes(
      "관리자 웹은 관리자와 운영자만 쓸 수 있습니다"
    ),
    `AD-54 ${who} 거절 글`
  )
  ctx.check(
    (await page
      .locator(
        '[data-part="reset-open"], [data-part="role-section"], [data-part="issue-open"], [data-part="revoke-open"], [data-part="reissue-open"]'
      )
      .count()) === 0,
    `AD-54 ${who} 바꾸는 단추가 보임`
  )
  return Object.fromEntries(COLUMNS.map((c) => [c, "S-1 거절"]))
}

/** 층 하나를 끝까지 — 실패는 던지지 않고 돌려준다(AD-57) */
async function layer(ctx, label, body) {
  try {
    await body()
    ctx.note(`AD-57 ${label} 층 초록`)
    return undefined
  } catch (e) {
    ctx.note(`AD-57 ${label} 층 빨강`)
    return e instanceof Error ? e.message.split("\n")[0] : String(e)
  }
}

export async function run(ctx) {
  const failed = []
  for (const [label, body] of [
    ["화면(AD-54)", () => screenLayer(ctx)],
    ["REST(AD-55)", () => restLayer(ctx)],
  ]) {
    const f = await layer(ctx, label, body)
    if (f !== undefined) failed.push(`${label}: ${f}`)
  }
  if (failed.length) throw new Error(failed.join(" · "))
}

async function screenLayer(ctx) {
  const table = {}

  // ── AD-54 관리자 · 운영자 ──
  for (const role of ["admin", "operator"]) {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, role)
    table[ctx.ADMIN_ROLE[role]] = await rowOf(ctx, page, role)
  }
  // ── AD-54 일반 사용자(web 저장 세션) · 키오스크(체험 단말 응답) ──
  {
    const { page: web } = await ctx.open()
    await ctx.signIn(web, ctx.bases.web, "user")
    const stored = await web.evaluate(() =>
      sessionStorage.getItem("vso-web-session")
    )
    ctx.check(stored !== null, "AD-54 web 저장 세션이 없다")
    table["일반 사용자"] = await rejectedRow(ctx, stored, "일반 사용자")
    const trial = await ctx.api.kioskTrial()
    table["키오스크 단말"] = await rejectedRow(
      ctx,
      JSON.stringify(trial),
      "키오스크 단말"
    )
  }
  const expect = {
    관리자: ["열림", "열림", "열림", "열림", "열림"],
    운영자: [
      "잠김",
      "페이지 막힘",
      "페이지 막힘",
      "페이지 막힘",
      "페이지 막힘",
    ],
    "일반 사용자": COLUMNS.map(() => "S-1 거절"),
    "키오스크 단말": COLUMNS.map(() => "S-1 거절"),
  }
  for (const [who, want] of Object.entries(expect))
    ctx.check(
      JSON.stringify(COLUMNS.map((c) => table[who][c])) ===
        JSON.stringify(want),
      `AD-54 ${who} ${JSON.stringify(table[who])}`
    )
  ctx.note(
    [
      `AD-54 주체 × 단추 — | 주체 | ${COLUMNS.join(" | ")} |`,
      ...Object.entries(table).map(
        ([who, r]) => `| ${who} | ${COLUMNS.map((c) => r[c]).join(" | ")} |`
      ),
    ].join(" ")
  )
}

async function restLayer(ctx) {
  // ── AD-55 packages/api 클라이언트 · 운영자 토큰 ──
  const admin = await ctx.tokenOf(ctx.api, "admin")
  const operator = await ctx.tokenOf(ctx.api, "operator")
  const client = createApiClient({
    baseUrl: ctx.sim.simUrl,
    token: () => operator,
  })
  const accounts = async () =>
    JSON.stringify(
      (
        await ctx.adminCall(ctx.sim.simUrl, "GET", "/admin/accounts", {
          token: admin,
        })
      ).body.accounts
    )
  const gen0 = (await ctx.api.state(admin)).generation
  const list0 = await accounts()
  const seen = []
  for (const [op, call] of [
    ["adminReset", () => client.adminReset(`ad55-reset-${Date.now()}`)],
    [
      "adminUpdateAccount",
      () =>
        client.adminUpdateAccount(
          "demo-operator",
          // 시드 운영자(z-east)를 실제로 바꾸는 값 — 서버가 막지 않으면 계정 목록이 바뀌어 빨강(칸 이름이 틀리면 400으로 「막힘」처럼 보였다)
          { role: "operator", zoneIds: ["z-west"] },
          `ad55-patch-${Date.now()}`
        ),
    ],
  ]) {
    let failure
    try {
      await call()
    } catch (e) {
      failure = isApiError(e) ? e.failure : { kind: String(e) }
    }
    ctx.check(
      failure?.kind === "forbidden",
      `AD-55 운영자 ${op} — ${JSON.stringify(failure)}`
    )
    seen.push(
      `${op} ${failure?.kind} ${failure?.status ?? ""} ${failure?.problem?.code ?? ""}`.trim()
    )
  }
  ctx.check(
    (await ctx.api.state(admin)).generation === gen0,
    "AD-55 거절인데 세대가 바뀜"
  )
  ctx.check((await accounts()) === list0, "AD-55 거절인데 계정 목록이 바뀜")
  ctx.note(
    `AD-55 packages/api createApiClient · 운영자 토큰 — ${seen.join(" · ")} · 세대 ${gen0} 그대로 · 계정 목록 그대로`
  )
}
