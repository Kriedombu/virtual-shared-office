// 판정 표 08 W2-37 · W2-28 — 점검 1 · 2 · 9 · 11 · 로딩(엔진 셋 · 로딩 +3폭)
// 1 뒤로 · 앞으로 — 기기 고르기는 주소를 바꿔 씀(패키지 예제 list-detail-page의 replace) → 뒤로는 앞 화면(W-1) · 앞으로는 고른 기기 그대로
// 2 새로고침 뒤 고른 기기 그대로(주소 ?device= — 사람이 정할 것 4번)
// 9 15분 토큰이 끝나는 동안(시험 시계 +15분 5초 → 서버가 끊음 0x87 → 새 토큰 · 다시 맞춤) — 그 사이 제어는 잠김 · 다시 맞춘 뒤 명령 반영
// 11 진짜 오프라인(context.setOffline + 열린 WebSocket 닫고 새 연결 막음) → 끊김 잠금 → 돌아옴 · 요청 하나 끊기(장애 주입 POST 한 번 abort) → 실패 글 → 다시 켜면 됨
// W2-28 /api/state를 붙잡은 동안 도면 칸 스켈레톤 「도면을 불러오는 중입니다」 · 제목 · 설명 · 잠긴 고르기 · 기기 카드 없음
// W2-37 카드를 닫으면(닫기 단추 · Esc · 바깥 누름) 주소에서 device가 빠짐 · 뒤로 차례가 늘지 않음 · W2-52 토큰 만료 동안 카드 안 잠김
export const name = "W2-37 · W2-28 점검 1 · 2 · 9 · 11 · 로딩"

const LIGHT = "room-a-light-1"

export async function run(ctx) {
  const { page, context } = await ctx.open()
  const gate = await ctx.mqttGate(context)
  await ctx.signIn(page, ctx.base, "admin")

  // ── 1 뒤로 · 앞으로 ──
  await page
    .getByRole("link", { name: "도면 제어", exact: true })
    .first()
    .click()
  await page.waitForURL(/\/control$/)
  await ctx.waitControl(page)
  await page
    .locator(
      `[data-part="plan-device"][data-device="${LIGHT}"] [data-part="device-marker"]`
    )
    .click()
  await page.waitForURL(new RegExp(`device=${LIGHT}$`))
  await page.goBack()
  await page.waitForURL(/\/dashboard$/)
  await page.goForward()
  await page.waitForURL(new RegExp(`/control\\?device=${LIGHT}$`))
  await page
    .locator(`[data-part="device-detail"][data-device="${LIGHT}"]`)
    .waitFor()

  // ── 2 새로고침 ──
  await page.reload()
  await ctx.waitControl(page)
  await page
    .locator(`[data-part="device-detail"][data-device="${LIGHT}"]`)
    .waitFor()

  // ── 카드를 닫으면 주소에서 device가 빠짐(바꿔 씀 — 뒤로 차례가 늘지 않음): 닫기 단추 · Esc · 바깥 누름 ──
  const historyLength = () => page.evaluate(() => history.length)
  const closedBy = async (how, close) => {
    const n = await historyLength()
    await close()
    await ctx.waitFor(
      `W2-37 ${how}로 닫으면 주소에서 device가 빠짐`,
      async () =>
        (await page.locator('[data-part="device-detail"]').count()) === 0 &&
        !/device=/.test(page.url())
    )
    ctx.check(
      (await historyLength()) === n,
      `W2-37 ${how}로 닫자 뒤로 차례가 늚 — ${n} → ${await historyLength()}`
    )
  }
  await closedBy("닫기 단추", () =>
    page.locator('[data-part="device-detail"] [data-part="card-close"]').click()
  )
  await ctx.openDevice(page, LIGHT)
  await closedBy("Esc", async () => {
    // 기기 표시를 누른 포인터가 남아 툴팁이 열려 있으면 Esc는 툴팁만 닫는다 — 치운 뒤(ctx.restPointer)
    await ctx.restPointer(page, "W2-37 Esc")
    await ctx.powerSwitch(page).locator("input").focus()
    await page.keyboard.press("Escape")
  })
  await ctx.openDevice(page, LIGHT)
  // 바깥 — 도면 칸 왼쪽 아래 구석(기기 표시 · 카드가 없는 자리)
  await closedBy("바깥 누름", async () => {
    const box = await page.locator('[data-part="plan-legend"]').boundingBox()
    await page.mouse.click(box.x + 4, box.y + box.height - 4)
  })
  await ctx.openDevice(page, LIGHT)

  // ── 9 토큰 만료 ──
  await ctx.watchControl(page, LIGHT)
  await ctx.api.shift(15 * 60_000 + 5_000)
  await ctx.waitFor(
    "W2-37 9 만료로 끊겨 잠김",
    async () => (await ctx.watched(page)).some((s) => s.locked),
    { timeout: 20_000 }
  )
  await ctx.waitControl(page, 45_000)
  const c9 = await ctx.powerFor(page, "on")
  ctx.check(c9.status === "applied", "W2-37 9 다시 맞춘 뒤 명령")

  // ── 11 진짜 오프라인 ──
  // context.setOffline은 엔진마다 이미 열린 WebSocket을 끊지 않는다(파이어폭스는 30초 동안 서버 연결 그대로 — 첫 실행) →
  // 오프라인 = 새 요청 실패(setOffline) + 열린 WebSocket 닫힘 + 새 WebSocket 실패(막음)로 맞춘다
  await context.setOffline(true)
  gate.blocked = true
  await gate.cut()
  await ctx.waitFor(
    "W2-37 11 오프라인 → 끊김",
    async () => {
      const m = await ctx.modeOf(page)
      return m === "offline" || m === "local"
    },
    { timeout: 30_000 }
  )
  ctx.check(
    (await page.locator('[data-part="control-locked"]').count()) === 1 ||
      (await ctx.modeOf(page)) === "local",
    "W2-37 11 오프라인인데 잠기지 않음"
  )
  await context.setOffline(false)
  gate.blocked = false
  await ctx.waitControl(page, 45_000)

  // ── 11 요청 하나 끊기 — 장애 주입 POST ──
  let aborted = 0
  await page.route("**/api/faults", async (route) => {
    if (route.request().method() === "POST" && aborted === 0) {
      aborted++
      await route.abort("connectionreset")
    } else await route.fallback()
  })
  await ctx.openFold(page, "fault-fold")
  await ctx.pressReady(
    ctx.faultSwitch(page),
    "W2-37 11 장애 주입 켬(끊긴 요청)"
  )
  await page.locator('[data-part="fault-failed"]').waitFor()
  ctx.check(
    (await page.locator('[data-part="fault-failed"]').innerText()).includes(
      "장애 주입을 바꾸지 못했습니다"
    ),
    "W2-37 11 실패 글"
  )
  await ctx.pressReady(ctx.faultSwitch(page), "W2-37 11 다시 켬")
  await ctx.waitFor("W2-37 11 다시 켜면 됨", async () =>
    (await page.locator('[data-part="device-detail"]').innerText()).includes(
      "장애 주입 켜짐"
    )
  )
  // 끄고 꺼짐까지 — 앞 판은 끈 뒤 아무것도 보지 않아, 처리 중에 눌러 버려진 끄기도 초록이었고 장애가 다음 모듈로 남았다(D-108)
  await ctx.pressReady(ctx.faultSwitch(page), "W2-37 11 끔")
  await ctx.waitFor(
    "W2-37 11 끄면 꺼짐",
    async () =>
      !(await page.locator('[data-part="device-detail"]').innerText()).includes(
        "장애 주입 켜짐"
      )
  )

  // ── W2-28 로딩 ──
  const load = (await ctx.open()).page
  await ctx.signIn(load, ctx.base, "operator")
  const hold = await ctx.holdRoute(load, "**/api/state")
  await load.goto(`${ctx.base}/control`)
  await load
    .locator('[data-part="control-loading"]')
    .waitFor({ state: "attached" })
  const loadingInfo = await load.evaluate(() => {
    const el = document.querySelector('[data-part="control-loading"]')
    const r = el.getBoundingClientRect()
    return {
      text: `${el.textContent ?? ""} ${el.getAttribute("aria-label") ?? ""}`,
      h: r.height,
      html: el.outerHTML.slice(0, 300),
    }
  })
  ctx.check(
    loadingInfo.text.includes("도면을 불러오는 중입니다") && loadingInfo.h > 0,
    `W2-28 로딩 — ${JSON.stringify(loadingInfo)}`
  )
  await ctx.skeletonsShown(ctx, load, '[data-part="control-loading"]', "W2-28")
  // 제목 · 설명 한 줄은 그대로 · 기기 카드 없음 · 층 · 방 칠하기 · 보기 고르기는 잠긴 채 보임
  const shell = await load.evaluate(() => {
    const main = document.querySelector("main")?.innerText ?? ""
    const locked = (part) => {
      const el = document.querySelector(`[data-part="${part}"]`)
      if (!el) return "없음"
      const r = el.getBoundingClientRect()
      const off =
        el.querySelector(
          "[disabled], [aria-disabled='true'], [data-disabled]"
        ) !== null || el.hasAttribute("data-disabled")
      return r.height > 0 && off ? "잠김" : "풀림"
    }
    return {
      title: main.includes("도면 제어"),
      description: main.includes(
        "도면에서 기기를 누르면 그 자리에서 켜고 끕니다"
      ),
      card: document.querySelectorAll('[data-part="device-detail"]').length,
      floor: locked("control-floor"),
      layer: locked("control-layer"),
      view: locked("control-view"),
    }
  })
  ctx.check(
    shell.title &&
      shell.description &&
      shell.card === 0 &&
      shell.floor === "잠김" &&
      shell.layer === "잠김" &&
      shell.view === "잠김",
    `W2-28 로딩 동안 제목 · 설명 · 고르기 — ${JSON.stringify(shell)}`
  )
  await ctx.wide(ctx, load, "W2-28 로딩")
  await hold.release()
  await ctx.waitControl(load)
}
