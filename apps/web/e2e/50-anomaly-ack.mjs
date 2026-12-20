// 판정 표 07 W1-58 · W1-34 · W1-43(확인 403) — 이상 확인(엔진 셋 +3폭)
// W1-58 확인할 수 있는 역할(관리자 · 맡은 구역 기기의 운영자 — 사람이 정할 것 13번)에게만 확인하지 않은 줄마다 「확인」 단추
//   → POST /api/anomalies/{id}/ack(Idempotency-Key) · 두 번 눌러도 요청 하나 · 성공하면 그 줄에 「확인 · 이름(역할) · hh:mm:ss」(한국 시간)와 단추가 사라짐
//   · 다른 문맥(운영자 · 일반 사용자)에도 다시 받기 한 번(2초) 안에 같은 표시 · 확인해도 값이 돌아올 때까지 「지금」에 남음
//   · 응답만 끊김(route.fetch() 뒤 route.abort("connectionreset") — 서버는 처리함) → 그 줄 아래 까닭 + 「다시 시도」 → 같은 Idempotency-Key
//   · 브라우저 시간대 America/Los_Angeles 문맥에서도 확인 시각이 한국 시간 · 일반 사용자 화면에 단추 없음
// W1-43 확인 403(그리는 사이 권한이 바뀐 때 — page.route로 403) → 「이 기기의 이상을 확인할 권한이 없습니다」 · 모드 그대로 · 다시 시도 없음
export const name = "W1-58 · W1-34 · W1-43 이상 확인"

const ROOM_A = "room-a-env" // 동쪽 구역 — 운영자가 맡음 · 일반 사용자가 예약한 방
const ROOM_C = "room-c-env" // 서쪽 구역 — 운영자가 맡지 않음 · 일반 사용자가 예약한 방
const LOUNGE = "lounge-env-1"

const row = (page, deviceId) =>
  page.locator(`[data-part="anomalies-now"] [data-device="${deviceId}"]`)
const rowText = async (page, deviceId) =>
  (await row(page, deviceId).count()) === 0
    ? ""
    : (await row(page, deviceId).first().textContent()).replace(/\s+/g, " ")
const ackButton = (page, deviceId) =>
  row(page, deviceId).locator('[data-part="anomaly-ack"]')

/** 이 페이지가 보낸 확인 요청(주소 · Idempotency-Key) */
function ackRequests(page) {
  const sent = []
  page.on("request", (r) => {
    if (/\/api\/anomalies\/[^/]+\/ack$/.test(r.url()) && r.method() === "POST")
      sent.push({ url: r.url(), key: r.headers()["idempotency-key"] })
  })
  return sent
}

/**
 * 다시 받기 기록(페이지가 뜨기 전에 건다 — 앱은 클라이언트를 만들 때 전역 fetch를 묶음 · live.ts) — 이 페이지의
 * `GET /api/anomalies` 응답마다 보낸 때 · 받은 때(Date.now — Node와 같은 벽시계. performance.now는 문서마다 0점이 달라
 * 페이지가 새 문서가 되면 Node에서 잰 확인 시각과 견줄 수 없음) · 그 응답에 기기의 확인이 들었는가, 그리고 그 기기 줄에
 * 「확인 · 이름(관리자) · 시각」이 처음 보인 때와 그때까지 받은 응답 수(MutationObserver — 그 자리에서 적음).
 * W1-58 「다시 받기 한 번(2초) 안에」를 벽시계가 아니라 횟수로 잰다 — 느린 실행기(CI firefox 타이머 늦음 p95 최대 1.2초)에서는
 * 2초 주기 자체가 늦게 깨어 벽시계 3초가 앱 동작이 아니라 기계 속도를 쟀다(CI 4de383e · 검증기록 07)
 */
async function watchRefetch(page, deviceId) {
  await page.addInitScript((deviceId) => {
    const list = []
    window.__w158 = { list, shown: null }
    const base = window.fetch.bind(window)
    window.fetch = async (input, init) => {
      const url = new URL(
        typeof input === "string" ? input : (input.url ?? String(input)),
        location.href
      )
      const method = (init?.method ?? input?.method ?? "GET").toUpperCase()
      if (url.pathname !== "/api/anomalies" || method !== "GET")
        return base(input, init)
      const start = Date.now()
      const res = await base(input, init)
      const entry = { start, end: Date.now(), hasAck: null }
      list.push(entry)
      res
        .clone()
        .json()
        .then((b) => {
          entry.hasAck = (b.anomalies ?? []).some(
            (a) => a.deviceId === deviceId && a.resolvedAt === null && a.ack
          )
        })
        .catch(() => {
          entry.hasAck = false
        })
      return res
    }
    const look = () => {
      if (window.__w158.shown !== null) return
      const row = document.querySelector(
        `[data-part="anomalies-now"] [data-device="${deviceId}"]`
      )
      if (
        row !== null &&
        /확인 · .+\(관리자\) · \d{2}:\d{2}:\d{2}/.test(
          row.textContent.replace(/\s+/g, " ")
        )
      )
        window.__w158.shown = { at: Date.now(), n: list.length }
    }
    new MutationObserver(look).observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
    })
  }, deviceId)
}

export async function run(ctx) {
  await ctx.calmValues(ctx.api)
  const adminToken = await ctx.tokenOf(ctx.api, "admin")
  const pm25 = ctx.THRESHOLDS.pm25.max + 30
  const temperature = ctx.THRESHOLDS.temperature.max + 3
  await ctx.api.setValues(ROOM_A, { pm25 })
  await ctx.api.setValues(ROOM_C, { pm25 })
  await ctx.api.setValues(LOUNGE, { temperature })

  const pages = {}
  for (const role of ["admin", "operator", "user"]) {
    const { page } = await ctx.open()
    if (role !== "admin") await watchRefetch(page, ROOM_A)
    await ctx.signIn(page, ctx.base, role)
    await ctx.openAnomalies(page)
    pages[role] = page
  }
  const { admin, operator, user } = pages
  await ctx.waitFor("W1-58 세 문맥에 이상 줄", async () =>
    (
      await Promise.all([admin, operator, user].map((p) => rowText(p, ROOM_A)))
    ).every((t) => t.includes("기준 초과"))
  )

  // ── 단추가 보이는 역할 · 기기(사람이 정할 것 13번) ──
  ctx.check(
    (await ackButton(admin, ROOM_A).count()) === 1 &&
      (await ackButton(admin, ROOM_C).count()) === 1,
    "W1-58 관리자에게 확인 단추가 없다"
  )
  ctx.check(
    (await ackButton(operator, ROOM_A).count()) === 1,
    "W1-58 운영자에게 맡은 구역 기기의 확인 단추가 없다"
  )
  ctx.check(
    (await ackButton(operator, ROOM_C).count()) === 0,
    "W1-58 운영자에게 맡지 않은 구역 기기의 확인 단추가 있다"
  )
  ctx.check(
    (await user.locator('[data-part="anomaly-ack"]').count()) === 0,
    "W1-58 일반 사용자 화면에 확인 단추가 있다"
  )
  await ctx.wide(ctx, admin, "W1-58 확인 단추(관리자 · 펼침)")

  // ── 두 번 눌러도 요청 하나 · 성공 → 이름(역할) · 시각 · 단추 사라짐 ──
  // 확인 뒤 문서 이동 수(새 문서면 다시 받기 기록이 새로 시작함 — 실패 글에 적음)
  const navs = { operator: 0, user: 0 }
  for (const [role, p] of [
    ["operator", operator],
    ["user", user],
  ])
    p.on("framenavigated", (f) => {
      if (f === p.mainFrame()) navs[role] += 1
    })
  const sent = ackRequests(admin)
  const acked = admin.waitForResponse(
    (r) =>
      /\/api\/anomalies\/[^/]+\/ack$/.test(r.url()) &&
      r.request().method() === "POST" &&
      r.ok()
  )
  await ackButton(admin, ROOM_A).dblclick()
  await acked
  // 확인 응답을 받은 때(Node 벽시계 — 서버는 확인을 처리한 뒤 응답하므로 이 뒤에 보낸 다시 받기는 확인을 받아야 함)
  const ackSeen = Date.now()
  await ctx.waitFor("W1-58 관리자 줄에 확인 표시", async () =>
    /확인 · .+\(관리자\) · \d{2}:\d{2}:\d{2}/.test(await rowText(admin, ROOM_A))
  )
  ctx.check(
    sent.filter((s) => s.url.includes("/ack")).length === 1,
    `W1-58 두 번 눌러 확인 요청 ${sent.length}번`
  )
  ctx.check(
    (await ackButton(admin, ROOM_A).count()) === 0,
    "W1-58 확인 뒤 단추가 남았다"
  )
  const restA = (await ctx.api.anomalies(adminToken)).anomalies.find(
    (a) => a.deviceId === ROOM_A && a.resolvedAt === null
  )
  const shown = `확인 · ${restA.ack.name}(관리자) · ${ctx.hms(restA.ack.at)}`
  ctx.check(
    (await rowText(admin, ROOM_A)).includes(shown),
    `W1-58 확인 글 — ${await rowText(admin, ROOM_A)} · 기대 ${shown}`
  )
  // 다른 문맥 — 다시 받기 한 번(2초) 안에: 확인 뒤 보낸 다시 받기의 첫 응답에 확인이 들었고, 화면은 그 응답을 받은 뒤
  // 다음 응답이 오기 전에 표시함(횟수로 — 벽시계 상한은 실패를 끝내는 15초만)
  const counts = []
  for (const [role, p] of [
    ["operator", operator],
    ["user", user],
  ]) {
    await ctx.waitFor(
      `W1-58 다른 화면 확인 표시 ${role}`,
      async () => (await rowText(p, ROOM_A)).includes(shown),
      { timeout: 15_000 }
    )
    const w = await ctx.waitFor(`W1-58 ${role} 다시 받기 기록`, () =>
      p.evaluate(() => {
        const { list, shown } = window.__w158
        return shown !== null &&
          list.slice(0, shown.n).every((e) => e.hasAck !== null)
          ? { list, shown }
          : false
      })
    )
    const before = w.list.slice(0, w.shown.n)
    const first = before.findIndex((e) => e.hasAck)
    const afterAck = before.filter((e) => e.start > ackSeen)
    // 실패 글에 그 페이지의 다시 받기 기록(보낸 때-받은 때 · 확인 있음 A / 없음 N — 확인을 받은 때를 0으로)
    const trail = `기록 ${w.list
      .slice(Math.max(0, first - 3), w.shown.n + 1)
      .map(
        (e) => `${e.start - ackSeen}~${e.end - ackSeen}${e.hasAck ? "A" : "N"}`
      )
      .join(" ")} · 표시 ${w.shown.at - ackSeen} · 문서 이동 ${navs[role]}번`
    ctx.check(
      first === w.shown.n - 1,
      `W1-58 ${role} 확인이 든 응답 ${first + 1}번째 · 화면 표시는 응답 ${w.shown.n}개 뒤(다시 받기 한 번 안이 아님) · ${trail}`
    )
    ctx.check(
      afterAck.every((e) => e.hasAck) && afterAck.length <= 1,
      `W1-58 ${role} 확인 뒤 보낸 다시 받기 ${afterAck.length}번 · 확인 없음 ${afterAck.filter((e) => !e.hasAck).length}번 · ${trail}`
    )
    counts.push(
      `${role} ${afterAck.length === 0 ? "확인 때 오가던 응답" : `확인 뒤 다시 받기 ${afterAck.length}번째`}로 표시(응답 → 표시 ${w.shown.at - before[first].end}ms · 문서 이동 ${navs[role]}번)`
    )
  }
  ctx.note(`W1-58 ${counts.join(" · ")}`)
  ctx.check(
    (await ackButton(operator, ROOM_A).count()) === 0,
    "W1-58 운영자 화면에 확인한 줄의 단추가 남았다"
  )
  // 값이 돌아올 때까지 「지금」에 남음(지우지 않음)
  ctx.check(
    (await rowText(admin, ROOM_A)).includes("기준 초과"),
    "W1-58 확인한 줄이 「지금」에서 사라졌다"
  )
  await ctx.wide(ctx, user, "W1-58 확인 표시(일반 사용자 · 펼침)")

  // 일반 사용자 화면은 여기까지 — 닫아 무거운 화면을 셋 이하로(실행기 HEAVY_MAX · 검증기록 13 §11-11)
  await user.context().close()

  // ── 시간대가 달라도 확인 시각은 한국 시간 ──
  const { page: la } = await ctx.open({ timezoneId: "America/Los_Angeles" })
  await ctx.signIn(la, ctx.base, "operator")
  await ctx.openAnomalies(la)
  await ctx.waitFor("W1-58 LA 시간대 문맥 확인 시각", async () =>
    (await rowText(la, ROOM_A)).includes(shown)
  )
  await la.context().close()

  // ── 응답만 끊김 → 까닭 + 다시 시도(같은 키) ──
  // 서버는 처리했으므로 다음 목록 다시 받기에 확인이 보인다(그러면 까닭 대신 확인 표시 — 맞는 동작). 까닭 · 다시 시도를 보려고
  // 그동안 목록 다시 받기를 끊어 앞 목록(확인 전)을 그대로 두고, 다시 시도가 끝난 뒤 푼다
  let frozen = false
  await operator.route("**/api/anomalies", (route) =>
    frozen ? route.abort("connectionreset") : route.fallback()
  )
  const keys = []
  let cut = 0
  await operator.route("**/api/anomalies/*/ack", async (route) => {
    keys.push(route.request().headers()["idempotency-key"])
    if (cut === 0) {
      cut += 1
      await route.fetch() // 서버는 처리한다 — 응답만 버린다
      await route.abort("connectionreset")
      return
    }
    await route.continue()
  })
  frozen = true
  await ackButton(operator, LOUNGE).click()
  const retry = row(operator, LOUNGE).locator('[data-part="anomaly-retry"]')
  await retry.waitFor()
  ctx.check(
    (await rowText(operator, LOUNGE)).includes(
      "서버에 연결할 수 없어 확인했는지 알 수 없습니다"
    ),
    `W1-58 끊김 까닭 글 — ${await rowText(operator, LOUNGE)}`
  )
  await retry.click()
  await ctx.waitFor("W1-58 다시 시도 요청", async () => keys.length === 2)
  frozen = false
  await ctx.waitFor("W1-58 다시 시도 뒤 확인 표시", async () =>
    /확인 · .+\(운영자\)/.test(await rowText(operator, LOUNGE))
  )
  ctx.check(
    keys.length === 2 && keys[0] && keys[0] === keys[1],
    `W1-58 다시 시도의 Idempotency-Key가 같지 않다 — ${keys.join(" · ")}`
  )
  await operator.unroute("**/api/anomalies/*/ack")

  // ── W1-43 확인 403 → 까닭 · 모드 그대로 · 다시 시도 없음 ──
  await admin.route("**/api/anomalies/*/ack", (route) =>
    route.fulfill({
      status: 403,
      contentType: "application/problem+json",
      body: JSON.stringify({
        type: "about:blank",
        title: "Forbidden",
        status: 403,
        code: "FORBIDDEN",
      }),
    })
  )
  // 403을 401(토큰 갱신)이나 권한 바뀜(W1-26 — 다시 로그인)처럼 다루면 /api/login이 나간다. 모드 한 번 읽기는 부하로 페이지가
  // 10초 가까이 얼어 Keep Alive가 끊긴 때(환경 — 403과 무관)를 가르지 못했다(동시 3 firefox 30번에 8번 · 검증기록 07)
  const after403 = { login: 0, ws: 0 }
  admin.on("request", (r) => {
    if (new URL(r.url()).pathname === "/api/login") after403.login += 1
  })
  admin.on("websocket", () => {
    after403.ws += 1
  })
  await ackButton(admin, ROOM_C).click()
  await ctx.waitFor("W1-43 확인 403 까닭", async () =>
    (await rowText(admin, ROOM_C)).includes(
      "이 기기의 이상을 확인할 권한이 없습니다"
    )
  )
  ctx.check(
    (await row(admin, ROOM_C)
      .locator('[data-part="anomaly-retry"]')
      .count()) === 0,
    "W1-43 확인 403에 다시 시도 단추가 있다"
  )
  const mode403 = await ctx.modeOf(admin)
  await ctx.waitFor(
    `W1-43 확인 403 뒤 서버 연결(읽은 모드 ${mode403})`,
    async () => (await ctx.modeOf(admin)) === "server",
    { timeout: 30_000 }
  )
  ctx.check(
    after403.login === 0,
    `W1-43 확인 403 뒤 다시 로그인 ${after403.login}번(권한 바뀜 · 401처럼 다룸) — 처음 읽은 모드 ${mode403} · 새 연결 ${after403.ws}번`
  )
  ctx.note(
    `W1-58 관리자 확인 「${shown}」 → 운영자 · 일반 사용자 다시 받기 한 번 안 · 두 번 눌러 요청 1 · 응답 끊김 뒤 같은 키 ${keys[0]?.slice(0, 8)}… · W1-43 403 까닭 · 다시 시도 없음 · 다시 로그인 0 · 403 때 모드 ${mode403}`
  )
}
