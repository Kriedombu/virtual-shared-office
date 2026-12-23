// 판정 표 10 AD-72 · AD-73 · AD-75 — 화면 A-8 제어 기록(업계 대조 I7 · D-083)
// (AD-72 · AD-73 기본은 엔진 셋 +3폭 · 다크 axe와 AD-75 로딩 · 빈 · 오류 · 서버 거절은 크롬 +3폭 · 운영자 · 오프라인 · 재시작 뒤는 엔진 셋)
// 준비: 관리자(정하늘) MQTT 명령 22건(회의실 A · B 조명 켜기 · 끄기 번갈아) + 운영자(윤서진 — 동쪽 구역)가 서쪽 회의실 C 조명에 보낸 명령 1건(권한 거절)
// AD-72 표(시각 · 누가 · 기기 · 목표 · 결과 · 구분) 1쪽 20줄 = GET /api/admin/control-log 앞 20건(새것 먼저) · 결과 배지는 서버 결과를 따라 바뀜(접수됨 → 반영 확인) ·
//   2쪽 「2 페이지」 → 나머지 3줄 · 주소 `?page=2` · 거르기: 누가 「자동화」 → 「조건에 맞는 기록이 없습니다」 · 검색(사람 이름) → 그 사람 줄만 · 기간 「최근 10분」 → 주소 `?period=tenMinutes`
// AD-73 시각 링크 → 오른쪽 Drawer(누가 · 구분 · 이유 · 기기 · 방 · 목표 · 결과 · 결과 시각 · 실패 이유 · 명령 ID · 순번) = 서버 줄 · 주소 `?entry=` · 새로고침 뒤에도 열림 ·
//   Esc로 닫으면 주소에서 빠짐 · 거절 줄의 실패 이유는 서버 코드(FORBIDDEN)가 아니라 「권한이 없어 서버가 받지 않았습니다」(D-065)
// AD-75 로딩 「제어 기록을 불러오는 중입니다」 / 빈 「아직 제어 기록이 없습니다」 / 오류 + 다시 시도 / 서버 403 → 거절 카드 /
//   운영자: 요청하지 않고 「제어 기록은 관리자만 볼 수 있습니다」 · 화면을 건너 REST로 부르면 403(층마다 따로) /
//   오프라인 모드 안내 · 마지막 기록 / 재시작 뒤 셸 공통 안내 + 「제어 기록을 비웠습니다」 · 빈 기록
export const name = "AD-72 · AD-73 · AD-75 A-8 제어 기록"

const COLS = ["시각", "누가", "기기", "목표", "결과", "구분"]
const RESULT = {
  accepted: "접수됨",
  responded: "응답 받음",
  applied: "반영 확인",
  failed: "실패",
  timedOut: "시간 초과",
  rejected: "거절됨",
}
const ROLE = { admin: "관리자", operator: "운영자", user: "사용자" }
const PAGE = 20

const mode = (page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode") ?? null
  )

const problem = (status, code, detail) => ({
  status,
  contentType: "application/problem+json",
  body: JSON.stringify({
    type: `/problems/${code.toLowerCase().replace(/_/g, "-")}`,
    title: detail,
    status,
    code,
    detail,
  }),
})

const drawer = (page) => page.locator('[data-part="control-log-drawer"]')
const path = (page) => page.evaluate(() => location.pathname + location.search)

async function serverLog(ctx) {
  const r = await ctx.adminCall(ctx.sim.simUrl, "GET", "/admin/control-log", {
    token: await ctx.tokenOf(ctx.api, "admin"),
  })
  ctx.check(r.status === 200, `GET /admin/control-log → ${r.status}`)
  return r.body
}

const actorText = (e) =>
  e.actor.kind === "automation"
    ? "자동화"
    : e.actor.kind === "terminal"
      ? (e.actor.name ?? "단말")
      : `${e.actor.name} · ${ROLE[e.actor.role]}`
const targetText = (e) =>
  "power" in e.target
    ? e.target.power === "on"
      ? "켜기"
      : "끄기"
    : `설정 온도 ${e.target.setpoint}°C`

/** 보이는 줄 = 서버 줄(from부터 n건) — 결과가 서버를 따라올 때까지(2초 주기 받기) */
async function rowsMatch(ctx, page, where, pick = (all) => all.slice(0, PAGE)) {
  let last
  await ctx.waitFor(`${where} 표 = /api/admin/control-log`, async () => {
    const log = await serverLog(ctx)
    last = pick(log.entries)
    const rows = await ctx.adminRows(page, "control-log-table")
    if (rows.length !== last.length)
      throw new Error(`줄 ${rows.length} · 서버 ${last.length}`)
    for (const [i, e] of last.entries()) {
      const row = rows[i]
      if (row.id !== e.id) throw new Error(`${i}번 줄 ${row.id} · 서버 ${e.id}`)
      if (row.cells === null) {
        for (const want of [actorText(e), targetText(e), RESULT[e.result]])
          if (!row.text.includes(want))
            throw new Error(`${e.id} 카드에 「${want}」 없음 — ${row.text}`)
        continue
      }
      const heads = Object.keys(row.cells)
      if (JSON.stringify(heads) !== JSON.stringify(COLS))
        throw new Error(`머리 ${heads.join(" · ")}`)
      const want = {
        시각: ctx.hms(e.at),
        누가: actorText(e),
        목표: targetText(e),
        결과: RESULT[e.result],
        구분: { person: "사람", automation: "자동화", terminal: "단말" }[
          e.actor.kind
        ],
      }
      for (const [k, v] of Object.entries(want))
        if (row.cells[k] !== v)
          throw new Error(`${e.id} ${k} 「${row.cells[k]}」 · 서버 「${v}」`)
      if (!/조명/.test(row.cells["기기"]))
        throw new Error(`${e.id} 기기 「${row.cells["기기"]}」`)
    }
    return true
  })
  return last
}

export async function run(ctx) {
  // ── 준비 — 관리자 명령 22건 + 운영자 권한 거절 1건(MQTT — 화면이 보내는 것과 같은 길) ──
  const admin = await ctx.tokenOf(ctx.api, "admin")
  const gen = (await ctx.api.state(admin)).generation
  // 연결마다 초당 발행 20건 한도(D-015 — 넘으면 서버가 DISCONNECT 150으로 끊고 남은 발행은 PUBACK을 받지 못함) → 연결 둘에 11건씩
  for (const half of [0, 1]) {
    const link = await ctx.mqttLink(ctx.sim.simUrl, admin)
    try {
      for (let i = half * 11; i < half * 11 + 11; i += 1) {
        const code = await link.publish(
          `vso/cmd/${i % 2 === 0 ? "room-a-light-1" : "room-b-light-1"}`,
          {
            commandId: `ad72-${String(i).padStart(2, "0")}`,
            target: { power: i % 4 < 2 ? "on" : "off" },
            generation: gen,
          }
        )
        ctx.check(code === 0, `AD-72 준비 — 관리자 명령 ${i} PUBACK ${code}`)
      }
    } finally {
      await link.close()
    }
  }
  const op = await ctx.mqttLink(
    ctx.sim.simUrl,
    await ctx.tokenOf(ctx.api, "operator")
  )
  try {
    const code = await op.publish("vso/cmd/room-c-light-1", {
      commandId: "ad72-denied",
      target: { power: "on" },
      generation: gen,
    })
    ctx.check(
      code === 135,
      `AD-72 준비 — 운영자 서쪽 명령 PUBACK ${code}(기대 135)`
    )
  } finally {
    await op.close()
  }
  await ctx.waitFor(
    "AD-72 준비 — 기록 23건 · 관리자 명령 모두 끝난 결과",
    async () => {
      const log = await serverLog(ctx)
      const mine = log.entries.filter((e) => e.commandId.startsWith("ad72-"))
      return (
        mine.length === 23 &&
        mine.every((e) => e.result === "applied" || e.result === "rejected")
      )
    }
  )

  // ── AD-72 · AD-73 기본(엔진 셋 +3폭) ──
  {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "admin", "/control-log")
    const first = await rowsMatch(ctx, page, "AD-72 1쪽")
    ctx.check(
      first[0].commandId === "ad72-denied" && first[0].result === "rejected",
      `AD-72 새것 먼저가 아님 — 첫 줄 ${first[0].commandId} ${first[0].result}`
    )
    {
      const n = (await serverLog(ctx)).entries.length
      ctx.check(
        (await ctx.bodyText(page)).includes(`${n}건 · 최근 100건까지`),
        `AD-72 머리 건수 「${n}건 · 최근 100건까지」 없음`
      )
    }
    ctx.check(
      (
        await page.locator('[data-part="control-log-note"]').innerText()
      ).includes("권한이 없어 거절된 명령도 남습니다"),
      "AD-72 기록 안내 없음"
    )
    await ctx.wide(ctx, page, "AD-72 A-8 표")

    // 2쪽
    await page
      .locator('[data-part="control-log-pages"]')
      .getByRole("link", { name: "2 페이지" })
      .click()
    await ctx.waitFor(
      "AD-72 주소 ?page=2",
      async () => (await path(page)) === "/control-log?page=2"
    )
    await rowsMatch(ctx, page, "AD-72 2쪽", (all) => all.slice(PAGE))
    await page
      .locator('[data-part="control-log-pages"]')
      .getByRole("link", { name: "1 페이지" })
      .click()
    await ctx.waitFor(
      "AD-72 주소 1쪽",
      async () => (await path(page)) === "/control-log"
    )

    // 거르기 — 누가 「자동화」 → 줄 없음 · 「모두」로 되돌림
    await ctx.chooseOption(
      page,
      page.locator('[data-part="control-log-actor"]').locator("button").first(),
      "자동화"
    )
    await ctx.waitFor(
      "AD-72 자동화로 거름 → 조건에 맞는 기록 없음",
      async () =>
        (await ctx.adminRows(page, "control-log-table")).length === 0 &&
        (
          await page.locator('[data-part="control-log-table"]').innerText()
        ).includes("조건에 맞는 기록이 없습니다")
    )
    await ctx.chooseOption(
      page,
      page.locator('[data-part="control-log-actor"]').locator("button").first(),
      "모두"
    )
    await rowsMatch(ctx, page, "AD-72 거르기 풂")

    // 검색 — 운영자 이름 → 그 줄 하나
    const search = page
      .locator('[data-part="control-log-search"]')
      .getByRole("searchbox")
    await search.fill("윤서진")
    await search.focus()
    await page.keyboard.press("Enter")
    await rowsMatch(ctx, page, "AD-72 검색 윤서진", (all) =>
      all.filter((e) => e.actor.name === "윤서진")
    )
    await search.fill("")
    await search.focus()
    await page.keyboard.press("Enter")
    await rowsMatch(ctx, page, "AD-72 검색 비움")

    // 기간 — 최근 10분(줄은 그대로 · 주소에 남음)
    await ctx.chooseOption(
      page,
      page
        .locator('[data-part="control-log-period"]')
        .locator("button")
        .first(),
      "최근 10분"
    )
    await ctx.waitFor(
      "AD-72 주소 ?period=tenMinutes",
      async () => (await path(page)) === "/control-log?period=tenMinutes"
    )
    await rowsMatch(ctx, page, "AD-72 최근 10분")

    // AD-73 상세 — 거절 줄
    const log = await serverLog(ctx)
    const denied = log.entries.find((e) => e.commandId === "ad72-denied")
    await page
      .locator(`[data-part="control-log-table"] [data-row-id="${denied.id}"]`)
      .filter({ visible: true })
      .locator('[data-part="control-log-open"]')
      .click()
    await drawer(page).waitFor()
    ctx.check(
      (await path(page)) ===
        `/control-log?period=tenMinutes&entry=${encodeURIComponent(denied.id)}`,
      `AD-73 주소에 고른 줄이 없음 — ${await path(page)}`
    )
    const detail = async () =>
      (await drawer(page).innerText()).replace(/\s+/g, " ")
    {
      const d = await detail()
      for (const want of [
        "윤서진 · 운영자",
        "회의실 C 조명 1",
        "회의실 C",
        "켜기",
        "거절됨",
        "권한이 없어 서버가 받지 않았습니다",
        "ad72-denied",
      ])
        ctx.check(d.includes(want), `AD-73 상세에 「${want}」 없음 — ${d}`)
      ctx.check(!d.includes("FORBIDDEN"), "AD-73 상세에 서버 코드 FORBIDDEN")
    }
    await ctx.wide(ctx, page, "AD-73 상세")
    await page.reload()
    await ctx.waitAdmin(page)
    await drawer(page).waitFor()
    ctx.check(
      (await detail()).includes("ad72-denied"),
      "AD-73 새로고침 뒤 고른 줄이 열리지 않음"
    )
    await page.keyboard.press("Escape")
    await drawer(page).waitFor({ state: "detached" })
    ctx.check(
      (await path(page)) === "/control-log?period=tenMinutes",
      `AD-73 닫은 뒤 주소 ${await path(page)}`
    )

    // 반영 확인 줄 — 결과 시각 · 순번
    const applied = log.entries.find((e) => e.commandId === "ad72-21")
    await page.goto(
      `${ctx.base}/control-log?entry=${encodeURIComponent(applied.id)}`
    )
    await ctx.waitAdmin(page)
    await drawer(page).waitFor()
    {
      const d = await detail()
      for (const want of [
        "정하늘 · 관리자",
        "회의실 B 조명 1",
        "반영 확인",
        ctx.hms(applied.resultAt),
        String(applied.seq),
        "ad72-21",
      ])
        ctx.check(
          d.includes(want),
          `AD-73 반영 확인 상세에 「${want}」 없음 — ${d}`
        )
    }
    await page.keyboard.press("Escape")
    await drawer(page).waitFor({ state: "detached" })
    if (ctx.engine === "chromium") {
      await ctx.chooseMode(page, "dark")
      await ctx.axe(ctx, page, "AD-72 A-8 다크")
      await ctx.chooseMode(page, "light")
    }
    await page.context().close()
  }

  // ── AD-75 로딩 · 빈 · 오류 · 서버 거절(크롬) ──
  if (ctx.engine === "chromium") {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "admin")
    const held = await ctx.holdRoute(page, "**/api/admin/control-log")
    await page
      .getByRole("link", { name: "제어 기록", exact: true })
      .first()
      .click()
    await page.waitForURL((u) => new URL(u).pathname === "/control-log")
    const loading = page.locator('[data-part="control-log-loading"]')
    await loading.waitFor()
    ctx.check(
      await loading.evaluate((el) =>
        `${el.getAttribute("aria-label") ?? ""} ${el.textContent ?? ""}`.includes(
          "제어 기록을 불러오는 중입니다"
        )
      ),
      "AD-75 로딩 글 없음"
    )
    await ctx.skeletonsShown(
      ctx,
      page,
      '[data-part="control-log-loading"]',
      "AD-75 로딩"
    )
    await ctx.layout3(page, "AD-75 로딩")
    await held.release()
    await ctx.waitAdmin(page)

    await page.route("**/api/admin/control-log", (route) =>
      ctx.rewriteJson(route, (b) => ({ ...b, entries: [] }))
    )
    await page.reload()
    await ctx.waitAdmin(page)
    ctx.check(
      (
        await page.locator('[data-part="control-log-empty"]').innerText()
      ).includes("아직 제어 기록이 없습니다"),
      "AD-75 빈 글 없음"
    )
    await ctx.wide(ctx, page, "AD-75 빈")
    await page.unroute("**/api/admin/control-log")

    await page.route("**/api/admin/control-log", (route) =>
      route.fulfill(problem(500, "INTERNAL", "서버 안 오류입니다"))
    )
    await page.reload()
    await ctx.waitAdmin(page)
    const failed = page.locator('[data-part="control-log-failed"]')
    ctx.check(
      (await failed.innerText()).includes("제어 기록을 받지 못했습니다"),
      "AD-75 오류 글 없음"
    )
    await ctx.wide(ctx, page, "AD-75 오류")
    await page.unroute("**/api/admin/control-log")
    await failed.getByRole("button", { name: "다시 시도" }).click()
    await page.locator('[data-part="control-log-table"]').waitFor()

    await page.route("**/api/admin/control-log", (route) =>
      route.fulfill(problem(403, "FORBIDDEN", "권한이 없습니다"))
    )
    await page.reload()
    await ctx.waitAdmin(page)
    const denied = page.locator('[data-part="control-log-forbidden"]')
    ctx.check(
      (await denied.innerText()).includes(
        "제어 기록은 관리자만 볼 수 있습니다"
      ) &&
        (await denied.getByRole("button", { name: "다시 시도" }).count()) === 0,
      "AD-75 서버 거절 카드 글 · 다시 시도 없음"
    )
    await ctx.wide(ctx, page, "AD-75 서버 거절")
    await page.unroute("**/api/admin/control-log")
    await page.context().close()
  }

  // ── AD-75 운영자(엔진 셋) — 요청하지 않고 거절 · REST도 403 ──
  {
    const { page } = await ctx.open()
    const asked = []
    page.on("request", (r) => {
      if (/\/api\/admin\/control-log/.test(r.url())) asked.push(r.url())
    })
    await ctx.adminSignIn(page, ctx.base, "operator", "/control-log")
    const denied = page.locator('[data-part="control-log-forbidden"]')
    ctx.check(
      (await denied.innerText()).includes(
        "제어 기록은 관리자만 볼 수 있습니다"
      ),
      "AD-75 운영자 거절 글 없음"
    )
    ctx.check(
      (await page.locator('[data-part="control-log-table"]').count()) === 0 &&
        asked.length === 0,
      `AD-75 운영자 화면이 기록을 요청함 — ${asked.join(" · ")}`
    )
    await ctx.wide(ctx, page, "AD-75 운영자")
    for (const [who, token, want] of [
      ["운영자", await ctx.tokenOf(ctx.api, "operator"), 403],
      ["일반 사용자", await ctx.tokenOf(ctx.api, "user"), 403],
      ["토큰 없음", undefined, 401],
    ]) {
      const r = await ctx.adminCall(
        ctx.sim.simUrl,
        "GET",
        "/admin/control-log",
        { token }
      )
      ctx.check(
        r.status === want,
        `AD-75 ${who} GET /admin/control-log → ${r.status}(기대 ${want})`
      )
    }
    await page.context().close()
  }

  // ── AD-75 오프라인 모드 · 재시작 뒤(엔진 셋) ──
  {
    const { page } = await ctx.open()
    await ctx.adminSignIn(page, ctx.base, "admin", "/control-log")
    await page.locator('[data-part="control-log-table"]').waitFor()
    await ctx.sim.stopSim()
    await ctx.waitFor(
      "AD-75 오프라인 모드로 넘어감",
      async () => (await mode(page)) === "local",
      { timeout: 25_000 }
    )
    ctx.check(
      (
        await page.locator('[data-part="control-log-local"]').innerText()
      ).includes("오프라인 모드 중에는 서버 기록을 받지 못합니다") &&
        (await page.locator('[data-part="control-log-table"]').count()) === 1,
      "AD-75 오프라인 안내 · 마지막 기록 표 없음"
    )
    await ctx.wide(ctx, page, "AD-75 오프라인")
    await ctx.sim.startSim()
    await ctx.waitAdmin(page, 45_000)
    await ctx.waitFor(
      "AD-75 재시작 뒤 안내 · 빈 기록",
      async () =>
        (await ctx.bodyText(page)).includes("데모가 초기화되었습니다") &&
        (await page.locator('[data-part="control-log-reverted"]').count()) ===
          1 &&
        (await page.locator('[data-part="control-log-empty"]').count()) === 1
    )
    const own = await page
      .locator('[data-part="control-log-reverted"]')
      .innerText()
    ctx.check(
      own.includes("제어 기록을 비웠습니다") &&
        !own.includes("데모가 초기화되었습니다"),
      `AD-75 이 화면 안내가 공통 안내와 겹침 — ${own.replace(/\s+/g, " ")}`
    )
    ctx.check(
      (await serverLog(ctx)).entries.length === 0,
      "AD-75 재시작 뒤 서버 기록이 비지 않음"
    )
    await page.context().close()
  }
  ctx.note(
    "AD-72 MQTT 관리자 명령 22건 + 운영자 서쪽 명령 거절 1건 · 쪽 둘 · 거르기 셋 / AD-75 page.route 붙잡음 · 빈 entries · 500 · 403 / simulator 멈춤 → 다시 띄움(세대 바뀜)"
  )
}
