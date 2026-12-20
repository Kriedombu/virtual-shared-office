// 판정 표 08 W2-54 · W2-55 — 방 단위 「모두 켜기」 · 「모두 끄기」(I2 · 엔진 셋 · W2-54 +3폭)
// W2-54 도면의 방 이름 → 방 카드: 그 방 제어 대상(조명 · 냉난방 · 콘센트 — 센서 뺌)마다 목표 상태 명령 하나(ID 기기마다) · 진행 줄 기기마다 ·
//   다 끝나면 요약 「반영 확인 n · 실패 0 · 시간 초과 0」 · /api/state appliedSeq 기기마다 +1 · 다른 브라우저 W-1 · W-2도 기기마다 따라감
// W2-55 (라) 빠르게 두 번 → 기기마다 명령 하나 (나) fail-response를 시연용 조명 하나에 → 그 줄만 실패 · 요약에 둘 다 · 그 줄 「다시 시도」는
//   그 기기만 새 명령 ID (가) 일반 사용자가 보기만 되는 방(회의실 A — D-014) → 줄마다 실패 + 「이 기기를 제어할 권한이 없습니다」 · 모드 그대로 ·
//   단추는 보임 (다) 끊김 → 두 단추 잠금 + 카드 안 「연결이 끊겨 제어할 수 없습니다」 · 로컬 시뮬레이션 → 기기마다 로컬 명령(서버 순번 그대로)
export const name = "W2-54 · W2-55 방 단위 모두 켜기 · 모두 끄기"

const ROOM = "room-a"
const DEMO_LIGHT = "room-a-light-1"

/** 방 카드 줄 — [{ device, command, status, progress, failure }] */
const roomRows = (page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '[data-part="room-detail"] [data-part="room-row"]'
      ),
    ].map((r) => ({
      device: r.getAttribute("data-device"),
      command: r.getAttribute("data-command"),
      status: r.getAttribute("data-status"),
      progress:
        r
          .querySelector('[data-part="room-row-progress"]')
          ?.textContent?.trim() ?? null,
      failure:
        r
          .querySelector('[data-part="room-row-failure"]')
          ?.textContent?.trim() ?? null,
    }))
  )

const summaryText = (page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-part="room-detail"] [data-part="room-summary"]')
        ?.textContent?.trim() ?? null
  )

/** 모든 줄이 끝난 상태(시간 초과 · 실패 · 반영 확인 · 알 수 없음 · 거절)가 되고 요약이 그려질 때까지 */
const settled = (ctx, page, where) =>
  ctx.waitFor(
    where,
    async () => {
      const rows = await roomRows(page)
      const done = new Set([
        "applied",
        "failed",
        "timedOut",
        "unknown",
        "refused",
      ])
      const text = await summaryText(page)
      return rows.length > 0 && rows.every((r) => done.has(r.status)) && text
        ? { rows, text }
        : false
    },
    { timeout: 20_000 }
  )

const seqs = async (ctx, ids) => {
  const s = await ctx.api.state(await ctx.tokenOf(ctx.api, "admin"))
  return Object.fromEntries(
    ids.map((id) => [id, s.devices.find((d) => d.id === id).state.appliedSeq])
  )
}

export async function run(ctx) {
  const { page, context } = await ctx.open()
  const gate = await ctx.mqttGate(context)
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openControl(page, ctx.base)
  const state = await ctx.api.state(await ctx.tokenOf(ctx.api, "admin"))
  const CONTROLLABLE = new Set(["light", "hvac", "outlet"])
  // 대상 = 그 방 기기 가운데 제어할 수 있는 것(도면 차례 — 도면 기기 표시의 차례에서 그 방 것만)
  const planOrder = await page.evaluate(
    (room) =>
      [
        ...document.querySelectorAll(
          `[data-part="plan-device"][data-room="${room}"]`
        ),
      ].map((el) => el.getAttribute("data-device")),
    ROOM
  )
  const targets = planOrder.filter((id) =>
    CONTROLLABLE.has(state.devices.find((d) => d.id === id)?.kind)
  )
  ctx.check(
    targets.length === 5,
    `W2-54 회의실 A 대상 ${targets.join(",")}(조명 둘 · 냉난방 · 콘센트 둘)`
  )

  // 다른 브라우저 — 운영자 W-1 · W-2
  const w1 = (await ctx.open()).page
  await ctx.signIn(w1, ctx.base, "operator")
  const w2 = (await ctx.open()).page
  await ctx.signIn(w2, ctx.base, "operator")
  await ctx.openControl(w2, ctx.base)

  // ── W2-54 「모두 켜기」 ──
  await ctx.openRoomCard(page, ROOM)
  const rows0 = await roomRows(page)
  ctx.check(
    rows0.map((r) => r.device).join() === targets.join(),
    `W2-54 진행 줄 ${rows0.map((r) => r.device).join(",")} · 기대 ${targets.join(",")}`
  )
  const s0 = await seqs(ctx, targets)
  await page.locator('[data-part="room-on"]').click()
  const on = await settled(ctx, page, "W2-54 모두 켜기 끝")
  ctx.check(
    on.rows.every((r) => r.status === "applied") &&
      new Set(on.rows.map((r) => r.command)).size === targets.length &&
      on.rows.every((r) => r.command),
    `W2-54 줄마다 반영 확인 · 명령 ID 서로 다름 — ${JSON.stringify(on.rows)}`
  )
  ctx.check(
    on.text === `반영 확인 ${targets.length} · 실패 0 · 시간 초과 0`,
    `W2-54 요약 — ${on.text}`
  )
  ctx.check(
    on.rows.every((r) => r.progress?.startsWith("켜기 — 반영 확인")),
    `W2-54 진행 글 — ${on.rows.map((r) => r.progress).join(" | ")}`
  )
  const s1 = await seqs(ctx, targets)
  ctx.check(
    targets.every((id) => s1[id] === s0[id] + 1),
    `W2-54 appliedSeq 기기마다 +1 — ${JSON.stringify(s0)} → ${JSON.stringify(s1)}`
  )
  await ctx.waitFor("W2-54 다른 W-2 도면 기기마다 켜짐", async () => {
    for (const id of targets)
      if ((await ctx.shownPower(w2, id)).plan !== "on") return false
    return true
  })
  // W-1 기기 표의 이름(「회의실 A 조명 1」 — 방 이름 + 종류 + 번호)
  const KIND = { light: "조명", hvac: "냉난방", outlet: "콘센트" }
  const names = targets.map((id) => {
    const m = /^room-a-(light|hvac|outlet)(?:-(\d+))?$/.exec(id)
    return `회의실 A ${KIND[m[1]]}${m[2] ? ` ${m[2]}` : ""}`
  })
  await ctx.waitFor("W2-54 다른 W-1 기기 표 켜짐", async () => {
    const rows = await ctx.deviceRows(w1)
    return names.every((n) =>
      rows.some((r) => r.name === n && r.value.startsWith("켜짐"))
    )
  })
  await ctx.wide(ctx, page, "W2-54 방 카드 모두 켜기")

  // ── W2-55(라) 빠르게 두 번 → 기기마다 명령 하나 ──
  const s2 = await seqs(ctx, targets)
  await page.locator('[data-part="room-off"]').dblclick()
  const off = await settled(ctx, page, "W2-55(라) 모두 끄기 끝")
  const s3 = await seqs(ctx, targets)
  ctx.check(
    targets.every((id) => s3[id] === s2[id] + 1) &&
      off.rows.every((r) => r.status === "applied"),
    `W2-55(라) 두 번 눌러 명령이 둘 — ${JSON.stringify(s2)} → ${JSON.stringify(s3)}`
  )

  // ── W2-55(나) 일부만 실패 → 그 줄만 실패 · 요약에 둘 다 · 그 줄 다시 시도 ──
  await ctx.injectFault(ctx.api, DEMO_LIGHT, "fail-response")
  await page.locator('[data-part="room-on"]').click()
  const part = await settled(ctx, page, "W2-55(나) 일부 실패 끝")
  const bad = part.rows.find((r) => r.device === DEMO_LIGHT)
  ctx.check(
    bad?.status === "failed" &&
      part.rows
        .filter((r) => r.device !== DEMO_LIGHT)
        .every((r) => r.status === "applied"),
    `W2-55(나) 줄 상태 — ${JSON.stringify(part.rows)}`
  )
  ctx.check(
    part.text === `반영 확인 ${targets.length - 1} · 실패 1 · 시간 초과 0`,
    `W2-55(나) 요약 — ${part.text}`
  )
  await page
    .locator(
      `[data-part="room-row"][data-device="${DEMO_LIGHT}"] [data-part="room-row-retry"]`
    )
    .click()
  const retried = await ctx.waitFor(
    "W2-55 다시 시도 → 그 기기만 새 명령",
    async () => {
      const rows = await roomRows(page)
      const r = rows.find((x) => x.device === DEMO_LIGHT)
      return r && r.command !== bad.command && r.status === "applied"
        ? rows
        : false
    }
  )
  ctx.check(
    retried
      .filter((r) => r.device !== DEMO_LIGHT)
      .every(
        (r) =>
          r.command === part.rows.find((p) => p.device === r.device).command
      ),
    "W2-55 다시 시도가 다른 기기 명령까지 바꿈"
  )
  await ctx.waitFor(
    "W2-55 다시 시도 뒤 요약",
    async () =>
      (await summaryText(page)) ===
      `반영 확인 ${targets.length} · 실패 0 · 시간 초과 0`
  )

  // 운영자 화면 둘은 여기까지 — 닫아 무거운 실시간 화면 셋 이하(실행기 HEAVY_MAX · 검증기록 13 §11-11)
  await w1.context().close()
  await w2.context().close()

  // ── W2-55(가) 일반 사용자 — 보기만 되는 방 → 줄마다 서버 거절 ──
  const user = (await ctx.open()).page
  await ctx.signIn(user, ctx.base, "user")
  await ctx.openControl(user, ctx.base)
  await ctx.openRoomCard(user, ROOM)
  const u0 = await seqs(ctx, targets)
  await user.locator('[data-part="room-off"]').click()
  const denied = await settled(ctx, user, "W2-55(가) 거절 끝")
  ctx.check(
    denied.rows.length === targets.length &&
      denied.rows.every(
        (r) =>
          r.status === "failed" &&
          r.failure?.includes("이 기기를 제어할 권한이 없습니다")
      ),
    `W2-55(가) 줄마다 거절 — ${JSON.stringify(denied.rows)}`
  )
  ctx.check(
    denied.text === `반영 확인 0 · 실패 ${targets.length} · 시간 초과 0`,
    `W2-55(가) 요약 — ${denied.text}`
  )
  ctx.check((await ctx.modeOf(user)) === "server", "W2-55(가) 모드가 바뀜")
  const u1 = await seqs(ctx, targets)
  ctx.check(
    targets.every((id) => u1[id] === u0[id]),
    "W2-55(가) 거절인데 기기 순번이 바뀜"
  )

  // ── W2-55(다) 끊김 → 두 단추 잠금 · 카드 안 잠금 알림 → 로컬 → 기기마다 로컬 명령 ──
  gate.blocked = true
  await gate.cut()
  await ctx.waitFor(
    "W2-55(다) 끊김",
    async () => (await ctx.modeOf(page)) === "offline",
    { timeout: 5_000 }
  )
  const lock = await page.evaluate(() => {
    const off = (part) => {
      const b = document.querySelector(
        `[data-part="room-detail"] [data-part="${part}"]`
      )
      return (
        b?.hasAttribute("disabled") ||
        b?.getAttribute("aria-disabled") === "true" ||
        b?.hasAttribute("data-disabled")
      )
    }
    return {
      on: off("room-on"),
      off: off("room-off"),
      text:
        document
          .querySelector(
            '[data-part="room-detail"] [data-part="control-locked"]'
          )
          ?.textContent?.replace(/\s+/g, " ")
          .trim() ?? null,
    }
  })
  ctx.check(
    lock.on &&
      lock.off &&
      lock.text?.includes("연결이 끊겨 제어할 수 없습니다"),
    `W2-55(다) 잠금 — ${JSON.stringify(lock)}`
  )
  await page.route("**/api/**", (route) => route.abort("connectionrefused"))
  await ctx.waitFor(
    "W2-55(다) 로컬로 넘어감",
    async () => (await ctx.modeOf(page)) === "local",
    { timeout: 25_000 }
  )
  const l0 = await seqs(ctx, targets)
  await page.locator('[data-part="room-off"]').click()
  const local = await settled(ctx, page, "W2-55(다) 로컬 모두 끄기 끝")
  ctx.check(
    local.rows.every((r) => r.status === "applied") &&
      (await page
        .locator('[data-part="room-detail"] [data-part="local-control"]')
        .count()) === 1,
    `W2-55(다) 로컬 명령 — ${JSON.stringify(local.rows)}`
  )
  const l1 = await seqs(ctx, targets)
  ctx.check(
    targets.every((id) => l1[id] === l0[id]),
    "W2-55(다) 로컬 명령이 서버에 닿음"
  )
  await page.unroute("**/api/**")
  gate.blocked = false
  ctx.note(
    `W2-54 대상 ${targets.join(",")} · 요약 「${on.text}」 · W2-55(나) 「${part.text}」 · (가) 「${denied.text}」`
  )
}
