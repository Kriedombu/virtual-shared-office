// 판정 표 08 W2-27 · W2-1(방 칠 그대로 포함) · W2-2 · W2-3 · W2-5 · W2-6 · W2-11(나) · W2-13(가) · W2-26 · W2-38(잇단 명령 다섯) — 보통 흐름(엔진 셋 +3폭)
// 기본 늦춤: 검토 모드 MOCK_SLOW_MS 기본 600ms(접수 응답) — 「보냄」이 눈에 보이는 동안 다음 그림 안에 뜨는지 본다(W2-3)
// 기기 표시(보고) · 명령 진행은 그림마다(rAF) 적은 기록(watchControl)으로 판정 — 고정 시간 뒤 한 번 읽지 않는다
export const name =
  "W2-27 · W2-1 · W2-2 · W2-3 · W2-5 · W2-6 · W2-11 · W2-13 · W2-26 · W2-38 보통 흐름"

const LIGHT = "room-a-light-1"
const OUTLET = "room-a-outlet-1"
const HVAC = "room-a-hvac"

const ORDER = ["sent", "accepted", "responded", "applied"]

/** 기록에서 상태 차례(바뀐 때만) — 같은 명령만 */
function statuses(log, commandId) {
  const out = []
  for (const s of log)
    if (s.command === commandId && s.status && out.at(-1) !== s.status)
      out.push(s.status)
  return out
}

/** 앞으로만 가는지(보냄 → 접수됨 → 응답 받음 → 반영 확인 — 건너뜀은 됨 · 뒤로는 안 됨) */
function forwardOnly(seq) {
  const idx = seq.map((s) => ORDER.indexOf(s))
  return idx.every((v, i) => v >= 0 && (i === 0 || v > idx[i - 1]))
}

/** before(누르기 전 가장 새 명령 ID)와 다른 명령이 그 상태가 될 때까지 */
async function waitStatus(ctx, page, status, where, before, timeout = 15_000) {
  return ctx.waitFor(
    where,
    async () => {
      const c = await ctx.latestCommand(page)
      return c && c.commandId !== before && c.status === status ? c : false
    },
    { timeout }
  )
}

const latestId = async (ctx, page) =>
  (await ctx.latestCommand(page))?.commandId ?? null

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  // 다른 브라우저 화면 — 운영자 W-1 · W-2(표 보기)
  const w1 = (await ctx.open()).page
  await ctx.signIn(w1, ctx.base, "operator")
  const w2 = (await ctx.open()).page
  await ctx.signIn(w2, ctx.base, "operator")
  await ctx.openControl(w2, ctx.base, LIGHT)

  await ctx.openControl(page, ctx.base, LIGHT)
  const before = await ctx.deviceNow(ctx.api, LIGHT)
  ctx.check(before.state.values.power === "off", "시작 — 조명이 꺼져 있지 않음")

  // ── W2-5 전원은 Switch 하나(D-068) — 이름은 기기 이름 · 켜짐/꺼짐은 보고한 상태 · 켜기 · 끄기 단추는 없음 ──
  const sw = await page.evaluate(() => {
    const el = document.querySelector(
      '[data-part="controls"] [data-part="power-switch"]'
    )
    const input = el?.querySelector("input")
    return {
      count: document.querySelectorAll(
        '[data-part="controls"] [data-part="power-switch"]'
      ).length,
      role: input?.getAttribute("role") ?? null,
      checked: input?.checked ?? null,
      label: el?.textContent?.trim() ?? null,
      buttons: [
        ...document.querySelectorAll('[data-part="controls"] button'),
      ].map((b) => b.textContent.trim()),
    }
  })
  ctx.check(
    sw.count === 1 &&
      sw.role === "switch" &&
      sw.checked === false &&
      sw.label === "회의실 A 조명 1" &&
      sw.buttons.length === 0,
    `W2-5 전원 Switch — ${JSON.stringify(sw)}`
  )

  // ── W2-3 누른 뒤 다음 그림 안에 「보냄」 ──
  await page.evaluate(() => {
    const btn = document.querySelector(
      '[data-part="device-detail"] [data-part="power-switch"]'
    )
    btn.addEventListener(
      "click",
      () => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            window.__afterClick =
              document
                .querySelector(
                  '[data-part="latest-command"] [data-part="command-state"]'
                )
                ?.textContent?.trim() ?? null
          })
        )
      },
      { capture: true, once: true }
    )
  })
  await ctx.watchControl(page, LIGHT)
  await ctx.flipPower(page, "on")
  const afterClick = await ctx.waitFor("W2-3 다음 그림 글", () =>
    page.evaluate(() => window.__afterClick ?? false)
  )
  ctx.check(
    /^켜기 — 보냄 \d{2}:\d{2}:\d{2}$/.test(afterClick),
    `W2-3 누른 뒤 두 그림 안 글 — ${afterClick}`
  )
  const applied = await waitStatus(
    ctx,
    page,
    "applied",
    "W2-27 반영 확인",
    null
  )
  ctx.check(
    /^켜기 — 반영 확인 \d{2}:\d{2}:\d{2}$/.test(applied.text),
    `W2-27 진행 글 — ${applied.text}`
  )
  const log1 = await ctx.watched(page)
  const seq1 = statuses(log1, applied.commandId)
  ctx.check(
    // 접수 · 응답 · 보고가 한 그림 안에 닿으면 가운데 상태는 그려지지 않고 건너뛴다(앞으로만) — 접수됨 · 응답 받음이 보이는 것은 W2-11 · W2-16
    seq1[0] === "sent" && seq1.at(-1) === "applied" && forwardOnly(seq1),
    `W2-2 · W2-27 상태 차례 — ${seq1.join(" → ")}`
  )
  // W2-2 tone — 보냄 · 접수됨 neutral(처리 중) · 반영 확인 success
  const tones = Object.fromEntries(
    log1
      .filter((s) => s.command === applied.commandId && s.status)
      .map((s) => [s.status, s.tone])
  )
  ctx.check(
    tones.sent === "neutral" &&
      (tones.accepted === undefined || tones.accepted === "neutral") &&
      tones.applied === "success" &&
      (tones.responded === undefined || tones.responded === "info"),
    `W2-2 tone — ${JSON.stringify(tones)}`
  )
  const shown = await ctx.shownPower(page, LIGHT)
  ctx.check(
    shown.plan === "on" && shown.detail === "on",
    `W2-27 기기 표시 — ${JSON.stringify(shown)}`
  )
  const dState = await ctx.deviceNow(ctx.api, LIGHT)
  ctx.check(
    (await page.locator('[data-part="device-detail"]').innerText()).includes(
      ctx.hms(dState.state.lastReportAt).slice(0, 5)
    ),
    "W2-27 마지막 보고 hh:mm:ss"
  )
  ctx.check(
    (await ctx.historyRows(page)).length === 1,
    "W2-27 최근 명령 기록 한 줄"
  )
  // 다른 화면 — 운영자 W-1 기기 표 · W-2
  await ctx.waitFor("W2-27 다른 W-2 화면 켜짐", async () =>
    (await ctx.shownPower(w2, LIGHT)).detail === "on" ? true : false
  )
  await ctx.waitFor("W2-27 다른 W-1 화면 켜짐", async () =>
    (await ctx.deviceRows(w1)).some(
      (r) => r.name === "회의실 A 조명 1" && r.value === "켜짐"
    )
  )
  await ctx.wide(ctx, page, "W2-27 성공")

  // ── W2-1 · W2-11(나) 기기 응답 3초(slow-response) — 보고 전까지 표시는 켜짐 그대로 ──
  await ctx.injectFault(ctx.api, LIGHT, "slow-response")
  await ctx.watchControl(page, LIGHT)
  // 운영자 화면은 표 보기 — 표의 기기 표시도 본다. 열린 기기 카드(비모달 팝오버)는 닫지 않고 보기를 누른다 — 카드는 표의 그 줄 옆에 다시 열림(W2-51)
  await w2
    .locator('[data-part="control-view"] label')
    .filter({ hasText: /^표$/ })
    .click()
  await w2.locator('[data-part="control-table"]').waitFor()
  const b1 = await latestId(ctx, page)
  await ctx.flipPower(page, "off")
  const accepted = await waitStatus(ctx, page, "accepted", "W2-11 접수됨", b1)
  // 접수됨 동안 표(다른 화면)도 켜짐 그대로
  const tableDuring = await ctx.shownPower(w2, LIGHT)
  // 전원 Switch도 보고한 켜짐 그대로 · 명령이 끝날 때까지 진행 중(D-068 — 누른 목표를 먼저 보이지 않음)
  const switchDuring = await ctx.powerState(page)
  const off = await waitStatus(ctx, page, "applied", "W2-11 반영 확인", b1)
  const log2 = await ctx.watched(page)
  const mine = log2.filter((s) => s.command === off.commandId)
  const acc = mine.find((s) => s.status === "accepted")
  const next = mine.find((s) => ORDER.indexOf(s.status) > 1)
  const firstOff = log2.find((s) => s.plan === "off" || s.detail === "off")
  ctx.check(
    accepted.commandId === off.commandId &&
      next !== undefined &&
      ctx.stateSpan(acc, next) >= 2_500,
    `W2-11 접수됨이 3초 보이지 않음 — ${next && acc ? Math.round(ctx.stateSpan(acc, next)) : "?"}ms(앱 시각)`
  )
  ctx.check(!mine.some((s) => s.status === "timedOut"), "W2-11 시간 초과가 남")
  ctx.check(
    log2
      .filter((s) => firstOff === undefined || s.at < firstOff.at)
      .every((s) => s.plan !== "off" && s.detail !== "off") &&
      firstOff !== undefined &&
      firstOff.at >= next.at - 50,
    `W2-1 보고 전에 기기 표시가 꺼짐으로 바뀜 — ${JSON.stringify(log2.slice(0, 8))}`
  )
  // 방 칠(레이어 「상태」)은 보고에서만 — 명령 진행 동안 그 방의 칠 · 글이 바뀌지 않음(W2-1)
  const paints = [...new Set(log2.map((s) => s.paint))]
  ctx.check(
    paints.length === 1 && paints[0] !== null,
    `W2-1 명령 진행 동안 방 칠이 바뀜 — ${paints.join(" → ")}`
  )
  ctx.check(
    switchDuring?.checked === true && switchDuring.pending === true,
    `W2-1 접수됨 동안 전원 Switch — ${JSON.stringify(switchDuring)}`
  )
  ctx.check(
    tableDuring.table === "on",
    `W2-1 접수됨 동안 표 기기 표시 — ${tableDuring.table}`
  )
  await ctx.waitFor(
    "W2-1 보고 뒤 표도 꺼짐",
    async () => (await ctx.shownPower(w2, LIGHT)).table === "off"
  )

  // ── W2-5 다른 창에서 켠 기기 — Switch는 보고한 켜짐으로 보이고, 누르면 목표 상태 「끄기」(뒤집는 명령 없음 · D-068) ──
  // 같은 목표를 다시 내는 길(점검 8)은 방 카드 「모두 켜기」(W2-54 — 이미 그 상태인 기기에도 같은 목표)
  const b2 = await latestId(ctx, page)
  await ctx.flipPower(page, "on")
  await waitStatus(ctx, page, "applied", "W2-5 관리자 켜기", b2)
  const seqOn = (await ctx.deviceNow(ctx.api, LIGHT)).state.appliedSeq
  await w2
    .locator('[data-part="control-view"] label')
    .filter({ hasText: /^도면$/ })
    .click()
  await ctx.openDevice(w2, LIGHT)
  await ctx.waitFor(
    "W2-5 운영자 Switch가 보고한 켜짐",
    async () => (await ctx.powerState(w2))?.checked === true
  )
  const b3 = await latestId(ctx, w2)
  await ctx.flipPower(w2, "off")
  const c5 = await waitStatus(ctx, w2, "applied", "W2-5 운영자 끄기", b3)
  const after5 = await ctx.deviceNow(ctx.api, LIGHT)
  ctx.check(
    c5.text.startsWith("끄기 — 반영 확인") &&
      after5.state.values.power === "off" &&
      after5.state.appliedSeq === seqOn + 1,
    `W2-5 끝 상태 — ${c5.text} · ${after5.state.values.power} · 순번 ${seqOn} → ${after5.state.appliedSeq}`
  )
  await ctx.waitFor(
    "W2-5 관리자 Switch도 보고한 꺼짐",
    async () => (await ctx.powerState(page))?.checked === false
  )

  // ── W2-13(가) 전원 Switch를 빠르게 두 번 → 명령 하나 · 순번 한 번 ──
  await ctx.openControl(page, ctx.base, OUTLET)
  const o0 = (await ctx.deviceNow(ctx.api, OUTLET)).state.appliedSeq
  const b4 = await latestId(ctx, page)
  await ctx.waitFor(
    "W2-13 Switch 꺼짐 · 누를 수 있음",
    async () => (await ctx.powerState(page))?.disabled === false
  )
  await ctx.powerSwitch(page).dblclick()
  await waitStatus(ctx, page, "applied", "W2-13 두 번 누름 반영", b4)
  const o1 = await ctx.deviceNow(ctx.api, OUTLET)
  const rows13 = await ctx.historyRows(page)
  ctx.check(
    rows13.length === 1 && o1.state.appliedSeq === o0 + 1,
    `W2-13(가) 명령 ${rows13.length}개 · 순번 ${o0} → ${o1.state.appliedSeq}`
  )

  // ── W2-26 같은 응답 두 번(double-response) → 응답 받음 한 번 · 기록 한 줄 · 표시 한 번 ──
  await ctx.injectFault(ctx.api, OUTLET, "double-response")
  await ctx.watchControl(page, OUTLET)
  const b5 = await latestId(ctx, page)
  await ctx.flipPower(page, "off")
  const c26 = await waitStatus(ctx, page, "applied", "W2-26 반영 확인", b5)
  const seq26 = statuses(await ctx.watched(page), c26.commandId)
  const o2 = await ctx.deviceNow(ctx.api, OUTLET)
  const rows26 = await ctx.historyRows(page)
  const flips = (await ctx.watched(page))
    .map((s) => s.detail)
    .filter((p, i, a) => p !== null && p !== a[i - 1])
  ctx.check(
    forwardOnly(seq26) && seq26.filter((s) => s === "responded").length <= 1,
    `W2-26 상태 차례 — ${seq26.join(" → ")}`
  )
  ctx.check(
    rows26.length === 2 &&
      rows26.filter((r) => r.commandId === c26.commandId).length === 1,
    `W2-26 기록 줄 ${rows26.length}`
  )
  ctx.check(
    o2.state.appliedSeq === o1.state.appliedSeq + 1 &&
      flips.join(",") === "on,off",
    `W2-26 순번 ${o1.state.appliedSeq} → ${o2.state.appliedSeq} · 표시 ${flips.join(",")}`
  )
  const faults = await ctx.api.state(await ctx.tokenOf(ctx.api, "admin"))
  ctx.note(
    `W2-26 double-response 걸린 뒤 장애 ${JSON.stringify(faults.devices.find((d) => d.id === OUTLET)?.fault)}`
  )

  // ── W2-38 잇단 명령 다섯 — 여섯 번 내도 기록은 새것부터 다섯 ──
  await ctx.openControl(page, ctx.base, "room-b-light-1")
  const ids = []
  for (let i = 0; i < 6; i++) {
    await ctx.flipPower(page, i % 2 === 0 ? "on" : "off")
    const c = await ctx.waitFor(`W2-38 ${i + 1}번째 반영`, async () => {
      const l = await ctx.latestCommand(page)
      return l?.status === "applied" && !ids.includes(l.commandId) ? l : false
    })
    ids.push(c.commandId)
  }
  const rows38 = await ctx.historyRows(page)
  ctx.check(
    rows38.map((r) => r.commandId).join() === ids.slice(1).reverse().join(),
    `W2-38 기록 다섯 — ${rows38.length}줄`
  )
  await ctx.wide(ctx, page, "W2-38 잇단 명령 다섯")

  // ── W2-6 냉난방 설정 온도 — 16 · 30 보냄 · 15 · 31 · 소수는 막음 ──
  await ctx.openControl(page, ctx.base, HVAC)
  const field = page.locator('[data-part="setpoint-field"] input')
  const apply = page.locator('[data-part="setpoint-apply"]')
  for (const v of [16, 30]) {
    await field.fill(String(v))
    const b6 = await latestId(ctx, page)
    await apply.click()
    const c = await waitStatus(ctx, page, "applied", `W2-6 ${v}도 반영`, b6)
    ctx.check(
      c.text.startsWith(`${v}도로 — 반영 확인`),
      `W2-6 진행 글 — ${c.text}`
    )
    const h = await ctx.deviceNow(ctx.api, HVAC)
    ctx.check(
      h.state.values.setpoint === v,
      `W2-6 서버 설정 온도 ${h.state.values.setpoint}(기대 ${v})`
    )
  }
  const rows6 = (await ctx.historyRows(page)).length
  for (const v of ["15", "31", "21.5"]) {
    await field.fill(v)
    await apply.click()
    await ctx.waitFor(`W2-6 ${v} 막음 글`, async () =>
      (await page.locator('[data-part="setpoint"]').innerText()).includes(
        "설정 온도는 16-30도 정수로 넣습니다"
      )
    )
    ctx.check(
      (await ctx.historyRows(page)).length === rows6,
      `W2-6 ${v}이 명령으로 나감`
    )
  }
  await ctx.wide(ctx, page, "W2-6 막음")
  ctx.note(
    `W2-3 누른 뒤 두 그림 안 「${afterClick}」 · W2-27 상태 ${seq1.join("→")} · W2-11 접수됨 ${Math.round(ctx.stateSpan(acc, next))}ms · W2-26 ${seq26.join("→")}`
  )
}
