// 판정 표 07 W1-56 · W1-57 — 이상 목록 두 묶음(지금 · 오늘 해소됨) · 같은 이상 묶기(엔진 셋 +3폭)
// 넘기는 길: 시험 약속 「기기 값 넣기」(회의실 A 환경 센서 미세먼지) — 넣는 값은 core THRESHOLDS에서
// W1-57 넘음 → 돌아옴(해소 확인 중) → 대기 안에 다시 넘음 → 한 줄 「1번 다시 넘음」 → 돌아옴 + 해소 대기(30초) 건너뛰기 → 「오늘 해소됨」 → 다시 넘음 → 새 줄
// W1-56 「지금」 줄 글 「미세먼지 n㎍/㎥ · 기준 초과 · hh:mm:ss부터」 · 해소 줄 「미세먼지 · 넘은 때-해소된 때 · 가장 높음 v」(한국 시간 —
//   같은 때 /api/anomalies의 시각) · 브라우저 시간대 America/Los_Angeles 문맥에서도 같은 한국 시간
export const name = "W1-56 · W1-57 이상 목록 두 묶음 · 같은 이상 묶기"

const SENSOR = "room-a-env"
const SENSOR_NAME = "회의실 A 환경 센서"

/** 그 묶음에서 회의실 A 환경 센서 줄(data-anomaly) — 글 · id */
async function rowsOf(page, group) {
  return page
    .locator(`[data-part="anomalies-${group}"] [data-device="${SENSOR}"]`)
    .evaluateAll((els) =>
      els.map((e) => ({
        id: e.getAttribute("data-anomaly"),
        state: e.getAttribute("data-state"),
        text: e.textContent.replace(/\s+/g, " "),
      }))
    )
}

export async function run(ctx) {
  await ctx.calmValues(ctx.api)
  const admin = await ctx.tokenOf(ctx.api, "admin")
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openAnomalies(page)
  const T = ctx.THRESHOLDS
  const high = T.pm25.max + 32

  // ── 넘음 → 「지금」에 한 줄 ──
  await ctx.api.setValues(SENSOR, { pm25: high })
  await ctx.waitFor("W1-56 「지금」에 회의실 A 줄", async () => {
    const r = await rowsOf(page, "now")
    return r.length === 1 && r[0].state === "over"
  })
  const rest0 = (await ctx.api.anomalies(admin)).anomalies.find(
    (a) => a.deviceId === SENSOR && a.metric === "pm25"
  )
  const [now0] = await rowsOf(page, "now")
  ctx.check(
    now0.text.includes(SENSOR_NAME),
    `W1-56 줄 기기 이름 — ${now0.text}`
  )
  ctx.check(
    /미세먼지 \d+㎍\/㎥ · 기준 초과/.test(now0.text) &&
      now0.text.includes(`${ctx.hms(rest0.startedAt)}부터`),
    `W1-56 줄 글 — ${now0.text} · 서버 넘은 때 ${rest0.startedAt}`
  )
  await ctx.wide(ctx, page, "W1-56 지금 한 줄(펼침)")

  // ── 돌아옴 → 「기준 안 · 해소 확인 중」(지금에 남음) ──
  await ctx.api.setValues(SENSOR, { pm25: 12 })
  await ctx.waitFor("W1-57 해소 확인 중", async () => {
    const r = await rowsOf(page, "now")
    return r.length === 1 && r[0].state === "waiting"
  })
  ctx.check(
    (await rowsOf(page, "now"))[0].text.includes("정상 범위 · 해소 확인 중"),
    "W1-57 해소 확인 중 글이 없다"
  )
  ctx.check(
    (await rowsOf(page, "resolved")).length === 0,
    "W1-57 대기 중인 줄이 「오늘 해소됨」에 있다"
  )
  // 대기 안(10초)에서 다시 넘음 — 4초씩 옮겨 대기를 이어 간다(한 걸음이 5초를 넘으면 대기가 새로 시작)
  await ctx.walkTo(
    ctx.api,
    (await ctx.serverNow(ctx.api)) + 10_000,
    ctx.DEVICE_STALE_MS - 1_000
  )
  await ctx.api.setValues(SENSOR, { pm25: high + 9 })
  await ctx.waitFor("W1-57 한 줄 「1번 다시 넘음」", async () => {
    const r = await rowsOf(page, "now")
    return (
      r.length === 1 &&
      r[0].state === "over" &&
      r[0].id === now0.id &&
      r[0].text.includes("1번 다시 넘음")
    )
  })

  // ── 돌아옴 + 해소 대기 건너뛰기 → 「오늘 해소됨」 ──
  await ctx.api.setValues(SENSOR, { pm25: 12 })
  await ctx.waitFor("W1-57 다시 해소 확인 중", async () => {
    const r = await rowsOf(page, "now")
    return r.length === 1 && r[0].state === "waiting"
  })
  await ctx.passResolveWait(ctx.api)
  await ctx.waitFor(
    "W1-56 「오늘 해소됨」으로 옮겨 감",
    async () => {
      const r = await rowsOf(page, "resolved")
      return (
        r.length === 1 &&
        r[0].id === now0.id &&
        (await rowsOf(page, "now")).length === 0
      )
    },
    { timeout: 20_000 }
  )
  const rest1 = (await ctx.api.anomalies(admin)).anomalies.find(
    (a) => a.id === now0.id
  )
  const [done] = await rowsOf(page, "resolved")
  const range = `${ctx.hms(rest1.startedAt)}-${ctx.hms(rest1.resolvedAt)}`
  ctx.check(
    done.text.includes(`미세먼지 · ${range}`) &&
      done.text.includes(`가장 높음 ${Math.round(rest1.worstValue)}㎍/㎥`) &&
      done.text.includes("1번 다시 넘음") &&
      done.text.includes("해소됨"),
    `W1-56 해소 줄 글 — ${done.text} · 서버 ${range} · 가장 높음 ${rest1.worstValue}`
  )
  ctx.check(
    (await page.locator('[data-part="anomalies-now"]').innerText()).includes(
      "지금 기준을 넘은 값이 없습니다"
    ),
    "W1-56 「지금」 빈 글이 없다"
  )
  await ctx.wide(ctx, page, "W1-56 오늘 해소됨(펼침)")

  // ── 브라우저 시간대가 달라도 한국 시간 ──
  const { page: la } = await ctx.open({ timezoneId: "America/Los_Angeles" })
  await ctx.signIn(la, ctx.base, "admin")
  await ctx.openAnomalies(la)
  await ctx.waitFor("W1-56 다른 시간대 문맥 해소 줄", async () => {
    const r = await rowsOf(la, "resolved")
    return r.length === 1 && r[0].text.includes(`미세먼지 · ${range}`)
  })

  // ── 해소 뒤 다시 넘으면 새 줄 ──
  await ctx.api.setValues(SENSOR, { pm25: high })
  await ctx.waitFor("W1-57 해소 뒤 다시 넘음 → 새 줄", async () => {
    const r = await rowsOf(page, "now")
    return r.length === 1 && r[0].id !== now0.id && r[0].state === "over"
  })
  ctx.check(
    (await rowsOf(page, "resolved")).some((r) => r.id === now0.id),
    "W1-57 새 줄이 생기며 해소된 줄이 사라졌다"
  )
  ctx.note(
    `W1-56 · W1-57 회의실 A 미세먼지 ${high} → 12 → ${high + 9} → 12 + 해소 대기 → 해소 줄 「${range}」 · 다시 넘음 → 새 줄 · LA 시간대 문맥도 한국 시간`
  )
}
