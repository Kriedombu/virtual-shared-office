// 판정 표 09 W3-23 — 센서 데이터가 유효한 시간(30초): sensor-silence(60초) → 30초 뒤 방 표 · 상세 칸이 「알 수 없음 · 마지막 정상 보고 hh:mm:ss」 ·
// 「0명」 · 「재실 없음」으로 보이지 않음 · 그 방 칸에 「알 수 없음인 동안에는 재실 0명 자동 끄기가 실행되지 않습니다」(엔진 셋 +3폭)
export const name = "W3-23 재실 알 수 없음(유효 30초)"

const ROOM = "room-a"

export async function run(ctx) {
  const page = (await ctx.open()).page
  await ctx.signIn(page, ctx.base, "operator")
  await ctx.openRooms(page, ctx.base, { room: ROOM })
  await ctx.waitFor("W3-23 시작 — 회의실 A 재실 없음", async () => {
    const c = (await ctx.roomCells(page))[ROOM]
    return c?.occupancy === "absent"
  })

  await ctx.injectFault(ctx.api, "room-a-occ", "sensor-silence")
  await ctx.api.shift(31_000)
  await ctx.waitFor("W3-23 방 표 알 수 없음", async () => {
    const c = (await ctx.roomCells(page))[ROOM]
    return c?.occupancy === "unknown"
  })
  const occ = await ctx.occupancyNow(ctx.api, ROOM)
  ctx.check(occ.view === "unknown", `W3-23 서버 재실 ${JSON.stringify(occ)}`)
  const lastOk = ctx.hms(occ.lastOkAt)
  const cell = (await ctx.roomCells(page))[ROOM]
  ctx.check(
    cell.occupancyText.includes("알 수 없음") &&
      cell.occupancyText.includes(`마지막 정상 보고 ${lastOk}`) &&
      cell.occupancyText.includes(
        "알 수 없음인 동안에는 재실 0명 자동 끄기가 실행되지 않습니다"
      ),
    `W3-23 방 표 칸 — ${cell.occupancyText}`
  )
  // 안내 글(「…재실 0명이라 끄는…」)을 빼고 본다 — 값으로 「0명」 · 「재실 없음」이 보이면 안 됨
  const HOLD = "알 수 없음인 동안에는 재실 0명 자동 끄기가 실행되지 않습니다"
  ctx.check(
    !/재실 없음|0명/.test(cell.occupancyText.replace(HOLD, "")),
    `W3-23 방 표가 0명 · 재실 없음으로 보임 — ${cell.occupancyText}`
  )
  const sensor = (
    (await page.locator('[data-part="room-sensor"]').textContent()) ?? ""
  ).replace(/\s+/g, " ")
  ctx.check(
    sensor.includes("알 수 없음") &&
      sensor.includes(`마지막 정상 보고 ${lastOk}`) &&
      !/재실 없음|0명/.test(sensor.replace(HOLD, "")),
    `W3-23 상세 칸 — ${sensor}`
  )
  // 침묵은 시험 시계로 60초 — 남은 29초(실제 시각) 안에 폭 셋 + axe. 상태가 끝났으면 다시 만들어 남은 걸음만
  await ctx.wideWhile(ctx, page, "W3-23 알 수 없음", {
    holds: async () =>
      (await ctx.roomCells(page))[ROOM]?.occupancy === "unknown",
    enter: async () => {
      await ctx.injectFault(ctx.api, "room-a-occ", "sensor-silence")
      await ctx.api.shift(31_000)
      await ctx.waitFor("W3-23 다시 알 수 없음", async () => {
        const c = (await ctx.roomCells(page))[ROOM]
        return c?.occupancy === "unknown"
      })
    },
  })

  // 침묵이 끝나면 다시 재실 없음
  await ctx.api.shift(30_000)
  await ctx.waitFor("W3-23 침묵이 끝나 재실 없음", async () => {
    const c = (await ctx.roomCells(page))[ROOM]
    return c?.occupancy === "absent"
  })
  ctx.note(
    `W3-23 sensor-silence · 시계 +31초 → 알 수 없음 · 마지막 정상 보고 ${lastOk}`
  )
}
