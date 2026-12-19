// 판정 표 11 KI-40 · KI-64 — 재실 셋(K-2 문 앞) · 한 방의 재실 센서가 끊김(K-4 층 입구)(엔진 셋 +고정)
// 만드는 길(사람이 정할 것 6번 권고): 시연용 재실 센서는 회의실 A라 K-2는 시드 단말 kiosk-room-a(다시 내주기 코드로 등록) ·
// 인원은 검토 모드 시험 약속 「방 인원 넣기」(D-026) · 침묵은 회의실 A 재실 센서에 sensor-silence(60초) + 시험 시계 +31초
// KI-40 「재실 있음」 · 「재실 없음」 · 「알 수 없음 · 마지막 정상 보고 hh:mm:ss」 — 알 수 없음을 「없음」 · 「0명」으로 보이지 않음 · tone 셋이 갈림 ·
//       시각은 한국 시간(문 앞 문맥은 브라우저 시간대를 로스앤젤레스로 둠)
// KI-64 층 입구 방 목록 「회의실 A · 재실 알 수 없음 · 마지막 정상 보고 hh:mm:ss」
// 재실 글은 줄 전체가 아니라 재실 표시 부품(data-part=occupancy)만 읽는다 — 줄 전체 글이면 이름표 「재실」과 값이 이어 붙어 견줌이 흐려짐
export const name = "KI-40 · KI-64 재실 셋 · 층 입구 알 수 없음"

/** K-2 재실 표시 — 글 · 알려진 값인지 · tone */
const doorOccupancy = (page) =>
  page.evaluate(() => {
    const el = document.querySelector(
      '[data-part="room-facts"] [data-part="occupancy"]'
    )
    if (el === null) return null
    const badge = el.matches('[data-slot="status-badge"]')
      ? el
      : el.querySelector('[data-slot="status-badge"]')
    return {
      text: (el.textContent ?? "").replace(/\s+/g, " ").trim(),
      known: el.getAttribute("data-known"),
      tone: badge?.getAttribute("data-tone") ?? null,
    }
  })

/** K-4 방 목록 한 줄의 방 이름 · 재실 표시 */
const floorOccupancy = (page, roomId) =>
  page.evaluate((id) => {
    const row = document.querySelector(
      `[data-part="floor-room"][data-room="${id}"]`
    )
    const clean = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim()
    return row === null
      ? null
      : {
          row: clean(row),
          occupancy: clean(row.querySelector('[data-part="occupancy"]')),
          known: row
            .querySelector('[data-part="occupancy"]')
            ?.getAttribute("data-known"),
        }
  }, roomId)

export async function run(ctx) {
  const admin = await ctx.adminTokenFor(ctx.api)
  const { code } = await ctx.reissueTerminal(ctx, "kiosk-room-a")
  const { page } = await ctx.kioskOpen(ctx, "door", {
    timezoneId: "America/Los_Angeles",
  })
  await ctx.registerCode(page, ctx.base, code)
  ctx.check(
    (await ctx.doorView(page)).room === "회의실 A",
    "KI-40 시드 단말 K-2가 회의실 A가 아님"
  )
  const { page: floor } = await ctx.kioskOpen(ctx, "floor")
  await ctx.startTrial(floor, ctx.base, "floor")

  // ── 인원 2 → 재실 있음 ──
  await ctx.api.setPeople("room-a", 2)
  await ctx.waitFor(
    "KI-40 회의실 A 재실 있음",
    async () => (await doorOccupancy(page))?.text === "재실 있음"
  )
  const present = await doorOccupancy(page)
  await ctx.fixedSize(ctx, page, "KI-40 재실 있음", "door", { oneScreen: true })

  // ── 침묵 → 30초 넘음 → 알 수 없음 ──
  await ctx.api.fault(admin, "room-a-occ", "sensor-silence")
  await ctx.api.shift(31_000)
  await ctx.waitFor(
    "KI-40 회의실 A 알 수 없음",
    async () => (await doorOccupancy(page))?.known === "false"
  )
  const st = await ctx.api.state(admin)
  const occ = st.rooms.find((r) => r.id === "room-a").occupancy
  ctx.check(occ.view === "unknown", `KI-40 서버 재실 ${JSON.stringify(occ)}`)
  const lastOk = ctx.seoulClock(Date.parse(occ.lastOkAt)).hms
  const unknown = await doorOccupancy(page)
  ctx.check(
    unknown.text === `알 수 없음 마지막 정상 보고 ${lastOk}`,
    `KI-40 알 수 없음 · 마지막 정상 보고 ${lastOk}(한국 시간) — ${unknown.text}`
  )
  ctx.check(
    !/재실 없음|0명/.test(unknown.text),
    `KI-40 알 수 없음이 0명 · 재실 없음으로 보인다 — ${unknown.text}`
  )
  ctx.check(
    unknown.tone === "neutral",
    `KI-40 알 수 없음 tone이 neutral이 아님 — ${unknown.tone}`
  )
  await ctx.fixedSize(ctx, page, "KI-40 알 수 없음", "door", {
    oneScreen: true,
  })

  // ── KI-64 층 입구 방 목록 ──
  await ctx.waitFor(
    "KI-64 층 입구 회의실 A 알 수 없음",
    async () => (await floorOccupancy(floor, "room-a"))?.known === "false"
  )
  const row = await floorOccupancy(floor, "room-a")
  ctx.check(
    row.row.includes("회의실 A") &&
      row.occupancy === `재실 알 수 없음 마지막 정상 보고 ${lastOk}`,
    `KI-64 회의실 A · 재실 알 수 없음 · 마지막 정상 보고 ${lastOk} — ${JSON.stringify(row)}`
  )
  const others = await Promise.all(
    ["room-b", "room-c", "room-d"].map((id) => floorOccupancy(floor, id))
  )
  ctx.check(
    others.every((o) => o?.known === ""),
    `KI-64 다른 방까지 알 수 없음 — ${JSON.stringify(others)}`
  )
  await ctx.fixedSize(ctx, floor, "KI-64 한 방 알 수 없음", "floor", {
    oneScreen: true,
  })
  ctx.note(
    `KI-40 · KI-64 sensor-silence(60초) · 시계 +31초 → 알 수 없음 · 마지막 정상 보고 ${lastOk}(문 앞 문맥 시간대 로스앤젤레스)`
  )

  // ── 침묵이 끝나면 다시 재실 있음 → 인원 0 → 재실 없음 ──
  await ctx.api.shift(30_000)
  await ctx.waitFor(
    "KI-40 침묵이 끝나 재실 있음",
    async () => (await doorOccupancy(page))?.text === "재실 있음"
  )
  await ctx.api.setPeople("room-a", 0)
  await ctx.waitFor(
    "KI-40 회의실 A 재실 없음",
    async () => (await doorOccupancy(page))?.text === "재실 없음"
  )
  const absent = await doorOccupancy(page)
  ctx.check(
    new Set([present.tone, unknown.tone, absent.tone]).size === 3,
    `KI-40 tone이 셋으로 갈리지 않음 — 있음 ${present.tone} · 알 수 없음 ${unknown.tone} · 없음 ${absent.tone}`
  )
  await ctx.fixedSize(ctx, page, "KI-40 재실 없음", "door", { oneScreen: true })
  ctx.note(
    `KI-40 tone 있음 ${present.tone} · 알 수 없음 ${unknown.tone} · 없음 ${absent.tone}`
  )
}
