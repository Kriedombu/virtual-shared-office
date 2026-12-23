// 판정 표 08 W2-33 · W2-34 · W2-52 · W2-13(나) · W2-20 — 카드 안 잠금 알림 · 연결 끊김 · 다시 맞추는 중 · 보내다 끊김 · 서버가 다시 뜸(엔진 셋 +3폭)
// 이 모듈은 MOCK_SLOW_MS 500(사람이 정할 것 5번 — W2-13 나: 접수 대기 3초 안에 다시 붙게)으로 simulator를 띄운다
// W2-33 끊으면 「연결이 끊겨 제어할 수 없습니다」 · 단추 잠김 · 끝나지 않은 명령은 그대로(접수됨) · 다시 붙으면 같은 세대 → 다시 맞춤
// W2-34 다시 붙은 직후 /api/state를 붙잡아 둔 동안 「동기화하는 중」 · 단추 잠김 · 눌러도 브로커로 명령이 나가지 않음
// W2-13(나) 명령 PUBLISH를 서버로 넘긴 직후 WebSocket을 끊음 → 같은 세대로 다시 붙음 → 같은 명령 ID로 1번 다시 보냄(기록 글) → appliedSeq 한 번만
// W2-20 접수됨 명령이 있을 때 (가) 관리자 「초기화」 (나) simulator를 멈췄다 같은 포트로 다시 띄움 → 내 명령 「알 수 없음(서버가 재시작되었습니다)」 ·
//   다시 보내지 않음(새 세대 appliedSeq 그대로) · 기기 표시는 시드 처음 상태
export const name =
  "W2-33 · W2-34 · W2-13(나) · W2-20 끊김 · 다시 맞춤 · 다시 뜸"
export const simEnv = { MOCK_SLOW_MS: "500" }

const LIGHT = "room-a-light-1"

export async function run(ctx) {
  const { page, context } = await ctx.open()
  const gate = await ctx.mqttGate(context)
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openControl(page, ctx.base, LIGHT)
  // 잠김은 전원 Switch의 끔(disabled)으로 본다 — 진행 중(isPending · 읽기 전용)과 다르다(D-068)
  const locked = async () =>
    page.evaluate(() => {
      const b = document.querySelector(
        '[data-part="device-detail"] [data-part="power-switch"]'
      )
      return {
        on:
          b?.querySelector("input")?.disabled === true ||
          b?.getAttribute("data-disabled") === "true",
        // 잠금 알림은 기기 카드 안 — 바깥을 막는 팝오버면 페이지 공통 줄이 낭독 범위 밖이 됨(W2-52)
        text:
          document
            .querySelector(
              '[data-part="device-detail"] [data-part="control-locked"]'
            )
            ?.textContent?.replace(/\s+/g, " ")
            .trim() ?? null,
      }
    })

  // ── W2-33 끊김 — 끝나지 않은 명령(접수됨)이 있을 때 ──
  await ctx.injectFault(ctx.api, LIGHT, "very-slow-response")
  const pending = await ctx.powerFor(page, "on", "accepted")
  gate.blocked = true
  await gate.cut()
  await ctx.waitFor(
    "W2-33 끊김",
    async () => (await ctx.modeOf(page)) === "offline",
    { timeout: 5_000 }
  )
  const l33 = await locked()
  ctx.check(
    l33.on && l33.text?.includes("연결이 끊겨 제어할 수 없습니다"),
    `W2-33 잠금 — ${JSON.stringify(l33)}`
  )
  const p33 = await ctx.latestCommand(page)
  ctx.check(
    p33.commandId === pending.commandId &&
      (p33.status === "accepted" || p33.status === "timedOut"),
    `W2-33 끊긴 동안 명령 상태 ${p33.status}`
  )
  const recut = await ctx.wideWhile(ctx, page, "W2-33 끊김", {
    holds: async () => (await ctx.modeOf(page)) === "offline",
    enter: async () => {
      gate.blocked = false
      await ctx.waitControl(page, 45_000)
      gate.blocked = true
      await gate.cut()
      await ctx.waitFor(
        "W2-33 다시 끊김",
        async () => (await ctx.modeOf(page)) === "offline",
        { timeout: 5_000 }
      )
    },
  })
  gate.blocked = false
  await ctx.waitControl(page, 45_000)
  ctx.check(!(await locked()).on, "W2-33 다시 붙은 뒤에도 잠김")

  // ── W2-34 다시 맞추는 중 — 잠김 · 발행 없음 ──
  let hold
  const enter34 = async () => {
    if (hold) {
      await hold.release()
      await ctx.waitControl(page, 45_000)
    }
    hold = await ctx.holdRoute(page, "**/api/state")
    gate.blocked = true
    await gate.cut()
    await ctx.waitFor(
      "W2-34 끊김",
      async () => (await ctx.modeOf(page)) === "offline",
      { timeout: 5_000 }
    )
    gate.blocked = false
    await page.locator('[data-part="syncing"]').waitFor({ timeout: 20_000 })
  }
  const syncing = async () =>
    (await page.locator('[data-part="syncing"]').count()) === 1
  await enter34()
  const l34 = await locked()
  ctx.check(
    l34.on && l34.text?.includes("동기화하는 중입니다"),
    `W2-34 잠금 — ${JSON.stringify(l34)}`
  )
  const pubs = gate.published.length
  const rows = (await ctx.historyRows(page)).length
  await ctx.powerSwitch(page).click({ force: true })
  ctx.check(await syncing(), "W2-34 누르는 동안 맞춤이 끝남")
  ctx.check(
    gate.published.length === pubs &&
      (await ctx.historyRows(page)).length === rows,
    `W2-34 맞추는 중에 명령이 나감 — 발행 ${gate.published.length - pubs}`
  )
  const recut34 = await ctx.wideWhile(ctx, page, "W2-34 다시 맞추는 중", {
    holds: syncing,
    enter: enter34,
  })
  await hold.release()
  await ctx.waitControl(page)

  // ── W2-13(나) 보내다 끊김 → 같은 ID로 1번 다시 보냄 ──
  await ctx.openControl(page, ctx.base, "room-b-light-1")
  const s0 = (await ctx.deviceNow(ctx.api, "room-b-light-1")).state
  const pubs13 = gate.published.length
  gate.cutAfterCommand = true
  await ctx.flipPower(page, "on")
  const r13 = await ctx.waitFor(
    "W2-13(나) 다시 보냄 · 끝남",
    async () => {
      const c = await ctx.latestCommand(page)
      const rows = await ctx.historyRows(page)
      const row = rows.find((r) => r.commandId === c?.commandId)
      return c &&
        (c.status === "applied" || c.status === "timedOut") &&
        row?.text.includes("같은 명령 ID로 한 번 다시 보냄")
        ? c
        : false
    },
    { timeout: 30_000 }
  )
  await ctx.waitControl(page)
  const s1 = (await ctx.deviceNow(ctx.api, "room-b-light-1")).state
  const sent13 = gate.published.slice(pubs13)
  ctx.check(
    sent13.length === 2 && s1.appliedSeq === s0.appliedSeq + 1,
    `W2-13(나) 발행 ${sent13.length}번(기대 2 — 처음 + 다시 보냄 1) · 순번 ${s0.appliedSeq} → ${s1.appliedSeq}`
  )
  const resendGap = sent13[1].at - sent13[0].at // 단계 길이 아님: 브로커가 받은 발행 시각
  ctx.note(
    `W2-13(나) 발행 직후 끊음 → 다시 붙음 ${Math.round(resendGap)}ms 뒤 같은 ID 다시 보냄 · 끝 상태 ${r13.status}${r13.status === "timedOut" ? "(다시 붙기가 접수 대기 3초를 넘김 — D-020 기대)" : ""}`
  )

  // ── W2-20 (가) 관리자 「초기화」 ──
  await ctx.openControl(page, ctx.base, LIGHT)
  // W2-33에서 늦춘 「켜기」(very-slow-response)가 기기와 화면 보고에 반영될 때까지 — 반영이 아래 읽기(oppositePower)와 누르기 사이에 끼면
  // Switch가 그때 보고의 반대를 내 목표와 다른 명령이 된다(CI 웹킷은 모듈이 빨라 늦춤이 끝나기 전에 여기 닿음 · 검증기록 13 §11-15)
  await ctx.waitFor(
    "W2-20 앞 — W2-33 명령이 기기 · 화면에 반영됨",
    async () =>
      (await ctx.deviceNow(ctx.api, LIGHT)).state.values.power === "on" &&
      (await ctx.powerState(page))?.power === "on",
    { timeout: 30_000 }
  )
  const reset = async (how) => {
    await ctx.injectFault(ctx.api, LIGHT, "slow-response")
    // 앞 W2-33 명령이 늦게 반영돼 켜져 있을 수 있음 — Switch는 보고의 반대만 냄(D-068)
    const target = await ctx.oppositePower(page)
    const c = await ctx.powerFor(page, target, "accepted")
    await how()
    const u = await ctx.waitFor(
      "W2-20 알 수 없음",
      async () => {
        const l = await ctx.latestCommand(page)
        return l?.commandId === c.commandId && l.status === "unknown"
          ? l
          : false
      },
      { timeout: 30_000 }
    )
    ctx.check(
      u.text ===
        `${ctx.powerWord(target)} — 알 수 없음(서버가 재시작되었습니다)`,
      `W2-20 글 — ${u.text}`
    )
    await ctx.waitControl(page, 30_000)
    // 새 세대에서 다시 보내지 않음 — 슬로 응답 3초가 지나도 순번 그대로 · 표시는 시드(꺼짐)
    const d = await ctx.deviceNow(ctx.api, LIGHT)
    ctx.check(
      d.state.appliedSeq === 0 && d.state.values.power === "off",
      `W2-20 새 세대 순번 ${d.state.appliedSeq} · ${d.state.values.power}`
    )
    ctx.check(
      (await ctx.shownPower(page, LIGHT)).detail === "off",
      "W2-20 기기 표시가 시드 처음 상태가 아님"
    )
    return c
  }
  await reset(async () =>
    ctx.api.adminReset(await ctx.tokenOf(ctx.api, "admin"))
  )
  // (나) 프로세스를 멈췄다 같은 포트로 다시 띄움
  await reset(async () => {
    await ctx.sim.stopSim()
    await ctx.sim.startSim()
  })
  // 다시 보내지 않았는지 — 새 세대에서 그 기기에 명령이 오지 않음(4초 뒤에도 순번 0 · 장벽: 다른 기기 값이 그려짐)
  await ctx.api.setValues("room-a-env", { temperature: 28.8 })
  await ctx.waitFor("W2-20 장벽 값", async () =>
    (await ctx.markerName(page, "room-a-env")).includes("28.8")
  )
  ctx.check(
    (await ctx.deviceNow(ctx.api, LIGHT)).state.appliedSeq === 0,
    "W2-20 새 세대에 옛 명령이 다시 감"
  )
  ctx.note(
    `W2-33 상태 다시 만든 수 ${recut} · W2-34 ${recut34} · 연결 시도 ${gate.attempts}번`
  )
}
