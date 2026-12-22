// 판정 표 08 W2-7 · W2-8 · W2-9 · W2-29 · W2-38 · W2-49 · W2-50 · W2-51 · W2-56 — 도면 · 표 · 기기 카드 · 폭 셋 · 키보드 · 빈(엔진 셋 +3폭)
// W2-7 방 넷 · 기기 60대 · 종류 아이콘 + 상태 점(모양 셋) · 이름과 보고 상태는 읽는 이름 · 범례 · 표도 같은 기기 · 같은 상태
// W2-8 폭 셋에서 누르는 대상 24px 이상 · 표시끼리 겹치지 않음 · 어느 폭이든 비모달 팝오버(D-038 — 320 · 360에서 카드가 화면 안) · 카드가 열린 채
//   다른 기기 · 방을 한 번 누르면 그 카드로 바뀜(카드 하나 · 주소 device) · 연 표시를 다시 누르면 닫힘 · 닫으면 주소에서 device가 빠짐
// W2-9 Tab으로 기기 표시 → Enter로 기기 카드 · 초점이 카드 안 · 제어 셋 · 접힌 칸 · Esc로 닫으면 초점이 그 표시로 · 방 이름에도 Tab
// W2-29 고르지 않음 → 기기 카드 없음 · 설명 한 줄 · 범위에 기기 없음(/api/state 바꿔치기 — 07 W1-31과 같은 법) → 빈 상태
// W2-38 넘침 — 아주 긴 방 이름(기기 이름 앞) · W2-49 확대 · 축소 · 맞춤 · W2-50 기기 카드 차례 · W2-51 표에서 고르기 · W2-56 설명 한 줄
export const name =
  "W2-7 · W2-8 · W2-9 · W2-29 · W2-38 · W2-49-W2-51 · W2-56 도면 · 표 · 카드 · 360 · 키보드 · 빈"

const LONG_ROOM =
  "회의실 A — 창가 쪽 열두 명이 앉는 아주 긴 이름의 회의실(동쪽 구역 끝)"
const DESCRIPTION =
  "도면에서 기기를 누르면 그 자리에서 켜고 끕니다. 방 이름을 누르면 그 방 기기를 한꺼번에 켜고 끕니다"

/** 기기 표시 — 누르는 대상(버튼) 크기 · 겹침 */
async function markerBoxes(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-part="plan-device"]')].map((el) => {
      const b = el
        .querySelector('[data-part="device-marker"]')
        .getBoundingClientRect()
      const r = el.getBoundingClientRect()
      return {
        id: el.getAttribute("data-device"),
        w: b.width,
        h: b.height,
        box: { l: r.left, t: r.top, r: r.right, b: r.bottom },
      }
    })
  )
}

function overlaps(boxes) {
  const bad = []
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].box
      const b = boxes[j].box
      if (
        a.l < b.r - 0.5 &&
        b.l < a.r - 0.5 &&
        a.t < b.b - 0.5 &&
        b.t < a.b - 0.5
      )
        bad.push(`${boxes[i].id}↔${boxes[j].id}`)
    }
  return bad
}

/** 도면이 다시 잰 배율에 닿을 때까지(ResizeObserver 뒤 다음 그림) — 겹침이 0이 될 때까지 기다린다 */
async function settledBoxes(ctx, page, where) {
  return ctx.waitFor(
    `${where} 표시 겹침 0`,
    async () => {
      const boxes = await markerBoxes(page)
      return boxes.length === 60 && overlaps(boxes).length === 0 ? boxes : false
    },
    { timeout: 5_000 }
  )
}

/** 「도면 · 표」 고르기 — 라디오(숨은 input)의 글 칸을 누른다 */
const viewTab = (page, label) =>
  page
    .locator('[data-part="control-view"] label')
    .filter({ hasText: new RegExp(`^${label}$`) })

/** 기기 카드 안 부분의 차례(문서 차례) — 없으면 빠짐 */
const cardOrder = (page, id) =>
  page.evaluate((id) => {
    const card = document.querySelector(
      `[data-part="device-detail"][data-device="${id}"]`
    )
    const parts = [
      "card-reported",
      "power-switch",
      "setpoint",
      "history-fold",
      "fault-fold",
      "card-close",
    ]
    return [...card.querySelectorAll("[data-part]")]
      .map((el) => el.getAttribute("data-part"))
      .filter((p, i, all) => parts.includes(p) && all.indexOf(p) === i)
  }, id)

/** 카드 꼴 — 팝오버(device-card) · 아래 시트(device-sheet — 지운 꼴 · 주입 ①이 되살리면 「sheet」) · 없음 */
const cardKind = (page) =>
  page.evaluate(() => {
    const d = document.querySelector('[data-part="device-detail"]')
    if (!d) return null
    if (d.closest('[data-part="device-sheet"]')) return "sheet"
    if (d.closest('[data-part="device-card"]')) return "popover"
    return "other"
  })

/** 열린 카드 — 기기 카드 · 방 카드의 ID들(카드는 하나여야 함) */
const openCards = (page) =>
  page.evaluate(() => ({
    devices: [
      ...document.querySelectorAll('[data-part="device-detail"][data-device]'),
    ].map((el) => el.getAttribute("data-device")),
    rooms: [
      ...document.querySelectorAll('[data-part="room-detail"][data-room]'),
    ].map((el) => el.getAttribute("data-room")),
  }))

/**
 * 열린 카드에 덮이지 않은 누름 대상 하나의 가운데 — 고를 수 있는 것(sel) 가운데 화면 안이고 가운데 점이 그 대상 자신인 첫째
 * (사람이 카드를 연 채 볼 수 있는 기기 · 방 이름)
 */
const uncoveredPoint = (page, sel, except) =>
  page.evaluate(
    ({ sel, except }) => {
      for (const el of document.querySelectorAll(sel)) {
        const id =
          el.getAttribute("data-device") ?? el.getAttribute("data-room")
        if (id === null || except.includes(id)) continue
        const target = el.matches("button") ? el : el.querySelector("button")
        const r = target.getBoundingClientRect()
        const x = r.left + r.width / 2
        const y = r.top + r.height / 2
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue
        // 카드 칸이 덮었는지만 본다 — 바깥을 막는 바탕막(주입 ③)은 보기에 대상을 가리지 않으므로 그대로 누르게 해 「한 번 눌러도
        // 그 카드가 열리지 않음」으로 빨강을 낸다
        const hit = document.elementFromPoint(x, y)
        if (
          hit !== null &&
          (target.contains(hit) ||
            hit.closest(
              '[data-part="device-card"], [data-part="room-card"]'
            ) === null)
        )
          return { id, x, y }
      }
      return null
    },
    { sel, except }
  )

/**
 * W2-8 · W2-50 비모달 — 카드가 열린 채 다른 기기를 한 번(실제 마우스 한 번) 누르면 그 기기 카드로 바뀌고(카드 하나 · 주소 device),
 * 방 이름을 한 번 누르면 방 카드로(기기 카드 닫힘 · 주소에서 device 빠짐), 다시 기기를 한 번 누르면 기기 카드로(방 카드 닫힘),
 * 연 표시를 다시 한 번 누르면 닫힘. 바깥을 막는 팝오버(주입 ③ — isNonModal 뺌)면 첫 누름이 닫기만 해 빨강.
 * rooms: false — 360은 카드(화면 폭 거의 전부 · 도면 보이는 자리 대부분)가 보이는 방 이름을 덮어 사람도 연 채 누를 수 없다 → 기기 ↔ 기기만
 */
async function switchWhileOpen(ctx, page, where, from, { rooms = true } = {}) {
  await ctx.openDevice(page, from)
  const click = async (sel, except) => {
    // 앞 카드가 닫히는 · 새 카드가 열리는 움직임이 끝난 뒤 — 닫히는 칸(내용이 빠진 칸)은 화면에 남아 대상을 덮는다
    await ctx.cardSettled(page)
    const p = await uncoveredPoint(page, sel, except)
    if (p === null) {
      const seen = await page.evaluate((sel) => {
        const box = (el) => {
          const r = el.getBoundingClientRect()
          return `${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)}`
        }
        const card = document.querySelector(
          '[data-part="device-card"], [data-part="room-card"]'
        )
        return `화면 ${innerWidth}×${innerHeight} · 카드 ${card ? box(card.parentElement) : "없음"} · 대상 ${[
          ...document.querySelectorAll(sel),
        ]
          .slice(0, 6)
          .map(box)
          .join(" ")}`
      }, sel)
      ctx.check(
        false,
        `${where} 카드에 덮이지 않은 대상이 없음(${sel}) — ${seen}`
      )
    }
    if (p === null) return null
    await page.mouse.click(p.x, p.y)
    return p.id
  }
  const settled = (want, label) =>
    ctx
      .waitFor(
        label,
        async () => {
          const c = await openCards(page)
          return (
            c.devices.join() === want.devices.join() &&
            c.rooms.join() === want.rooms.join()
          )
        },
        { timeout: 5_000 }
      )
      .then(
        () => true,
        () => false
      )
  const marker = '[data-part="plan-device"][data-device]'
  const to = await click(marker, [from])
  if (to === null) return
  ctx.check(
    await settled(
      { devices: [to], rooms: [] },
      `${where} 열린 채 다른 기기 한 번 → 그 카드`
    ),
    `${where} 카드가 열린 채 ${to}를 한 번 눌렀는데 그 카드 하나가 아님 — ${JSON.stringify(await openCards(page))}`
  )
  ctx.check(
    new URL(page.url()).searchParams.get("device") === to,
    `${where} 다른 기기를 누른 뒤 주소 ${page.url()} · 기대 device=${to}`
  )
  let last = to
  if (rooms) {
    const room = await click('[data-part="plan-room-name"][data-room]', [])
    if (room === null) return
    ctx.check(
      await settled(
        { devices: [], rooms: [room] },
        `${where} 열린 채 방 이름 한 번 → 방 카드`
      ),
      `${where} 기기 카드가 열린 채 방 ${room} 이름을 한 번 눌렀는데 방 카드 하나가 아님 — ${JSON.stringify(await openCards(page))}`
    )
    ctx.check(
      !/device=/.test(page.url()),
      `${where} 방 카드로 바꾼 뒤 주소에 device — ${page.url()}`
    )
    const back = await click(marker, [])
    if (back === null) return
    ctx.check(
      await settled(
        { devices: [back], rooms: [] },
        `${where} 방 카드가 열린 채 기기 한 번 → 기기 카드`
      ),
      `${where} 방 카드가 열린 채 ${back}를 한 번 눌렀는데 그 기기 카드 하나가 아님 — ${JSON.stringify(await openCards(page))}`
    )
    last = back
  }
  // 연 표시를 다시 누르면 닫힘(kriedombu-ui 비모달 — 연 버튼 누름은 닫기)
  const again = await page.evaluate((id) => {
    const r = document
      .querySelector(
        `[data-part="plan-device"][data-device="${id}"] [data-part="device-marker"]`
      )
      .getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, last)
  await ctx.cardSettled(page)
  await page.mouse.click(again.x, again.y)
  ctx.check(
    await settled(
      { devices: [], rooms: [] },
      `${where} 연 표시 다시 누름 → 닫힘`
    ),
    `${where} 연 표시 ${last}를 다시 눌렀는데 카드가 남음 — ${JSON.stringify(await openCards(page))}`
  )
  ctx.check(
    !/device=/.test(page.url()),
    `${where} 연 표시를 다시 눌러 닫은 뒤 주소에 device — ${page.url()}`
  )
}

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  await ctx.openControl(page, ctx.base)
  const state = await ctx.api.state(await ctx.tokenOf(ctx.api, "admin"))

  // ── W2-7 도면 ──
  const plan = await page.evaluate(() => ({
    devices: [...document.querySelectorAll('[data-part="plan-device"]')].map(
      (el) => {
        const m = el.querySelector('[data-part="device-marker"]')
        return {
          id: el.getAttribute("data-device"),
          power: el.getAttribute("data-power"),
          dot: m?.getAttribute("data-dot"),
          name: m?.getAttribute("aria-label"),
          icon: m?.querySelector("svg") !== null,
          text: m?.innerText.trim(),
        }
      }
    ),
    rooms: [...document.querySelectorAll('[data-part="plan-room-name"]')].map(
      (el) => el.textContent
    ),
    legend: document.querySelector('[data-part="plan-legend"]')?.textContent,
    legendDots: [
      ...document.querySelectorAll(
        '[data-part="plan-legend"] [data-part="marker-dot"]'
      ),
    ].map((el) => el.getAttribute("data-dot")),
    label: document
      .querySelector('[data-part="floor-plan"]')
      ?.getAttribute("aria-label"),
  }))
  ctx.check(plan.devices.length === 60, `W2-7 기기 ${plan.devices.length}/60`)
  ctx.check(
    new Set(plan.devices.map((d) => d.id)).size === state.devices.length &&
      state.devices.every((d) => plan.devices.some((p) => p.id === d.id)),
    "W2-7 도면 기기가 /api/state 기기와 다름"
  )
  ctx.check(
    ["회의실 A", "회의실 B", "회의실 C", "회의실 D", "라운지"].every((r) =>
      plan.rooms.includes(r)
    ),
    `W2-7 방 이름 — ${plan.rooms.join(" · ")}`
  )
  ctx.check(
    plan.label === "3층 도면 — 기기 표시",
    `W2-7 도면 이름 — ${plan.label}`
  )
  ctx.check(
    plan.devices.every((d) => d.icon && /^.+ .+$/.test(d.name ?? "")),
    "W2-7 기기 표시에 종류 아이콘 · 읽는 이름 없음"
  )
  // 화면 글은 없음 — 이름 · 상태는 읽는 이름 · 툴팁에만(아래 층 U-3)
  ctx.check(
    plan.devices.every((d) => d.text === ""),
    `W2-7 기기 표시에 보이는 글 — ${plan.devices.find((d) => d.text !== "")?.text}`
  )
  const DOT = { on: "filled", off: "hollow", none: "dash" }
  for (const d of state.devices) {
    const v = d.state?.values
    const want = v && "power" in v ? v.power : "none"
    const got = plan.devices.find((p) => p.id === d.id)
    // 1초 보고로 바뀌는 것은 센서 값뿐 — 전원은 명령이 없으면 그대로
    ctx.check(
      got?.power === want,
      `W2-7 ${d.id} 도면 ${got?.power} · 서버 ${want}`
    )
    // 상태 점 모양 — 켜짐 채운 점 · 꺼짐 빈 점 · 보고 없음 줄표 · 보고가 있는 센서는 채운 점(색만으로 말하지 않음)
    const dot =
      v === undefined ? "dash" : "power" in v ? DOT[v.power] : "filled"
    ctx.check(
      got?.dot === dot,
      `W2-7 ${d.id} 상태 점 ${got?.dot} · 기대 ${dot}`
    )
  }
  ctx.check(
    [
      "조명",
      "냉난방",
      "콘센트",
      "환경 센서",
      "재실 센서",
      "켜짐",
      "꺼짐",
      "보고 없음",
      "장애 주입 켜짐",
      "공간 표시",
      "기준 초과",
    ].every((w) => plan.legend?.includes(w)),
    `W2-7 범례 — ${plan.legend}`
  )
  ctx.check(
    plan.legendDots.join() === "filled,hollow,dash",
    `W2-7 범례 상태 점 셋 — ${plan.legendDots.join()}`
  )

  // ── W2-29 · W2-56 고르지 않음 — 기기 카드 없음 · 제목 아래 설명 한 줄 ──
  ctx.check(
    (await page.locator('[data-part="device-detail"]').count()) === 0,
    "W2-29 고르지 않았는데 기기 카드가 있음"
  )
  ctx.check(
    (await page.locator("main").innerText()).includes(DESCRIPTION),
    "W2-56 제목 아래 설명 한 줄 없음"
  )

  // ── W2-49 확대 · 축소 · 맞춤 ──
  // 도면 너비 = 칸 너비 × 맞춤 배율(data-fit) × 확대. 확대 · 축소는 맞춤 배율로 나눈 값으로 본다
  const canvasWidth = () =>
    page.evaluate(() => {
      const w = document
        .querySelector('[data-part="floor-plan-canvas"]')
        .getBoundingClientRect().width
      const fit = Number(
        document
          .querySelector('[data-part="control-plan"]')
          .getAttribute("data-fit")
      )
      return w / fit
    })
  const zoomText = () => page.locator('[data-part="plan-zoom"]').innerText()
  const zoomIn = page.getByRole("button", { name: "도면 확대" })
  const zoomOut = page.getByRole("button", { name: "도면 축소" })
  const zoomFit = page.getByRole("button", { name: "도면 맞춤" })
  const w1 = await canvasWidth()
  ctx.check(
    (await zoomOut.isDisabled()) && (await zoomFit.isDisabled()),
    "W2-49 배율 1에서 축소 · 맞춤이 잠기지 않음"
  )
  await zoomIn.click()
  await ctx.waitFor("W2-49 확대", async () => (await canvasWidth()) > w1 * 1.4)
  ctx.check((await zoomText()).includes("배율 1.5배"), "W2-49 배율 글")
  await page.getByRole("button", { name: "도면 축소" }).click()
  await ctx.waitFor(
    "W2-49 축소",
    async () => Math.abs((await canvasWidth()) - w1) < 2
  )
  for (let i = 0; i < 3; i++) await zoomIn.click()
  await ctx.waitFor("W2-49 끝 단계", async () =>
    (await zoomText()).includes("배율 3배")
  )
  ctx.check(await zoomIn.isDisabled(), "W2-49 끝 단계에서 확대가 잠기지 않음")
  // 1보다 크면 도면 칸 안에서만 스크롤 — 페이지 가로 스크롤 없음(폭 셋)
  await ctx.layout3(page, "W2-49 배율 3")
  await zoomFit.click()
  await ctx.waitFor(
    "W2-49 맞춤 → 1",
    async () =>
      (await zoomText()).includes("배율 1배") &&
      Math.abs((await canvasWidth()) - w1) < 2
  )

  // ── W2-7 표시 글이 넓어졌다가 좁아져도 도면이 다시 줄지 않음 ──
  // (칸 너비가 바뀔 때만 다시 줄임 · 아래 폭 셋에서 다시 맞춤). 표시 하나를 넓혔다 되돌려 본다
  const fitNow = () =>
    page.evaluate(() =>
      Number(
        document
          .querySelector('[data-part="control-plan"]')
          .getAttribute("data-fit")
      )
    )
  const fit0 = await fitNow()
  const widen = (on) =>
    page.evaluate((on) => {
      const s = document.querySelector('[data-part="plan-spot"]')
      s.style.minWidth = on ? "600px" : ""
    }, on)
  await widen(true)
  await ctx.waitFor(
    "W2-7 넓은 표시로 도면이 넓어짐",
    async () => (await fitNow()) > fit0
  )
  const grown = await fitNow()
  await widen(false)
  await page.evaluate(
    () =>
      new Promise((done) =>
        // 크기 관찰(ResizeObserver)은 그 그림의 배치 뒤 · React 반영은 그다음 — 세 그림 뒤에 본다
        requestAnimationFrame(() =>
          requestAnimationFrame(() => requestAnimationFrame(done))
        )
      )
  )
  ctx.check(
    (await fitNow()) === grown,
    `W2-7 표시 글이 좁아지자 도면이 다시 줄어듦 — ${fit0} → ${grown} → ${await fitNow()}`
  )
  // ── W2-8 · W2-7 폭 셋 — 표시 크기 · 겹침 · 가로 스크롤 · axe · 설명 한 줄 넘침 없음 ──
  for (const width of ctx.WIDTHS) {
    await page.setViewportSize({ width, height: 900 })
    const boxes = await settledBoxes(ctx, page, `W2-8 ${width}`)
    const small = boxes.filter((b) => b.w < 24 || b.h < 24)
    ctx.check(
      small.length === 0,
      `W2-8 ${width} 24px 아래 ${small.map((b) => `${b.id} ${b.w}×${b.h}`).join(" · ")}`
    )
  }
  await page.setViewportSize({ width: 1280, height: 900 })
  await ctx.wide(ctx, page, "W2-7 도면")

  // ── W2-50 기기 카드 — 내용과 차례(조명 · 냉난방 · 센서 · 시연용) · 1초 보고 뒤에도 열림 ──
  const demo = state.devices.find((d) => d.demo && d.kind === "light")
  const plainLight = state.devices.find((d) => !d.demo && d.kind === "light")
  const hvac = state.devices.find((d) => d.kind === "hvac")
  const sensor = state.devices.find((d) => d.kind === "envSensor")
  const want = {
    [demo.id]: [
      "card-reported",
      "power-switch",
      "history-fold",
      "fault-fold",
      "card-close",
    ],
    [plainLight.id]: [
      "card-reported",
      "power-switch",
      "history-fold",
      "card-close",
    ],
    [hvac.id]: [
      "card-reported",
      "power-switch",
      "setpoint",
      "history-fold",
      ...(hvac.demo ? ["fault-fold"] : []),
      "card-close",
    ],
    [sensor.id]: ["card-reported", "card-close"],
  }
  for (const [id, parts] of Object.entries(want)) {
    await ctx.openDevice(page, id)
    ctx.check(
      (await cardKind(page)) === "popover",
      `W2-8 1280 ${id} 팝오버가 아님`
    )
    const got = await cardOrder(page, id)
    ctx.check(
      got.join() === parts.join(),
      `W2-50 ${id} 카드 차례 ${got.join(" → ")} · 기대 ${parts.join(" → ")}`
    )
    // 카드 제목 = 기기 이름 · 보고 상태 배지(종류 배지가 아님 — W2-1)
    const title = (
      await page
        .locator('[data-part="device-card"]')
        .locator("h1, h2, h3")
        .first()
        .innerText()
    ).trim()
    const marker = plan.devices.find((d) => d.id === id).name
    ctx.check(
      title !== "" && marker.startsWith(`${title} `),
      `W2-50 ${id} 카드 제목 「${title}」 · 기기 표시 「${marker}」`
    )
    ctx.check(
      (await page
        .locator(
          `[data-part="device-detail"][data-device="${id}"] [data-part="detail-reported"]`
        )
        .count()) === 1,
      `W2-50 ${id} 보고 상태 배지 없음`
    )
  }
  // 열린 동안 1초 보고 — 마지막 보고 시각이 바뀐 뒤에도 같은 카드가 열려 있음(센서 카드)
  const reportedAt = () =>
    page
      .locator(
        `[data-part="device-detail"][data-device="${sensor.id}"] [data-part="card-reported"]`
      )
      .innerText()
  const r0 = await reportedAt()
  await ctx.waitFor(
    "W2-50 1초 보고가 카드에 따라감",
    async () => (await reportedAt()) !== r0,
    {
      timeout: 10_000,
    }
  )
  ctx.check(
    (await page
      .locator(`[data-part="device-detail"][data-device="${sensor.id}"]`)
      .count()) === 1,
    "W2-50 1초 보고 뒤 카드가 닫힘"
  )
  // ── W2-8 · W2-50 비모달 — 열린 채 다른 기기 · 방을 한 번에(1280) ──
  await switchWhileOpen(ctx, page, "W2-8 1280", sensor.id)

  // 시연용 카드 — 접힌 칸 둘을 펼쳐 폭 셋 + axe(어느 폭이든 같은 팝오버 — 폭을 바꿔도 열린 채)
  await ctx.openDevice(page, demo.id)
  await ctx.openFold(page, "history-fold")
  await ctx.openFold(page, "fault-fold")
  await ctx.wide(ctx, page, "W2-50 시연용 카드 펼침")

  // ── W2-8 360 — 누르면 팝오버(아래 시트가 아님) · 카드가 화면 안(320 · 360) · 닫으면 도면 · 주소에서 device가 빠짐 ──
  await ctx.closeCard(page)
  ctx.check(
    !/device=/.test(page.url()),
    `W2-37 카드를 닫아도 주소에 device — ${page.url()}`
  )
  await page.setViewportSize({ width: 360, height: 800 })
  await settledBoxes(ctx, page, "W2-8 360")
  await switchWhileOpen(ctx, page, "W2-8 360", "room-a-light-2", {
    rooms: false,
  })
  await ctx.openDevice(page, "room-a-light-1")
  ctx.check(
    (await cardKind(page)) === "popover",
    `W2-8 360 팝오버가 아님 — ${await cardKind(page)}`
  )
  ctx.check(
    /device=room-a-light-1/.test(page.url()),
    "W2-8 360 주소에 device 없음"
  )
  // 카드 폭 · 넘침 — 팝오버 칸이 화면 안 · 카드 내용이 칸 안(가로 넘침 없음). 320은 화면 폭이 kriedombu-ui 최대 너비 90vw < 320인 폭
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 800 })
    const fit = await ctx
      .waitFor(
        `W2-8 ${width} 카드가 화면 안`,
        () =>
          page.evaluate(() => {
            const card = document.querySelector('[data-part="device-card"]')
            if (card === null) return false
            const panel = card.parentElement
            const r = panel.getBoundingClientRect()
            return r.left >= 0 &&
              r.right <= document.documentElement.clientWidth &&
              card.scrollWidth <= card.clientWidth + 1 &&
              panel.scrollWidth <= panel.clientWidth + 1
              ? true
              : false
          }),
        { timeout: 5_000 }
      )
      .then(
        () => null,
        () =>
          page.evaluate(() => {
            const card = document.querySelector('[data-part="device-card"]')
            if (card === null) return "카드 없음"
            const r = card.parentElement.getBoundingClientRect()
            return `칸 ${Math.round(r.left)}-${Math.round(r.right)} · 화면 ${document.documentElement.clientWidth} · 내용 ${card.scrollWidth}/${card.clientWidth}`
          })
      )
    ctx.check(
      fit === null,
      `W2-8 ${width} 카드가 화면 · 칸 밖으로 넘침 — ${fit}`
    )
  }
  await ctx.layout3(page, "W2-8 320 · 360 팝오버", [320, 360])
  await page.setViewportSize({ width: 360, height: 800 })
  // 팝오버 자체의 닫힘 길(onOpenChange — Esc)로 닫는다 — 닫기 단추 길은 33(W2-37)이 본다.
  // 포인터를 치워 기기 표시 툴팁을 닫은 뒤(툴팁이 열려 있으면 Esc는 툴팁만 닫음 — ctx.restPointer)
  await ctx.restPointer(page, "W2-8 360 Esc")
  await ctx.cardSettled(page)
  await page
    .locator('[data-part="device-card"] [data-part="card-close"]')
    .focus()
  await page.keyboard.press("Escape")
  await ctx.waitFor(
    "W2-8 360 팝오버 Esc로 닫음 → 도면",
    async () =>
      (await page.locator('[data-part="device-detail"]').count()) === 0 &&
      !/device=/.test(page.url())
  )
  // 360에서 표 보기로 바꿀 수 있음
  await viewTab(page, "표").click()
  await page.locator('[data-part="control-table"]').waitFor()
  await ctx.layout3(page, "W2-8 360 표", [360])
  await page.setViewportSize({ width: 1280, height: 900 })

  // ── W2-7 · W2-51 표 보기 ──
  await page.locator('[data-part="control-table"]').waitFor()
  ctx.check(
    (await page.locator('[data-part="control-layer"]').count()) === 0,
    "W2-51 표 보기에서 공간 표시 고르기가 보임"
  )
  const rows = await page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '[data-part="control-table"] table [data-part="table-reported"]'
      ),
    ].map((el) => ({
      id: el.getAttribute("data-device"),
      power: el.getAttribute("data-power"),
    }))
  )
  ctx.check(rows.length === 60, `W2-7 표 줄 ${rows.length}/60`)
  ctx.check(
    rows.map((r) => r.id).join() === plan.devices.map((d) => d.id).join(),
    "W2-7 표 차례가 도면 차례와 다름"
  )
  for (const r of rows)
    ctx.check(
      r.power === plan.devices.find((d) => d.id === r.id)?.power,
      `W2-7 ${r.id} 표 ${r.power} · 도면 다름`
    )
  await ctx.wide(ctx, page, "W2-7 표")
  // 표의 이름 링크 → 같은 기기 카드(그 줄 옆 팝오버) · 주소 device
  await page
    .locator('[data-part="control-table"] table a[data-device="room-a-hvac"]')
    .first()
    .click()
  await page
    .locator('[data-part="device-detail"][data-device="room-a-hvac"]')
    .waitFor()
  await ctx.cardSettled(page)
  ctx.check(
    (await cardKind(page)) === "popover",
    "W2-51 표에서 고른 카드가 팝오버가 아님"
  )
  ctx.check(
    /device=room-a-hvac/.test(page.url()),
    "W2-51 표에서 고른 주소에 device 없음"
  )
  // 보기를 바꾸면 고른 기기(주소)는 남고 카드는 도면의 그 기기 옆에 다시 열림 — 카드를 연 채 보기를 누른다(비모달 · D-038)
  await viewTab(page, "도면").click()
  await page.locator('[data-part="control-plan"]').waitFor()
  await page
    .locator('[data-part="device-detail"][data-device="room-a-hvac"]')
    .waitFor()
  ctx.check(
    await page.evaluate(() => {
      const card = document
        .querySelector('[data-part="device-detail"]')
        .closest('[data-part="device-card"]')
        ?.getBoundingClientRect()
      const m = document
        .querySelector('[data-part="plan-device"][data-device="room-a-hvac"]')
        .getBoundingClientRect()
      // 카드가 그 기기 표시 옆(오른쪽 · 뒤집히면 왼쪽)에 붙음 — 가로로 맞닿고 세로로 겹침
      return (
        card !== undefined &&
        (Math.abs(card.left - m.right) < 40 ||
          Math.abs(m.left - card.right) < 40) &&
        card.top < m.bottom &&
        card.bottom > m.top
      )
    }),
    "W2-51 보기를 바꾼 뒤 카드가 도면의 그 기기 옆이 아님"
  )
  ctx.check(
    /device=room-a-hvac/.test(page.url()),
    "W2-51 보기를 바꾸자 주소에서 device가 빠짐"
  )
  await ctx.closeCard(page)

  // ── W2-9 키보드만으로 — 기기 표시 → Enter로 카드 → 제어 · 접힌 칸 → Esc로 닫으면 초점이 그 표시로 ──
  await page.goto(`${ctx.base}/control`)
  await ctx.waitControl(page)
  const focusInfo = () =>
    page.evaluate(() => {
      const el = document.activeElement
      if (!el || el === document.body) return null
      // 전원 Switch(D-068)는 숨은 input에 초점 · 초점 고리는 트랙에(kriedombu-ui Switch)
      const sw = el.closest('[data-part="power-switch"]')
      const s = getComputedStyle(sw?.querySelector(".kui-switch-track") ?? el)
      return {
        part: sw !== null ? "power-switch" : el.getAttribute("data-part"),
        fold:
          el.closest("[data-part$='-fold']")?.getAttribute("data-part") ?? null,
        inCard: el.closest('[data-part="device-card"]') !== null,
        device:
          el.closest("[data-device]")?.getAttribute("data-device") ?? null,
        input: el.tagName === "INPUT",
        ring:
          (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2) ||
          s.boxShadow !== "none",
      }
    })
  let roomName
  let first
  for (let i = 0; i < 60 && !first; i++) {
    await page.keyboard.press("Tab")
    const f = await focusInfo()
    if (f?.part === "plan-room-name" && !roomName) roomName = f
    if (f?.part === "device-marker") first = f
  }
  ctx.check(roomName !== undefined, "W2-9 Tab으로 방 이름에 닿지 않음")
  ctx.check(roomName.ring, "W2-9 방 이름 초점 고리 없음")
  ctx.check(first !== undefined, "W2-9 Tab으로 기기 표시에 닿지 않음")
  ctx.check(first.ring, `W2-9 기기 표시 초점 고리 없음 — ${first.device}`)
  await page.keyboard.press("Tab")
  const second = await focusInfo()
  ctx.check(
    second?.part === "device-marker" && second.device !== first.device,
    `W2-9 기기 사이 Tab — ${JSON.stringify(second)}`
  )
  // 냉난방까지 Tab(설정 온도를 보려면) — 방 C의 냉난방은 셋째 표시
  let hvacFocus
  for (let i = 0; i < 10 && !hvacFocus; i++) {
    const f = await focusInfo()
    if (f?.device?.endsWith("-hvac")) hvacFocus = f
    else await page.keyboard.press("Tab")
  }
  ctx.check(hvacFocus !== undefined, "W2-9 냉난방 표시에 Tab으로 닿지 않음")
  await page.keyboard.press("Enter")
  await page.waitForURL(new RegExp(`device=${hvacFocus.device}`))
  await page
    .locator(`[data-part="device-detail"][data-device="${hvacFocus.device}"]`)
    .waitFor()
  await ctx.waitFor(
    "W2-9 초점이 카드 안으로",
    async () => (await focusInfo())?.inCard === true
  )
  const reached = new Map()
  for (let i = 0; i < 40 && reached.size < 4; i++) {
    await page.keyboard.press("Tab")
    const f = await focusInfo()
    if (!f?.inCard) continue
    if (f.part === "power-switch") reached.set(f.part, f.ring)
    else if (f.input) reached.set("setpoint", f.ring)
    else if (f.fold === "history-fold") reached.set("history-fold", f.ring)
    else if (f.part === "card-close") reached.set("card-close", f.ring)
  }
  ctx.check(
    reached.size === 4,
    `W2-9 Tab으로 닿은 카드 안 ${[...reached.keys()].join(" · ")}/4`
  )
  for (const [k, ring] of reached) ctx.check(ring, `W2-9 ${k} 초점 고리 없음`)
  // 앞 단계의 포인터가 기기 표시 위에 남아 툴팁이 열려 있으면 Esc는 툴팁만 닫는다 — 치운 뒤(초점은 그대로 카드 안)
  await ctx.restPointer(page, "W2-9 Esc")
  await page.keyboard.press("Escape")
  await ctx.waitFor(
    "W2-9 Esc로 카드 닫힘",
    async () =>
      (await page.locator('[data-part="device-detail"]').count()) === 0
  )
  await ctx.waitFor("W2-9 Esc 뒤 초점이 그 기기 표시로", async () => {
    const f = await focusInfo()
    return f?.part === "device-marker" && f.device === hvacFocus.device
  })
  ctx.check(!/device=/.test(page.url()), "W2-37 Esc로 닫아도 주소에 device")

  // ── W2-29 빈 — 범위에 기기 없음 ──
  const empty = (await ctx.open()).page
  await ctx.signIn(empty, ctx.base, "operator")
  await empty.route("**/api/state", (route) =>
    ctx.rewriteJson(route, (s) => ({ ...s, devices: [] }))
  )
  await empty.goto(`${ctx.base}/control`)
  await empty.locator('[data-part="control-empty"]').waitFor()
  ctx.check(
    (await empty.locator('[data-part="control-empty"]').innerText()).includes(
      "제어할 수 있는 기기가 없습니다"
    ),
    "W2-29 빈 글"
  )
  await ctx.wide(ctx, empty, "W2-29 빈")

  // ── W2-38 넘침 — 긴 방 이름(카드 제목 · 표 · 360 시트) ──
  const long = (await ctx.open()).page
  await ctx.signIn(long, ctx.base, "admin")
  await long.route("**/api/state", (route) =>
    ctx.rewriteJson(route, (s) => ({
      ...s,
      rooms: s.rooms.map((r) =>
        r.id === "room-a" ? { ...r, name: LONG_ROOM } : r
      ),
    }))
  )
  await ctx.openControl(long, ctx.base, "room-a-light-1")
  ctx.check(
    (await long.locator('[data-part="device-card"]').innerText()).includes(
      `${LONG_ROOM} 조명 1`
    ),
    "W2-38 긴 기기 이름이 카드 제목에 없음"
  )
  await ctx.wide(ctx, long, "W2-38 긴 이름 카드")
  await ctx.closeCard(long)
  await viewTab(long, "표").click()
  await long.locator('[data-part="control-table"]').waitFor()
  await ctx.layout3(long, "W2-38 긴 이름 표")
  ctx.note(
    `W2-7 기기 60 · 방 ${plan.rooms.length} · W2-8 폭 셋 겹침 0 · 24px 이상 · W2-9 Tab ${[...reached.keys()].join(" · ")}`
  )
}
