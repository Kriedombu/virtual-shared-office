// 판정 표 11 KI-7 · KI-10 · KI-11 · KI-23 · KI-25 · KI-34 · KI-36 2 — 등록 코드로 처음 등록 · 저장소 · 새로고침 · 새 탭 · 거절(엔진 셋 +고정)
// KI-10 관리자 REST가 코드를 내줌(AD-43과 같은 연산) → K-1 코드 칸 + 「등록」 → 200(단말 토큰 15분 · 갱신 자격 30일) → K-2(맡은 방)
// KI-23 저장소 — sessionStorage에 갱신 자격 하나 · 단말 토큰은 어디에도 없음 · localStorage · 쿠키 · IndexedDB 비어 있음
// KI-36 2 새로고침 → 갱신 자격으로 K-2 · KI-25 새 탭(새 문맥) → K-1
// KI-11 틀린 코드 · 한 번 쓴 코드 · 10분 지난 코드 → 「이 등록 코드는 쓸 수 없습니다」 · 코드가 콘솔 · 저장소에 남지 않음
// KI-34 서버에 닿지 않음 → 「서버에 연결할 수 없습니다 …」 · 로컬로 들어가는 길 없음 · KI-7 /api/state 예약이 키오스크 꼴 · 사람 토큰이면 그리지 않고 K-1
export const name =
  "KI-10 · KI-11 · KI-23 · KI-25 · KI-34 등록 코드 · 저장소 · 거절"

const MIN = 60_000

export async function run(ctx) {
  const { terminal, code } = await ctx.issueTerminal(ctx, "room-c", {
    name: "E2E 회의실 C 입구",
  })
  const { page } = await ctx.kioskOpen(ctx, "door")
  const consoleText = []
  page.on("console", (m) => consoleText.push(m.text()))
  const refreshes = []
  page.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/terminal/refresh")
      refreshes.push(Date.now())
  })
  let stateBody
  page.on("response", async (r) => {
    if (new URL(r.url()).pathname === "/api/state" && r.status() === 200)
      stateBody = await r.json().catch(() => undefined)
  })
  await page.goto(`${ctx.base}/`)
  await ctx.waitStart(page)
  const registered = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/terminal/register"
  )
  await ctx.registerCode(page, ctx.base, code)
  const reg = await registered
  ctx.check(reg.status() === 200, `KI-10 등록 → ${reg.status()}`)
  const body = await reg.json()
  const now = await ctx.serverNow(ctx.api)
  const ttl = Date.parse(body.expiresAt) - now
  const refreshTtl = Date.parse(body.refreshExpiresAt) - now
  ctx.check(
    ttl > 14 * MIN && ttl <= 15 * MIN,
    `KI-10 단말 토큰 ${Math.round(ttl / 1000)}초(기대 15분)`
  )
  ctx.check(
    refreshTtl > 29.9 * 24 * 60 * MIN && refreshTtl <= 30 * 24 * 60 * MIN,
    `KI-10 갱신 자격 ${Math.round(refreshTtl / 86_400_000)}일(기대 30일)`
  )
  const dv = await ctx.doorView(page)
  ctx.check(dv.room === "회의실 C", `KI-10 K-2 맡은 방 「${dv.room}」`)
  ctx.check(
    body.terminal.terminalId === terminal.terminalId,
    "KI-10 등록한 단말이 다름"
  )
  await ctx.fixedSize(ctx, page, "KI-10 K-2(등록 단말)", "door", {
    oneScreen: true,
  })

  // ── KI-7 붙은 토큰의 역할 — /api/state 예약이 키오스크 꼴(mine 있음 · 사람 칸 없음) ──
  ctx.check(stateBody !== undefined, "KI-7 /api/state 응답을 받지 못함")
  ctx.check(
    stateBody.reservations.length > 0 &&
      stateBody.reservations.every(
        (r) => typeof r.mine === "boolean" && !("createdBy" in r)
      ),
    `KI-7 /api/state 예약이 키오스크 꼴이 아님 — ${JSON.stringify(stateBody.reservations[0])}`
  )

  // ── KI-23 저장소 ──
  const st = await ctx.kioskStorage(page)
  const values = [
    ...Object.values(st.local),
    ...Object.values(st.session),
  ].join("\n")
  ctx.check(
    Object.keys(st.session).join(",") === ctx.KIOSK_REFRESH_KEY &&
      st.session[ctx.KIOSK_REFRESH_KEY] === body.refreshCredential,
    `KI-23 sessionStorage가 갱신 자격 하나가 아님 — ${Object.keys(st.session).join(",")}`
  )
  ctx.check(
    Object.keys(st.local).length === 0 &&
      st.cookies.length === 0 &&
      st.dbs.length === 0,
    `KI-23 localStorage · 쿠키 · IndexedDB — ${JSON.stringify({ local: Object.keys(st.local), cookies: st.cookies, dbs: st.dbs })}`
  )
  ctx.check(!values.includes(body.token), "KI-23 단말 토큰이 저장소에 있음")
  ctx.check(!values.includes(code), "KI-11 등록 코드가 저장소에 남음")
  ctx.check(
    !consoleText.some((t) => t.includes(code) || t.includes(body.token)),
    "KI-11 등록 코드 · 토큰이 콘솔에 찍힘"
  )

  // ── KI-36 2 새로고침 → 같은 탭에서 갱신 자격으로 K-2 ──
  const r0 = refreshes.length
  await page.reload()
  await ctx.waitKiosk(page)
  ctx.check(
    refreshes.length - r0 === 1,
    `KI-36 2 새로고침 뒤 갱신 ${refreshes.length - r0}번(기대 1)`
  )
  ctx.check(
    (await ctx.doorView(page)).room === "회의실 C",
    "KI-36 2 새로고침 뒤 K-2가 아님"
  )

  // ── KI-25 새 탭(새 문맥) → K-1 ──
  const fresh = await ctx.kioskOpen(ctx, "door")
  await fresh.page.goto(`${ctx.base}/`)
  await ctx.waitStart(fresh.page)
  ctx.check(
    (await fresh.page.locator('[data-part="start-rejection"]').count()) === 0,
    "KI-25 새 탭 K-1에 거절 글이 보임"
  )

  // ── KI-11 거절 — 틀린 코드 · 한 번 쓴 코드 ──
  const bad = fresh.page
  const rejection = bad.locator('[data-part="start-rejection"]')
  const tryCode = async (c, where) => {
    const res = bad.waitForResponse(
      (r) => new URL(r.url()).pathname === "/api/terminal/register"
    )
    await ctx.registerCode(bad, ctx.base, c, { wait: false })
    const r = await res
    const b = await r.json().catch(() => ({}))
    ctx.check(
      r.status() === 401 && b.code === "BAD_CODE",
      `${where} → ${r.status()} ${b.code}`
    )
    await ctx.waitFor(
      `${where} 거절 글`,
      async () =>
        (await rejection.count()) === 1 &&
        (await rejection.innerText()).includes("이 등록 코드는 쓸 수 없습니다")
    )
  }
  await tryCode("ZZZZ9999", "KI-11 틀린 코드")
  await ctx.fixedSize(ctx, bad, "KI-34 K-1 거절", "door")
  await tryCode(code, "KI-11 한 번 쓴 코드")
  const st2 = await ctx.kioskStorage(bad)
  ctx.check(
    Object.keys(st2.session).length === 0 &&
      Object.keys(st2.local).length === 0,
    `KI-11 거절 뒤 저장소 — ${JSON.stringify(st2)}`
  )

  // ── KI-34 서버에 닿지 않음 — 로컬로 가는 길 없음 ──
  await bad.route("**/api/terminal/register", (r) =>
    r.abort("connectionrefused")
  )
  const late = await ctx.issueTerminal(ctx, "room-d")
  await ctx.registerCode(bad, ctx.base, late.code, { wait: false })
  await ctx.waitFor("KI-34 닿지 않음 글", async () =>
    (await rejection.innerText()).includes(
      "서버에 연결할 수 없습니다. 무료 서버가 깨어나는 데 1분쯤 걸릴 수 있습니다"
    )
  )
  ctx.check(
    (await bad.locator('[data-part="connection"]').count()) === 0 &&
      !(await bad.locator("body").innerText()).includes("로컬 시뮬레이션"),
    "KI-34 K-1에서 로컬 시뮬레이션으로 들어감"
  )
  await bad.unroute("**/api/terminal/register")

  // ── KI-11 10분 지난 코드(시계 건너뛰기) ──
  await ctx.api.shift(10 * MIN + 5_000)
  await tryCode(late.code, "KI-11 10분 지난 코드")

  // ── KI-7 사람 계정 토큰 — 키오스크 화면을 그리지 않고 K-1 ──
  const person = await ctx.api.login("demo-user")
  const p = await ctx.kioskOpen(ctx, "door")
  await p.page.route("**/api/terminal/trial", (r) =>
    r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        token: person.token,
        expiresAt: person.expiresAt,
        generation: person.generation,
        terminal: {
          terminalId: "kiosk-trial",
          name: "체험 단말(회의실 B 입구)",
          roomId: "room-b",
          kind: "door",
          floorId: "f3",
          trial: true,
          seed: true,
          revoked: false,
          abilities: { instant: true, extend: true, cancel: true },
          lastRefreshedAt: null,
        },
      }),
    })
  )
  await p.page.goto(`${ctx.base}/`)
  await ctx.waitStart(p.page)
  await p.page.getByRole("button", { name: ctx.TRIAL_BUTTON.door }).click()
  const pr = p.page.locator('[data-part="start-rejection"]')
  await ctx.waitFor(
    "KI-7 사람 토큰 → K-1 「단말 등록이 없습니다」",
    async () =>
      (await pr.count()) === 1 &&
      (await pr.innerText()).includes("단말 등록이 없습니다")
  )
  ctx.check(
    (await p.page.locator('[data-part="band"]').count()) === 0,
    "KI-7 사람 토큰으로 K-2를 그림"
  )
  ctx.note(
    `KI-10 ${terminal.terminalId} 등록 · 토큰 ${Math.round(ttl / 1000)}초 · 갱신 자격 ${Math.round(refreshTtl / 86_400_000)}일 · KI-11 시계 +10분 5초 뒤 코드 거절`
  )
}
