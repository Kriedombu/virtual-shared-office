// 판정 표 07 W1-25 · W1-43 — 일반 사용자의 보기 범위 · 토픽 거절(크롬)
// W1-25 일반 사용자 = 공용 기기 + 예약한 방(시드: 회의실 A · C)의 기기만 — 타일 · 표 · 방 카드 · 이상 목록 어디에도 범위 밖 기기가 없음 · 운영자 · 관리자는 60대
//   방 카드 「지금 예약」은 그 사용자의 /api/state에 있는 예약만(W1-61) · 숨은 방(회의실 B) 환경 센서를 넘겨도 관리자 이상 목록에만 그 줄(서버 이상 기록 — S-65)
// W1-43 화면이 보낸 SUBSCRIBE에 범위 밖 기기 토픽 · 층 와일드카드가 없음 · SUBACK 하나를 거절(0x87)로 바꿔도 모드가 「서버 연결」 그대로(로컬로 넘어가지 않음)
//   WebSocket은 page.routeWebSocket으로 서버와 이어 두고, 흐름을 MQTT 패킷으로 다시 조립해 읽는다(프레임 하나에 패킷이 온전히 오지 않는다)
export const name = "W1-25 · W1-43 일반 사용자 범위 · 토픽 거절"
export const only = "chromium"

export async function run(ctx) {
  const { page, context } = await ctx.open()
  const subscribed = []
  let rejected = 0
  await context.routeWebSocket(/\/mqtt$/, (ws) => {
    const server = ws.connectToServer()
    const up = ctx.mqttStream()
    const down = ctx.mqttStream()
    ws.onMessage((m) => {
      for (const p of up(m)) {
        subscribed.push(...ctx.subscribeTopics(p))
        server.send(p.buf)
      }
    })
    server.onMessage((m) => {
      for (const p of down(m)) {
        const changed =
          rejected === 0 ? ctx.rejectLastSuback(p, 0x87) : undefined
        if (changed) rejected += 1
        ws.send(changed ?? p.buf)
      }
    })
  })
  await ctx.signIn(page, ctx.base, "user")
  const token = await ctx.tokenOf(ctx.api, "user")
  const st = await ctx.api.state(token)
  const visible = new Set(st.devices.map((d) => d.id))
  const hiddenRooms = st.rooms
    .filter((r) => !st.devices.some((d) => d.roomId === r.id))
    .map((r) => r.id)
  ctx.check(
    hiddenRooms.join() === "room-b,room-d",
    `W1-25 서버 기준 숨은 방 ${hiddenRooms.join(" · ")}`
  )

  // ── W1-25 타일 · 표 · 방 패널 ──
  await ctx.waitFor(
    "W1-25 연결된 기기 전체 = 보이는 기기 수",
    async () => (await ctx.tiles(page)).connected?.of === visible.size
  )
  const rows = await ctx.deviceRows(page)
  ctx.check(
    rows.length === visible.size,
    `W1-25 기기 표 ${rows.length}줄 · 기대 ${visible.size}`
  )
  for (const r of rows)
    ctx.check(
      !/회의실 [BD] /.test(r.name),
      `W1-25 범위 밖 기기가 표에 — ${r.name}`
    )
  for (const room of hiddenRooms) {
    const text = await ctx.roomText(page, room)
    ctx.check(
      /온도 ?볼 수 없음/.test(text) && /기기 ?0대 · 끊김 0대/.test(text),
      `W1-25 ${room} 패널에 범위 밖 값 — ${text}`
    )
    // 지금 예약 — 이 사용자의 전체 상태에 그 방 예약이 없으면 「지금 예약 없음」(볼 수 있는 예약만 — W1-61)
    if (!st.reservations.some((r) => r.roomId === room))
      ctx.check(
        /지금 예약 ?지금 예약 없음/.test(text),
        `W1-25 · W1-61 ${room} 볼 수 없는 예약이 방 카드에 — ${text}`
      )
  }
  ctx.note(
    `W1-25 일반 사용자 보이는 기기 ${visible.size}대(공용 + 회의실 A · C) · 숨은 방 ${hiddenRooms.join(" · ")}`
  )

  // ── W1-43 구독 토픽 · 거절 ──
  const outOfScope = subscribed.filter((t) => {
    const id = /^vso\/state\/[^/]+\/(.+)$/.exec(t)?.[1]
    return (
      id !== undefined &&
      (id.includes("+") || id.includes("#") || !visible.has(id))
    )
  })
  ctx.check(
    subscribed.includes("vso/gen"),
    `W1-43 세대 토픽 구독 없음 — ${subscribed.length}개`
  )
  ctx.check(
    outOfScope.length === 0,
    `W1-43 범위 밖 토픽 구독 ${outOfScope.slice(0, 3).join(" · ")}`
  )
  ctx.check(rejected === 1, `W1-43 SUBACK 거절로 바꾼 수 ${rejected}`)
  await ctx.waitLive(page)
  ctx.check(
    (await ctx.modeOf(page)) === "server",
    "W1-43 토픽 거절 뒤 서버 연결이 아님"
  )
  ctx.note(
    `W1-43 SUBSCRIBE 토픽 ${subscribed.length}개(범위 밖 0) · 첫 SUBACK 마지막 코드를 0x87로 바꿈 → 모드 server`
  )

  // ── 운영자 · 관리자는 60대 ──
  const pages = {}
  for (const role of ["operator", "admin"]) {
    const { page: p } = await ctx.open()
    await ctx.signIn(p, ctx.base, role)
    await ctx.waitFor(
      `W1-25 ${role} 60대`,
      async () => (await ctx.tiles(p)).connected?.of === 60
    )
    pages[role] = p
  }

  // ── W1-25 이상 목록 — 숨은 방(회의실 B) 환경 센서를 넘김 → 관리자에게만 ──
  const admin = pages.admin
  await ctx.openAnomalies(admin)
  await ctx.openAnomalies(page)
  const pm25 = ctx.THRESHOLDS.pm25.max + 30
  await ctx.api.setValues("room-b-env", { pm25 })
  await ctx.waitFor("W1-25 관리자 이상 목록에 회의실 B 환경 센서", async () =>
    (await ctx.anomalyText(admin)).includes("회의실 B 환경 센서")
  )
  // 그 뒤 보이는 방(회의실 A)도 넘겨 일반 사용자 목록이 회의실 B 줄이 생긴 뒤에 다시 받았음을 확인한 다음 견준다
  await ctx.api.setValues("room-a-env", { pm25 })
  await ctx.waitFor(
    "W1-25 일반 사용자 이상 목록에 회의실 A 환경 센서",
    async () => (await ctx.anomalyText(page)).includes("회의실 A 환경 센서")
  )
  const userList = await ctx.anomalyText(page)
  ctx.check(
    !userList.includes("회의실 B"),
    `W1-25 일반 사용자 이상 목록에 범위 밖 기기 — ${userList.replace(/\s+/g, " ")}`
  )
  // 줄마다 기기를 관리자 서버 기록으로 맞춰 봄 — 범위 밖 줄은 기기 이름 없이 그려질 수 있어 글자만으로는 못 잡는다(D-110 뒤 증거 채우기 — 서버 거르기를 빼도 글자 검사는 통과했음)
  const adminRest = await ctx.api.anomalies(await ctx.tokenOf(ctx.api, "admin"))
  const deviceOf = new Map(adminRest.anomalies.map((a) => [a.id, a.deviceId]))
  const rowIds = await page
    .locator('[data-part="anomalies-now"] [data-anomaly]')
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-anomaly")))
  const outRows = rowIds.filter((id) => !visible.has(deviceOf.get(id) ?? ""))
  ctx.check(
    rowIds.length > 0 && outRows.length === 0,
    `W1-25 일반 사용자 이상 목록 줄 ${rowIds.length}개 가운데 범위 밖(또는 모르는) 기기 ${outRows.length}개`
  )
  const userRest = await ctx.api.anomalies(token)
  ctx.check(
    userRest.anomalies.every((a) => visible.has(a.deviceId)),
    "W1-25 일반 사용자 /api/anomalies에 범위 밖 기기"
  )
  ctx.note(
    `W1-25 회의실 B 미세먼지 ${pm25} → 관리자 이상 목록에 있음 · 일반 사용자 목록 · REST(${userRest.anomalies.length}줄)에 없음`
  )
}
