// 판정 표 08 W2-10 — 장애 주입 스위치를 시나리오 12개 모두 · 시연용 기기 넷 모두로 화면에서 켜고 끔(D-096 ② · D-098)
// 28은 지정 시나리오 하나(늦은 응답 3초 — 명령 단계)만 스위치로 켜, 시간으로 도는 장애(끊김 · 보고 멈춤 · 늦은 0명 · 옛 보고)가
// 켜자마자 꺼지던 결함을 놓쳤다. 여기서는 시나리오마다:
//   ① 켜면 스위치 켜짐 · 상세 「장애 주입 켜짐 — <시나리오>」 · 다음 목록 받기(FAULT_POLL_MS 2초) 뒤에도 그대로
//   ② 시간 장애는 끝나기 2초 전까지 켜져 있고 끝나면 저절로 꺼짐 — 시험 시계를 건 시각에 멈춘 채 그 시각 기준으로 옮긴다(흐르는 시계에
//      옮김을 더하면 기다린 실제 시간이 섞여 끝 시각을 넘었다) · 15분 보고 멈춤은 시계를 15분 옮기면 화면 토큰(15분)이 끝나
//      끝 시각은 모의 서버 단위 시험(fault-switch.test.ts)이 보고, 여기서는 1분 뒤에도 켜져 있음만
//   ③ 끄면 그 자리에서 꺼지고, 시간 장애는 끝 시각이 지나도 다시 켜지지 않음
//   ④ 켜진 스위치 아래 언제 끝나는지(시간 장애 「<길이> 동안 돌고 저절로 끝납니다」 · 명령 장애 「다음에 보내는 명령에 걸리고 끝납니다」) ·
//      시간 장애가 저절로 꺼진 뒤 「마지막으로 건 장애: <시나리오> — hh:mm:ss에 걸었습니다(<길이>짜리 …)」(D-099 ① — 스위치가 까닭 없이 내려간 것으로 보였다)
export const name = "W2-10 장애 주입 스위치 — 시나리오 12개"

const LIGHT = "room-a-light-1"
const OCC = "room-a-occ"
const HVAC = "room-a-hvac"
const OUTLET = "room-a-outlet-1"

// 화면 글은 apps/web/src/messages.ts scenarios와 같다(판정 표 W2-10 「장애 주입 켜짐 — <시나리오>」)
const CASES = [
  { name: "slow-response", label: "늦은 응답(3초)", device: LIGHT },
  {
    name: "very-slow-response",
    label: "아주 늦은 응답(8초 — 시간 초과)",
    device: LIGHT,
  },
  { name: "double-response", label: "응답 두 번", device: LIGHT },
  { name: "reorder", label: "다음 명령 둘의 순서 바꿈", device: LIGHT },
  {
    name: "drop-and-return",
    label: "10초 끊겼다 돌아옴",
    device: LIGHT,
    ends: 10_000,
    dur: "10초",
  },
  {
    name: "late-old-report",
    label: "옛 보고가 5초 뒤 다시 옴",
    device: OCC,
    ends: 5_000,
    dur: "5초",
  },
  {
    name: "sensor-silence",
    label: "센서 60초 침묵",
    device: OCC,
    ends: 60_000,
    dur: "60초",
  },
  {
    name: "long-sensor-silence",
    label: "센서 15분 침묵",
    device: OCC,
    ends: 15 * 60_000,
    dur: "15분",
    long: true,
  },
  { name: "double-delivery", label: "기기에 두 번 전달", device: LIGHT },
  {
    name: "ack-no-apply",
    label: "응답만 하고 적용 · 보고를 8초 미룸",
    device: LIGHT,
  },
  { name: "fail-response", label: "기기가 실패로 답함", device: LIGHT },
  {
    name: "late-zero",
    label: "0명 보고를 35초 늦춰 보냄",
    device: OCC,
    ends: 35_000,
    dur: "35초",
  },
  // 시연용 기기 넷 모두 화면 스위치로(독립 평가 D-098 빈틈 2) — 시간 장애 하나 · 명령 장애 하나
  {
    name: "drop-and-return",
    label: "10초 끊겼다 돌아옴",
    device: HVAC,
    ends: 10_000,
    dur: "10초",
  },
  { name: "slow-response", label: "늦은 응답(3초)", device: OUTLET },
]

/** 다음 장애 목록 받기(2초)를 한 번 넘기는 실제 시간 */
const PAST_POLL_MS = 2_500

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  const admin = await ctx.tokenOf(ctx.api, "admin")

  const detail = () =>
    page
      .locator('[data-part="device-detail"]')
      .innerText()
      .catch(() => "")
  const switchOn = () =>
    page.locator('[data-part="fault-switch"] input').isChecked()
  const serverFault = async (device) =>
    (await ctx.api.state(admin)).devices.find((d) => d.id === device).fault
  const press = async () => {
    await ctx.openFold(page, "fault-fold")
    await ctx.pressReady(ctx.faultSwitch(page), "W2-10 장애 주입 스위치")
  }
  // 도면의 그 기기 표시에 장애 표시(data-fault · 덧표시 아이콘 — W2-10 · W2-53) — 상세 글 · 스위치만 보면 도면 표시만 빠지는 결함을 놓침(독립 평가 빈틈 1)
  const marked = (device) =>
    page
      .locator(
        `[data-part="plan-device"][data-device="${device}"][data-fault] [data-part="device-marker"][data-extra]`
      )
      .count()
  const isOn = async (c) =>
    (await switchOn()) &&
    (await detail()).includes(`장애 주입 켜짐 — ${c.label}`) &&
    (await marked(c.device)) === 1
  const isOff = async (c) =>
    !(await switchOn()) &&
    !(await detail()).includes("장애 주입 켜짐") &&
    (await marked(c.device)) === 0
  const faultLine = (part) =>
    page
      .locator(`[data-part="${part}"]`)
      .innerText()
      .catch(() => "")
  const endsSaid = async (c) => {
    const said = await faultLine("fault-ends")
    const want =
      c.dur === undefined
        ? "다음에 보내는 명령에 걸리고 끝납니다"
        : `${c.dur} 동안 돌고 저절로 끝납니다`
    ctx.check(
      said.includes(want),
      `W2-10 ${c.name} 켜진 스위치 아래 「${want}」 없음 — 「${said}」`
    )
  }
  const lastSaid = async (c) => {
    // 켠 사람이 보던 접힌 칸(장애 주입)은 저절로 꺼진 뒤에도 펼친 그대로 — 스위치 옆에서 까닭을 읽음
    const open = await page
      .locator('[data-part="fault-fold"] [data-slot="disclosure-trigger"]')
      .getAttribute("aria-expanded")
    ctx.check(
      open === "true",
      `W2-10 ${c.name} 저절로 꺼지자 장애 주입 칸이 접힘(aria-expanded ${open})`
    )
    await ctx.openFold(page, "fault-fold")
    const said = await faultLine("fault-last")
    ctx.check(
      said.includes(`마지막으로 건 장애: ${c.label}`) &&
        /\d{2}:\d{2}:\d{2}에 걸었습니다/.test(said) &&
        said.includes(`${c.dur}짜리`),
      `W2-10 ${c.name} 저절로 꺼진 뒤 「마지막으로 건 장애」 줄이 없거나 다름 — 「${said}」`
    )
  }
  const stillOn = async (c, when) => {
    await page.waitForTimeout(PAST_POLL_MS)
    ctx.check(await isOn(c), `W2-10 ${c.name} ${when}에 스위치 · 표시가 꺼짐`)
  }
  // 건 시각(멈춘 시험 시계) — 옮김은 이 시각 기준
  let t0 = 0
  const at = (ms) => ctx.api.setClock({ at: new Date(t0 + ms).toISOString() })
  const turnOn = async (c) => {
    await ctx.api.freeze()
    t0 = Date.parse((await ctx.api.clock()).now)
    await ctx.openControl(page, ctx.base, c.device)
    await ctx.openFold(page, "fault-fold")
    await ctx.chooseOption(
      page,
      page.locator('[data-part="fault-scenario"] button'),
      c.label
    )
    await ctx.pressReady(ctx.faultSwitch(page), `W2-10 ${c.name} 켬`)
    await ctx.waitFor(`W2-10 ${c.name} 켜짐`, () => isOn(c))
    await endsSaid(c)
    await stillOn(c, "켠 뒤 목록 받기")
  }
  const turnOff = async (c, when) => {
    await press()
    await ctx.waitFor(`W2-10 ${c.name} ${when} 끄면 꺼짐`, () => isOff(c), {
      timeout: 5_000,
    })
    ctx.check(
      (await serverFault(c.device)) === null,
      `W2-10 ${c.name} 끈 뒤 서버에 장애가 남음`
    )
  }

  for (const c of CASES) {
    // ① 켬 → ② 그대로(시간 장애는 끝나기 2초 전까지) → 저절로 꺼짐
    await turnOn(c)
    if (c.ends === undefined) {
      await turnOff(c, "명령 전")
      continue
    }
    if (c.long) {
      await at(60_000)
      await stillOn(c, "1분 뒤")
    } else {
      await at(c.ends - 2_000)
      await stillOn(c, `${(c.ends - 2_000) / 1000}초 뒤`)
      // 켜진 상태의 3폭 · axe — 시계가 멈춰 있어 재는 동안 끝나지 않음(독립 평가 빈틈 3). 폭을 바꾸면 카드가 다시 그려져 다시 엶
      if (c.name === "drop-and-return" && c.device === LIGHT) {
        await ctx.wide(ctx, page, "W2-10 시간 장애 켜짐")
        await ctx.openControl(page, ctx.base, c.device)
        await ctx.openFold(page, "fault-fold")
        ctx.check(await isOn(c), "W2-10 3폭을 잰 뒤 스위치 · 표시가 꺼짐")
      }
      await at(c.ends + 1_000)
      await ctx.waitFor(`W2-10 ${c.name} 끝나면 저절로 꺼짐`, () => isOff(c), {
        timeout: 10_000,
      })
      ctx.check(
        (await serverFault(c.device)) === null,
        `W2-10 ${c.name} 끝난 뒤 서버에 장애가 남음`
      )
      await lastSaid(c)
      // ③ 다시 켜서 도중에 끔
      await turnOn(c)
      await at(Math.floor(c.ends / 2))
      await stillOn(c, "절반 뒤")
    }
    await turnOff(c, "도는 도중")
    await at(c.long ? 120_000 : c.ends + 1_000)
    await page.waitForTimeout(PAST_POLL_MS)
    ctx.check(await isOff(c), `W2-10 ${c.name} 끈 뒤 끝 시각이 지나 다시 켜짐`)
  }
  await ctx.api.resume()
  await ctx.wide(ctx, page, "W2-10 시나리오 12개 끈 뒤")
}
