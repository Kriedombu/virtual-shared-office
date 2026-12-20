// 판정 표 08 W2-11(가) · W2-3 — 접수 응답 지연이 접수 대기 3초 안쪽(MOCK_SLOW_MS 2000 · 사람이 정할 것 5번)(엔진 셋)
// 「보냄」이 약 2초 보인 뒤 접수 → 반영 확인 · 시간 초과 아님 · 기기 표시는 보고가 올 때 바뀜(보냄 동안 꺼짐 그대로)
// simulator는 이 모듈만 MOCK_SLOW_MS=2000으로 다시 띄운다(뜰 때만 읽는 값 — 실행기 simEnv)
export const name = "W2-11(가) · W2-3 접수 응답 지연 2초"
export const simEnv = { MOCK_SLOW_MS: "2000" }

const LIGHT = "room-a-light-1"

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openControl(page, ctx.base, LIGHT)
  await ctx.watchControl(page, LIGHT)
  const c = await ctx.pressFor(page, "turn-on", "applied", 15_000)
  const log = await ctx.watched(page)
  const mine = log.filter((s) => s.command === c.commandId)
  const sent = mine.find((s) => s.status === "sent")
  const after = mine.find((s) => s.status !== "sent")
  ctx.check(
    sent !== undefined && after !== undefined,
    `W2-11(가) 그림 기록에 보냄 · 다음 상태가 없음 — ${JSON.stringify(log.slice(0, 6))}`
  )
  const sentMs = ctx.stateSpan(sent, after)
  ctx.check(
    sentMs >= 1_500 && sentMs < 3_000,
    `W2-11(가) 보냄이 보인 시간 ${Math.round(sentMs)}ms(기대 약 2,000)`
  )
  ctx.check(
    !mine.some((s) => s.status === "timedOut"),
    "W2-11(가) 시간 초과가 남"
  )
  const firstOn = log.find((s) => s.detail === "on" || s.plan === "on")
  const onGap = firstOn ? firstOn.at - sent.at : undefined // 단계 길이 아님: 기기 표시와 명령 칸의 그림 순서
  ctx.check(
    firstOn !== undefined && firstOn.at >= sent.at + 1_500,
    `W2-11(가) 보냄 동안 기기 표시가 켜짐으로 바뀜 — ${onGap === undefined ? "?" : Math.round(onGap)}ms`
  )
  ctx.note(
    `MOCK_SLOW_MS 2000 · 보냄 ${Math.round(sentMs)}ms → ${mine
      .map((s) => s.status)
      .filter((s, i, a) => s !== a[i - 1])
      .join("→")}`
  )
}
