// 판정 표 08 W2-35 — 로컬 시뮬레이션(엔진 셋 +3폭)
// (가) 같은 세대: REST(/api)와 WebSocket을 10초 넘게 막아 로컬로 → 「켜기」는 브라우저 안에서만 바뀜 · 「로컬 시뮬레이션 — 이 명령은 서버로 보내지 않습니다」 ·
//   /api/state에 로컬 명령의 흔적 없음 · 막기를 풀면 로컬 상태를 모두 버리고 다시 맞춤(맞추는 동안 로컬 값이 보이지 않음 — 불러오는 중).
//   넘어가기 전에 낸 서버 명령(very-slow-response로 접수됨에 붙잡음)은 로컬 명령으로 바뀌지 않고 서버 명령의 시간 초과를 따름
// (나) simulator를 멈춤 → 로컬 → 다시 띄움 → 새 세대로 다시 맞춤(세대 바뀜 안내)
export const name = "W2-35 오프라인 모드"

const LIGHT = "room-a-light-1"
const OTHER = "room-b-light-1"

/**
 * 다시 맞추는 동안(/api/state를 붙잡음) 로컬 값이 서버 값처럼 보이지 않음 — 서버로 돌아온 뒤 화면은 불러오는 중(U-6 · 판정 표 10 AD-28에서 찾은 같은 결함 2026-12-19).
 * back: 서버로 돌아가게 하는 일(simulator 다시 띄움 · 막기 풂) · loading: 그 화면의 불러오는 중 표지
 */
async function noLocalWhileSyncing(ctx, page, where, back, loading) {
  const hold = await ctx.holdRoute(page, "**/api/state")
  try {
    const asked = page.waitForRequest(
      (r) => new URL(r.url()).pathname === "/api/state",
      { timeout: 45_000 }
    )
    await back()
    await asked
    await ctx.waitFor(
      `${where} 서버로 돌아옴(맞추는 중)`,
      async () => (await ctx.modeOf(page)) === "server"
    )
    ctx.check(
      (await page.locator(`[data-part="${loading}"]`).count()) === 1,
      `${where} 다시 맞추는 동안 로컬 값이 보임(불러오는 중이 아님)`
    )
  } finally {
    await hold.release()
  }
}

export async function run(ctx) {
  const { page, context } = await ctx.open()
  const gate = await ctx.mqttGate(context)
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openControl(page, ctx.base, LIGHT)

  // 넘어가기 전 서버 명령
  await ctx.injectFault(ctx.api, LIGHT, "very-slow-response")
  const server = await ctx.pressFor(page, "turn-on", "accepted")

  // ── (가) REST · WebSocket 막기 ──
  const blockRest = (route) => route.abort("connectionrefused")
  await page.route("**/api/**", blockRest)
  gate.blocked = true
  await gate.cut()
  await ctx.waitFor(
    "W2-35 로컬로 넘어감",
    async () => (await ctx.modeOf(page)) === "local",
    { timeout: 25_000 }
  )
  // 서버 명령은 로컬 명령이 되지 않음 — 기록에 로컬 표시 없이 시간 초과(접수됨 5초)
  await ctx.waitFor(
    "W2-35 넘어가기 전 서버 명령은 서버 명령의 시간 초과",
    async () => {
      const row = (await ctx.historyRows(page)).find(
        (r) => r.commandId === server.commandId
      )
      return row?.status === "timedOut" && !row.text.includes("오프라인")
    }
  )
  // 로컬 명령 — 다른 기기(열린 카드를 연 채 도면 표시를 눌러 고름 — 주소만 바뀜 · 비모달 팝오버 D-038)
  await ctx.openDevice(page, OTHER)
  // 카드 안에도 로컬 알림(페이지 공통 줄이 카드 뒤에 가려도 — W2-52)
  ctx.check(
    (await page
      .locator(
        `[data-part="device-detail"][data-device="${OTHER}"] [data-part="local-control"]`
      )
      .count()) === 1,
    "W2-35 · W2-52 기기 카드 안에 로컬 알림 없음"
  )
  const before = await ctx.deviceNow(ctx.api, OTHER)
  const local = await ctx.pressFor(page, "turn-on", "applied")
  ctx.check(
    local.note === "local" &&
      local.noteText.includes(
        "오프라인 모드 — 이 명령은 서버로 보내지 않습니다"
      ),
    `W2-35 로컬 명령 글 — ${local.noteText}`
  )
  ctx.check(
    (await ctx.shownPower(page, OTHER)).detail === "on",
    "W2-35 로컬에서 기기 표시가 켜짐으로 바뀌지 않음"
  )
  const rowLocal = (await ctx.historyRows(page)).find(
    (r) => r.commandId === local.commandId
  )
  ctx.check(
    rowLocal?.text.includes("오프라인"),
    "W2-35 기록에 오프라인 표시 없음"
  )
  const during = await ctx.deviceNow(ctx.api, OTHER)
  ctx.check(
    during.state.values.power === "off" &&
      during.state.appliedSeq === before.state.appliedSeq,
    "W2-35 로컬 명령이 서버에 닿음"
  )
  ctx.check(
    gate.published.every((p) => p.topic !== `vso/cmd/${OTHER}`),
    "W2-35 로컬 명령이 브로커로 나감"
  )
  await ctx.wide(ctx, page, "W2-35 로컬 명령")

  // 막기를 풂 → 로컬을 버리고 다시 맞춤 — 맞추는 동안 로컬에서 켠 값이 서버 값처럼 보이지 않음
  await noLocalWhileSyncing(
    ctx,
    page,
    "W2-35",
    async () => {
      await page.unroute("**/api/**", blockRest)
      gate.blocked = false
    },
    "control-loading"
  )
  await ctx.waitControl(page, 45_000)
  await ctx.waitFor(
    "W2-35 돌아온 뒤 기기 표시 = 서버(꺼짐)",
    async () => (await ctx.shownPower(page, OTHER)).detail === "off"
  )
  ctx.check(
    !(await ctx.historyRows(page)).some((r) => r.commandId === local.commandId),
    "W2-35 돌아온 뒤 로컬 명령이 남음"
  )
  const after = await ctx.deviceNow(ctx.api, OTHER)
  ctx.check(
    after.state.appliedSeq === before.state.appliedSeq &&
      after.state.values.power === "off",
    "W2-35 /api/state에 로컬 명령 흔적"
  )

  // ── (나) simulator 멈춤 → 로컬 → 다시 띄움 → 새 세대 ──
  const gen0 = (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin")))
    .generation
  await ctx.sim.stopSim()
  await ctx.waitFor(
    "W2-35(나) 로컬로 넘어감",
    async () => (await ctx.modeOf(page)) === "local",
    { timeout: 25_000 }
  )
  await ctx.sim.startSim()
  await ctx.waitControl(page, 45_000)
  await page.locator('[data-part="generation-changed"]').waitFor()
  const gen1 = (await ctx.api.state(await ctx.tokenOf(ctx.api, "admin")))
    .generation
  ctx.check(gen1 !== gen0, "W2-35(나) 세대가 그대로")
  ctx.check(
    (await ctx.shownPower(page, OTHER)).detail === "off",
    "W2-35(나) 새 세대 시드 상태가 아님"
  )
  ctx.note(
    `W2-35 (가) REST · WebSocket 막음 → 로컬 · 로컬 명령 ${local.commandId} · 서버 명령 ${server.commandId} 시간 초과 · (나) 세대 ${gen0.slice(0, 8)} → ${gen1.slice(0, 8)}`
  )
}
