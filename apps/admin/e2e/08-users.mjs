// 판정 표 10 AD-32 · AD-33 · AD-36 · AD-37 · AD-38 · AD-40 · AD-41 · AD-56 · AD-61 — 화면 A-2 사용자 · 권한(엔진 셋 +3폭 · AD-38 · AD-40 · AD-56은 크롬)
// AD-32 사용자 표 셋 = /api/admin/accounts(이름 · 역할 · 구역 요약 · 열린 연결 수 = /api/admin/status) · 고르면 상세에 역할 · 맡은 구역 · 권한 표(core 권한 규칙 결과) ·
//   열린 연결 목록 / 빈 「사용자를 고르면 권한을 볼 수 있습니다」
// AD-33 · AD-37 · AD-61 운영자 구역을 바꿔 저장 → 200 · 「권한을 바꿨습니다. 이 사용자의 열린 연결 n개를 끊었습니다」(n = 응답 disconnected) ·
//   「…다른 방문자에게도 걸리고, 서버가 다시 뜨면 시드로 돌아갑니다」 · 그 운영자의 web 문맥이 곧바로 끊기고 새 토큰으로 새 권한 · 다른 사용자의 연결은 그대로
// AD-56 바꾼 뒤 그 운영자의 새 연결 — 옛 구역 기기 vso/cmd/…에 발행하면 거절(접수 기록 0) · 새 구역 기기는 접수(크롬)
// AD-36 없는 구역 · 없는 역할을 보냄(page.route로 본문 바꿈) → 400 errors[] → 칸 오류 · 「권한을 저장하지 못했습니다」 · 값 그대로
// AD-40 저장 두 번 → 같은 Idempotency-Key로 한 번만 반영 · 다른 문맥이 먼저 바꾼 뒤 저장 → 저장 뒤 목록이 서버 값으로(크롬)
// AD-38 바꾼 뒤 다른 문맥이 「처음 상태로」 → 「서버가 다시 떠 권한이 시드로 돌아갔습니다」 · 목록이 시드 값(크롬)
// AD-41 2 새로고침 뒤 고른 사용자 유지 · 9 15분 토큰이 끝난 뒤에도 저장(새 토큰으로 한 번 다시) · 15 엔진 셋
import {
  canAckAnomaly,
  canControlDevice,
  canViewDevice,
  NO_ROOMS,
} from "../../../packages/core/src/index.ts"

export const name =
  "AD-32 · AD-33 · AD-36 - AD-38 · AD-40 · AD-41 · AD-56 · AD-61 A-2 사용자 · 권한"

const ROLE = { admin: "관리자", operator: "운영자", user: "일반 사용자" }
const ZONE = { "z-east": "동쪽 구역", "z-west": "서쪽 구역" }

/** 권한 표의 기대(core 규칙을 /api/state 기기에 그대로 — 화면 코드와 따로) */
function expectedPerms(account, devices) {
  const p =
    account.role === "operator"
      ? { role: "operator", userId: account.userId, zoneIds: account.zoneIds }
      : { role: account.role, userId: account.userId }
  const out = {
    "view-all": devices.every((d) => canViewDevice(p, d, NO_ROOMS)),
    "view-shared": devices.some(
      (d) => d.shared && canViewDevice(p, d, NO_ROOMS)
    ),
    "control-reserved": devices.some(
      (d) =>
        d.roomId !== undefined &&
        canControlDevice(p, d, {
          reservedRoomIds: new Set([d.roomId]),
          activeRoomIds: new Set([d.roomId]),
        })
    ),
  }
  for (const z of Object.keys(ZONE)) {
    const inZone = devices.filter((d) => d.zoneId === z)
    out[`control-${z}`] = inZone.some((d) => canControlDevice(p, d, NO_ROOMS))
    out[`ack-${z}`] = inZone.some((d) => canAckAnomaly(p, d))
  }
  return out
}

/** 화면 권한 표 — { id: true(됨) | false(안 됨) } */
async function shownPerms(page) {
  return page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll("[data-perm]")].map((m) => [
        m.getAttribute("data-perm"),
        m.textContent.trim() === "됨",
      ])
    )
  )
}

const zoneText = (a) =>
  a.role === "admin"
    ? "모든 구역"
    : a.role !== "operator" || a.zoneIds.length === 0
      ? "구역 없음"
      : a.zoneIds.map((z) => ZONE[z]).join(" · ")

/** 줄마다 이름 · 역할 · 구역 요약 · 열린 연결 수 = 서버 */
/** 서버 값은 기다리는 동안 매번 다시 읽는다 — 처음 상태로 뒤 다른 문맥(운영자 web)이 늦게 다시 붙으면 기다리기 전에 읽은 연결 수가 옛 값이 되어
 *  화면(2초마다 다시 받음)이 서버와 같아도 맞지 않았다(10-terminals rowsMatch와 같은 꼴 · 2026-12-19 AD-38 「0개」 없음 — 운영자 1개) */
async function rowsMatch(ctx, page, admin, where) {
  let accounts
  await ctx.waitFor(`${where} 줄 = 서버`, async () => {
    accounts = await accountsOf(ctx, admin)
    const status = await ctx.adminStatus(ctx.sim.simUrl, admin)
    const rows = await ctx.adminRows(page, "users-table")
    if (rows.length !== accounts.length)
      throw new Error(`줄 ${rows.length} · 서버 ${accounts.length}`)
    for (const a of accounts) {
      const r = rows.find((x) => x.id === a.userId)
      const n = status.accounts.find((x) => x.userId === a.userId).connections
      for (const want of [a.name, ROLE[a.role], zoneText(a), `${n}개`])
        if (!r?.text.includes(want))
          throw new Error(`${a.userId} 「${want}」 없음 — ${r?.text}`)
    }
    return true
  })
  return accounts
}

/** GET /api/admin/accounts(관리자 토큰) */
async function accountsOf(ctx, admin) {
  const r = await ctx.adminCall(ctx.sim.simUrl, "GET", "/admin/accounts", {
    token: admin,
  })
  ctx.check(r.status === 200, `GET /api/admin/accounts → ${r.status}`)
  return r.body.accounts
}

const operatorOf = async (ctx, admin) =>
  (await accountsOf(ctx, admin)).find((a) => a.userId === "demo-operator")

/** 고른 사용자 상세 — 「역할 · 맡은 구역 수정」 → 칸 고침 → 저장(응답을 돌려줌) */
async function editZones(page, zones, { role } = {}) {
  const section = page.locator('[data-part="role-section"]')
  await section.getByRole("button", { name: "역할 · 맡은 구역 수정" }).click()
  // 고르기 칸의 input은 React Aria가 감춰 둔다(보이는 것은 감싼 label) — label을 누른다
  const labelOf = (input) => input.locator("xpath=ancestor::label[1]")
  if (role !== undefined)
    await labelOf(
      section.getByRole("radio", { name: ROLE[role], exact: true })
    ).click()
  for (const [id, label] of Object.entries(ZONE)) {
    const box = section.getByRole("checkbox", { name: label, exact: true })
    if ((await box.isChecked()) !== zones.includes(id)) {
      await labelOf(box).click()
      for (
        let i = 0;
        i < 50 && (await box.isChecked()) !== zones.includes(id);
        i++
      )
        await box.page().waitForTimeout(20)
      if ((await box.isChecked()) !== zones.includes(id))
        throw new Error(`구역 칸 ${label}을 바꾸지 못함`)
    }
  }
  return section
}

export async function run(ctx) {
  const { page } = await ctx.open()
  const patches = []
  page.on("request", (r) => {
    if (/\/api\/admin\/accounts\//.test(r.url()) && r.method() === "PATCH")
      patches.push(r.headers()["idempotency-key"])
  })
  await ctx.adminSignIn(page, ctx.base, "admin", "/users")
  const admin = await ctx.tokenOf(ctx.api, "admin")

  // ── AD-32 표 · 빈 ──
  await rowsMatch(ctx, page, admin, "AD-32")
  const empty = page.locator('[data-part="users-empty"]')
  await empty.waitFor()
  ctx.check(
    (await empty.innerText()).includes("사용자를 고르면 권한을 볼 수 있습니다"),
    "AD-32 빈 글"
  )
  const notes = await ctx.bodyText(page)
  for (const line of ctx.CHANGES_NOTE)
    ctx.check(notes.includes(line), `AD-13 A-2 문구 없음 — ${line}`)
  await ctx.wide(ctx, page, "AD-32 A-2 빈")

  // ── AD-32 고름 → 상세(역할 · 구역 · 권한 표 = core · 열린 연결) ──
  const st = await ctx.api.state(admin)
  for (const userId of ["demo-admin", "demo-user", "demo-operator"]) {
    await ctx.goAdmin(page, "/users", `?user=${userId}`)
    const detail = page.locator('[data-part="user-detail"]')
    const acc = (await accountsOf(ctx, admin)).find((a) => a.userId === userId)
    await ctx.waitFor(
      `AD-32 ${userId} 권한 표`,
      async () => (await shownPerms(page))["view-all"] !== undefined
    )
    const text = (await detail.innerText()).replace(/\s+/g, " ")
    ctx.check(
      text.includes(acc.name) && text.includes(ROLE[acc.role]),
      `AD-32 ${userId} 상세 이름 · 역할`
    )
    ctx.check(
      text.includes(zoneText(acc)),
      `AD-32 ${userId} 맡은 구역 ${zoneText(acc)}`
    )
    const want = expectedPerms(acc, st.devices)
    const got = await shownPerms(page)
    ctx.check(
      JSON.stringify(Object.entries(got).sort()) ===
        JSON.stringify(Object.entries(want).sort()),
      `AD-32 ${userId} 권한 표 ${JSON.stringify(got)} · core ${JSON.stringify(want)}`
    )
    ctx.check(
      (await ctx.adminRows(page, "users-table")).find((r) => r.id === userId)
        ?.current,
      `AD-32 ${userId} 고른 줄 표시 없음`
    )
  }
  await ctx.wide(ctx, page, "AD-32 A-2 운영자 상세")

  // ── AD-41 2 새로고침 뒤 고른 사용자 유지 ──
  await page.reload()
  await ctx.waitAdmin(page)
  ctx.check(
    (await page.locator('[data-part="user-detail"]').innerText()).includes(
      "윤서진"
    ),
    "AD-41 2 새로고침 뒤 고른 사용자가 풀림"
  )

  // ── AD-33 · AD-37 · AD-61 운영자 구역 바꿈 — 그 운영자의 web 문맥 · 다른 사용자의 연결 ──
  const { page: opWeb } = await ctx.open()
  await ctx.signIn(opWeb, ctx.bases.web, "operator")
  const { page: userWeb } = await ctx.open()
  await ctx.signIn(userWeb, ctx.bases.web, "user")
  const before = await ctx.adminStatus(ctx.sim.simUrl, admin)
  const opBefore = before.accounts.find((a) => a.userId === "demo-operator")
  const userBefore = before.accounts.find((a) => a.userId === "demo-user")
  ctx.check(
    opBefore.connections === 1,
    `AD-33 운영자 연결 ${opBefore.connections}`
  )
  await ctx.waitFor("AD-32 열린 연결 목록에 운영자 연결", async () =>
    (await page.locator('[data-part="open-connections"]').innerText()).includes(
      opBefore.open[0].connectionId
    )
  )
  const section = await editZones(page, ["z-west"])
  const saved = page.waitForResponse(
    (r) =>
      /\/api\/admin\/accounts\/demo-operator$/.test(r.url()) &&
      r.request().method() === "PATCH"
  )
  await section.getByRole("button", { name: "저장", exact: true }).click()
  const res = await saved
  ctx.check(res.status() === 200, `AD-33 저장 응답 ${res.status()}`)
  const { disconnected } = await res.json()
  await ctx.waitFor("AD-33 저장 결과 글", async () =>
    (await section.innerText()).includes(
      `권한을 바꿨습니다. 이 사용자의 열린 연결 ${disconnected}개를 끊었습니다`
    )
  )
  ctx.check(disconnected === 1, `AD-33 끊은 연결 ${disconnected}(기대 1)`)
  ctx.check(
    (await section.innerText()).includes(
      "권한을 바꿨습니다. 다른 방문자에게도 걸리고, 서버가 다시 뜨면 시드로 돌아갑니다"
    ),
    "AD-37 경고 글 없음"
  )
  // 그 운영자의 web 문맥 — 권한 바뀜 안내 · 새 연결(새 토큰)
  await opWeb
    .locator('[data-part="permission-changed"]')
    .waitFor({ timeout: 20_000 })
  await ctx.waitLive(opWeb, 30_000)
  const after = await ctx.waitFor(
    "AD-61 운영자 새 연결 · 다른 사용자 그대로",
    async () => {
      const s = await ctx.adminStatus(ctx.sim.simUrl, admin)
      const op = s.accounts.find((a) => a.userId === "demo-operator")
      return op.connections === 1 &&
        op.open[0].connectionId !== opBefore.open[0].connectionId
        ? s
        : false
    }
  )
  const userAfter = after.accounts.find((a) => a.userId === "demo-user")
  ctx.check(
    JSON.stringify(userAfter.open) === JSON.stringify(userBefore.open),
    "AD-61 다른 사용자의 연결이 바뀜"
  )
  await rowsMatch(ctx, page, admin, "AD-33 저장 뒤")
  const westOnly = await operatorOf(ctx, admin)
  ctx.check(
    JSON.stringify(westOnly.zoneIds) === JSON.stringify(["z-west"]),
    `AD-33 서버 구역 ${westOnly.zoneIds}`
  )
  ctx.check(
    (await shownPerms(page))["control-z-west"] === true &&
      (await shownPerms(page))["control-z-east"] === false,
    "AD-33 저장 뒤 권한 표가 새 권한이 아님"
  )
  await ctx.wide(ctx, page, "AD-33 저장 뒤")
  ctx.note(
    `AD-33 운영자 구역 z-east → z-west · 응답 disconnected ${disconnected} · 연결 ${opBefore.open[0].connectionId} → ${after.accounts.find((a) => a.userId === "demo-operator").open[0].connectionId} · 일반 사용자 연결 그대로`
  )

  // ── AD-56 새 연결 — 옛 구역 거절 · 새 구역 접수(크롬) ──
  if (ctx.engine === "chromium") {
    const east = st.devices.find(
      (d) => d.zoneId === "z-east" && d.kind === "light" && d.shared
    )
    const west = st.devices.find(
      (d) => d.zoneId === "z-west" && d.kind === "light" && d.shared
    )
    const gen = (await ctx.api.state(admin)).generation
    const link = await ctx.mqttLink(
      ctx.sim.simUrl,
      await ctx.tokenOf(ctx.api, "operator")
    )
    try {
      const old = await link.publish(`vso/cmd/${east.id}`, {
        commandId: "ad56-old-east",
        target: { power: "on" },
        generation: gen,
      })
      const fresh = await link.publish(`vso/cmd/${west.id}`, {
        commandId: "ad56-new-west",
        target: { power: "on" },
        generation: gen,
      })
      ctx.check(old === 135, `AD-56 옛 구역 발행 PUBACK ${old}(기대 135)`)
      ctx.check(fresh === 0, `AD-56 새 구역 발행 PUBACK ${fresh}(기대 0)`)
      await ctx.waitFor("AD-56 새 구역 명령 접수", () =>
        ctx.accepted(ctx.sim.simUrl, "ad56-new-west")
      )
      ctx.check(
        !(await ctx.accepted(ctx.sim.simUrl, "ad56-old-east")),
        "AD-56 옛 구역 명령이 접수됨"
      )
      ctx.note(
        `AD-56 ${east.id}(옛 구역) PUBACK ${old} · 접수 0 / ${west.id}(새 구역) PUBACK ${fresh} · 접수`
      )
    } finally {
      await link.close()
    }
  }

  // ── AD-36 없는 구역 · 없는 역할 → 400 칸 오류 · 값 그대로 ──
  for (const [field, patch] of [
    ["zoneIds", { zoneIds: ["z-nowhere"] }],
    ["role", { role: "boss" }],
  ]) {
    await page.route("**/api/admin/accounts/demo-operator", (route) =>
      route.continue({
        postData: JSON.stringify({
          ...JSON.parse(route.request().postData() ?? "{}"),
          ...patch,
        }),
      })
    )
    const s = await editZones(page, ["z-east"])
    const r400 = page.waitForResponse(
      (r) =>
        /\/api\/admin\/accounts\/demo-operator$/.test(r.url()) &&
        r.request().method() === "PATCH"
    )
    await s.getByRole("button", { name: "저장", exact: true }).click()
    const r = await r400
    const body = await r.json()
    ctx.check(r.status() === 400, `AD-36 ${field} 응답 ${r.status()}`)
    const fe = body.errors?.find((e) => e.field === field)
    ctx.check(
      fe !== undefined,
      `AD-36 ${field} errors[]에 그 칸 없음 ${JSON.stringify(body.errors)}`
    )
    await ctx.waitFor(`AD-36 ${field} 실패 글`, async () =>
      (await s.innerText()).includes("권한을 저장하지 못했습니다")
    )
    // 칸 오류는 그 칸(역할 radiogroup · 맡은 구역 group) 안에 — 서버 detail이 칸 글과 같아 섹션 전체 글로는 칸 연결을 빼도 초록이었다(위반 주입 2026-12-19)
    const group =
      field === "role"
        ? s.getByRole("radiogroup", { name: "역할" })
        : s.getByRole("group", { name: "맡은 구역" })
    await ctx.waitFor(`AD-36 ${field} 칸 오류가 그 칸에`, async () =>
      (await group.innerText()).includes(fe.message)
    )
    const still = await operatorOf(ctx, admin)
    ctx.check(
      JSON.stringify(still.zoneIds) === JSON.stringify(["z-west"]) &&
        still.role === "operator",
      `AD-36 ${field} 값이 바뀜 ${JSON.stringify(still)}`
    )
    await page.unroute("**/api/admin/accounts/demo-operator")
    if (field === "zoneIds") await ctx.wide(ctx, page, "AD-36 칸 오류")
    await s.getByRole("button", { name: "취소", exact: true }).click()
    ctx.note(
      `AD-36 본문 ${JSON.stringify(patch)} → 400 ${body.code} · ${field}: ${fe.message}`
    )
  }

  // ── AD-41 9 15분 토큰이 끝난 뒤 저장 → 새 토큰으로 한 번 다시 · 성공 ──
  {
    await ctx.api.shift(15 * 60_000 + 5_000)
    const s = await editZones(page, ["z-east"])
    await s.getByRole("button", { name: "저장", exact: true }).click()
    await ctx.waitFor(
      "AD-41 9 만료 뒤 저장 성공",
      async () => (await s.innerText()).includes("권한을 바꿨습니다"),
      { timeout: 20_000 }
    )
    ctx.check(
      JSON.stringify(
        (await operatorOf(ctx, await ctx.tokenOf(ctx.api, "admin"))).zoneIds
      ) === JSON.stringify(["z-east"]),
      "AD-41 9 만료 뒤 저장이 반영되지 않음"
    )
  }

  if (ctx.engine !== "chromium") return
  const admin2 = await ctx.tokenOf(ctx.api, "admin")

  // ── AD-40 저장 두 번 → 같은 키로 한 번 ──
  {
    patches.length = 0
    const s = await editZones(page, ["z-east", "z-west"])
    await s.getByRole("button", { name: "저장", exact: true }).dblclick()
    await ctx.waitFor("AD-40 저장 결과", async () =>
      (await s.innerText()).includes("권한을 바꿨습니다")
    )
    ctx.check(
      patches.length >= 1 && new Set(patches).size === 1,
      `AD-40 두 번 눌러 요청 ${patches.length}번 · 키 ${new Set(patches).size}개(기대 같은 키 하나)`
    )
    ctx.note(
      `AD-40 저장 두 번 → PATCH ${patches.length}번 · Idempotency-Key ${new Set(patches).size}개`
    )
  }

  // ── AD-40 응답만 끊김 → 다시 저장 → 같은 키 ──
  // 두 번 누름은 처리 중 잠금으로 요청이 하나뿐이라 키를 매번 새로 만들어도 초록이었다(위반 주입 2026-12-19) — 키가 쓰이는 길(끊김 뒤 다시)을 본다
  {
    patches.length = 0
    let cut = 0
    await page.route("**/api/admin/accounts/demo-operator", async (route) => {
      cut += 1
      if (cut === 1) {
        await route.fetch() // 서버는 처리함
        await route.abort("connectionreset") // 응답만 끊김
      } else await route.fallback()
    })
    const s = await editZones(page, ["z-west"])
    await s.getByRole("button", { name: "저장", exact: true }).click()
    await ctx.waitFor("AD-40 끊긴 응답 → 실패 글", async () =>
      (await s.innerText()).includes("권한을 저장하지 못했습니다")
    )
    await s.getByRole("button", { name: "저장", exact: true }).click()
    await ctx.waitFor("AD-40 다시 저장 결과", async () =>
      (await s.innerText()).includes("권한을 바꿨습니다")
    )
    await page.unroute("**/api/admin/accounts/demo-operator")
    ctx.check(
      patches.length === 2 && new Set(patches).size === 1,
      `AD-40 끊김 뒤 다시 저장 — PATCH ${patches.length}번 · 키 ${new Set(patches).size}개(기대 2번 · 같은 키 하나)`
    )
    ctx.note(
      `AD-40 응답만 끊음 → 다시 저장: PATCH ${patches.length}번 · Idempotency-Key ${new Set(patches).size}개`
    )
  }

  // ── AD-40 다른 문맥이 먼저 바꾼 뒤 저장 → 목록이 서버 값으로 ──
  {
    const s = await editZones(page, ["z-west"], { role: "operator" })
    await ctx.api.updateAccount(admin2, "demo-operator", {
      zoneIds: ["z-east"],
    })
    await s.getByRole("button", { name: "저장", exact: true }).click()
    await ctx.waitFor("AD-40 겹친 저장 결과", async () =>
      (await s.innerText()).includes("권한을 바꿨습니다")
    )
    const server = await operatorOf(ctx, admin2)
    await rowsMatch(ctx, page, admin2, "AD-40 겹친 저장 뒤")
    ctx.note(
      `AD-40 다른 문맥 z-east 저장 → 이 화면 z-west 저장 → 서버 ${server.zoneIds.join(",")} · 목록 = 서버`
    )
  }

  // ── AD-38 다른 문맥이 처음 상태로 → 시드로 돌아감 안내 · 목록 시드 ──
  await ctx.api.adminReset(admin2)
  const reverted = page.locator('[data-part="users-reverted"]')
  await reverted.waitFor({ timeout: 20_000 })
  ctx.check(
    (await reverted.innerText()).includes(
      "서버가 다시 떠 권한이 시드로 돌아갔습니다"
    ),
    "AD-38 안내 글"
  )
  await ctx.waitAdmin(page, 30_000)
  const seed = await rowsMatch(
    ctx,
    page,
    await ctx.tokenOf(ctx.api, "admin"),
    "AD-38 시드"
  )
  ctx.check(
    JSON.stringify(seed.find((a) => a.userId === "demo-operator").zoneIds) ===
      JSON.stringify(["z-east"]),
    "AD-38 운영자 구역이 시드(z-east)가 아님"
  )
}
