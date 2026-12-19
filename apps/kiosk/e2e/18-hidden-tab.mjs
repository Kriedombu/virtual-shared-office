// 판정 표 11 KI-6 — 숨긴 탭 규칙을 쓰지 않음(크롬 · page.clock)
// 탭을 2분 넘게 숨겨도(가짜 visibility — document.visibilityState를 hidden으로 덮고 visibilitychange를 보냄) MQTT 연결을 놓지 않는다.
// 웹 · 관리자 웹은 숨긴 채 2분이면 놓는다(D-010 2번 · 아래 층 R-20) — 키오스크는 releaseWhenHidden false(apps/kiosk/src/live.ts)
// 시계는 5초씩 나눠 감고, 그 사이 Keep Alive의 PINGREQ마다 PINGRESP가 온 뒤 다음으로 간다 — 한 번에 2분을 감으면 응답 기한이 먼저 지나 연결이 끊긴 것처럼 보인다
// 판정: 2분 10초 동안 연결 하나 그대로(닫힘 0 · 새 시도 0 · 서버 DISCONNECT 0) · 모드 server · 숨긴 채 값이 들어옴(재실)
export const name = "KI-6 숨긴 탭 규칙을 쓰지 않음"
export const only = "chromium"

const STEP_MS = 5_000
const HIDDEN_MS = 130_000

export async function run(ctx) {
  const { page, context } = await ctx.kioskOpen(ctx, "door")
  const sock = await ctx.kioskSocket(context)
  await page.clock.install()
  await ctx.startTrial(page, ctx.base, "door")
  await ctx.waitFor("KI-6 MQTT 연결 하나", async () => sock.open.size === 1)
  const before = {
    attempts: sock.attempts,
    closed: sock.closed,
    disconnects: sock.disconnects.length,
  }

  // ── 가짜 visibility — 숨김 ──
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => "hidden",
    })
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => true,
    })
    document.dispatchEvent(new Event("visibilitychange"))
  })
  ctx.check(
    (await page.evaluate(() => document.visibilityState)) === "hidden",
    "KI-6 가짜 visibility가 걸리지 않음"
  )

  // ── 2분 10초 — 5초씩 감고 Keep Alive 응답을 기다림 ──
  for (let ran = 0; ran < HIDDEN_MS; ran += STEP_MS) {
    await page.clock.runFor(STEP_MS)
    await ctx.waitFor(
      `KI-6 ${(ran + STEP_MS) / 1000}초 PINGRESP`,
      async () => sock.pingResp >= sock.pingReq
    )
  }
  ctx.check(
    sock.pingReq >= 10,
    `KI-6 시계를 감았는데 Keep Alive가 돌지 않음 — PINGREQ ${sock.pingReq}`
  )
  ctx.check(
    sock.open.size === 1 &&
      sock.closed === before.closed &&
      sock.attempts === before.attempts &&
      sock.disconnects.length === before.disconnects,
    `KI-6 숨긴 채 2분 넘어 연결을 놓음 — 열림 ${sock.open.size} · 닫힘 ${sock.closed - before.closed} · 새 시도 ${sock.attempts - before.attempts} · DISCONNECT ${sock.disconnects.length - before.disconnects}`
  )
  ctx.check(
    (await ctx.kioskMode(page)) === "server",
    `KI-6 숨긴 채 모드가 server가 아님 — ${await ctx.kioskMode(page)}`
  )

  // ── 숨긴 채 값이 들어옴 — 회의실 B 재실 ──
  await ctx.api.setPeople("room-b", 3)
  await ctx.waitFor("KI-6 숨긴 채 재실 있음이 그려짐", () =>
    page.evaluate(
      () =>
        document
          .querySelector('[data-part="room-facts"] [data-part="occupancy"]')
          ?.textContent?.includes("재실 있음") === true
    )
  )
  await ctx.api.setPeople("room-b", 0)
  ctx.note(
    `KI-6 숨긴 채 ${HIDDEN_MS / 1000}초 — 연결 하나 그대로 · PINGREQ ${sock.pingReq} · PINGRESP ${sock.pingResp} · 새 시도 0`
  )
}
