// 판정 표 08 W2-41 · W2-42 · W2-43 — 화면 사이 반영 시간(7장 측정 · 크롬이 냄)
// 명령 ID를 추적 ID로 다섯 때를 따로 적는다: ① 명령 발행(내는 탭의 WebSocket send) ② 서버 접수 ③ 상태 반영 ④ 이벤트 내보냄(②-④ 계약 testGetTrace — 서버 단조 시계)
//   ⑤ 다른 화면이 그림(그 화면의 performance.mark "vso:painted" — 반영 순번이 바뀐 값을 그린 뒤 rAF 안 rAF · W-1 · W-2 같은 훅)
// W2-41 한 기계 · 같은 브라우저(chromium)의 다른 탭 W-1 · W-2 — 서버 쪽 셋은 서버 단조 시계 · 화면 쪽은 performance.timeOrigin + performance.now()를 그대로 맞댄다
// W2-42 다른 엔진(chromium이 냄 → firefox W-2가 그림) — 서버를 기준으로 NTP 방식 표본 15회 · 가장 짧은 왕복의 offset · 오차 상한 = 그 왕복의 절반(냄 · 그림 두 브라우저의 합)
//   오차 상한이 기준의 10%(p95 2초면 200ms)를 넘으면 그 측정은 무효로 적는다
//   기계 바쁨도 무효(협업 요청 C-1 권고안 · D-031 승인 대기): 회차 동안 firefox 페이지의 50ms 간격 타이머가 늦게 깬 값의 p95가 200ms를 넘으면
//   「기계 바쁨 — 무효」로 적고 그 회차를 다시 잰다(최대 MEASURE_RETRIES · 기본 2번). 잰 값: 조용할 때 58-86ms · 부하 128-454ms(검증기록 08 7절)
//   — 오차 상한은 시계 맞춤만 보고, 받는 엔진이 바빠 늦게 그린 꼬리(게이트 p95 2910.8ms)는 가르지 못했다
// W2-43 끝에서 끝까지 p50 · p95 · 구간마다 · 조건(서버 연결 모드 · 장애 주입 끔 · 같은 서버 처음 상태 · 반복 횟수)을 기록 · 기준 p95 2초는 잠정(D-010 6번)
// 반복: MEASURE_COMMANDS(기본 20) × MEASURE_ROUNDS(기본 1) — 게이트는 기본값, 승인된 측정(200 × 3)은 `MEASURE_COMMANDS=200 MEASURE_ROUNDS=3 MODULE_TIMEOUT_MS=900000`로 따로 돌린다
// 맥이 잠들면 무효 — 명령 하나가 10초를 넘으면(잠듦 · 멈춤) 그 회차를 무효로 적는다
export const name = "W2-41 · W2-42 · W2-43 화면 사이 반영 시간(측정)"
export const only = "chromium"
export const simEnv = { MOCK_SLOW_MS: "0" }

const DEVICE = "lounge-light-1"
const COMMANDS = Number(process.env.MEASURE_COMMANDS ?? 20)
const ROUNDS = Number(process.env.MEASURE_ROUNDS ?? 1)
const LIMIT_P95 = 2_000
const ERROR_LIMIT = LIMIT_P95 * 0.1
const SAMPLES = 15
const STALL_MS = 10_000
const RETRIES = Number(process.env.MEASURE_RETRIES ?? 2)
const BUSY_LIMIT = LIMIT_P95 * 0.1
const TICK_MS = 50

/** 받는 엔진이 얼마나 바쁜가 — TICK_MS 간격 타이머가 늦게 깬 값(ms)을 모은다(회차 끝에 busyStop) */
const busyStart = (page) =>
  page.evaluate((tick) => {
    window.__late = []
    let due = performance.now() + tick
    const step = () => {
      const now = performance.now()
      window.__late.push(Math.max(0, now - due))
      due = now + tick
      window.__lateTimer = setTimeout(step, tick)
    }
    window.__lateTimer = setTimeout(step, tick)
  }, TICK_MS)
const busyStop = (page) =>
  page.evaluate(() => {
    clearTimeout(window.__lateTimer)
    return window.__late
  })

/** 내는 탭 — MQTT PUBLISH(vso/cmd/…)를 보내는 순간을 명령 ID와 적는다(페이지 시계 timeOrigin + now) */
function recordPublishes() {
  const send = WebSocket.prototype.send
  window.__pub = []
  const dec = new TextDecoder("utf-8", { fatal: false })
  WebSocket.prototype.send = function (data) {
    const at = performance.timeOrigin + performance.now()
    try {
      const bytes =
        data instanceof ArrayBuffer
          ? new Uint8Array(data)
          : ArrayBuffer.isView(data)
            ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
            : undefined
      if (bytes !== undefined && (bytes[0] & 0xf0) === 0x30) {
        const text = dec.decode(bytes)
        const id = /"commandId":"([^"]+)"/.exec(text)?.[1]
        if (id !== undefined && text.includes("vso/cmd/"))
          window.__pub.push({ commandId: id, at })
      }
    } catch {
      // 적기 실패는 측정 쪽 — 보내기는 그대로
    }
    return send.call(this, data)
  }
}

/** 서버 기준 NTP 방식 — 가장 짧은 왕복의 offset(서버 − 페이지) · 오차 상한 = 왕복 절반 */
async function syncClock(page) {
  return page.evaluate(async (n) => {
    const out = []
    for (let i = 0; i < n; i++) {
      const t0 = performance.timeOrigin + performance.now()
      const r = await fetch("/api/review/trace", { cache: "no-store" })
      const body = await r.json()
      const t1 = performance.timeOrigin + performance.now()
      out.push({ rtt: t1 - t0, offset: body.now - (t0 + t1) / 2 })
    }
    out.sort((a, b) => a.rtt - b.rtt)
    return { offset: out[0].offset, error: out[0].rtt / 2, samples: n }
  }, SAMPLES)
}

const painted = (page, deviceId, seq) =>
  page.evaluate(
    ({ deviceId, seq }) => {
      const d = performance
        .getEntriesByName("vso:painted")
        .map((e) => e.detail)
        .find((x) => x.deviceId === deviceId && x.appliedSeq === seq)
      return d === undefined ? null : performance.timeOrigin + d.paintedAt
    },
    { deviceId, seq }
  )

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b)
  if (s.length === 0) return NaN
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]
}
const fmt = (xs) =>
  `p50 ${pct(xs, 50).toFixed(1)} · p95 ${pct(xs, 95).toFixed(1)} · 최대 ${Math.max(...xs).toFixed(1)}`

export async function run(ctx) {
  const { load } = await import(
    new URL("../../../scripts/lib/flow-env.mjs", import.meta.url).href
  )
  const firefox = await load("playwright", "firefox")
  // 내는 탭(W-2) · 같은 브라우저의 다른 탭 W-1 · W-2
  const sender = await ctx.open()
  await sender.context.addInitScript(recordPublishes)
  await ctx.signIn(sender.page, ctx.base, "admin")
  await ctx.openControl(sender.page, ctx.base, DEVICE)
  const w1 = await ctx.open()
  await ctx.signIn(w1.page, ctx.base, "admin")
  const w2 = await ctx.open()
  await ctx.signIn(w2.page, ctx.base, "admin")
  await ctx.openControl(w2.page, ctx.base, DEVICE)
  // 다른 엔진 W-2
  const ff = await firefox.launch()
  try {
    const ffContext = await ff.newContext({
      viewport: { width: 1280, height: 900 },
      locale: "ko-KR",
    })
    const ffPage = await ffContext.newPage()
    await ctx.signIn(ffPage, ctx.base, "admin")
    await ctx.openControl(ffPage, ctx.base, DEVICE)

    const all = []
    const rounds = []
    let attempts = 0
    for (let round = 1; round <= ROUNDS; round++) {
      attempts++
      // 시계 맞춤(회차마다) — 같은 기계 셋은 기록만, firefox는 W2-42 오차 상한
      const syncSender = await syncClock(sender.page)
      const syncFf = await syncClock(ffPage)
      await busyStart(ffPage)
      const errorFf = syncSender.error + syncFf.error
      const base = (await ctx.deviceNow(ctx.api, DEVICE)).state.appliedSeq
      let power = (await ctx.deviceNow(ctx.api, DEVICE)).state.values.power
      const rows = []
      let stalled = false
      for (let i = 1; i <= COMMANDS; i++) {
        const target = power === "on" ? "off" : "on"
        const seq = base + i
        const t0 = Date.now()
        const before = await sender.page.evaluate(() => window.__pub.length)
        await sender.page
          .locator(`[data-part="${target === "on" ? "turn-on" : "turn-off"}"]`)
          .click()
        const pub = await ctx.waitFor(
          `W2-41 ${round}회 ${i}번 발행`,
          () => sender.page.evaluate((n) => window.__pub[n] ?? null, before),
          { timeout: STALL_MS }
        )
        const marks = await ctx.waitFor(
          `W2-41 ${round}회 ${i}번(순번 ${seq}) 세 화면이 그림`,
          async () => {
            const [a, b, c] = await Promise.all([
              painted(w1.page, DEVICE, seq),
              painted(w2.page, DEVICE, seq),
              painted(ffPage, DEVICE, seq),
            ])
            return a !== null && b !== null && c !== null ? { a, b, c } : null
          },
          { timeout: STALL_MS }
        )
        // 내는 탭도 끝난 뒤 다음 명령(처리 중 단추를 누르지 않게)
        await ctx.waitFor(`W2-41 ${round}회 ${i}번 내는 탭 반영 확인`, () =>
          sender.page.evaluate(
            (id) =>
              document
                .querySelector(
                  `[data-part="latest-command"][data-command="${id}"]`
                )
                ?.getAttribute("data-status") === "applied",
            pub.commandId
          )
        )
        if (Date.now() - t0 > STALL_MS) stalled = true
        rows.push({ commandId: pub.commandId, seq, publish: pub.at, ...marks })
        power = target
      }
      const trace = await (
        await fetch(`${ctx.sim.simUrl}/api/review/trace`)
      ).json()
      const at = (id, stage) =>
        trace.events.find((e) => e.commandId === id && e.stage === stage)?.at
      for (const r of rows) {
        r.accepted = at(r.commandId, "accepted")
        r.applied = at(r.commandId, "applied")
        r.emitted = at(r.commandId, "emitted")
      }
      const late = await busyStop(ffPage)
      const busyP95 = pct(late, 95)
      const busy = !(busyP95 <= BUSY_LIMIT)
      const finalSeq = (await ctx.deviceNow(ctx.api, DEVICE)).state.appliedSeq
      const complete = rows.every(
        (r) =>
          r.accepted !== undefined &&
          r.applied !== undefined &&
          r.emitted !== undefined
      )
      ctx.check(
        complete,
        `W2-41 ${round}회 서버 추적이 빠진 명령 — ${rows
          .filter((r) => r.emitted === undefined)
          .map((r) => r.commandId)
          .join(" ")}`
      )
      ctx.check(
        finalSeq === base + COMMANDS,
        `W2-43 ${round}회 반영 순번 ${base} → ${finalSeq}(기대 +${COMMANDS} — 다른 명령이 끼면 순번 ↔ 명령 잇기가 틀림)`
      )
      rounds.push({
        round,
        rows,
        syncSender,
        syncFf,
        errorFf,
        stalled,
        busyP95,
        busy,
        valid42: errorFf <= ERROR_LIMIT && !stalled && !busy,
      })
      all.push(...rows)
      // 기계 바쁨 회차는 다시 잰다(같은 회차 번호 · 기록은 남김)
      if (busy && attempts - round < RETRIES) round--
    }

    // ── 기록 · 판정 ──
    const pick = (rs, f) => rs.map(f).filter((x) => Number.isFinite(x))
    const sameMachine = rounds.filter((r) => !r.stalled)
    const rows41 = sameMachine.flatMap((r) => r.rows)
    const seg = {
      "발행 → 접수": pick(rows41, (r) => r.accepted - r.publish),
      "접수 → 반영": pick(rows41, (r) => r.applied - r.accepted),
      "반영 → 내보냄": pick(rows41, (r) => r.emitted - r.applied),
      "내보냄 → W-1 그림": pick(rows41, (r) => r.a - r.emitted),
      "내보냄 → W-2 그림": pick(rows41, (r) => r.b - r.emitted),
    }
    const e2eW1 = pick(rows41, (r) => r.a - r.publish)
    const e2eW2 = pick(rows41, (r) => r.b - r.publish)
    ctx.note(
      `W2-43 조건 — 서버 연결 모드 · 서버 깨어 있음(명령 하나 ${STALL_MS / 1000}초 넘으면 무효) · 장애 주입 끔 · 모듈 앞 처음 상태로 한 번 · MOCK_SLOW_MS 0 · 기기 ${DEVICE} · ${COMMANDS}개 × ${ROUNDS}회(다시 잰 것 포함 ${rounds.length}번) · 잠듦 무효 ${rounds.filter((r) => r.stalled).length} · 기계 바쁨 무효 ${rounds.filter((r) => r.busy).length}`
    )
    ctx.note(
      `W2-41 같은 브라우저 다른 탭(chromium · 직접 맞댐) 끝에서 끝 W-1 ${fmt(e2eW1)} · W-2 ${fmt(e2eW2)}ms · 구간 ${Object.entries(
        seg
      )
        .map(([k, v]) => `${k} ${fmt(v)}`)
        .join(" · ")}`
    )
    for (const r of rounds)
      ctx.note(
        `W2-42 ${r.round}회 시계 맞춤(서버 기준 NTP ${SAMPLES}회) — chromium offset ${r.syncSender.offset.toFixed(1)} ± ${r.syncSender.error.toFixed(1)}ms · firefox offset ${r.syncFf.offset.toFixed(1)} ± ${r.syncFf.error.toFixed(1)}ms · 오차 상한 합 ${r.errorFf.toFixed(1)}ms(한도 ${ERROR_LIMIT}) · firefox 타이머 늦음 p95 ${r.busyP95.toFixed(1)}ms(한도 ${BUSY_LIMIT}) → ${r.valid42 ? "유효" : r.busy ? "무효(기계 바쁨)" : "무효"}`
      )
    const rows42 = rounds
      .filter((r) => r.valid42)
      .flatMap((r) =>
        r.rows.map((x) => ({
          e2e: x.c + r.syncFf.offset - (x.publish + r.syncSender.offset),
          tail: x.c + r.syncFf.offset - x.emitted,
          error: r.errorFf,
        }))
      )
    const e2eFf = rows42.map((x) => x.e2e)
    if (rows42.length)
      ctx.note(
        `W2-42 chromium이 냄 → firefox W-2가 그림(서버 시계로 옮김) 끝에서 끝 ${fmt(e2eFf)} ± ${Math.max(...rows42.map((x) => x.error)).toFixed(1)}ms · 내보냄 → firefox 그림 ${fmt(rows42.map((x) => x.tail))}`
      )
    // 판정 — 기준 p95 2초(잠정 · D-010 6번)
    ctx.check(
      e2eW1.length > 0 && pct(e2eW1, 95) <= LIMIT_P95,
      `W2-41 W-1 끝에서 끝 p95 ${pct(e2eW1, 95).toFixed(1)}ms(기준 ${LIMIT_P95})`
    )
    ctx.check(
      e2eW2.length > 0 && pct(e2eW2, 95) <= LIMIT_P95,
      `W2-41 W-2 끝에서 끝 p95 ${pct(e2eW2, 95).toFixed(1)}ms(기준 ${LIMIT_P95})`
    )
    ctx.check(
      rows42.length > 0,
      "W2-42 유효한 회차가 없음(오차 상한이 기준의 10%를 넘거나 잠듦 · 기계 바쁨 — 다시 재기)"
    )
    ctx.check(
      rows42.length === 0 || pct(e2eFf, 95) <= LIMIT_P95,
      `W2-42 firefox 끝에서 끝 p95 ${pct(e2eFf, 95).toFixed(1)}ms(기준 ${LIMIT_P95})`
    )
    // 다섯 때의 차례 — 같은 기계에서 서버 · 화면 시계를 맞댄 값이 거꾸로면 시계 맞댐이 틀림
    ctx.check(
      rows41.every(
        (r) =>
          r.publish <= r.accepted + 1 &&
          r.accepted <= r.applied &&
          r.applied <= r.emitted &&
          r.emitted <= r.a + 1 &&
          r.emitted <= r.b + 1
      ),
      "W2-41 다섯 때의 차례가 거꾸로인 명령이 있음(발행 ≤ 접수 ≤ 반영 ≤ 내보냄 ≤ 그림)"
    )
  } finally {
    await ff.close()
  }
}
