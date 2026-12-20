// 판정 표 08 W2-10 · W2-14 · W2-30 — 장애 주입 스위치 · 기기에 두 번 전달 · 오류(엔진 셋 +3폭)
// W2-10 시연용 기기 넷의 기기 카드 안 접힌 칸 「장애 주입」에만 스위치 · 켜면 그 기기 옆 「장애 주입 켜짐 — <시나리오>」 · 다른 브라우저 화면에도 보임 ·
//   시연용이 아닌 기기에는 스위치 없음 · 다른 사람의 보통 기기 명령에는 걸리지 않음 · 끄면 사라짐(시험은 이름 붙인 시나리오만)
// W2-14 double-delivery(서버 → 기기 같은 명령 두 번): 표시 한 번 · appliedSeq 한 번 · 진행 표시 하나(기기 쪽 한 번 실행은 아래 층 S-45)
// W2-30 전체 상태 실패 → 오류 글 + 다시 시도 · fail-response → 「명령이 실패했습니다 — 기기가 실패로 답했습니다」 · 표시 그대로 · 다시 시도로 반영
export const name = "W2-10 · W2-14 · W2-30 장애 주입 · 두 번 전달 · 오류"

const LIGHT = "room-a-light-1"
const OUTLET = "room-a-outlet-1"

export async function run(ctx) {
  const pickScenario = (page, label) =>
    ctx.chooseOption(
      page,
      page.locator('[data-part="fault-scenario"] button'),
      label
    )
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  const other = (await ctx.open()).page
  await ctx.signIn(other, ctx.base, "operator")
  await ctx.openControl(other, ctx.base)

  // ── W2-10 시연용이 아닌 기기 — 스위치 없음 ──
  await ctx.openControl(page, ctx.base, "room-a-light-2")
  ctx.check(
    (await page.locator('[data-part="fault-controls"]').count()) === 0 &&
      (await page.locator('[data-part="fault-fold"]').count()) === 0,
    "W2-10 시연용이 아닌 기기에 장애 주입 칸 · 스위치가 있음"
  )
  // ── W2-10 시연용 기기 — 기기 카드 안 접힌 칸 「장애 주입」을 펼쳐 켬 ──
  await ctx.openControl(page, ctx.base, LIGHT)
  // 접힌 칸 안 = 스위치가 감춘 조상(React Aria 접힌 칸 hidden="until-found" — content-visibility: hidden) 안. Playwright isVisible()은
  // 웹킷에서 checkVisibility를 건너뛰어 그 안의 요소도 「보임」으로 센다(playwright-core 1.63 computeElementStyleVisibilityVisible) → 조상으로 본다
  ctx.check(
    await page.evaluate(() => {
      const sw = document.querySelector('[data-part="fault-switch"]')
      return sw === null || sw.closest("[hidden]") !== null
    }),
    "W2-10 장애 주입 스위치가 접힌 칸 밖에 보임"
  )
  await ctx.openFold(page, "fault-fold")
  await pickScenario(page, "늦은 응답(3초)")
  await page.locator('[data-part="fault-switch"]').click()
  await ctx.waitFor("W2-10 상세에 장애 주입 켜짐", async () =>
    (await page.locator('[data-part="device-detail"]').innerText()).includes(
      "장애 주입 켜짐 — 늦은 응답(3초)"
    )
  )
  // 도면의 장애 표시 — 기기 표시 안 경고 아이콘(덧표시 칸 · data-extra) · 읽는 이름에 「장애 주입 켜짐」(표시 폭은 그대로 — W2-53)
  await ctx.waitFor(
    "W2-10 다른 브라우저 도면에 장애 표시",
    async () =>
      (await other
        .locator(
          `[data-part="plan-device"][data-device="${LIGHT}"][data-fault] [data-part="device-marker"][data-extra]`
        )
        .count()) === 1 &&
      (await ctx.markerName(other, LIGHT)).endsWith("장애 주입 켜짐"),
    { timeout: 10_000 }
  )
  await other
    .locator('[data-part="control-view"] label')
    .filter({ hasText: /^표$/ })
    .click()
  await ctx.waitFor("W2-10 다른 브라우저 표에 시나리오 이름", async () =>
    (
      await other
        .locator(
          `[data-part="control-table"] table [data-part="fault-badge"][data-device="${LIGHT}"]`
        )
        .innerText()
        .catch(() => "")
    ).includes("장애 주입 켜짐 — 늦은 응답(3초)")
  )
  await ctx.wide(ctx, page, "W2-10 장애 주입 켜짐")
  // 다른 사람의 보통 기기 명령은 늦지 않음 — 운영자가 회의실 B 조명을 켬
  await ctx.openControl(other, ctx.base, "room-b-light-1")
  await ctx.watchControl(other, "room-b-light-1")
  const ob = await ctx.pressFor(other, "turn-on")
  const obLog = (await ctx.watched(other)).filter(
    (s) => s.command === ob.commandId
  )
  const obMs = ctx.stateSpan(obLog[0], obLog.at(-1))
  ctx.check(
    obMs < 2_500,
    `W2-10 보통 기기 명령이 장애에 걸림 — ${Math.round(obMs)}ms`
  )
  // 끔 → 사라짐(다른 화면에서도) — 폭을 바꾸면 카드가 다시 그려져 접힌 칸도 처음(접힘)으로 → 다시 펼침
  await ctx.openFold(page, "fault-fold")
  await page.locator('[data-part="fault-switch"]').click()
  await ctx.waitFor(
    "W2-10 끄면 상세에서 사라짐",
    async () =>
      (await page.locator('[data-part="device-detail"]').innerText()).includes(
        "장애 주입\n꺼짐"
      ) ||
      !(await page.locator('[data-part="device-detail"]').innerText()).includes(
        "장애 주입 켜짐"
      )
  )
  await ctx.openControl(other, ctx.base)
  await ctx.waitFor(
    "W2-10 끄면 다른 도면에서도 사라짐",
    async () =>
      (await other
        .locator(
          `[data-part="plan-device"][data-device="${LIGHT}"] [data-part="device-marker"][data-extra]`
        )
        .count()) === 0 &&
      !(await ctx.markerName(other, LIGHT)).includes("장애 주입"),
    { timeout: 10_000 }
  )
  const faults = await ctx.api.state(await ctx.tokenOf(ctx.api, "admin"))
  ctx.check(
    faults.devices.find((d) => d.id === LIGHT).fault === null,
    "W2-10 끈 뒤 서버에 장애가 남음"
  )

  // ── W2-14 double-delivery ──
  await ctx.openControl(page, ctx.base, OUTLET)
  const o0 = (await ctx.deviceNow(ctx.api, OUTLET)).state
  await ctx.injectFault(ctx.api, OUTLET, "double-delivery")
  await ctx.watchControl(page, OUTLET)
  const c14 = await ctx.pressFor(page, "turn-on")
  const o1 = (await ctx.deviceNow(ctx.api, OUTLET)).state
  const flips = (await ctx.watched(page))
    .map((s) => s.detail)
    .filter((p, i, a) => p !== null && p !== a[i - 1])
  ctx.check(
    o1.appliedSeq === o0.appliedSeq + 1 &&
      flips.join(",") === "off,on" &&
      (await ctx.historyRows(page)).length === 1,
    `W2-14 순번 ${o0.appliedSeq} → ${o1.appliedSeq} · 표시 ${flips.join(",")} · 기록 ${(await ctx.historyRows(page)).length}`
  )
  ctx.note(
    `W2-14 명령 ${c14.commandId} · appliedSeq ${o0.appliedSeq} → ${o1.appliedSeq}`
  )

  // ── W2-30 기기가 실패로 답함 ──
  await ctx.openControl(page, ctx.base, LIGHT)
  await ctx.injectFault(ctx.api, LIGHT, "fail-response")
  const l0 = (await ctx.deviceNow(ctx.api, LIGHT)).state
  const f30 = await ctx.pressFor(page, "turn-on", "failed")
  ctx.check(
    f30.noteText.includes("명령이 실패했습니다 — 기기가 실패로 답했습니다") &&
      f30.text.startsWith("켜기 — 실패"),
    `W2-30 실패 글 — ${f30.text} | ${f30.noteText}`
  )
  const l1 = (await ctx.deviceNow(ctx.api, LIGHT)).state
  ctx.check(
    l1.values.power === "off" &&
      l1.appliedSeq === l0.appliedSeq &&
      (await ctx.shownPower(page, LIGHT)).detail === "off",
    "W2-30 실패인데 기기 상태가 바뀜"
  )
  await ctx.wide(ctx, page, "W2-30 기기 실패")
  await page.locator('[data-part="command-retry"]').click()
  await ctx.newCommand(page, f30.commandId, "applied")
  ctx.check(
    (await ctx.deviceNow(ctx.api, LIGHT)).state.values.power === "on",
    "W2-30 다시 시도 뒤 켜짐이 아님"
  )

  // ── W2-30 전체 상태 실패 → 오류 + 다시 시도 ──
  const err = (await ctx.open()).page
  await ctx.signIn(err, ctx.base, "operator")
  let fail = true
  await err.route("**/api/state", async (route) => {
    if (fail)
      await route.fulfill({
        status: 500,
        contentType: "application/problem+json",
        body: JSON.stringify({ code: "INTERNAL", status: 500 }),
      })
    else await route.fallback()
  })
  await err.goto(`${ctx.base}/control`)
  await err.locator('[data-part="state-failed"]').waitFor()
  ctx.check(
    (await err.locator('[data-part="state-failed"]').innerText()).includes(
      "도면 정보를 받지 못했습니다"
    ),
    "W2-30 전체 상태 실패 글"
  )
  await ctx.wide(ctx, err, "W2-30 전체 상태 실패")
  fail = false
  await err.getByRole("button", { name: "다시 시도" }).click()
  await ctx.waitControl(err)
}
