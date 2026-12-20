// 판정 표 08 W2-46 · W2-47 · W2-48 — 방 칠하기 레이어 「상태」 · 「재실」 · 층 고르기(엔진 셋 +3폭)
// W2-46 레이어 「상태」(처음 값): 방마다 그 방 기기 보고 가운데 가장 나쁜 것 — 기준 초과 warning > 끊김 neutral > 정상(칠 없음) ·
//   방 이름 옆 글(「기준 초과 n」 · 「끊김 n」 · 「정상」) · 라운지도 한 구역 · 넘기는 길은 시험 약속 「기기 값 넣기」(값은 core THRESHOLDS) ·
//   끊김은 시연용 재실 센서 sensor-silence + 시계 6초(07 끊김 판정 DEVICE_STALE_MS 5초)
// W2-47 레이어 「재실」: 있음 info · 없음 success · 알 수 없음 neutral + 「알 수 없음 · 마지막 정상 보고 hh:mm:ss」(W-1 방 패널과 같은 글) ·
//   라운지 칠 없음 + 「재실 센서 없음」 · 인원은 시험 약속 「방 인원 넣기」 · 알 수 없음은 sensor-silence + 시계 31초
// W2-48 본문 위 왼쪽 「층」 고르기 — 선택지 하나 「3층」 · 도면 이름 「3층 도면 — 기기 표시」
export const name = "W2-46 · W2-47 · W2-48 방 칠하기 레이어 · 층 고르기"

/** 방의 칠(rect data-tone)과 방 이름 옆 글 */
const paintOf = (page, room) =>
  page.evaluate((id) => {
    const fill = document.querySelector(
      `[data-part="plan-room-fill"][data-room="${id}"]`
    )
    const text = document.querySelector(
      `[data-part="room-paint-text"][data-room="${id}"]`
    )
    return {
      tone: fill?.getAttribute("data-tone") ?? null,
      text: text?.textContent?.replace(/\s+/g, " ").trim() ?? null,
    }
  }, room)

const layerTab = (page, label) =>
  page
    .locator('[data-part="control-layer"] label')
    .filter({ hasText: new RegExp(`^${label}$`) })

export async function run(ctx) {
  await ctx.calmValues(ctx.api)
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openControl(page, ctx.base)
  const admin = await ctx.tokenOf(ctx.api, "admin")
  const T = ctx.THRESHOLDS

  // ── W2-48 층 고르기 ──
  const floor = page.locator('[data-part="control-floor"]')
  ctx.check(
    (await floor.innerText()).includes("층") &&
      (await floor.locator("button").innerText()).trim() === "3층",
    `W2-48 층 고르기 — ${await floor.innerText()}`
  )
  await floor.locator("button").click()
  const options = await page.getByRole("option").allInnerTexts()
  ctx.check(
    options.map((o) => o.trim()).join() === "3층",
    `W2-48 층 선택지 — ${options.join(" · ")}`
  )
  await page.keyboard.press("Escape")
  await ctx.waitFor(
    "W2-48 층 목록 닫힘",
    async () => (await page.getByRole("option").count()) === 0
  )
  ctx.check(
    (await page
      .locator('[data-part="floor-plan"]')
      .getAttribute("aria-label")) === "3층 도면 — 기기 표시",
    "W2-48 도면 이름"
  )

  // ── W2-46 레이어 「상태」 — 처음 값 · 정상은 칠 없음 ──
  ctx.check(
    (await page
      .locator('[data-part="control-plan"]')
      .getAttribute("data-layer")) === "status",
    "W2-46 처음 레이어가 「상태」가 아님"
  )
  for (const room of ["room-a", "room-b", "room-c", "room-d", "lounge"]) {
    const p = await paintOf(page, room)
    ctx.check(
      p.tone === "none" && p.text === "정상",
      `W2-46 ${room} 처음 칠 ${JSON.stringify(p)}`
    )
  }
  // 기준 초과 — 회의실 A 미세먼지 · 라운지 환경 센서 1 온도(라운지도 한 구역)
  await ctx.api.setValues("room-a-env", { pm25: T.pm25.max + 32 })
  await ctx.api.setValues("lounge-env-1", {
    temperature: T.temperature.max + 2,
  })
  await ctx.waitFor("W2-46 기준 초과 → warning", async () => {
    const a = await paintOf(page, "room-a")
    const l = await paintOf(page, "lounge")
    return (
      a.tone === "warning" &&
      a.text === "기준 초과 1" &&
      l.tone === "warning" &&
      l.text === "기준 초과 1"
    )
  })
  ctx.check(
    (await paintOf(page, "room-b")).tone === "none",
    "W2-46 넘지 않은 방까지 칠함"
  )
  await ctx.wide(ctx, page, "W2-46 기준 초과")
  // 끊김 — 회의실 A 재실 센서 침묵 + 6초(기준 초과과 함께일 때의 차례는 단위 「W2-46」이 본다)
  await ctx.api.fault(admin, "room-a-occ", "sensor-silence")
  await ctx.api.shift(6_000)
  // 값을 되돌리면 끊김만 남음 → neutral 「끊김 1」
  await ctx.calmValues(ctx.api)
  await ctx.waitFor("W2-46 되돌리면 끊김 1", async () => {
    const a = await paintOf(page, "room-a")
    return a.tone === "neutral" && a.text === "끊김 1"
  })
  await ctx.waitFor(
    "W2-46 라운지 되돌림 → 정상",
    async () => (await paintOf(page, "lounge")).text === "정상"
  )
  await ctx.wide(ctx, page, "W2-46 끊김")
  // 침묵이 끝나면(60초) 풀림
  await ctx.api.shift(60_000)
  await ctx.waitFor("W2-46 침묵이 끝나 정상", async () => {
    const a = await paintOf(page, "room-a")
    return a.tone === "none" && a.text === "정상"
  })

  // ── W2-47 레이어 「재실」 ──
  await ctx.api.setPeople("room-a", 2)
  await ctx.api.setPeople("room-b", 0)
  await layerTab(page, "재실").click()
  await ctx.waitFor(
    "W2-47 레이어 재실",
    async () =>
      (await page
        .locator('[data-part="control-plan"]')
        .getAttribute("data-layer")) === "occupancy"
  )
  await ctx.waitFor(
    "W2-47 있음 info · 없음 success · 라운지 칠 없음",
    async () => {
      const a = await paintOf(page, "room-a")
      const b = await paintOf(page, "room-b")
      const l = await paintOf(page, "lounge")
      return (
        a.tone === "info" &&
        a.text === "재실 있음" &&
        b.tone === "success" &&
        b.text === "재실 없음" &&
        l.tone === "none" &&
        l.text === "재실 센서 없음"
      )
    }
  )
  await ctx.wide(ctx, page, "W2-47 재실")
  // 알 수 없음 — 침묵 + 31초 → neutral · 마지막 정상 보고 · 「재실 없음」처럼 그리지 않음 · W-1 방 패널과 같은 글
  await ctx.api.fault(admin, "room-a-occ", "sensor-silence")
  await ctx.api.shift(31_000)
  await ctx.waitFor("W2-47 알 수 없음", async () => {
    const a = await paintOf(page, "room-a")
    return a.tone === "neutral" && a.text?.startsWith("알 수 없음")
  })
  const st = await ctx.api.state(admin)
  const occ = st.rooms.find((r) => r.id === "room-a").occupancy
  const lastOk = ctx.hms(occ.lastOkAt)
  const a = await paintOf(page, "room-a")
  ctx.check(
    a.text === `알 수 없음 · 마지막 정상 보고 ${lastOk}` &&
      !/재실 없음|0명/.test(a.text),
    `W2-47 알 수 없음 글 — ${a.text} · 서버 마지막 정상 ${lastOk}`
  )
  const w1 = (await ctx.open()).page
  await ctx.signIn(w1, ctx.base, "admin")
  let w1Text = null
  await ctx
    .waitFor("W2-47 W-1 방 패널과 같은 글", async () => {
      w1Text = await ctx.roomText(w1, "room-a")
      // W-1 방 패널은 배지(알 수 없음)와 마지막 정상 보고가 다른 칸 — 같은 값(알 수 없음 · 같은 시각)인지 본다
      return (
        w1Text?.includes("알 수 없음") &&
        w1Text.includes(`마지막 정상 보고 ${lastOk}`)
      )
    })
    .catch((e) => {
      throw new Error(`${e.message} — W-1 「${w1Text}」 · W-2 「${a.text}」`)
    })
  await ctx.wide(ctx, page, "W2-47 알 수 없음")
  // 표 보기에서는 레이어 고르기를 감춤(W2-51)
  await page
    .locator('[data-part="control-view"] label')
    .filter({ hasText: /^표$/ })
    .click()
  await page.locator('[data-part="control-table"]').waitFor()
  ctx.check(
    (await page.locator('[data-part="control-layer"]').count()) === 0,
    "W2-51 표 보기에서 레이어 고르기가 보임"
  )
  ctx.note(
    `W2-46 넣은 값 회의실 A 미세먼지 ${T.pm25.max + 32} · 라운지 환경 센서 1 ${T.temperature.max + 2}℃ · 끊김은 sensor-silence + 6초 · W2-47 알 수 없음 마지막 정상 ${lastOk}`
  )
}
