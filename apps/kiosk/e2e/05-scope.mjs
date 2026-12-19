// 판정 표 11 KI-16 · KI-27 · KI-29 · KI-49 · KI-57 · KI-61 · KI-76 · KI-77(범위 거절) — 화면을 거치지 않는 REST 직접 · MQTT(크롬)
// 서버 판정이 기준(머리 「판정」) — 화면이 그 단추를 보이지 않아도 서버가 거절하는지 본다
// KI-16 · KI-57 맡지 않은 방 예약의 연장 · 취소 · 체크인 · 지금 끝내기 → 403 · 할 수 있는 일을 끈 단말 → 403 · 화면은 그 단추를 보이지 않음
// KI-29 체험 토큰 — 다른 방 예약 → 403 · 범위 밖 길이 → 400(데모 모드 폐기 · 다시 내주기 403 DEMO_LOCKED은 아래 층 B-2 · AD-48)
// KI-49 화면 길이는 30 · 60뿐 · REST 45분 → 400
// KI-61 층 입구 토큰 — 방 넷의 재실 · 예약만(기기 없음 · 사람 칸 없음) · 예약 연산 다섯 403 FORBIDDEN · MQTT 명령 발행 거절
// KI-27 서버 시계로 만료된 토큰 → REST 401 · MQTT CONNACK 거절(화면 계산과 무관)
export const name =
  "KI-16 · KI-27 · KI-29 · KI-49 · KI-61 범위 · 만료 — 서버 거절"
export const only = "chromium"

const MIN = 60_000

export async function run(ctx) {
  const rest = (method, path, token, body) =>
    ctx.kioskCall(ctx, method, path, { token, body })
  const expect = (r, status, code, where) =>
    ctx.check(
      r.status === status && (code === undefined || r.body?.code === code),
      `${where} → ${r.status} ${r.body?.code ?? ""}(기대 ${status}${code ? ` ${code}` : ""})`
    )

  // ── KI-16 · KI-57 · KI-76 · KI-77 맡지 않은 방 — 회의실 C 단말로 회의실 B(진행 중 시드 예약 rsv-seed-2)를 ──
  const c = await ctx.issueTerminal(ctx, "room-c")
  const door = (await ctx.terminalSession(ctx, c.code)).token
  expect(
    await rest("POST", "/reservations/rsv-seed-2/extend", door, {}),
    403,
    undefined,
    "KI-16 맡지 않은 방 연장"
  )
  expect(
    await rest("POST", "/reservations/rsv-seed-2/cancel", door),
    403,
    undefined,
    "KI-57 맡지 않은 방 취소"
  )
  expect(
    await rest("POST", "/reservations/rsv-seed-2/check-in", door),
    403,
    undefined,
    "KI-76 맡지 않은 방 체크인"
  )
  expect(
    await rest("POST", "/reservations/rsv-seed-2/finish", door),
    403,
    undefined,
    "KI-77 맡지 않은 방 지금 끝내기"
  )
  // 할 수 있는 일을 끈 단말(사람이 정할 것 2번)
  const off = await ctx.issueTerminal(ctx, "room-d", {
    abilities: { instant: false, extend: false, cancel: false },
    name: "E2E 끈 단말",
  })
  const offToken = (await ctx.terminalSession(ctx, off.code)).token
  expect(
    await rest("POST", "/kiosk/reservations", offToken, { minutes: 30 }),
    403,
    undefined,
    "KI-16 즉시 예약을 끈 단말"
  )
  // 화면은 그 단추를 보이지 않음 — 같은 단말을 다시 내준 코드로 등록
  const offUi = await ctx.reissueTerminal(ctx, off.terminal.terminalId)
  const { page } = await ctx.kioskOpen(ctx, "door")
  await ctx.registerCode(page, ctx.base, offUi.code)
  const actions = (await ctx.doorView(page)).actions.map((a) => a.part)
  ctx.check(
    actions.length === 0,
    `KI-16 할 수 있는 일이 꺼졌는데 단추가 보임 — ${actions.join(" · ")}`
  )

  // ── KI-29 · KI-49 체험 토큰 ──
  const trial = (await ctx.trialSession(ctx, "door")).token
  expect(
    await rest("POST", "/reservations/rsv-seed-1/extend", trial, {}),
    403,
    undefined,
    "KI-29 체험 토큰으로 다른 방(회의실 A) 연장"
  )
  expect(
    await rest("POST", "/reservations/rsv-seed-1/cancel", trial),
    403,
    undefined,
    "KI-29 체험 토큰으로 다른 방 취소"
  )
  expect(
    await rest("POST", "/kiosk/reservations", door, { minutes: 45 }),
    400,
    undefined,
    "KI-49 길이 45분"
  )
  expect(
    await rest("POST", "/kiosk/reservations", trial, { minutes: 90 }),
    400,
    undefined,
    "KI-29 범위 밖 길이 90분"
  )

  // ── KI-61 층 입구 ──
  const floor = (await ctx.trialSession(ctx, "floor")).token
  const st = await rest("GET", "/state", floor)
  ctx.check(st.status === 200, `KI-61 층 입구 /api/state → ${st.status}`)
  ctx.check(
    st.body.rooms.length === 4 && st.body.devices.length === 0,
    `KI-61 층 입구가 보는 것 — 방 ${st.body.rooms.length} · 기기 ${st.body.devices.length}(기대 4 · 0)`
  )
  ctx.check(
    st.body.reservations.every(
      (r) =>
        typeof r.mine === "boolean" &&
        (r.organizer === "현장 예약" || /^.○○$/.test(r.organizer))
    ),
    `KI-61 층 입구 예약에 사람 칸 — ${JSON.stringify(st.body.reservations[0])}`
  )
  expect(
    await rest("POST", "/kiosk/reservations", floor, { minutes: 30 }),
    403,
    "FORBIDDEN",
    "KI-61 층 입구 즉시 예약"
  )
  for (const [op, row] of [
    ["extend", "KI-61 연장"],
    ["cancel", "KI-61 취소"],
    ["check-in", "KI-76 층 입구 체크인"],
    ["finish", "KI-77 층 입구 지금 끝내기"],
  ])
    expect(
      await rest(
        "POST",
        `/reservations/rsv-seed-2/${op}`,
        floor,
        op === "extend" ? {} : undefined
      ),
      403,
      "FORBIDDEN",
      row
    )
  const link = await ctx.mqttLink(ctx.sim.simUrl, floor)
  try {
    const code = await link.publish("vso/cmd/room-a-light-1", {
      commandId: "e2e-floor",
      action: "power",
      value: "on",
    })
    ctx.check(
      code !== 0,
      `KI-61 층 입구 토큰의 명령 발행이 받아들여짐(${code})`
    )
  } finally {
    await link.close()
  }

  // ── KI-27 서버 시계로 만료된 토큰 ──
  const old = (await ctx.trialSession(ctx, "door")).token
  await ctx.api.shift(15 * MIN + 5_000)
  expect(
    await rest("GET", "/state", old),
    401,
    undefined,
    "KI-27 서버 시계로 만료된 토큰 REST"
  )
  const refused = await ctx
    .mqttLink(ctx.sim.simUrl, old)
    .then(async (l) => {
      await l.close()
      return false
    })
    .catch(() => true)
  ctx.check(refused, "KI-27 만료된 토큰으로 MQTT CONNACK이 받아들여짐")
  ctx.note("KI-27 시험 시계 +15분 5초 — 만료 토큰 REST 401 · CONNACK 거절")
}
