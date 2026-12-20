// 판정 표 07 W1-24 · W1-35 — 끊긴 기기 · 성공 + 경고(엔진 셋 +3폭)
// 시연용 조명에 drop-and-return(10초) · 시험 시계 +6초(다른 기기가 보고 → 그 조명이 끊김 판정 5초를 넘음 — 사람이 정할 것 4번)
// W1-24 기기 표 「끊김 · 마지막 수신 hh:mm:ss」(한국 시간 — /api/state의 그 기기 lastReportAt) · 연결된 기기가 한 칸 줆 · 돌아오면 풀림
// W1-35 끊긴 기기 + 재실 알 수 없음 방이 함께 → 요약 「60대 가운데 1대의 보고가 끊겼습니다 · 회의실 A 재실 알 수 없음 · 마지막 정상 보고 hh:mm:ss」
export const name = "W1-24 · W1-35 끊긴 기기 · 성공 + 경고"

const LIGHT = "room-a-light-1"
const LIGHT_NAME = "회의실 A 조명 1"

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  const admin = await ctx.tokenOf(ctx.api, "admin")

  // 재실 알 수 없음 먼저(W1-35)
  await ctx.api.fault(admin, "room-a-occ", "sensor-silence")
  await ctx.api.shift(31_000)
  await ctx.waitFor("W1-35 회의실 A 알 수 없음", async () =>
    (await ctx.roomText(page, "room-a"))?.includes("알 수 없음")
  )

  await ctx.api.fault(admin, LIGHT, "drop-and-return")
  await ctx.api.shift(6_000)
  const row = async () =>
    (await ctx.deviceRows(page)).find((r) => r.name === LIGHT_NAME)
  await ctx.waitFor(
    "W1-24 조명 끊김",
    async () => (await row())?.link === "stale"
  )
  // 타일 · 표 · 요약을 서버와 같은 때로 견준다 — 시계를 멈추고 화면이 따라잡은 뒤(시계를 옮긴 뒤 보고가 차례로 들어오는 동안
  // 한 번 읽으면 중간 값 — 화면 2/60 · 서버 58 · 검증기록 13 §11-13)
  let dev
  await ctx.boardSameAsState(
    ctx,
    page,
    "W1-24 타일 = /api/state",
    async ({ expect: e, state: st }) => {
      dev = st.devices.find((d) => d.id === LIGHT)
      // 침묵 중인 회의실 A 재실 센서도 보고가 멈춘 기기라 끊김으로 센다(끊김 = 보고가 5초 넘게 늦음 — 사람이 정할 것 4번)
      ctx.check(
        e.staleIds.slice().sort().join() ===
          [LIGHT, "room-a-occ"].sort().join(),
        `W1-24 서버 기준 끊긴 기기 ${e.staleIds.join(" · ")}`
      )
      const r = await row()
      ctx.check(
        r.last === `마지막 수신 ${ctx.hms(dev.state.lastReportAt)}`,
        `W1-24 마지막 수신 ${r.last} · 기대 ${ctx.hms(dev.state.lastReportAt)}`
      )
      ctx.check(
        r.value !== "" &&
          /끊김/.test(await page.locator('[data-part="devices"]').innerText()),
        "W1-24 「끊김」 글 없음"
      )
      const t = await ctx.tiles(page)
      ctx.check(
        t.connected.value === e.connected && t.connected.of === 60,
        `W1-24 연결된 기기 ${t.connected.text} · 기대 ${e.connected}/60`
      )
      const occ = st.rooms.find((x) => x.id === "room-a").occupancy
      const warn = await page
        .locator('[data-part="partial-warning"]')
        .innerText()
      for (const want of [
        `60대 가운데 ${e.staleIds.length}대의 보고가 끊겼습니다`,
        `회의실 A 재실 알 수 없음 · 마지막 정상 보고 ${ctx.hms(occ.lastOkAt)}`,
      ])
        ctx.check(
          warn.includes(want),
          `W1-35 요약에 「${want}」 없음 — ${warn}`
        )
    }
  )
  await ctx.wide(ctx, page, "W1-24 · W1-35 끊김")
  ctx.note(
    `W1-24 drop-and-return · 시계 +6초 → 끊김 · 마지막 수신 ${ctx.hms(dev.state.lastReportAt)}`
  )

  // ── 돌아오면 풀림(끊김 10초 · 침묵 60초가 지남) ──
  await ctx.api.shift(30_000)
  await ctx.waitFor(
    "W1-24 조명이 돌아옴",
    async () => (await row())?.link === "connected"
  )
  await ctx.waitFor(
    "W1-24 연결된 기기 60/60",
    async () => (await ctx.tiles(page)).connected.value === 60
  )
  await ctx.waitFor(
    "W1-35 경고 요약이 풀림",
    async () =>
      (await page.locator('[data-part="partial-warning"]').count()) === 0
  )
}
