// 판정 표 18 AR-9 · AR-10 · AR-25 · AR-26 · AR-37 — 화면 A-4 · A-5 함께 쓰는 상태 · 충돌 · 같은 키 다시 저장 · 다시 맞추는 중(크롬)
// AR-26 관리자 문맥이 끈 규칙이 운영자 문맥의 A-4에 보임(주기 받기) · 두 문맥 모두 「여기서 바꾼 규칙은 다른 방문자에게도 적용됩니다」
// AR-10 고치는 사이 다른 관리자가 먼저 고침(API) → 저장 409 · 서버 규칙 그대로 · 양식이 서버 값으로 다시(수정 순번 · 이름) · 「다른 사람이 먼저 고쳤습니다」
// AR-9 저장 응답을 끊음(서버는 받음) → 「규칙을 저장하지 못했습니다」 → 값을 바꾸지 않고 다시 저장 → 같은 Idempotency-Key · 서버 수정 순번은 한 번만 오름
// AR-37 고치는 중 다른 쪽이 처음 상태로(세대 바뀜) → 「서버가 재시작되어 저장 전 규칙이 초기 데이터로 되돌아갔습니다」 · 고치던 값 그대로 ·
//       저장은 (실시간 연결이 새 토큰을 먼저 받지 못했으면 401 → 새 토큰 →) 시드 규칙이면 수정 순번이 달라 409(AR-10) / 만든 규칙이면 404 「그 규칙이 없습니다」 · 값 그대로
// AR-25 A-4를 연 채 처음 상태로 → 셸 「데모가 초기화되었습니다」 · 만든 규칙이 사라지고 바꾼 0명 규칙이 시드(켜짐)로 · 서버 실행 기록 없음
export const name =
  "AR-9 · AR-10 · AR-25 · AR-26 · AR-37 자동화 규칙 충돌 · 다시 저장 · 다시 맞춤 · 처음 상태로"
export const only = "chromium"

async function rulesOf(ctx) {
  const token = await ctx.tokenOf(ctx.api, "admin")
  const r = await ctx.adminCall(ctx.sim.simUrl, "GET", "/rules", { token })
  ctx.check(r.status === 200, `GET /rules → ${r.status}`)
  return { rules: r.body.rules, token }
}
const ruleOf = async (ctx, id) =>
  (await rulesOf(ctx)).rules.find((r) => r.id === id)

const form = (page) => page.locator('[data-part="rule-form"]')
const nameInput = (page) => page.locator('[data-part="rule-name"] input')
const minutesInput = (page) => page.locator('[data-part="rule-minutes"] input')
const save = (page) =>
  form(page).getByRole("button", { name: "저장", exact: true })
/** 규칙 줄의 스위치 뿌리(누르는 곳 — label) · 스위치(켜짐) */
const switchRoot = (page, id) =>
  page
    .locator(
      `[data-part="rules-table"] [data-part="rule-switch"][data-rule="${id}"]`
    )
    .filter({ visible: true })
    .first()
const switchOf = (page, id) => switchRoot(page, id).getByRole("switch")

async function toastHas(ctx, page, where, ...texts) {
  await ctx.waitFor(where, async () =>
    (await ctx.toasts(page)).some((t) => texts.every((x) => t.text.includes(x)))
  )
}

/** 규칙 PUT 요청 기록(상태 · Idempotency-Key) */
function watchPuts(page, id) {
  const puts = []
  page.on("response", async (res) => {
    const req = res.request()
    if (req.method() !== "PUT" || !req.url().endsWith(`/api/rules/${id}`))
      return
    puts.push({
      status: res.status(),
      key: (await req.allHeaders())["idempotency-key"],
    })
  })
  return puts
}

async function openEdit(ctx, page, id) {
  await page.goto(`${ctx.base}/rules/edit?rule=${id}`)
  await ctx.waitAdmin(page)
}

export async function run(ctx) {
  // ── AR-26 두 방문자 ──
  {
    const { page: admin } = await ctx.open()
    const { page: operator } = await ctx.open()
    await ctx.adminSignIn(admin, ctx.base, "admin", "/rules")
    await ctx.adminSignIn(operator, ctx.base, "operator", "/rules")
    for (const [p, who] of [
      [admin, "관리자"],
      [operator, "운영자"],
    ])
      ctx.check(
        (await ctx.bodyText(p)).includes(
          "여기서 바꾼 규칙은 다른 방문자에게도 적용됩니다"
        ),
        `AR-26 ${who} 화면에 함께 쓰는 안내 없음`
      )
    ctx.check(
      await switchOf(operator, "rule-empty").isChecked(),
      "AR-26 준비 — 운영자 화면의 0명 규칙이 꺼져 있음"
    )
    await switchRoot(admin, "rule-empty").click()
    await toastHas(ctx, admin, "AR-26 관리자 끔 토스트", "규칙을 껐습니다")
    await ctx.waitFor(
      "AR-26 운영자 화면에 꺼짐이 보임",
      async () => !(await switchOf(operator, "rule-empty").isChecked()),
      { timeout: 15_000 }
    )
    ctx.check(
      (await ruleOf(ctx, "rule-empty")).enabled === false,
      "AR-26 서버 규칙이 꺼지지 않음"
    )
    await admin.context().close()
    await operator.context().close()
  }

  const { page } = await ctx.open()
  await ctx.adminSignIn(page, ctx.base, "admin")

  // ── AR-10 다른 관리자가 먼저 고침 ──
  {
    const before = await ruleOf(ctx, "rule-opening")
    await openEdit(ctx, page, "rule-opening")
    ctx.check(
      (await ctx.bodyText(page)).includes(`버전 ${before.revision}`),
      `AR-10 준비 — 머리에 「버전 ${before.revision}」 없음`
    )
    await nameInput(page).fill("화면에서 고친 이름")
    const otherName = "다른 관리자가 고친 이름"
    const { token } = await rulesOf(ctx)
    const other = await ctx.adminCall(
      ctx.sim.simUrl,
      "PUT",
      "/rules/rule-opening",
      {
        token,
        key: crypto.randomUUID(),
        body: {
          revision: before.revision,
          name: otherName,
          condition: before.condition,
          roomIds: before.roomIds,
          kinds: before.kinds,
        },
      }
    )
    ctx.check(
      other.status === 200,
      `AR-10 준비 — 다른 관리자 PUT → ${other.status}`
    )
    const puts = watchPuts(page, "rule-opening")
    await save(page).click()
    const conflict = page.locator('[data-part="rule-conflict"]')
    await conflict.waitFor({ timeout: 15_000 })
    ctx.check(
      (await conflict.innerText()).includes("다른 사람이 먼저 고쳤습니다"),
      "AR-10 충돌 글 없음"
    )
    ctx.check(
      puts.length === 1 && puts[0].status === 409,
      `AR-10 저장 응답 ${JSON.stringify(puts.map((x) => x.status))}(기대 409 하나)`
    )
    const server = await ruleOf(ctx, "rule-opening")
    ctx.check(
      server.name === otherName && server.revision === before.revision + 1,
      `AR-10 서버 규칙이 바뀜 — ${server.name} · 버전 ${server.revision}`
    )
    await ctx.waitFor(
      "AR-10 양식이 서버 값으로 다시",
      async () =>
        (await nameInput(page).inputValue()) === otherName &&
        (await ctx.bodyText(page)).includes(`버전 ${server.revision}`)
    )
    ctx.check(
      new URL(page.url()).pathname === "/rules/edit",
      "AR-10 충돌 뒤 양식을 떠남"
    )
    await ctx.wide(ctx, page, "AR-10 충돌")
  }

  // ── AR-9 응답이 끊긴 저장 → 같은 키로 다시 ──
  {
    const before = await ruleOf(ctx, "rule-empty")
    await openEdit(ctx, page, "rule-empty")
    const want = before.condition.minutes === 25 ? 26 : 25
    await minutesInput(page).fill(String(want))
    const keys = []
    let cut = true
    await page.route("**/api/rules/rule-empty", async (route) => {
      const req = route.request()
      if (req.method() !== "PUT") return route.fallback()
      keys.push((await req.allHeaders())["idempotency-key"])
      if (!cut) return route.fallback()
      cut = false
      await route.fetch() // 서버는 받아 바꿈 — 응답만 브라우저에 닿지 않음
      await route.abort("failed")
    })
    await save(page).click()
    const failed = page.locator('[data-part="rule-save-failed"]')
    await failed.waitFor({ timeout: 15_000 })
    ctx.check(
      (await failed.innerText()).includes("규칙을 저장하지 못했습니다"),
      "AR-9 저장 실패 글 없음"
    )
    ctx.check(
      (await minutesInput(page).inputValue()) === String(want),
      "AR-9 실패 뒤 고치던 값이 지워짐"
    )
    const mid = await ruleOf(ctx, "rule-empty")
    ctx.check(
      mid.revision === before.revision + 1,
      `AR-9 준비 — 끊긴 첫 저장이 서버에 닿지 않음(버전 ${mid.revision})`
    )
    await save(page).click()
    await toastHas(ctx, page, "AR-9 다시 저장 토스트", "저장했습니다")
    await page.waitForURL((u) => new URL(u).pathname === "/rules")
    await page.unroute("**/api/rules/rule-empty")
    ctx.check(
      keys.length === 2 && keys[0] !== undefined && keys[0] === keys[1],
      `AR-9 두 저장의 Idempotency-Key가 다름 — ${keys.join(" · ")}`
    )
    const after = await ruleOf(ctx, "rule-empty")
    ctx.check(
      after.revision === before.revision + 1 &&
        after.condition.minutes === want,
      `AR-9 서버 버전 ${before.revision} → ${after.revision}(한 번만) · 분 ${after.condition.minutes}`
    )
  }

  // ── AR-37 다시 맞추는 중 — 시드 규칙(409) ──
  {
    const before = await ruleOf(ctx, "rule-empty")
    await openEdit(ctx, page, "rule-empty")
    await minutesInput(page).fill("33")
    const puts = watchPuts(page, "rule-empty")
    // 처음 상태로 전의 토큰 — 첫 저장 요청만 이것으로 바꿔 「401 → 새 토큰 → 다시」 길을 반드시 거치게 함(앞 판은 실시간 연결이 먼저 토큰을 바꿔
    // 401이 나지 않아, 규칙 저장이 다시 보내지 않는 결함을 놓쳤다 — D-113)
    const stale = await ctx.tokenOf(ctx.api, "admin")
    let swapped = 0
    await page.route(/\/api\/rules\/rule-empty$/, (route) => {
      if (route.request().method() !== "PUT" || swapped > 0)
        return route.continue()
      swapped += 1
      return route.continue({
        headers: {
          ...route.request().headers(),
          authorization: `Bearer ${stale}`,
        },
      })
    })
    await ctx.api.adminReset(await ctx.tokenOf(ctx.api, "admin"))
    const reverted = page.locator('[data-part="rule-reverted"]')
    await reverted.waitFor({ timeout: 20_000 })
    ctx.check(
      (await reverted.innerText()).includes(
        "서버가 재시작되어 저장 전 규칙이 초기 데이터로 되돌아갔습니다"
      ),
      "AR-37 세대 바뀜 글 없음"
    )
    await ctx.waitAdmin(page, 30_000)
    ctx.check(
      (await minutesInput(page).inputValue()) === "33",
      "AR-37 다시 맞춘 뒤 고치던 값이 지워짐"
    )
    const seed = await ruleOf(ctx, "rule-empty")
    ctx.check(
      seed.revision !== before.revision,
      `AR-37 준비 — 시드 버전이 고치기 전과 같음(${seed.revision})`
    )
    await save(page).click()
    await page
      .locator('[data-part="rule-conflict"]')
      .waitFor({ timeout: 15_000 })
    await page.unroute(/\/api\/rules\/rule-empty$/)
    ctx.check(
      swapped === 1 &&
        puts.map((x) => x.status).join(",") === "401,409" &&
        puts[0].key === puts[1].key,
      `AR-37 저장 응답 ${puts.map((x) => x.status).join(",")}(기대 401,409 — 첫 요청은 처음 상태로 전 토큰 → 401 → 새 토큰으로 같은 키 다시 → 409 · 바꾼 요청 ${swapped})`
    )
    const server = await ruleOf(ctx, "rule-empty")
    ctx.check(
      server.revision === seed.revision &&
        server.condition.minutes === seed.condition.minutes,
      "AR-37 시드 규칙이 바뀜"
    )
    await ctx.waitFor(
      "AR-37 양식이 시드 값으로 다시",
      async () =>
        (await minutesInput(page).inputValue()) ===
        String(seed.condition.minutes)
    )
  }

  // ── AR-37 다시 맞추는 중 — 만든 규칙(404) ──
  {
    const { token, rules } = await rulesOf(ctx)
    const base = rules.find((r) => r.id === "rule-empty")
    const made = await ctx.adminCall(ctx.sim.simUrl, "POST", "/rules", {
      token,
      key: crypto.randomUUID(),
      body: {
        name: "다시 뜨면 사라질 규칙",
        condition: { kind: "emptyFor", minutes: 30 },
        roomIds: base.roomIds,
        kinds: ["light"],
      },
    })
    ctx.check(made.status === 201, `AR-37 준비 — 규칙 만들기 → ${made.status}`)
    const id = made.body.id
    await openEdit(ctx, page, id)
    await nameInput(page).fill("사라진 규칙을 고친 이름")
    const puts = watchPuts(page, id)
    await ctx.api.adminReset(await ctx.tokenOf(ctx.api, "admin"))
    await page
      .locator('[data-part="rule-reverted"]')
      .waitFor({ timeout: 20_000 })
    await ctx.waitAdmin(page, 30_000)
    await save(page).click()
    const failed = page.locator('[data-part="rule-save-failed"]')
    await failed.waitFor({ timeout: 15_000 })
    ctx.check(
      (await failed.innerText()).includes("그 규칙이 없습니다"),
      "AR-37 404 글 없음"
    )
    ctx.check(
      ["404", "401,404"].includes(puts.map((x) => x.status).join(",")),
      `AR-37 저장 응답 ${puts.map((x) => x.status).join(",")}(기대 404 — 옛 토큰이면 401 → 새 토큰 → 404)`
    )
    ctx.check(
      (await nameInput(page).inputValue()) === "사라진 규칙을 고친 이름",
      "AR-37 404 뒤 고치던 값이 지워짐"
    )
    await ctx.wide(ctx, page, "AR-37 404")
  }

  // ── AR-25 처음 상태로 — 붙어 있던 A-4가 다시 맞춤 · 만든 규칙 · 바꾼 값이 사라지고 시드 둘로 ──
  {
    const { page: list, context } = await ctx.open()
    await ctx.adminSignIn(list, ctx.base, "admin", "/rules")
    const { token, rules } = await rulesOf(ctx)
    const base = rules.find((r) => r.id === "rule-empty")
    const made = await ctx.adminCall(ctx.sim.simUrl, "POST", "/rules", {
      token,
      key: crypto.randomUUID(),
      body: {
        name: "처음 상태로 사라질 규칙",
        condition: { kind: "emptyFor", minutes: 30 },
        roomIds: base.roomIds,
        kinds: ["light"],
      },
    })
    ctx.check(made.status === 201, `AR-25 준비 — 규칙 만들기 → ${made.status}`)
    const off = await ctx.adminCall(
      ctx.sim.simUrl,
      "PUT",
      "/rules/rule-empty/enabled",
      {
        token,
        key: crypto.randomUUID(),
        body: { revision: base.revision, enabled: false },
      }
    )
    ctx.check(off.status === 200, `AR-25 준비 — 0명 규칙 끄기 → ${off.status}`)
    const madeRow = list.locator(
      `[data-part="rules-table"] [data-part="rule-switch"][data-rule="${made.body.id}"]`
    )
    await ctx.waitFor(
      "AR-25 준비 — A-4에 만든 규칙 · 꺼진 0명 규칙",
      async () =>
        (await madeRow.count()) > 0 &&
        !(await switchOf(list, "rule-empty").isChecked()),
      { timeout: 15_000 }
    )
    ctx.check(
      (await list.locator('[data-part="generation-changed"]').count()) === 0,
      "AR-25 준비 — 처음 상태로 전에 초기화 안내가 있음"
    )
    await ctx.api.adminReset(await ctx.tokenOf(ctx.api, "admin"))
    await ctx.waitFor(
      "AR-25 A-4 「데모가 초기화되었습니다」",
      async () =>
        (
          await list
            .locator('[data-part="generation-changed"]')
            .filter({ visible: true })
            .allInnerTexts()
        ).some((t) => t.includes("데모가 초기화되었습니다")),
      { timeout: 20_000 }
    )
    await ctx.waitFor(
      "AR-25 A-4가 시드 둘로 다시 맞춤(만든 규칙 사라짐 · 0명 규칙 켜짐)",
      async () =>
        (await madeRow.count()) === 0 &&
        (await switchOf(list, "rule-empty").isChecked()),
      { timeout: 15_000 }
    )
    // 시드 영업 시작 규칙은 실행기가 새 세대마다 끈다(openingRule — 수정 순번 2) · 0명 규칙은 시드 그대로(수정 순번 1 · 켜짐)
    const after = await rulesOf(ctx)
    const seen = after.rules.map((r) => [
      r.id,
      r.lastRun,
      ...(r.id === "rule-empty" ? [r.revision, r.enabled] : []),
    ])
    ctx.check(
      JSON.stringify(seen) ===
        JSON.stringify([
          ["rule-opening", null],
          ["rule-empty", null, 1, true],
        ]),
      `AR-25 처음 상태로 뒤 서버 규칙 — ${JSON.stringify(seen)}`
    )
    await context.close()
  }
  ctx.note(
    "AR-26 두 문맥(관리자 끔 → 운영자 A-4) / AR-10 API로 먼저 고침 / AR-9 page.route — route.fetch 뒤 abort / AR-37 adminReset(시드 409 · 만든 규칙 404) / AR-25 A-4를 연 채 adminReset"
  )
}
