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
    await ctx.signIn(page, ctx.base, role)
    await ctx.openAnomalies(page)
    pages[role] = page
  }
  const { admin, operator, user } = pages
  await ctx.waitFor("W1-58 세 문맥에 이상 줄", async () =>
    (
      await Promise.all([admin, operator, user].map((p) => rowText(p, ROOM_A)))
    ).every((t) => t.includes("기준 넘음"))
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
  const sent = ackRequests(admin)
  await ackButton(admin, ROOM_A).dblclick()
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
  // 다른 문맥 — 다시 받기 한 번(2초) 안에(여유를 두어 3초)
  for (const [role, p] of [
    ["operator", operator],
    ["user", user],
  ])
    await ctx.waitFor(
      `W1-58 다른 화면 확인 표시 ${role}`,
      async () => (await rowText(p, ROOM_A)).includes(shown),
      { timeout: 3_000 }
    )
  ctx.check(
    (await ackButton(operator, ROOM_A).count()) === 0,
    "W1-58 운영자 화면에 확인한 줄의 단추가 남았다"
  )
  // 값이 돌아올 때까지 「지금」에 남음(지우지 않음)
  ctx.check(
    (await rowText(admin, ROOM_A)).includes("기준 넘음"),
    "W1-58 확인한 줄이 「지금」에서 사라졌다"
  )
  await ctx.wide(ctx, user, "W1-58 확인 표시(일반 사용자 · 펼침)")

  // ── 시간대가 달라도 확인 시각은 한국 시간 ──
  const { page: la } = await ctx.open({ timezoneId: "America/Los_Angeles" })
  await ctx.signIn(la, ctx.base, "operator")
  await ctx.openAnomalies(la)
  await ctx.waitFor("W1-58 LA 시간대 문맥 확인 시각", async () =>
    (await rowText(la, ROOM_A)).includes(shown)
  )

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
      "서버에 닿지 않아 확인했는지 알 수 없습니다"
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
  ctx.check(
    (await ctx.modeOf(admin)) === "server",
    "W1-43 확인 403 뒤 서버 연결이 아님"
  )
  ctx.note(
    `W1-58 관리자 확인 「${shown}」 → 운영자 · 일반 사용자 3초 안 · 두 번 눌러 요청 1 · 응답 끊김 뒤 같은 키 ${keys[0]?.slice(0, 8)}… · W1-43 403 까닭 · 다시 시도 없음`
  )
}
