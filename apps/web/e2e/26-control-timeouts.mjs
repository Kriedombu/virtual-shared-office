// 판정 표 08 W2-12(나) · W2-18 · W2-19 · W2-36 · W2-16 · W2-32(응답 성공인데 반영 전) — 시간 초과 · 늦은 응답 · 늦은 보고 · 다시 시도(엔진 셋 +3폭)
// very-slow-response(기기 응답 8초): 「접수됨」에서 5초에 시간 초과 → 8초에 응답 성공이 와도 시간 초과 그대로 · 기록에 「늦은 응답 받음」(W2-18)
//   → 기기가 적용하고 보고 → 표시 켜짐 · 명령 시간 초과 그대로 · 성공 + 경고 문구(W2-19) → 「다시 시도」는 새 명령 ID · 순번이 다시 오름(W2-36)
// ack-no-apply(응답만 먼저 · 적용 · 보고 8초 미룸): 응답 성공 → 반영 확인 대기 5초 안에 내 순번 보고가 없어 시간 초과 · 응답 성공 동안 켜짐으로 그리지 않음(W2-16 · W2-32)
export const name =
  "W2-12(나) · W2-16 · W2-18 · W2-19 · W2-32 · W2-36 시간 초과 · 늦은 응답 · 다시 시도"

const LIGHT = "room-a-light-1"
const OUTLET = "room-a-outlet-1"

const TEXT_19 =
  "시간 초과 — 기기가 바뀌지 않았다는 뜻은 아닙니다. 지금 기기는 『켜짐』으로 보고합니다"

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openControl(page, ctx.base, LIGHT)

  // ── W2-12(나) 기기 응답 시간 초과 ──
  await ctx.injectFault(ctx.api, LIGHT, "very-slow-response")
  await ctx.watchControl(page, LIGHT)
  const c = await ctx.pressFor(page, "turn-on", "timedOut", 12_000)
  const log = await ctx.watched(page)
  const mine = log.filter((s) => s.command === c.commandId)
  const acc = mine.find((s) => s.status === "accepted")
  const out = mine.find((s) => s.status === "timedOut")
  ctx.check(
    out !== undefined,
    `W2-12(나) 그림 기록에 시간 초과가 없음 — ${JSON.stringify(log.map((s) => [Math.round(s.at), s.command?.slice(0, 6), s.status]))}`
  )
  ctx.check(
    acc !== undefined &&
      ctx.stateSpan(acc, out) >= 5_000 &&
      ctx.stateSpan(acc, out) < 6_000,
    `W2-12(나) 접수됨에서 시간 초과까지 ${acc ? Math.round(ctx.stateSpan(acc, out)) : "?"}ms(기대 5,000 · 앱 시각)`
  )
  ctx.check(
    (await ctx.shownPower(page, LIGHT)).detail === "off",
    "W2-12(나) 시간 초과 때 기기 표시는 보고대로 꺼짐"
  )
  ctx.check(
    (await ctx.latestCommand(page)).noteText.includes(
      "시간 초과 — 기기가 바뀌지 않았다는 뜻은 아닙니다. 지금 기기는 『꺼짐』으로 보고합니다"
    ),
    "W2-12(나) 시간 초과 문구"
  )
  await ctx.wide(ctx, page, "W2-12(나) 시간 초과")

  // ── W2-18 · W2-19 8초에 응답 · 보고 ──
  await ctx.waitFor(
    "W2-19 늦은 보고로 기기 표시 켜짐",
    async () => (await ctx.shownPower(page, LIGHT)).detail === "on",
    { timeout: 10_000 }
  )
  await ctx.waitFor("W2-18 기록에 늦은 응답 받음", async () =>
    (await ctx.historyRows(page)).some(
      (r) => r.commandId === c.commandId && r.text.includes("늦은 응답 받음")
    )
  )
  const last = await ctx.latestCommand(page)
  ctx.check(
    last.commandId === c.commandId && last.status === "timedOut",
    `W2-18 늦은 응답 뒤 명령 상태 ${last.status}(기대 시간 초과 그대로)`
  )
  ctx.check(
    (await ctx.watched(page))
      .filter((s) => s.command === c.commandId && s.at > out.at)
      .every((s) => s.status === "timedOut"),
    "W2-18 시간 초과 뒤 다른 상태가 그려짐"
  )
  await ctx.waitFor("W2-19 성공 + 경고 문구", async () =>
    (await ctx.latestCommand(page)).noteText.includes(TEXT_19)
  )
  await ctx.wide(ctx, page, "W2-19 시간 초과인데 켜짐")

  // ── W2-36 다시 시도 — 새 명령 ID · 순번 다시 오름 ──
  const seq0 = (await ctx.deviceNow(ctx.api, LIGHT)).state.appliedSeq
  await page.locator('[data-part="command-retry"]').click()
  const r = await ctx.newCommand(page, c.commandId, "applied")
  const seq1 = (await ctx.deviceNow(ctx.api, LIGHT)).state.appliedSeq
  ctx.check(
    r.commandId !== c.commandId && seq1 === seq0 + 1,
    `W2-36 다시 시도 — ID ${r.commandId === c.commandId ? "같음" : "새것"} · 순번 ${seq0} → ${seq1}`
  )
  ctx.check((await ctx.historyRows(page)).length === 2, "W2-36 기록에 두 명령")

  // ── W2-16 · W2-32 응답 성공인데 기기 상태가 안 바뀜(ack-no-apply) ──
  await ctx.openControl(page, ctx.base, OUTLET)
  let target = "on"
  let responded
  const enter = async () => {
    // 앞 미룸(8초)이 끝나 기기 줄이 비고 표시가 앞 목표에 닿은 뒤 새로
    if (responded) {
      await ctx.waitFor(
        "W2-16 앞 미룸 끝",
        async () =>
          (await ctx.deviceNow(ctx.api, OUTLET)).state.values.power === target,
        { timeout: 15_000 }
      )
      target = target === "on" ? "off" : "on"
    }
    await ctx.injectFault(ctx.api, OUTLET, "ack-no-apply")
    await ctx.watchControl(page, OUTLET)
    responded = await ctx.pressFor(
      page,
      target === "on" ? "turn-on" : "turn-off",
      "responded"
    )
  }
  await enter()
  const respondedNote = await ctx.latestCommand(page)
  ctx.check(
    respondedNote.note === "responded" &&
      respondedNote.noteText.includes(
        "응답 성공 — 아직 반영을 확인하지 못했습니다"
      ),
    `W2-32 응답 성공 경고 — ${respondedNote.noteText}`
  )
  const holds = async () =>
    (await ctx.latestCommand(page))?.status === "responded"
  const reentered = await ctx.wideWhile(ctx, page, "W2-32 응답 성공(반영 전)", {
    holds,
    enter,
  })
  const t16 = await ctx.newCommand(page, null, "timedOut", 10_000)
  const log16 = (await ctx.watched(page)).filter(
    (s) => s.command === t16.commandId
  )
  const resp = log16.find((s) => s.status === "responded")
  const to = log16.find((s) => s.status === "timedOut")
  ctx.check(
    to !== undefined,
    `W2-16 그림 기록에 시간 초과가 없음 — 명령 ${t16.commandId} · 기록 ${JSON.stringify((await ctx.watched(page)).map((s) => [Math.round(s.at), s.command?.slice(0, 6), s.status]))}`
  )
  const before = target === "on" ? "off" : "on"
  ctx.check(
    resp !== undefined &&
      ctx.stateSpan(resp, to) >= 5_000 &&
      ctx.stateSpan(resp, to) < 6_000,
    `W2-16 응답 성공에서 시간 초과까지 ${resp ? Math.round(ctx.stateSpan(resp, to)) : "?"}ms(기대 5,000 · 앱 시각)`
  )
  ctx.check(
    log16
      .filter((s) => s.at <= to.at)
      .every((s) => s.detail === before && s.plan !== target),
    `W2-16 응답 성공 동안 기기 표시가 ${target}으로 바뀜`
  )
  ctx.check(
    log16.find((s) => s.status === "responded")?.tone === "info",
    "W2-16 응답 성공 tone이 info가 아님"
  )
  await ctx.waitFor(
    "W2-16 미룬 적용 뒤 표시가 따라감",
    async () => (await ctx.shownPower(page, OUTLET)).detail === target,
    { timeout: 10_000 }
  )
  ctx.check(
    (await ctx.latestCommand(page)).status === "timedOut",
    "W2-16 적용 보고 뒤에도 명령은 시간 초과 그대로"
  )
  ctx.note(
    `W2-12(나) 접수됨 → 시간 초과 ${Math.round(ctx.stateSpan(acc, out))}ms · W2-16 응답 성공 → 시간 초과 ${Math.round(ctx.stateSpan(resp, to))}ms · 응답 성공 상태 다시 만든 수 ${reentered}`
  )
}
