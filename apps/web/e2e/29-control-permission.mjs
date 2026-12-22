// 판정 표 08 W2-24 · W2-17 · W2-25 — 권한 없는 역할 · 실패했는데 기기 상태가 바뀜 · 없는 기기 ID(엔진 셋 +3폭 · W2-25는 크롬)
// W2-24 일반 사용자가 보기만 되는 방(회의실 A — 예약은 20분 뒤 시작 · D-014)의 조명에 「켜기」 → 브로커 발행 권한 거절(PUBACK 135 · D-021) →
//   진행 「실패」 · 「이 기기를 제어할 권한이 없습니다」 · 모드 「서버 연결」 그대로 · 기기 표시 · /api/state 그대로(단추는 보임 — 사람이 정할 것 2번)
// W2-17 그 사이 운영자가 같은 조명을 켬 → 일반 사용자 화면에 명령 「실패」와 기기 표시 「켜짐」이 따로 보임
// W2-25 화면이 아는 기기 목록에 없는 ID를 넣고(/api/state 바꿔치기) 「켜기」 → 서버가 거절(브로커 발행 권한 — 없는 기기도 PUBACK 135) → 「실패」 ·
//   로컬로 넘어가지 않음 · /api/state에 그 기기 없음 · 주소의 없는 ID는 상세 칸 「이 기기를 찾을 수 없습니다」
export const name = "W2-24 · W2-17 · W2-25 권한 거절 · 없는 기기"

const LIGHT = "room-a-light-2"
const FAKE = "room-a-light-9"

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "user")
  await ctx.openControl(page, ctx.base, LIGHT)
  const s0 = await ctx.deviceNow(ctx.api, LIGHT)
  ctx.check(s0.state.values.power === "off", "시작 — 조명이 꺼져 있지 않음")

  // ── W2-24 ──
  const f = await ctx.powerFor(page, "on", "failed")
  ctx.check(
    f.note === "denied" &&
      f.noteText.includes("이 기기를 제어할 권한이 없습니다"),
    `W2-24 거절 글 — ${f.noteText}`
  )
  ctx.check((await ctx.modeOf(page)) === "server", "W2-24 모드가 바뀜")
  const s1 = await ctx.deviceNow(ctx.api, LIGHT)
  ctx.check(
    s1.state.values.power === "off" &&
      s1.state.appliedSeq === s0.state.appliedSeq &&
      (await ctx.shownPower(page, LIGHT)).detail === "off",
    "W2-24 거절인데 기기 상태가 바뀜"
  )
  await ctx.wide(ctx, page, "W2-24 권한 거절")

  // ── W2-17 그 사이 운영자가 켬 ──
  const op = (await ctx.open()).page
  await ctx.signIn(op, ctx.base, "operator")
  await ctx.openControl(op, ctx.base, LIGHT)
  await ctx.powerFor(op, "on")
  await ctx.waitFor(
    "W2-17 일반 사용자 화면 기기 표시 켜짐",
    async () => (await ctx.shownPower(page, LIGHT)).detail === "on"
  )
  const still = await ctx.latestCommand(page)
  ctx.check(
    still.commandId === f.commandId && still.status === "failed",
    `W2-17 실패가 기기 표시에 덮임 — ${still.status}`
  )
  await ctx.wide(ctx, page, "W2-17 실패 · 켜짐 따로")

  if (ctx.engine !== "chromium") return
  // ── W2-25 없는 기기 ID(크롬) ──
  const admin = (await ctx.open()).page
  await ctx.signIn(admin, ctx.base, "admin")
  await admin.goto(`${ctx.base}/control?device=nope`)
  await ctx.waitControl(admin)
  await admin.locator('[data-part="device-not-found"]').waitFor()
  ctx.check(
    (
      await admin.locator('[data-part="device-not-found"]').innerText()
    ).includes("이 기기를 찾을 수 없습니다"),
    "W2-25 주소의 없는 ID 글"
  )
  // 기기 카드는 열지 않음 · 「도면으로」 → 주소에서 device를 뺌(바꿔 씀)
  ctx.check(
    (await admin.locator('[data-part="device-detail"]').count()) === 0,
    "W2-25 없는 ID에 기기 카드가 열림"
  )
  await admin
    .locator('[data-part="device-not-found"]')
    .getByRole("button", { name: "도면으로" })
    .click()
  await ctx.waitFor(
    "W2-25 「도면으로」 → 주소에서 device가 빠지고 알림이 사라짐",
    async () =>
      !/device=/.test(admin.url()) &&
      (await admin.locator('[data-part="device-not-found"]').count()) === 0
  )
  await admin.route("**/api/state", (route) =>
    ctx.rewriteJson(route, (s) => {
      const base = s.devices.find((d) => d.id === LIGHT)
      return { ...s, devices: [...s.devices, { ...base, id: FAKE }] }
    })
  )
  await ctx.openControl(admin, ctx.base, FAKE)
  // FAKE는 LIGHT의 상태를 베낌 — 앞 W2-17에서 켜졌으면 Switch는 「끄기」만 냄(D-068)
  const fake = await ctx.powerFor(
    admin,
    await ctx.oppositePower(admin),
    "failed"
  )
  ctx.check((await ctx.modeOf(admin)) === "server", "W2-25 로컬로 넘어감")
  const server = await ctx.api.state(await ctx.tokenOf(ctx.api, "admin"))
  ctx.check(
    !server.devices.some((d) => d.id === FAKE),
    "W2-25 서버에 없는 기기가 생김"
  )
  ctx.note(
    `W2-25 없는 기기 ${FAKE} 전원 Switch → ${fake.text} · ${fake.noteText}(브로커 발행 거절 — 없는 기기 · 권한 없음이 같은 PUBACK 135)`
  )
}
