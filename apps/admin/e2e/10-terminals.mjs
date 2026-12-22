// 판정 표 10 AD-42 - AD-47 · AD-49 · AD-50 · AD-52 · AD-53 · AD-62 — 화면 A-3 단말(엔진 셋 +3폭 · AD-44 · AD-45 · AD-52는 크롬)
// 키오스크 화면(K-1 · K-2)은 먼저 순서 11이라 아직 없다 — 키오스크 문맥은 키오스크가 부르는 것과 같은 REST(등록 · 갱신 · 즉시 예약)와
//   단말 토큰으로 연 MQTT 연결(시험 쪽 mqtt.js — 화면과 같은 꼴)로 대신하고, 화면 쪽은 admin 기록만 본다(전달문 「폐기 → 키오스크 끊김은 화면 쪽 기록만」)
// AD-42 단말 표 둘(시드) = /api/admin/terminals(이름 · 지정 방 · 상태 · 마지막 갱신 · 활성 연결) · 상세에 지정 방 · 허용 기능 · 폐기 · 재발급 ·
//   체험 단말 「초기 데이터에 고정 — 넓힐 수 없음」 · 검토 빌드는 체험 단말도 폐기 · 재발급이 열림(AD-48 뒤 반 — D-021)
// AD-43 FormDialog(지정 방 · 허용 기능) → 201 · 코드를 한 번 · CopyButton · DueText 10분 · 닫으면 다시 보이지 않음 · 저장소(local · session · IndexedDB) · 콘솔에 없음
// AD-50 「등록했습니다. 서버가 재시작되면 이 단말 등록이 사라집니다」 / 처음 상태로 뒤 「서버가 재시작되어 초기 데이터에 없는 단말 n개가 사라졌습니다」 · 목록 시드 둘
// AD-44 그 코드로 등록(키오스크 REST) → 목록 「등록됨」 · 활성 연결 1(크롬)
// AD-45 시계 10분 뒤 그 코드 → 401 BAD_CODE · 한 번 쓴 코드 다시 → 같음(크롬)
// AD-46 · AD-62 ConfirmDialog → 200 · 「폐기했습니다. 활성 연결 n개를 끊었습니다」 · 단말 연결이 DISCONNECT 0x98 · 갱신 401 TERMINAL_NOT_REGISTERED · 목록 「폐기됨」(측정 — 누름부터 끊김까지 ms)
//   목록 「폐기됨」은 폐기 응답 뒤 1초 안(목록 무효화 — 2초 다시 받기가 채우는 것과 가름 · rowAfter) · AD-47 재발급 뒤 활성 연결 「0개」도 같은 기준
// AD-47 재발급 → 새 코드(10분) · 앞 갱신 자격 401 · 활성 연결 끊김 · 새 코드로 다시 등록하면 같은 단말이 「등록됨」
// AD-49 내줄 때 고른 방 · 허용 기능이 상세 · 키오스크 권한에 그대로(즉시 예약을 끈 단말은 서버 403)
// AD-52 「코드 만들기」 두 번 → 같은 키로 단말 · 코드 하나 · 다른 문맥이 이미 폐기한 단말을 폐기 → 오류 없이 「폐기됨」(크롬)
// AD-53 긴 단말 이름(40자에서 자름 — 화면 칸과 서버 두 층을 따로) · 지정 방 넷 잘림 없음 · 1 다른 화면 갔다 뒤로 · 앞으로(고른 단말 · 표 = 서버) ·
//   2 새로고침 뒤 고른 단말 · 7 키보드만으로(자동 몫 — 「등록 코드 발급」 열기 · 초점이 대화상자 안 · 닫으면 여는 단추로) · 9 15분 토큰이 끝난 뒤
//   코드 발급(새 토큰으로 같은 키 한 번 다시 · 코드가 보임) · 10 코드 남은 시간이 한국 시간 기준(브라우저 시간대 America/Los_Angeles) ·
//   11 요청 하나 끊기 · 진짜 오프라인 · 12 320 · 640 · 15 엔진 셋
export const name = "AD-42 - AD-47 · AD-49 · AD-50 · AD-52 · AD-53 A-3 단말"

const LONG_NAME =
  "회의실 C 입구 왼쪽 벽에 붙인 두 번째 키오스크 단말 — 아주 긴 이름을 시험합니다"

/** 실시간 연결 모드(server · offline · local …) */
const connMode = (page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode") ?? null
  )

/** Tab을 눌러 가며 초점이 pred를 채울 때까지 — 닿으면 true(못 닿으면 tabTo.trail에 지나온 곳) */
async function tabTo(page, pred, n = 60) {
  tabTo.trail = []
  for (let i = 0; i < n; i++) {
    await page.keyboard.press("Tab")
    if (await page.evaluate(pred)) return true
    tabTo.trail.push(
      await page.evaluate(() => {
        const a = document.activeElement
        return `${a?.tagName.toLowerCase()}「${(a?.getAttribute("aria-label") ?? a?.textContent ?? "").trim().slice(0, 14)}」`
      })
    )
  }
  return false
}

/** 단말 목록(관리자 토큰) */
async function terminalsOf(ctx) {
  const r = await ctx.adminCall(ctx.sim.simUrl, "GET", "/admin/terminals", {
    token: await ctx.tokenOf(ctx.api, "admin"),
  })
  ctx.check(r.status === 200, `GET /api/admin/terminals → ${r.status}`)
  return r.body.terminals
}

/** 줄마다 이름 · 지정 방 · 상태 · 활성 연결 = 서버 */
async function rowsMatch(ctx, page, where) {
  const admin = await ctx.tokenOf(ctx.api, "admin")
  const st = await ctx.api.state(admin)
  return ctx.waitFor(`${where} 줄 = 서버`, async () => {
    const list = await terminalsOf(ctx)
    const status = await ctx.adminStatus(ctx.sim.simUrl, admin)
    const rows = await ctx.adminRows(page, "terminals-table")
    if (rows.length !== list.length)
      throw new Error(`줄 ${rows.length} · 서버 ${list.length}`)
    for (const t of list) {
      const r = rows.find((x) => x.id === t.terminalId)
      // 층 입구 단말은 지정 방이 없다(계약 1.8.0 — roomId null)
      const room =
        t.roomId === null
          ? ctx.FLOOR_WIDE
          : st.rooms.find((x) => x.id === t.roomId)?.name
      const n = status.terminals.find(
        (x) => x.terminalId === t.terminalId
      ).connections
      // 칸마다 견준다(adminRows cells — 줄 전체 글이면 이름 「회의실 A 입구」가 지정 방 칸을 채웠다)
      if (r?.cells == null)
        throw new Error(`${t.terminalId} 넓은 표 줄이 아님 — ${r?.text}`)
      for (const [col, want] of [
        ["이름", t.name],
        ["지정 방", room],
        ["상태", t.revoked ? "폐기됨" : "등록됨"],
        [
          "마지막 갱신",
          t.lastRefreshedAt ? ctx.hms(t.lastRefreshedAt) : "받은 적 없음",
        ],
        ["활성 연결", `${n}개`],
      ])
        if (r.cells[col] !== want)
          throw new Error(
            `${t.terminalId} ${col} 칸 「${r.cells[col]}」 · 기대 「${want}」`
          )
    }
    return list
  })
}

/** 단말 상세의 칸 — { dt 글: dd 글 }(상세 전체 글이면 단말 이름이 지정 방 글을 채운다) */
async function detailFields(page) {
  return page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll('[data-part="terminal-detail"] dt')].map(
        (dt) => [
          dt.textContent.trim(),
          (dt.nextElementSibling?.textContent ?? "")
            .replace(/\s+/g, " ")
            .trim(),
        ]
      )
    )
  )
}

/** 「등록 코드 발급」 → 대화상자 칸을 채우고 「코드 만들기」 */
async function issue(ctx, page, { name, room, off = [] }, how = "click") {
  await page.locator('[data-part="issue-open"]').click()
  const dialog = page.locator('[data-part="issue-dialog"]')
  await dialog.waitFor()
  const labelOf = (input) => input.locator("xpath=ancestor::label[1]")
  if (name !== undefined)
    await dialog.getByRole("textbox", { name: "단말 이름" }).fill(name)
  await labelOf(dialog.getByRole("radio", { name: room, exact: true })).click()
  for (const label of off) {
    const box = dialog.getByRole("checkbox", { name: label, exact: true })
    await labelOf(box).click()
    await ctx.waitFor(
      `AD-49 「${label}」 끔`,
      async () => !(await box.isChecked())
    )
  }
  const made = page.waitForResponse(
    (r) =>
      /\/api\/admin\/terminals$/.test(r.url()) &&
      r.request().method() === "POST"
  )
  const submit = dialog.getByRole("button", { name: "코드 만들기" })
  await (how === "dblclick" ? submit.dblclick() : submit.click())
  const res = await made
  return { res, body: await res.json() }
}

/** 코드 대화상자 — 보인 코드 · 남은 시간 · 경고 */
async function codeShown(page) {
  const d = page.locator('[data-part="code-dialog"]')
  await d.locator('[data-part="code"]').waitFor()
  return {
    dialog: d,
    code: (await d.locator('[data-part="code"]').innerText()).trim(),
    made: await d.locator('[data-part="code-made"]').innerText(),
    due: await d.locator('[data-part="code-due"]').innerText(),
    text: (await d.innerText()).replace(/\s+/g, " "),
  }
}

async function closeCode(page) {
  const d = page.locator('[data-part="code-dialog"]')
  // 머리 닫기(×) 이름은 「{제목} 닫기」(v0.13.0 FormDialog — 장부 K-18)
  await d.getByRole("button", { name: "등록 코드 닫기" }).click()
  await d.waitFor({ state: "detached" })
}

/** 브라우저 저장소 셋 · 쿠키에 그 글이 있는가 */
async function stored(page, text) {
  return page.evaluate(async (text) => {
    const all = []
    for (const s of [localStorage, sessionStorage])
      for (let i = 0; i < s.length; i++) all.push(s.key(i), s.getItem(s.key(i)))
    all.push(document.cookie)
    const dbs = (await indexedDB.databases?.()) ?? []
    all.push(...dbs.map((d) => d.name))
    return all.some((v) => String(v).includes(text))
  }, text)
}

const register = (ctx, code) =>
  ctx.adminCall(ctx.sim.simUrl, "POST", "/terminal/register", {
    body: { code },
  })

/** 상세의 폐기 · 재발급 확인 대화상자 */
async function confirmIn(page, part, action) {
  await page.locator(`[data-part="${part}-open"]`).click()
  const d = page.locator(`[data-part="${part}-dialog"]`)
  await d.waitFor()
  await d.getByRole("button", { name: action }).click()
  await d.waitFor({ state: "detached", timeout: 15_000 })
}

/**
 * 명령 응답 뒤 목록 줄이 바뀌기까지(AD-46 · AD-47 — 응답 뒤 목록 무효화). 확인 대화상자를 열고, 목록 2초 다시 받기(POLL_MS) 응답을 받은 바로 뒤에
 * 확인 단추를 누른다 — 다음 다시 받기는 약 2초 뒤라 무효화가 없으면 줄이 1초 안에 바뀌지 않는다(다시 받기가 채워 초록이던 것을 가름).
 * 잼: 명령 응답을 받은 때(Resource Timing responseEnd)부터 그 줄(보이는 줄)에 want 글이 생긴 때(MutationObserver)까지 — 둘 다 페이지 시계
 */
const ROW_AFTER_MS = 1_000
async function rowAfter(ctx, page, { id, part, action, command, want }) {
  await page.locator(`[data-part="${part}-open"]`).click()
  const d = page.locator(`[data-part="${part}-dialog"]`)
  await d.waitFor()
  // 대화상자가 열리는 움직임이 끝난 뒤에 다시 받기를 기다린다 — 누름이 움직임을 기다리면 다시 받기 뒤 틈이 줄어 가름이 무뎌진다
  await ctx.cardSettled(page)
  await page.evaluate(
    ({ id, want }) => {
      window.__rowSeen = null
      const read = () =>
        [
          ...document.querySelectorAll(
            `[data-part="terminals-table"] [data-row-id="${id}"]`
          ),
        ].some((r) => r.checkVisibility() && r.textContent?.includes(want))
      new MutationObserver((_, o) => {
        if (read()) {
          window.__rowSeen = performance.now()
          o.disconnect()
        }
      }).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      })
    },
    { id, want }
  )
  // 다시 받기 응답을 기다린 시간은 누름부터 재는 측정(AD-46 끊김 ms)에서 뺀다
  const w0 = Date.now()
  await page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === "/api/admin/terminals" &&
      r.request().method() === "GET",
    { timeout: 10_000 }
  )
  const waited = Date.now() - w0
  const answered = page.waitForResponse((r) =>
    r.url().endsWith(`/api/admin/terminals/${id}/${command}`)
  )
  await page.evaluate(() => (window.__clickAt = performance.now()))
  await d.getByRole("button", { name: action }).click()
  const r = await answered
  await d.waitFor({ state: "detached", timeout: 15_000 })
  await ctx.waitFor(
    `${part} 뒤 줄에 「${want}」`,
    () => page.evaluate(() => window.__rowSeen !== null),
    { timeout: 10_000 }
  )
  // ms: 명령 응답 → 줄 · gap: 누르기 전 마지막 다시 받기 응답 → 명령 응답(무효화가 없으면 줄은 약 2초 - gap 뒤에 바뀜 — 가름의 여유)
  const { ms, gap } = await page.evaluate((command) => {
    const all = performance.getEntriesByType("resource")
    const e = all.filter((x) => x.name.endsWith(`/${command}`)).at(-1)
    const poll = all
      .filter(
        (x) =>
          new URL(x.name).pathname === "/api/admin/terminals" &&
          x.responseEnd < window.__clickAt
      )
      .at(-1)
    return {
      ms: e === undefined ? null : Math.round(window.__rowSeen - e.responseEnd),
      gap:
        e === undefined || poll === undefined
          ? null
          : Math.round(e.responseEnd - poll.responseEnd),
    }
  }, command)
  return { r, ms, gap, waited }
}

export async function run(ctx) {
  // 점검 10 — 브라우저 시간대를 한국과 다르게 열어 코드 남은 시간 · 마지막 갱신이 한국 시간인지 가른다(04-status 꼴 · 기계 시간대가 한국이면 가르지 못함)
  const { page, context } = await ctx.open({
    timezoneId: "America/Los_Angeles",
  })
  // 점검 11 진짜 오프라인 — 브라우저 오프라인은 열린 WebSocket을 닫지 않는다 → 연결을 붙잡아 두고 닫는다(06-status-states 꼴)
  let wsBlocked = false
  const sockets = new Set()
  await context.routeWebSocket(/\/mqtt$/, (ws) => {
    if (wsBlocked) {
      ws.close()
      return
    }
    sockets.add(ws)
    ws.onClose(() => sockets.delete(ws))
    ws.connectToServer()
  })
  const logs = []
  page.on("console", (m) => logs.push(m.text()))
  const creates = []
  page.on("request", (r) => {
    if (/\/api\/admin\/terminals$/.test(r.url()) && r.method() === "POST")
      creates.push(r.headers()["idempotency-key"])
  })
  await ctx.adminSignIn(page, ctx.base, "admin", "/terminals")
  const admin = await ctx.tokenOf(ctx.api, "admin")
  const st = await ctx.api.state(admin)
  const rooms = st.rooms.map((r) => r.name)

  // ── AD-42 표 · 빈 · 체험 단말 상세 ──
  const seed = await rowsMatch(ctx, page, "AD-42 시드")
  ctx.check(
    seed
      .map((t) => t.terminalId)
      .sort()
      .join() === [...ctx.SEED_TERMINALS].sort().join(),
    `AD-42 시드 단말 ${seed.map((t) => t.terminalId).join(" · ")}`
  )
  const empty = page.locator('[data-part="terminals-empty"]')
  await empty.waitFor()
  ctx.check(
    (await empty.innerText()).includes(
      "단말을 고르면 지정 방과 허용 기능을 볼 수 있습니다"
    ),
    "AD-42 빈 글"
  )
  await ctx.wide(ctx, page, "AD-42 A-3 빈")
  await ctx.goAdmin(page, "/terminals", "?terminal=kiosk-trial")
  {
    const detail = page.locator('[data-part="terminal-detail"]')
    const t = seed.find((x) => x.terminalId === "kiosk-trial")
    const text = (await detail.innerText()).replace(/\s+/g, " ")
    // 체험 단말 표시 · 지정 방은 단말 이름(「체험 단말 · 회의실 B 입구」)과 따로 — 이름이 두 글을 채워 표시 · 칸을 빼도 초록일 수 있었다(위반 주입 2026-12-19)
    ctx.check(
      text.replaceAll(t.name, "").includes("체험 단말"),
      "AD-42 체험 단말 표시 없음(이름 밖)"
    )
    ctx.check(
      text.includes("초기 데이터 고정 · 변경 불가"),
      "AD-42 「초기 데이터 고정 · 변경 불가」 없음"
    )
    const room = (await detailFields(page))["지정 방"]
    ctx.check(
      room === st.rooms.find((r) => r.id === t.roomId).name,
      `AD-42 상세 지정 방 칸 「${room}」`
    )
    for (const a of ["instant", "extend", "cancel"])
      ctx.check(
        ((await detail.locator(`[data-ability="${a}"]`).innerText()).trim() ===
          "됨") ===
          t.abilities[a],
        `AD-42 허용 기능 ${a}`
      )
    // 검토 빌드(데모 배포가 아님) — 체험 단말도 폐기 · 재발급이 열림(D-021 · 데모 배포 잠금은 12-demo-locks)
    ctx.check(
      !(await ctx.isLocked(page.locator('[data-part="revoke-open"]'))) &&
        !(await ctx.isLocked(page.locator('[data-part="reissue-open"]'))),
      "AD-48 검토 빌드인데 체험 단말 단추가 잠김"
    )
    await ctx.wide(ctx, page, "AD-42 체험 단말 상세")
    // 1280 상세 옆 목록 표가 칸 안에서 옆으로 밀리지 않음(장부 K-9 · layout3이 1280으로 돌려놓음)
    const over = await ctx.sideScroll(page, '[data-part="terminals-table"]')
    ctx.check(over === "", `AD-42 1280 상세 옆 단말 표 가로 넘침 ${over}`)
  }

  // ── AD-53 2 새로고침 뒤 고른 단말 유지 ──
  const trialName = seed.find((x) => x.terminalId === "kiosk-trial").name
  const trialShown = async () =>
    new URL(page.url()).searchParams.get("terminal") === "kiosk-trial" &&
    (await page.locator('[data-part="terminal-detail"]').count()) === 1 &&
    (await page.locator('[data-part="terminal-detail"]').innerText()).includes(
      trialName
    )
  await page.reload()
  await ctx.waitAdmin(page)
  await ctx.waitFor("AD-53 2 새로고침 뒤 고른 단말", trialShown)

  // ── AD-53 1 다른 화면 갔다 뒤로 · 앞으로 — 고른 단말 그대로 · 표 = 서버 ──
  await ctx.goAdmin(page, "/status")
  await page.goBack()
  await page.waitForURL((u) => new URL(u).pathname === "/terminals")
  await ctx.waitAdmin(page)
  await ctx.waitFor("AD-53 1 뒤로 온 뒤 고른 단말", trialShown)
  await rowsMatch(ctx, page, "AD-53 1 뒤로")
  await page.goForward()
  await page.waitForURL((u) => new URL(u).pathname === "/status")
  await ctx.waitAdmin(page)
  await page.goBack()
  await page.waitForURL((u) => new URL(u).pathname === "/terminals")
  await ctx.waitAdmin(page)

  // ── AD-53 11 요청 하나만 끊기 — 활성 연결 · 마지막 갱신을 다시 받는 요청 하나가 끊겨도 표 · 상세 값 그대로 ──
  {
    const snap = async () =>
      JSON.stringify({
        rows: (await ctx.adminRows(page, "terminals-table")).map(
          (r) => r.cells
        ),
        detail: await detailFields(page),
      })
    // 끊기 전 값은 서버와 같아진 뒤에 읽는다 — 앞 단계(새로 연 페이지)의 다시 받기가 아직 오는 중이면 그 응답이 값을 바꿔 끊김 탓처럼 보였다(파이어폭스 부하 10번 중 2번 · 2026-12-19)
    await rowsMatch(ctx, page, "AD-53 11 끊기 전")
    const before = await snap()
    // 끊긴 뒤 다음 다시 받기는 응답 전에 붙잡아 둔 채 읽는다 — 풀어 두면 다음 응답이 먼저 와 칸을 되살려, 끊김에 칸을 비우는 꼴을
    // 넣어도 초록이었다(위반 주입 2026-12-19)
    let cutOnce = 0
    let release
    const held = new Promise((r) => (release = r))
    await page.route("**/api/admin/status", async (route) => {
      cutOnce += 1
      if (cutOnce === 1) return route.abort("connectionreset")
      if (cutOnce === 2) await held
      return route.fallback()
    })
    await ctx.waitFor("AD-53 11 끊긴 요청 뒤 다음 요청", () => cutOnce >= 2, {
      timeout: 10_000,
    })
    const after = await snap()
    release()
    ctx.check(
      after === before,
      `AD-53 11 요청 하나가 끊기자 값이 바뀜 — ${before} → ${after}`
    )
    await page.unroute("**/api/admin/status")
  }

  // ── AD-53 11 진짜 오프라인 → 끊김 · 코드 발급 잠금 · 돌아오면 다시 맞춤 · 표 = 서버 ──
  wsBlocked = true
  await context.setOffline(true)
  for (const ws of sockets) await ws.close()
  await ctx.waitFor(
    "AD-53 11 오프라인 → 끊김",
    async () => ["offline", "local"].includes(await connMode(page)),
    { timeout: 10_000 }
  )
  ctx.check(
    await ctx.isLocked(page.locator('[data-part="issue-open"]')),
    "AD-53 11 오프라인인데 「등록 코드 발급」이 열림"
  )
  wsBlocked = false
  await context.setOffline(false)
  await ctx.waitAdmin(page, 45_000)
  await rowsMatch(ctx, page, "AD-53 11 돌아온 뒤")

  // ── AD-53 12 320 폭 · 확대 200%(640) ──
  await ctx.layout3(page, "AD-53 12 320 · 640", [320, 640])

  // ── AD-53 7 키보드만으로(자동 몫) — 「등록 코드 발급」 열기 · 초점이 대화상자 안 · 바닥 「취소」로 닫으면 여는 단추로 ──
  {
    await ctx.goAdmin(page, "/terminals")
    ctx.check(
      await tabTo(
        page,
        () => document.activeElement?.getAttribute("data-part") === "issue-open"
      ),
      `AD-53 7 Tab으로 「등록 코드 발급」에 닿지 않음 — ${[...new Set(tabTo.trail)].join(" → ")}`
    )
    await page.keyboard.press("Enter")
    const d = page.locator('[data-part="issue-dialog"]')
    await d.waitFor()
    const inside = () =>
      page.evaluate(
        () =>
          document
            .querySelector('[data-part="issue-dialog"]')
            ?.contains(document.activeElement) ?? false
      )
    await ctx.waitFor("AD-53 7 열면 초점이 대화상자 안", inside)
    ctx.check(
      await tabTo(
        page,
        () => document.activeElement?.textContent?.trim() === "취소",
        20
      ),
      `AD-53 7 Tab으로 「취소」에 닿지 않음 — ${[...new Set(tabTo.trail)].join(" → ")}`
    )
    await page.keyboard.press("Enter")
    await d.waitFor({ state: "detached" })
    await ctx.waitFor("AD-53 7 닫으면 초점이 여는 단추로", () =>
      page.evaluate(
        () => document.activeElement?.getAttribute("data-part") === "issue-open"
      )
    )
  }

  // ── AD-43 · AD-49 · AD-53 코드 발급 ──
  await ctx.goAdmin(page, "/terminals")
  // AD-53 지정 방 넷 — 대화상자 안 고르기 글이 잘리지 않음
  await page.locator('[data-part="issue-open"]').click()
  {
    const d = page.locator('[data-part="issue-dialog"]')
    await d.waitFor()
    const cut = await d
      .locator("label")
      .evaluateAll((ls) =>
        ls
          .filter((l) => l.scrollWidth > l.clientWidth + 1)
          .map((l) => l.textContent)
      )
    ctx.check(
      (await d.getByRole("radio").count()) === rooms.length,
      `AD-53 지정 방 ${await d.getByRole("radio").count()}개 · 서버 ${rooms.length}개`
    )
    ctx.check(cut.length === 0, `AD-53 잘린 글 ${cut.join(" · ")}`)
    await ctx.wide(ctx, page, "AD-43 코드 발급 대화상자")
    await d.getByRole("button", { name: "취소", exact: true }).click()
    await d.waitFor({ state: "detached" })
  }
  const roomC = st.rooms.find((r) => r.id === "room-c")
  // AD-53 40자는 두 층을 따로 본다 — 화면 칸이 자른 이름을 보내는지(보낸 본문) · 보낸 이름을 긴 이름으로 바꿔도 서버가 자르는지(응답).
  // 화면 칸이 자르면 서버의 자름을 빼도 응답이 40자라 초록이었다(위반 주입 2026-12-19)
  let typed
  const longer = async (route) => {
    const q = route.request()
    if (q.method() !== "POST") return route.fallback()
    const sent = q.postDataJSON()
    typed = sent.name
    return route.continue({
      postData: JSON.stringify({ ...sent, name: LONG_NAME }),
    })
  }
  await page.route("**/api/admin/terminals", longer)
  const { res, body: made } = await issue(ctx, page, {
    name: LONG_NAME,
    room: roomC.name,
    off: ["즉시 예약"],
  })
  await page.unroute("**/api/admin/terminals", longer)
  ctx.check(
    typed === LONG_NAME.slice(0, 40),
    `AD-53 화면 칸이 40자에서 자르지 않음 — 보낸 이름 ${typed?.length}자`
  )
  ctx.check(res.status() === 201, `AD-43 코드 발급 응답 ${res.status()}`)
  const shown = await codeShown(page)
  ctx.check(
    shown.code === made.registrationCode,
    "AD-43 보인 코드가 응답과 다름"
  )
  ctx.check(
    shown.made.includes(
      `등록 코드 ${made.registrationCode} 를 만들었습니다. 10분 안에 한 번 쓸 수 있습니다`
    ),
    `AD-43 만든 글 — ${shown.made}`
  )
  const until = ctx.hms(made.codeExpiresAt)
  ctx.check(
    /^(9분 \d{1,2}초|10분 0초) 남음 · /.test(shown.due) &&
      shown.due.endsWith(`${until}까지`),
    `AD-43 · AD-53 남은 시간(한국 시간) — ${shown.due} · 기대 …${until}까지`
  )
  ctx.check(
    (await shown.dialog
      .getByRole("button", { name: /등록 코드 복사/ })
      .count()) === 1,
    "AD-43 복사 단추 없음"
  )
  ctx.check(
    shown.text.includes(
      "등록했습니다. 서버가 재시작되면 이 단말 등록이 사라집니다"
    ),
    "AD-50 등록 경고 글 없음"
  )
  ctx.check(
    made.terminal.name === LONG_NAME.slice(0, 40),
    `AD-53 서버가 40자에서 자르지 않음(보낸 이름 ${LONG_NAME.length}자) — ${made.terminal.name}`
  )
  if (ctx.engine === "chromium") {
    await context.grantPermissions(["clipboard-read", "clipboard-write"])
    await shown.dialog.getByRole("button", { name: /등록 코드 복사/ }).click()
    const clip = await page.evaluate(() => navigator.clipboard.readText())
    ctx.check(clip === made.registrationCode, "AD-43 복사한 글이 코드가 아님")
  }
  await ctx.wide(ctx, page, "AD-43 코드 대화상자")
  ctx.check(
    !(await stored(page, made.registrationCode)),
    "AD-43 코드가 브라우저 저장소에 남음"
  )
  await closeCode(page)
  ctx.check(
    !(await ctx.bodyText(page)).includes(made.registrationCode),
    "AD-43 닫은 뒤에도 코드가 보임"
  )
  ctx.check(
    !(await stored(page, made.registrationCode)),
    "AD-43 닫은 뒤 코드가 저장소에 남음"
  )
  ctx.check(
    !logs.some((l) => l.includes(made.registrationCode)),
    "AD-43 코드가 콘솔에 찍힘"
  )
  const id = made.terminal.terminalId
  await rowsMatch(ctx, page, "AD-43 새 단말")

  // ── AD-49 상세 · 키오스크 권한 ──
  await ctx.goAdmin(page, "/terminals", `?terminal=${id}`)
  {
    const detail = page.locator('[data-part="terminal-detail"]')
    const room = (await detailFields(page))["지정 방"]
    ctx.check(room === roomC.name, `AD-49 상세 지정 방 칸 「${room}」`)
    const marks = {}
    for (const a of ["instant", "extend", "cancel"])
      marks[a] = (
        await detail.locator(`[data-ability="${a}"]`).innerText()
      ).trim()
    ctx.check(
      marks.instant === "안 됨" &&
        marks.extend === "됨" &&
        marks.cancel === "됨",
      `AD-49 허용 기능 ${JSON.stringify(marks)}`
    )
    ctx.check(
      (await detail.innerText()).includes(LONG_NAME.slice(0, 40)),
      "AD-53 상세 이름(40자)"
    )
    await ctx.wide(ctx, page, "AD-49 · AD-53 새 단말 상세")
  }
  const reg = await register(ctx, made.registrationCode)
  ctx.check(reg.status === 200, `AD-44 등록 응답 ${reg.status}`)
  const instant = await ctx.adminCall(
    ctx.sim.simUrl,
    "POST",
    "/kiosk/reservations",
    {
      token: reg.body.token,
      body: { minutes: 30 },
    }
  )
  ctx.check(
    instant.status === 403,
    `AD-49 즉시 예약을 끈 단말인데 ${instant.status}`
  )
  ctx.note(
    `AD-49 즉시 예약 끈 단말 → POST /api/kiosk/reservations ${instant.status} ${instant.body?.code}`
  )

  // ── AD-44 등록됨 · 활성 연결 1 ──
  let link = await ctx.mqttLink(ctx.sim.simUrl, reg.body.token)
  await ctx.waitFor("AD-44 목록 등록됨 · 활성 연결 1", async () => {
    const r = (await ctx.adminRows(page, "terminals-table")).find(
      (x) => x.id === id
    )
    return r?.cells?.["상태"] === "등록됨" && r.cells["활성 연결"] === "1개"
  })
  await rowsMatch(ctx, page, "AD-44 등록 뒤")

  // ── AD-45 한 번 쓴 코드 다시 · 10분 지난 코드(크롬) ──
  if (ctx.engine === "chromium") {
    const again = await register(ctx, made.registrationCode)
    ctx.check(
      again.status === 401 && again.body?.code === "BAD_CODE",
      `AD-45 쓴 코드 다시 ${again.status} ${again.body?.code}`
    )
    const fresh = await ctx.adminCall(
      ctx.sim.simUrl,
      "POST",
      "/admin/terminals",
      {
        token: await ctx.tokenOf(ctx.api, "admin"),
        body: {
          roomId: "room-d",
          abilities: { instant: true, extend: true, cancel: true },
        },
        key: `ad45-${Date.now()}`,
      }
    )
    await ctx.api.shift(10 * 60_000 + 1_000)
    const late = await register(ctx, fresh.body.registrationCode)
    ctx.check(
      late.status === 401 && late.body?.code === "BAD_CODE",
      `AD-45 10분 지난 코드 ${late.status} ${late.body?.code}`
    )
    ctx.note(
      `AD-45 쓴 코드 다시 → ${again.status} ${again.body?.code} · 시계 +10분 1초 → ${late.status} ${late.body?.code} 「${late.body?.detail}」`
    )
    await ctx.waitAdmin(page, 30_000)
  }

  // ── AD-46 · AD-62 폐기 ──
  {
    const t0 = Date.now()
    // 끊긴 때는 줄 기다림과 따로 잰다(rowAfter가 줄을 기다리는 동안에도)
    const closedAt = ctx
      .waitFor("AD-46 단말 연결이 끊김", () => link.state.closed, {
        timeout: 30_000,
      })
      .then(
        () => Date.now(),
        (e) => e
      )
    const {
      r,
      ms: rowMs,
      gap: rowGap,
      waited,
    } = await rowAfter(ctx, page, {
      id,
      part: "revoke",
      action: "폐기하기",
      command: "revoke",
      want: "폐기됨",
    })
    const { disconnected } = await r.json()
    ctx.check(
      rowMs !== null && rowMs <= ROW_AFTER_MS,
      `AD-46 폐기 응답 뒤 목록 줄 「폐기됨」까지 ${rowMs}ms(기준 ${ROW_AFTER_MS}ms — 목록 무효화)`
    )
    const closed = await closedAt
    if (closed instanceof Error) throw closed
    const ms = closed - t0 - waited
    ctx.check(
      r.status() === 200 && disconnected === 1,
      `AD-46 응답 ${r.status()} · 끊음 ${disconnected}`
    )
    ctx.check(
      link.state.reason === 0x98,
      `AD-46 DISCONNECT ${link.state.reason}(기대 0x98)`
    )
    const outcome = page.locator('[data-part="revoked"]')
    await outcome.waitFor()
    ctx.check(
      (await outcome.innerText()).includes(
        `폐기했습니다. 활성 연결 ${disconnected}개를 끊었습니다`
      ),
      "AD-46 결과 글"
    )
    const refresh = await ctx.adminCall(
      ctx.sim.simUrl,
      "POST",
      "/terminal/refresh",
      {
        body: { refreshCredential: reg.body.refreshCredential },
      }
    )
    ctx.check(
      refresh.status === 401 &&
        refresh.body?.code === "TERMINAL_NOT_REGISTERED",
      `AD-46 갱신 ${refresh.status} ${refresh.body?.code}`
    )
    await ctx.waitFor("AD-46 상세 폐기됨", async () =>
      (await page.locator('[data-part="terminal-state"]').innerText()).includes(
        "폐기됨"
      )
    )
    await rowsMatch(ctx, page, "AD-46 폐기 뒤")
    await ctx.wide(ctx, page, "AD-46 폐기 뒤")
    ctx.note(
      `AD-46 「폐기」 누름(확인 대화상자 열고 「폐기하기」까지) → 단말 연결 끊김 ${ms}ms(DISCONNECT 0x${link.state.reason?.toString(16)}) · 갱신 ${refresh.status} ${refresh.body?.code} · 응답 뒤 목록 줄 「폐기됨」 ${rowMs}ms(앞 다시 받기 → 응답 ${rowGap}ms)`
    )
  }

  // ── AD-47 재발급 — 폐기된 단말 → 새 코드 → 다시 등록 → 연결 → 재발급(연결 끊김 · 앞 자격 401) → 새 코드로 같은 단말 ──
  {
    const first = page.waitForResponse((r) =>
      r.url().endsWith(`/api/admin/terminals/${id}/reissue`)
    )
    await confirmIn(page, "reissue", "재발급")
    const c1 = await (await first).json()
    const s1 = await codeShown(page)
    ctx.check(s1.code === c1.registrationCode, "AD-47 새 코드가 응답과 다름")
    await closeCode(page)
    const reg2 = await register(ctx, c1.registrationCode)
    ctx.check(
      reg2.status === 200 && reg2.body.terminal.terminalId === id,
      `AD-47 새 코드 등록 ${reg2.status}`
    )
    link = await ctx.mqttLink(ctx.sim.simUrl, reg2.body.token)
    await ctx.waitFor("AD-47 다시 등록됨 · 연결 1", async () => {
      const r = (await ctx.adminRows(page, "terminals-table")).find(
        (x) => x.id === id
      )
      return r?.cells?.["상태"] === "등록됨" && r.cells["활성 연결"] === "1개"
    })
    const {
      r: second,
      ms: reissueMs,
      gap: reissueGap,
    } = await rowAfter(ctx, page, {
      id,
      part: "reissue",
      action: "재발급",
      command: "reissue",
      want: "0개",
    })
    const c2 = await second.json()
    ctx.check(
      reissueMs !== null && reissueMs <= ROW_AFTER_MS,
      `AD-47 재발급 응답 뒤 목록 줄 활성 연결 「0개」까지 ${reissueMs}ms(기준 ${ROW_AFTER_MS}ms — 목록 무효화)`
    )
    await codeShown(page)
    ctx.check(c2.disconnected === 1, `AD-47 재발급 끊음 ${c2.disconnected}`)
    await ctx.waitFor("AD-47 연결 끊김", () => link.state.closed)
    ctx.check(
      (await page.locator('[data-part="reissued"]').innerText()).includes(
        `새 등록 코드를 발급했습니다. 활성 연결 ${c2.disconnected}개를 끊었습니다`
      ),
      "AD-47 결과 글"
    )
    await closeCode(page)
    const old = await ctx.adminCall(
      ctx.sim.simUrl,
      "POST",
      "/terminal/refresh",
      {
        body: { refreshCredential: reg2.body.refreshCredential },
      }
    )
    ctx.check(old.status === 401, `AD-47 앞 갱신 자격 ${old.status}`)
    const reg3 = await register(ctx, c2.registrationCode)
    ctx.check(
      reg3.status === 200 && reg3.body.terminal.terminalId === id,
      `AD-47 새 코드로 다시 ${reg3.status}`
    )
    await rowsMatch(ctx, page, "AD-47 다시 등록 뒤")
    ctx.note(
      `AD-47 재발급 → 끊음 ${c2.disconnected} · 앞 자격 ${old.status} ${old.body?.code} · 새 코드로 같은 단말 ${id} · 응답 뒤 목록 줄 「0개」 ${reissueMs}ms(앞 다시 받기 → 응답 ${reissueGap}ms)`
    )
  }

  // ── AD-53 9 15분 토큰이 끝난 뒤 코드 발급 → 새 토큰으로 같은 키 한 번 다시 · 코드가 보임 ──
  // 누른 POST를 붙잡아 둔 채 시계를 옮기고 풀어 옛 토큰이 서버에 닿게 한다(08 AD-41 9 · web 48 점검 9 꼴)
  {
    await ctx.goAdmin(page, "/terminals")
    const sent = []
    let made9
    const onSent = (r) => {
      const q = r.request()
      if (!/\/api\/admin\/terminals$/.test(r.url()) || q.method() !== "POST")
        return
      sent.push({ status: r.status(), key: q.headers()["idempotency-key"] })
      if (r.status() === 201) made9 = r.json()
    }
    page.on("response", onSent)
    let held = true
    let arrived
    const seen = new Promise((r) => (arrived = r))
    let go
    const gate = new Promise((r) => (go = r))
    const hold = async (route) => {
      if (route.request().method() === "POST" && held) {
        held = false
        arrived()
        await gate
      }
      await route.fallback().catch(() => {})
    }
    await page.route("**/api/admin/terminals", hold)
    const n0 = (await terminalsOf(ctx)).length
    await page.locator('[data-part="issue-open"]').click()
    const dialog = page.locator('[data-part="issue-dialog"]')
    await dialog.waitFor()
    await dialog
      .getByRole("radio", { name: rooms[1], exact: true })
      .locator("xpath=ancestor::label[1]")
      .click()
    await dialog.getByRole("button", { name: "코드 만들기" }).click()
    await seen
    await ctx.api.shift(15 * 60_000 + 5_000)
    go()
    await ctx
      .waitFor(
        "AD-53 9 만료 뒤 코드 발급 성공",
        () => sent.some((x) => x.status === 201),
        { timeout: 20_000 }
      )
      .catch((e) => {
        throw new Error(`${e.message} — POST ${JSON.stringify(sent)}`)
      })
    const body = await made9
    await page.unroute("**/api/admin/terminals", hold)
    page.off("response", onSent)
    ctx.check(
      sent.length === 2 &&
        sent[0].status === 401 &&
        sent[1].status === 201 &&
        sent[0].key === sent[1].key,
      `AD-53 9 POST ${JSON.stringify(sent)}(기대 401 → 새 토큰 → 같은 키로 201)`
    )
    const n1 = (await terminalsOf(ctx)).length
    ctx.check(n1 === n0 + 1, `AD-53 9 단말 +${n1 - n0}(기대 +1)`)
    const shown9 = await codeShown(page)
    ctx.check(
      shown9.code === body.registrationCode,
      "AD-53 9 보인 코드가 응답과 다름"
    )
    await closeCode(page)
    await ctx.waitAdmin(page, 30_000)
    ctx.note(
      `AD-53 9 POST를 붙잡은 채 시계 +15분 5초 → ${sent.map((x) => x.status).join(" → ")} · 같은 키 · 단말 +${n1 - n0} · 코드 대화상자 보임`
    )
  }

  // ── AD-52 코드 만들기 두 번 · 이미 폐기된 단말(크롬) ──
  if (ctx.engine === "chromium") {
    await ctx.goAdmin(page, "/terminals")
    const n0 = (await terminalsOf(ctx)).length
    creates.length = 0
    await issue(ctx, page, { room: rooms[0] }, "dblclick")
    await codeShown(page)
    await closeCode(page)
    const n1 = (await terminalsOf(ctx)).length
    ctx.check(n1 === n0 + 1, `AD-52 두 번 눌러 단말 ${n1 - n0}개(기대 1)`)
    ctx.check(
      new Set(creates).size === 1,
      `AD-52 키 ${new Set(creates).size}개`
    )
    // 응답만 끊김 → 같은 입력으로 다시 「코드 만들기」 → 같은 키 · 단말 하나
    // 두 번 누름은 처리 중 잠금으로 요청이 하나뿐이라 키를 매번 새로 만들어도 초록이었다(위반 주입 2026-12-19) — 키가 쓰이는 길(끊김 뒤 다시)을 본다
    {
      creates.length = 0
      const m0 = (await terminalsOf(ctx)).length
      let cut = 0
      await page.route("**/api/admin/terminals", async (route) => {
        if (route.request().method() !== "POST") return route.fallback()
        cut += 1
        if (cut === 1) {
          await route.fetch() // 서버는 처리함
          await route.abort("connectionreset") // 응답만 끊김
        } else await route.fallback()
      })
      await page.locator('[data-part="issue-open"]').click()
      const dialog = page.locator('[data-part="issue-dialog"]')
      await dialog.waitFor()
      const labelOf = (input) => input.locator("xpath=ancestor::label[1]")
      await labelOf(
        dialog.getByRole("radio", { name: rooms[0], exact: true })
      ).click()
      await dialog.getByRole("button", { name: "코드 만들기" }).click()
      await ctx.waitFor("AD-52 끊긴 응답 → 실패 글", async () =>
        (await dialog.innerText()).includes("등록 코드를 만들지 못했습니다")
      )
      await dialog.getByRole("button", { name: "코드 만들기" }).click()
      await codeShown(page)
      await closeCode(page)
      await page.unroute("**/api/admin/terminals")
      const m1 = (await terminalsOf(ctx)).length
      ctx.check(
        creates.length === 2 && new Set(creates).size === 1 && m1 === m0 + 1,
        `AD-52 끊김 뒤 다시 — POST ${creates.length}번 · 키 ${new Set(creates).size}개 · 단말 +${m1 - m0}(기대 2번 · 같은 키 하나 · 단말 +1)`
      )
      ctx.note(
        `AD-52 응답만 끊음 → 다시 코드 만들기: POST ${creates.length}번 · 키 ${new Set(creates).size}개 · 단말 +${m1 - m0}`
      )
    }
    // 다른 문맥이 먼저 폐기 — 이 화면은 아직 「등록됨」을 들고 있게(2초 다시 받기를 폐기 전 목록으로 붙잡음) · 확인을 누를 때 붙잡음을 푼다
    const staleList = { terminals: await terminalsOf(ctx) }
    let stale = true
    await page.route("**/api/admin/terminals", (route) =>
      stale && route.request().method() === "GET"
        ? route.fulfill({ json: staleList })
        : route.fallback()
    )
    await ctx.adminCall(
      ctx.sim.simUrl,
      "POST",
      `/admin/terminals/${id}/revoke`,
      {
        token: await ctx.tokenOf(ctx.api, "admin"),
        key: `ad52-${Date.now()}`,
      }
    )
    await ctx.goAdmin(page, "/terminals", `?terminal=${id}`)
    ctx.check(
      (await page.locator('[data-part="terminal-state"]').innerText()).includes(
        "등록됨"
      ),
      "AD-52 붙잡은 목록인데 이미 폐기됨으로 보임"
    )
    await page.locator('[data-part="revoke-open"]').click()
    const d = page.locator('[data-part="revoke-dialog"]')
    await d.waitFor()
    stale = false
    await d.getByRole("button", { name: "폐기하기" }).click()
    await d.waitFor({ state: "detached", timeout: 15_000 })
    const info = page.locator('[data-part="already-revoked"]')
    await info.waitFor()
    ctx.check(
      (await info.innerText()).includes("다른 관리자가 이미 폐기한 단말입니다"),
      "AD-52 이미 폐기 안내"
    )
    await page.unroute("**/api/admin/terminals")
    await ctx.waitFor("AD-52 폐기됨으로 다시 그림", async () =>
      (await page.locator('[data-part="terminal-state"]').innerText()).includes(
        "폐기됨"
      )
    )
    ctx.note(
      `AD-52 코드 만들기 두 번 → POST ${creates.length}번 · 키 ${new Set(creates).size}개 · 단말 +${n1 - n0}`
    )
  }

  // ── AD-50 처음 상태로 뒤 시드에 없는 단말이 사라짐 ──
  const extra = (await terminalsOf(ctx)).filter((t) => !t.seed).length
  await ctx.api.adminReset(await ctx.tokenOf(ctx.api, "admin"))
  const gone = page.locator('[data-part="terminals-gone"]')
  await gone.waitFor({ timeout: 20_000 })
  ctx.check(
    (await gone.innerText()).includes(
      `서버가 재시작되어 초기 데이터에 없는 단말 ${extra}개가 사라졌습니다`
    ),
    `AD-50 사라짐 글(기대 ${extra}개) — ${await gone.innerText()}`
  )
  await ctx.waitAdmin(page, 30_000)
  const after = await rowsMatch(ctx, page, "AD-50 시드만")
  ctx.check(
    after.length === ctx.SEED_TERMINALS.length,
    `AD-50 처음 상태로 뒤 단말 ${after.length}개(시드 ${ctx.SEED_TERMINALS.length})`
  )
  await ctx.wide(ctx, page, "AD-50 사라짐")
  await link.close()
}
