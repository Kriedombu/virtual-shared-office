// 판정 표 07 W1-52(밝힌 곳은 그대로 눌러 해 볼 수 있음) · 08 W2-10 · 07 W1-24 — 데모 안내 「끊김」 단계를 안내 글대로 화면에서 해 봄(D-098)
// 사용자가 지나간 길: 안내 중 도면 제어 기기 카드 「장애 주입」에서 「10초 끊겼다 돌아옴」을 켬 → 「다음」 → 관제 대시보드에서 끊긴 모습.
// 52는 같은 단계에서 목록을 열고 Esc로 닫기만 해(고르지도 켜지도 않음) 「스위치가 켜지지 않음」(D-096 ②)을 놓쳤다.
// 단언하는 것은 안내 글(apps/web/src/messages.ts tour live-drop · live-drop-see)이 약속한 것:
//   켜자마자 스위치 켜짐 · 「장애 주입 켜짐 — 10초 끊겼다 돌아옴」 · 「다음」 → 대시보드에 그 조명 「끊김」 · 연결된 기기 줆 → 저절로 돌아옴 ·
//   돌아오면 스위치 꺼짐 · 다시 켜서 끄면 그 자리에서 꺼짐(서버에 장애 없음)
// 시계는 실제로 흐른다(안내 글이 말하는 10초가 사람이 겪는 시간) — 「끊김」은 보고가 5초 넘게 늦은 때라 5-10초 사이에 본다
export const name = "W1-52 · W2-10 · W1-24 안내 「끊김」 단계를 해 봄"

const LIGHT = "room-a-light-1"
const LIGHT_NAME = "회의실 A 조명 1"
const LABEL = "10초 끊겼다 돌아옴"

// 카드의 접근 이름은 단계 글이라(「데모 안내」가 아님) 표지로 잡는다
const card = (page) => page.locator('[data-part="tour-card"]')
const stepOf = (page) =>
  page.locator('[data-part="tour"]').getAttribute("data-tour-step")

/** 안내 카드가 옮김을 마칠 때까지(옮기는 도중 누르면 뗀 곳이 단추 밖이 되어 누름이 취소됨 — 52 stepTo와 같은 까닭) */
async function still(ctx, page, what) {
  await page
    .locator('[data-part="tour"][data-still="true"]')
    .waitFor({ state: "attached" })
  await ctx.motionDone(page, '[data-part="tour"]', `W1-52 ${what} 옮김 끝`)
}

async function press(ctx, page, part, from) {
  await still(ctx, page, `${from} ${part} 누르기 전`)
  await card(page).locator(`[data-part="${part}"]`).click()
  await ctx.waitFor(
    `W1-52 ${from}에서 ${part}`,
    async () => (await stepOf(page)) !== from
  )
}

async function stepTo(ctx, page, id) {
  for (let i = 0; i < 20; i += 1) {
    const now = await stepOf(page)
    if (now === id) return still(ctx, page, id)
    await press(
      ctx,
      page,
      (await card(page).locator('[data-part="tour-start"]').count()) > 0
        ? "tour-start"
        : "tour-next",
      now
    )
  }
  throw new Error(`W1-52 ${id} 단계에 닿지 못함`)
}

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  const admin = await ctx.tokenOf(ctx.api, "admin")
  await ctx.waitLive(page)

  const detail = () =>
    page
      .locator('[data-part="device-detail"]')
      .innerText()
      .catch(() => "")
  const switchOn = () =>
    page.locator('[data-part="fault-switch"] input').isChecked()
  const isOn = async () =>
    (await switchOn()) && (await detail()).includes(`장애 주입 켜짐 — ${LABEL}`)
  const isOff = async () =>
    !(await switchOn()) && !(await detail()).includes("장애 주입 켜짐")
  const serverFault = async () =>
    (await ctx.api.state(admin)).devices.find((d) => d.id === LIGHT).fault
  const row = async () =>
    (await ctx.deviceRows(page)).find((r) => r.name === LIGHT_NAME)
  // 밝힌 칸이 그 조명 줄에 있음 — 끊기기 전 · 끊긴 동안 · 돌아온 뒤 내내(D-099 ② — 앞 판은 끊긴 때만 그 줄을 짚고
  // 그 밖에는 수치 카드로 옮겨 「다른 곳 → 끊김 → 다른 곳」으로 튀었다)
  const holeOnRow = () =>
    page.evaluate((id) => {
      const hole = document
        .querySelector('[data-part="tour-hole"]')
        ?.getBoundingClientRect()
      const tr = document
        .querySelector(`[data-part="devices"] tr[data-row-id="${id}"]`)
        ?.getBoundingClientRect()
      if (hole === undefined || tr === undefined || hole.width === 0)
        return false
      const mid = hole.y + hole.height / 2
      return mid >= tr.y && mid <= tr.y + tr.height
    }, LIGHT)
  const faultLine = (part) =>
    page
      .locator(`[data-part="${part}"]`)
      .innerText()
      .catch(() => "")
  const turnOn = async () => {
    await ctx.openFold(page, "fault-fold")
    await ctx.chooseOption(
      page,
      page.locator('[data-part="fault-scenario"] button'),
      LABEL
    )
    await page.locator('[data-part="fault-switch"]').click()
  }

  await ctx.openDemoGuide(page)
  await stepTo(ctx, page, "live-drop")
  await page
    .locator(`[data-part="device-detail"][data-device="${LIGHT}"]`)
    .waitFor()

  // ① 켬 — 켜자마자 켜짐 · 다음 목록 받기(2초) 뒤에도 그대로
  await turnOn()
  await ctx.waitFor("W2-10 안내 중 켜자마자 켜짐", isOn, { timeout: 3_000 })
  // 켜진 동안 「10초 동안 돌고 저절로 끝납니다」(D-099 ① — 스위치가 몇 초 뒤 저절로 내려가는 까닭을 화면에 적음)
  ctx.check(
    (await faultLine("fault-ends")).includes("10초 동안 돌고 저절로 끝납니다"),
    `W2-10 켜진 스위치 아래 끝나는 때 안내 없음 — 「${await faultLine("fault-ends")}」`
  )
  await page.waitForTimeout(2_500)
  ctx.check(await isOn(), "W2-10 안내 중 켠 뒤 2.5초에 스위치 · 표시가 꺼짐")

  // ② 「다음」 → 대시보드에 끊긴 조명(5초 넘게 보고 없음) · 연결된 기기 줆 → 저절로 돌아옴
  await press(ctx, page, "tour-next", "live-drop")
  ctx.check(
    (await stepOf(page)) === "live-drop-see",
    `W1-52 「다음」이 live-drop-see가 아님 — ${await stepOf(page)}`
  )
  await page.waitForURL(/\/dashboard/)
  await still(ctx, page, "live-drop-see 끊기기 전")
  ctx.check(
    (await row())?.link !== "stale" && (await holeOnRow()),
    `W1-52 끊기기 전 밝힌 칸이 그 조명 줄이 아님(D-099) — 끊김 ${(await row())?.link}`
  )
  await ctx.waitFor(
    "W1-24 안내 「다음」 대시보드에 그 조명 끊김",
    async () => (await row())?.link === "stale",
    { timeout: 8_000 }
  )
  // 안내 글 「끊김」과 「마지막 수신」 시각(live-drop-see check) — 독립 평가 빈틈 2
  await still(ctx, page, "live-drop-see 끊긴 동안")
  ctx.check(
    await holeOnRow(),
    "W1-52 끊긴 동안 밝힌 칸이 그 조명 줄이 아님(D-099)"
  )
  const dropped = await row()
  ctx.check(
    /^마지막 수신 \d{2}:\d{2}:\d{2}$/.test(dropped?.last ?? ""),
    `W1-24 끊긴 줄에 「마지막 수신 hh:mm:ss」 없음 — ${dropped?.last}`
  )
  const t = await ctx.tiles(page)
  ctx.check(
    t.connected.value < t.connected.of,
    `W1-24 끊긴 동안 연결된 기기가 줄지 않음 — ${t.connected.text}`
  )
  // 돌아옴 = 그 줄의 끊김이 풀리고 연결된 기기 수도 다시 참(독립 평가 빈틈 3)
  await ctx.waitFor(
    "W1-24 10초 뒤 저절로 돌아옴 · 연결된 기기 수 다시 참",
    async () => {
      if ((await row())?.link === "stale") return false
      const back = await ctx.tiles(page)
      return back.connected.value === back.connected.of
    },
    { timeout: 15_000 }
  )
  await still(ctx, page, "live-drop-see 돌아온 뒤")
  ctx.check(
    await holeOnRow(),
    "W1-52 돌아온 뒤 밝힌 칸이 그 조명 줄이 아님(D-099)"
  )

  // ③ 이전 → 도면 제어 — 돌아온 뒤 스위치 꺼짐
  await press(ctx, page, "tour-prev", "live-drop-see")
  await page
    .locator(`[data-part="device-detail"][data-device="${LIGHT}"]`)
    .waitFor()
  await ctx.waitFor("W2-10 돌아온 뒤 스위치 꺼짐", isOff, { timeout: 5_000 })
  // 꺼진 스위치 아래 「마지막으로 건 장애」 — 무엇을 언제 걸었고 저절로 꺼졌는지(D-099 ①). 화면을 옮겨 와 카드를 다시 열었으니 칸을 펼침
  await ctx.openFold(page, "fault-fold")
  const last = await faultLine("fault-last")
  ctx.check(
    last.includes(LABEL) &&
      /\d{2}:\d{2}:\d{2}에 걸었습니다/.test(last) &&
      last.includes("끝나면 스위치가 저절로 꺼짐"),
    `W2-10 돌아온 뒤 「마지막으로 건 장애」 줄이 없거나 다름 — 「${last}」`
  )
  ctx.check(
    (await serverFault()) === null,
    "W2-10 돌아온 뒤 서버에 장애가 남음"
  )

  // ④ 다시 켜서 곧바로 끔 — 그 자리에서 꺼지고 서버에 장애 없음 · 조명이 명령에 답함(다시 붙음)
  await turnOn()
  await ctx.waitFor("W2-10 다시 켜짐", isOn, { timeout: 3_000 })
  await ctx.openFold(page, "fault-fold")
  await page.locator('[data-part="fault-switch"]').click()
  await ctx.waitFor("W2-10 끄면 그 자리에서 꺼짐", isOff, { timeout: 3_000 })
  const offAt = Date.now()
  ctx.check((await serverFault()) === null, "W2-10 끈 뒤 서버에 장애가 남음")
  // 닫기 → 「다시 여는 곳」 짚기(pointer) 단계 → 확인 — 공용 closeDemoGuide는 낡은 자리 지정이라(④에서 안내 시험과 함께 고침) 여기서 직접
  await still(ctx, page, "닫기 전")
  await card(page).locator('[data-part="tour-close"]').click()
  await ctx.waitFor(
    "W1-52 닫기 → 다시 여는 곳 짚기",
    async () => (await stepOf(page).catch(() => null)) !== "live-drop"
  )
  if ((await stepOf(page).catch(() => null)) === "pointer")
    await page.locator('[data-part="tour-pointer-ok"]').click()
  await page.locator('[data-part="tour"]').waitFor({ state: "detached" })
  // 끄면 그 자리에서 다시 붙음 — 끈 뒤 7초 안에 반영 확인(독립 평가 빈틈 4). 끄기가 다시 붙이지 못하면 켠 때(끄기 약 1초 앞) + 10초에야
  // 붙어 끈 뒤 약 9초 — 7초 한도를 넘어 빨강(앞 판은 15초 한도라 10초 복귀로도 초록일 수 있었다)
  const left = 7_000 - (Date.now() - offAt)
  ctx.check(
    left > 2_000,
    `W2-10 안내를 닫는 데 ${7_000 - left}ms — 다시 붙음을 잴 틈이 없음`
  )
  await ctx.powerFor(page, "on", "applied", left)
}
