// 판정 표 08 W2-12(가) · W2-4 · W2-19(접수 단계) — 접수 응답 지연이 접수 대기 3초 밖(MOCK_SLOW_MS 4000 · 사람이 정할 것 5번)(엔진 셋 +3폭)
// 「보냄」에서 3초에 「시간 초과」 · 4초에 접수 · 기기가 적용하고 보고하면 기기 표시는 「켜짐」 · 명령은 「시간 초과」 그대로(끝난 상태를 되살리지 않음)
// 문구 「시간 초과 — 기기가 바뀌지 않았다는 뜻은 아닙니다. 지금 기기는 『켜짐』으로 보고합니다」
export const name = "W2-12(가) · W2-4 접수 시간 초과"
export const simEnv = { MOCK_SLOW_MS: "4000" }

const LIGHT = "room-a-light-1"

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openControl(page, ctx.base, LIGHT)
  await ctx.watchControl(page, LIGHT)
  const c = await ctx.pressFor(page, "turn-on", "timedOut", 10_000)
  const log = await ctx.watched(page)
  const mine = log.filter((s) => s.command === c.commandId)
  const sent = mine.find((s) => s.status === "sent")
  const out = mine.find((s) => s.status === "timedOut")
  const waited = ctx.stateSpan(sent, out)
  ctx.check(
    waited >= 3_000 && waited < 3_900,
    `W2-12(가) 보냄에서 시간 초과까지 ${Math.round(waited)}ms(기대 3,000 · 앱 시각)`
  )
  ctx.check(
    mine.filter(
      (s) => s.status && s.status !== "sent" && s.status !== "timedOut"
    ).length === 0,
    `W2-12(가) 보냄에서 바로 시간 초과가 아님 — ${mine.map((s) => s.status).join("→")}`
  )
  ctx.check(
    (await ctx.shownPower(page, LIGHT)).detail === "off",
    "W2-4 시간 초과 때 기기는 아직 꺼짐이어야 함(접수 전)"
  )
  await ctx.wide(ctx, page, "W2-12(가) 시간 초과")
  // 4초에 접수 → 기기 적용 · 보고 → 표시는 켜짐 · 명령은 시간 초과 그대로
  await ctx.waitFor(
    "W2-4 보고 뒤 기기 표시 켜짐",
    async () => (await ctx.shownPower(page, LIGHT)).detail === "on",
    { timeout: 10_000 }
  )
  const last = await ctx.latestCommand(page)
  ctx.check(
    last.commandId === c.commandId && last.status === "timedOut",
    `W2-4 명령이 시간 초과에서 바뀜 — ${last.status}`
  )
  await ctx.waitFor("W2-19 경고 글이 지금 보고(켜짐)를 따름", async () =>
    (await ctx.latestCommand(page)).noteText.includes(
      "시간 초과 — 기기가 바뀌지 않았다는 뜻은 아닙니다. 지금 기기는 『켜짐』으로 보고합니다"
    )
  )
  const server = await ctx.deviceNow(ctx.api, LIGHT)
  ctx.check(server.state.values.power === "on", "W2-4 서버 상태가 켜짐이 아님")
  await ctx.wide(ctx, page, "W2-4 시간 초과인데 켜짐")
  ctx.note(
    `MOCK_SLOW_MS 4000 · 보냄 → 시간 초과 ${Math.round(waited)}ms · 뒤 보고로 표시 켜짐 · 명령 시간 초과 그대로`
  )
}
