// 판정 표 11 KI-41 · KI-42 · KI-58(끊김 · 다시 맞추는 중) · KI-65(끊김 · 다시 맞추는 중) — 엔진 셋 +고정
// KI-41 MQTT를 끊음 → 「네트워크가 끊겼습니다. 다시 연결하는 중입니다(n초 뒤)」 · 다시 붙기 간격이 늘어남 · 값은 마지막 받은 그대로 + 마지막 수신 시각 ·
//       예약 단추 잠금(사람이 정할 것 7번) · 다시 붙으면 다시 맞춤(끊긴 동안 바뀐 값이 들어옴)
// KI-42 다시 붙은 뒤 /api/state를 붙잡아 둔 동안 「동기화하는 중입니다」 · 단추 잠금 · 반쯤 바뀐 모습 없음(붙잡은 동안 온 이벤트가 그려지지 않다가 풀면 한꺼번에)
// KI-58 대화상자를 연 채 끊김 · 다시 맞추는 중 → 보내기 자리에 「연결이 끊겨 예약할 수 없습니다」 · 눌러도 요청이 나가지 않음
// KI-65 층 입구 끊김 → 카드 값 멈춤 + 「네트워크가 끊겼습니다 · hh:mm 기준 현황입니다」 / 다시 맞추는 중 공통 줄
// 값이 멈췄는지는 고정 시간이 아니라 증인으로 본다 — 끊기지 않은 다른 화면(문 앞 ↔ 층 입구)이 새 값을 그린 뒤에도 끊긴 화면은 옛 값
// 끊김은 10초면 로컬로 넘어가므로 고정 크기 판정은 걸음마다 상태를 확인하고 끝났으면 다시 끊는다(fixedSize holds · enter)
export const name = "KI-41 · KI-42 · KI-58 · KI-65 끊김 · 다시 맞추는 중"

const secondsOf = (hms) => {
  const [h, m, s] = hms.split(":").map(Number)
  return h * 3600 + m * 60 + s
}

const occupancyText = (page, scope) =>
  page.evaluate(
    (s) =>
      (
        document.querySelector(`${s} [data-part="occupancy"]`)?.textContent ??
        ""
      )
        .replace(/\s+/g, " ")
        .trim(),
    scope
  )
const doorOcc = (page) => occupancyText(page, '[data-part="room-facts"]')
const floorOcc = (page, room) =>
  occupancyText(page, `[data-part="floor-room"][data-room="${room}"]`)

const text = (page, part) =>
  page.evaluate(
    (p) =>
      (document.querySelector(`[data-part="${p}"]`)?.textContent ?? "")
        .replace(/\s+/g, " ")
        .trim(),
    part
  )

export async function run(ctx) {
  const door = await ctx.kioskOpen(ctx, "door")
  const dsock = await ctx.kioskSocket(door.context)
  await ctx.startTrial(door.page, ctx.base, "door")
  const floor = await ctx.kioskOpen(ctx, "floor")
  const fsock = await ctx.kioskSocket(floor.context)
  await ctx.startTrial(floor.page, ctx.base, "floor")
  const page = door.page
  const room = ctx.TRIAL_ROOM.id

  const posts = []
  page.on("request", (r) => {
    if (r.method() === "POST" && new URL(r.url()).pathname.startsWith("/api/"))
      posts.push(new URL(r.url()).pathname)
  })

  // 처음 — 회의실 B 인원 0을 두 화면이 그림
  await ctx.api.setPeople(room, 0)
  await ctx.waitFor(
    "회의실 B 재실 없음(두 화면)",
    async () =>
      (await doorOcc(page)) === "재실 없음" &&
      (await floorOcc(floor.page, room)) === "재실 없음"
  )
  const live = await ctx.doorView(page)
  ctx.check(
    live.actions.length > 0 && live.actions.every((a) => !a.locked),
    `연결된 때 단추가 없거나 잠김 — ${JSON.stringify(live.actions)}`
  )
  ctx.check(live.lockReason === "", `연결된 때 잠금 까닭 — ${live.lockReason}`)

  // ── KI-58 대화상자를 연 채 끊김 ──
  await page.locator('[data-part="door-actions"] [data-part="extend"]').click()
  const dialog = ctx.kioskDialog(page)
  await dialog.waitFor()
  const t0 = Date.now()
  const cutDoor = async () => {
    dsock.blocked = true
    await dsock.cut()
    await ctx.waitFor(
      "문 앞 끊김",
      async () => (await ctx.kioskMode(page)) === "offline",
      { timeout: 5_000 }
    )
  }
  await cutDoor()
  await ctx.waitFor("KI-58 끊김 대화상자 잠금 글", async () =>
    (await dialog.innerText()).includes("연결이 끊겨 예약할 수 없습니다")
  )
  const p58 = posts.length
  await pressLocked(ctx, page, dialog, "KI-58 끊김")
  await ctx.waitFor("KI-58 누른 뒤에도 대화상자 그대로", async () =>
    (await dialog.innerText()).includes("연결이 끊겨 예약할 수 없습니다")
  )
  ctx.check(
    posts.length === p58,
    `KI-58 끊긴 동안 보냄 — ${posts.slice(p58).join(",")}`
  )
  await ctx.closeKioskDialog(page)
  await ctx.waitFor(
    "KI-58 대화상자 닫힘",
    async () => (await ctx.kioskDialog(page).count()) === 0
  )

  // ── KI-41 끊김 표시 · 다시 붙기 간격 · 값 멈춤 · 잠금 ──
  const connText = await text(page, "connection")
  ctx.check(
    connText.includes("네트워크가 끊겼습니다") &&
      /다시 연결하는 중입니다\(\d+초 뒤\)|지금 다시 연결합니다/.test(connText),
    `KI-41 끊김 글 — ${connText}`
  )
  // 마지막 수신 시각은 모드 표시 얼럿 설명 안(한 장에 넣으려고 — connection.ts)
  const lrMatch = /마지막 수신 (\d{2}:\d{2}:\d{2})/.exec(connText)
  const lr = lrMatch?.[0] ?? connText
  // 화면 시각은 서버 시계 기준(시험 시계를 옮긴 모듈도 있음) — 견줄 「지금」도 서버 시계에서. 자정을 넘으면 하루를 더함
  const nowHms = ctx.seoulClock(await ctx.serverNow(ctx.api)).hms
  const lag =
    lrMatch === null
      ? undefined
      : (secondsOf(nowHms) - secondsOf(lrMatch[1]) + 86_400) % 86_400
  ctx.check(
    lag !== undefined && lag <= 15,
    `KI-41 마지막 수신 시각(한국 시간 · 끊기기 직전) — ${lr} · 서버 지금 ${nowHms}`
  )
  const off = await ctx.doorView(page)
  ctx.check(
    off.actions.length > 0 && off.actions.every((a) => a.locked),
    `KI-41 끊긴 동안 단추가 잠기지 않음 — ${JSON.stringify(off.actions)}`
  )
  ctx.check(
    off.lockReason === "연결이 끊겨 예약할 수 없습니다",
    `KI-41 잠금 까닭 — ${off.lockReason}`
  )
  // 값 멈춤 — 층 입구(연결됨)가 새 인원을 그린 뒤에도 문 앞은 옛 값
  await ctx.api.setPeople(room, 2)
  await ctx.waitFor(
    "증인: 층 입구 회의실 B 재실 있음",
    async () => (await floorOcc(floor.page, room)) === "재실 있음"
  )
  ctx.check(
    (await doorOcc(page)) === "재실 없음",
    `KI-41 끊긴 동안 값이 바뀜 — ${await doorOcc(page)}`
  )
  // 다시 붙기 간격(1 · 2 · 4초 ±20% — 늘어남)
  await ctx.waitFor(
    "KI-41 다시 붙기 세 번",
    () => dsock.attemptAt.filter((t) => t > t0).length >= 3,
    { timeout: 9_000 }
  )
  const tries = dsock.attemptAt.filter((t) => t > t0)
  const gaps = tries.slice(1).map((t, i) => t - tries[i])
  ctx.check(
    gaps.length >= 2 && gaps[1] > gaps[0],
    `KI-41 다시 붙기 간격이 늘지 않음 — ${gaps.join(",")}ms`
  )
  await ctx.fixedSize(ctx, page, "KI-41 끊김", "door", {
    oneScreen: true,
    holds: async () => (await ctx.kioskMode(page)) === "offline",
    enter: async () => {
      dsock.blocked = false
      await ctx.waitKiosk(page, 45_000)
      await cutDoor()
    },
  })

  // ── 다시 붙으면 다시 맞춤 ──
  dsock.blocked = false
  await ctx.waitKiosk(page, 45_000)
  await ctx.waitFor(
    "KI-41 다시 붙은 뒤 끊긴 동안 바뀐 값",
    async () => (await doorOcc(page)) === "재실 있음"
  )
  const back = await ctx.doorView(page)
  ctx.check(
    back.actions.every((a) => !a.locked) && back.lockReason === "",
    `KI-41 다시 붙은 뒤에도 잠김 — ${JSON.stringify(back)}`
  )
  ctx.note(
    `KI-41 다시 붙기 간격 ${gaps.join(" · ")}ms · ${lr} · 시도 ${dsock.attempts}번`
  )

  // ── KI-42 · KI-58 다시 맞추는 중 ──
  await page.locator('[data-part="door-actions"] [data-part="extend"]').click()
  await dialog.waitFor()
  let hold
  const enterSync = async () => {
    hold = await ctx.holdRoute(page, "**/api/state")
    await dsock.cut()
    await ctx.waitFor(
      "문 앞 다시 맞추는 중",
      async () =>
        (await page.locator('[data-part="syncing"]').count()) === 1 &&
        (await ctx.kioskMode(page)) === "server",
      { timeout: 10_000 }
    )
  }
  await enterSync()
  ctx.check(
    (await text(page, "syncing")).includes("동기화하는 중입니다"),
    `KI-42 글 — ${await text(page, "syncing")}`
  )
  await ctx.waitFor("KI-58 다시 맞추는 중 대화상자 잠금 글", async () =>
    (await dialog.innerText()).includes("연결이 끊겨 예약할 수 없습니다")
  )
  const p42 = posts.length
  await pressLocked(ctx, page, dialog, "KI-58 다시 맞추는 중")
  await ctx.waitFor("KI-58 다시 맞추는 중 누른 뒤에도 대화상자", async () =>
    (await dialog.innerText()).includes("연결이 끊겨 예약할 수 없습니다")
  )
  ctx.check(
    posts.length === p42,
    `KI-58 다시 맞추는 중 보냄 — ${posts.slice(p42).join(",")}`
  )
  await ctx.closeKioskDialog(page)
  await ctx.waitFor(
    "KI-42 대화상자 닫힘",
    async () => (await ctx.kioskDialog(page).count()) === 0
  )
  const sync = await ctx.doorView(page)
  ctx.check(
    sync.actions.every((a) => a.locked) &&
      sync.lockReason === "동기화하는 중이라 예약할 수 없습니다",
    `KI-42 단추 잠금 — ${JSON.stringify({ a: sync.actions, r: sync.lockReason })}`
  )
  // 반쯤 바뀐 모습 없음 — 붙잡은 동안 바뀐 인원은 층 입구(증인)에 그려져도 문 앞에는 그려지지 않음
  await ctx.api.setPeople(room, 0)
  await ctx.waitFor(
    "증인: 층 입구 회의실 B 재실 없음",
    async () => (await floorOcc(floor.page, room)) === "재실 없음"
  )
  ctx.check(
    (await doorOcc(page)) === "재실 있음",
    `KI-42 맞추는 동안 값이 바뀜(반쯤 바뀐 모습) — ${await doorOcc(page)}`
  )
  await ctx.fixedSize(ctx, page, "KI-42 다시 맞추는 중", "door", {
    oneScreen: true,
    holds: async () =>
      (await page.locator('[data-part="syncing"]').count()) === 1,
    enter: async () => {
      await hold.release()
      await ctx.waitKiosk(page, 45_000)
      await enterSync()
    },
  })
  await hold.release()
  await ctx.waitKiosk(page, 45_000)
  await ctx.waitFor(
    "KI-42 풀면 한꺼번에 새 값",
    async () => (await doorOcc(page)) === "재실 없음"
  )

  // ── KI-65 층 입구 끊김 ──
  const fpage = floor.page
  const cutFloor = async () => {
    fsock.blocked = true
    await fsock.cut()
    await ctx.waitFor(
      "층 입구 끊김",
      async () => (await ctx.kioskMode(fpage)) === "offline",
      { timeout: 5_000 }
    )
  }
  await cutFloor()
  const asOf = await text(fpage, "floor-as-of")
  const hmNow = ctx.seoulClock(await ctx.serverNow(ctx.api)).hm
  // Alert 아이콘 글(「주의」)이 앞에 붙는다 — 글 꼴은 끝까지 견줌
  const asOfHm = /네트워크가 끊겼습니다 · (\d{2}:\d{2}) 기준 현황입니다$/.exec(
    asOf
  )?.[1]
  ctx.check(
    asOfHm !== undefined &&
      Math.min(
        (secondsOf(`${hmNow}:00`) - secondsOf(`${asOfHm}:00`) + 86_400) %
          86_400,
        (secondsOf(`${asOfHm}:00`) - secondsOf(`${hmNow}:00`) + 86_400) % 86_400
      ) <= 60,
    `KI-65 끊김 글(한국 시간 hh:mm) — ${asOf} · 서버 지금 ${hmNow}`
  )
  await ctx.api.setPeople(room, 2)
  await ctx.waitFor(
    "증인: 문 앞 회의실 B 재실 있음",
    async () => (await doorOcc(page)) === "재실 있음"
  )
  ctx.check(
    (await floorOcc(fpage, room)) === "재실 없음",
    `KI-65 끊긴 동안 카드 값이 바뀜 — ${await floorOcc(fpage, room)}`
  )
  await ctx.fixedSize(ctx, fpage, "KI-65 끊김", "floor", {
    oneScreen: true,
    holds: async () => (await ctx.kioskMode(fpage)) === "offline",
    enter: async () => {
      fsock.blocked = false
      await ctx.waitKiosk(fpage, 45_000)
      await cutFloor()
    },
  })
  fsock.blocked = false
  await ctx.waitKiosk(fpage, 45_000)
  await ctx.waitFor(
    "KI-65 다시 붙은 뒤 새 값",
    async () => (await floorOcc(fpage, room)) === "재실 있음"
  )

  // ── KI-65 층 입구 다시 맞추는 중 ──
  let fhold
  const enterFloorSync = async () => {
    fhold = await ctx.holdRoute(fpage, "**/api/state")
    await fsock.cut()
    await ctx.waitFor(
      "층 입구 다시 맞추는 중",
      async () =>
        (await fpage.locator('[data-part="syncing"]').count()) === 1 &&
        (await ctx.kioskMode(fpage)) === "server",
      { timeout: 10_000 }
    )
  }
  await enterFloorSync()
  ctx.check(
    (await text(fpage, "syncing")).includes("동기화하는 중입니다"),
    `KI-65 다시 맞추는 중 공통 줄 — ${await text(fpage, "syncing")}`
  )
  await ctx.fixedSize(ctx, fpage, "KI-65 다시 맞추는 중", "floor", {
    oneScreen: true,
    holds: async () =>
      (await fpage.locator('[data-part="syncing"]').count()) === 1,
    enter: async () => {
      await fhold.release()
      await ctx.waitKiosk(fpage, 45_000)
      await enterFloorSync()
    },
  })
  await fhold.release()
  await ctx.waitKiosk(fpage, 45_000)
  ctx.note(`KI-65 ${asOf}`)
}

/** 잠근 저장 단추 — 흐린 채 초점을 받고 까닭과 함께 읽힘 · Enter를 눌러도 보내지 않음(FormDialog isSubmitDisabled · disabledReason — 장부 K-13)
 *  aria-disabled 단추는 Playwright가 누를 수 없는 것으로 보아 click이 기다리기만 한다 — 초점 + Enter로 사람이 누르는 길을 탄다 */
async function pressLocked(ctx, page, dialog, where) {
  const submit = dialog.locator('[data-slot="form-submit"]')
  const k = await dialog.evaluate((el) => {
    const b = el.querySelector('[data-slot="form-submit"]')
    const r = el.querySelector('[data-slot="form-submit-reason"]')
    return {
      // 보이는 글(처리 중 글은 너비를 잡으려고 숨겨 둔 채 들어 있다)
      label: b?.innerText?.trim(),
      locked: b?.getAttribute("aria-disabled") === "true",
      reason: r?.textContent?.trim(),
      described: (b?.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .includes(r?.id ?? "-"),
    }
  })
  ctx.check(
    k.label === "30분 연장" &&
      k.locked &&
      k.reason === "연결이 끊겨 예약할 수 없습니다" &&
      k.described,
    `${where} 저장 단추 잠금 · 까닭 — ${JSON.stringify(k)}`
  )
  await submit.focus()
  await page.keyboard.press("Enter")
}
