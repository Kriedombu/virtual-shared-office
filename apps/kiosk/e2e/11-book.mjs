// 판정 표 11 KI-48 · KI-49(화면) · KI-50 · KI-60 · KI-45(성공 글) — 즉시 예약(엔진 셋 +고정)
// KI-60 7 Esc로 닫힘 · 초점이 대화상자 안에 갇힘(Tab을 거듭해도 밖으로 나가지 않음) · 닫으면 연 단추로 초점이 돌아옴 / 5 한글 제목 / 12 확대 200%(fixedSize)
// KI-48 FormDialog · 제목 아래 설명 한 줄(D3) · 길이 둘에 끝 시각 「30분 · hh:mm-hh:mm」 · 제목 기본 「현장 예약」(40자에서 자름) → 201 · 닫힘 · K-2 반영 ·
//       web 화면 W-3이 읽는 예약 목록에 주최 「현장 예약」(W3-10 — 화면 확인은 KI-68 ④)
// KI-49 화면에는 30 · 60 말고 길이가 없음(고르기 둘뿐 — REST 45분 400은 05-scope)
// KI-45 성공 — 「쓰는 중」 · 「제목 · hh:mm-hh:mm · 현장 예약」 · 결과 글 「hh:mm-hh:mm 예약했습니다」 + 자동화는 서버가 깨어 있을 때만
// KI-50 다음 예약이 30-60분 사이면 60분을 꺼 두고 까닭 글 · 30분 안이면 「다음 예약이 hh:mm에 시작해 지금 예약할 수 없습니다」 · 꺼 둔 칸을 REST로 보내면 409 CONFLICT
export const name = "KI-48 · KI-50 · KI-60 즉시 예약 · 겹침 · 대화상자 점검"

const MIN = 60_000
const LONG_TITLE = "가나다라마바사아자차카타파하".repeat(4) // 56자 — 40자에서 잘림

const inDialog = (page) =>
  page.evaluate(
    () =>
      document.activeElement?.closest(
        '[role="dialog"], [role="alertdialog"]'
      ) !== null
  )

const minutesOf = (hm) => {
  const [h, m] = hm.split(":").map(Number)
  return h * 60 + m
}
const spanOk = (from, to, minutes) =>
  (minutesOf(to) - minutesOf(from) + 24 * 60) % (24 * 60) === minutes

export async function run(ctx) {
  const user = await ctx.tokenOf(ctx.api, "user")
  const { code } = await ctx.issueTerminal(ctx, "room-c")
  const { page } = await ctx.kioskOpen(ctx, "door")
  await ctx.registerCode(page, ctx.base, code)
  const v0 = await ctx.doorView(page)
  ctx.check(
    v0.band === "free" &&
      v0.actions.map((a) => a.part).join(",") === "book,book",
    `KI-48 빈 회의실 C 단추 — ${JSON.stringify(v0)}`
  )
  const b30 = page.locator(
    '[data-part="door-actions"] [data-part="book"][data-minutes="30"]'
  )
  const dialog = ctx.kioskDialog(page)

  // ── KI-60 초점 가둠 · Esc · 초점 돌아옴 ──
  await b30.click()
  await dialog.waitFor()
  await ctx.waitFor("KI-60 열면 초점이 대화상자 안", () => inDialog(page))
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab")
    ctx.check(await inDialog(page), `KI-60 Tab ${i + 1}번에 초점이 대화상자 밖`)
  }
  await page.keyboard.press("Escape")
  await ctx.waitFor(
    "KI-60 Esc로 닫힘",
    async () => (await ctx.kioskDialog(page).count()) === 0
  )
  await ctx.waitFor("KI-60 초점이 연 단추로 돌아옴", () =>
    page.evaluate(
      () =>
        document.activeElement?.getAttribute("data-part") === "book" &&
        document.activeElement?.getAttribute("data-minutes") === "30"
    )
  )

  // ── KI-48 대화상자 ──
  await b30.click()
  await dialog.waitFor()
  // 설명은 FormDialog description(제목 아래 · 대화상자 설명으로 읽힘 — 장부 K-13) · ×는 「{제목} 닫기」 · 바닥은 「취소」 하나(K-18)
  const k48 = await dialog.evaluate((el) => {
    const d = el.querySelector('[data-slot="dialog-description"]')
    const owner = el.closest("[aria-describedby]") ?? el
    return {
      desc: d?.textContent?.trim(),
      described: (owner.getAttribute("aria-describedby") ?? "")
        .split(" ")
        .includes(d?.id ?? "-"),
      buttons: [...el.querySelectorAll("button")]
        .map((b) => b.getAttribute("aria-label") ?? b.textContent?.trim())
        .filter((n) => n === "취소" || n?.endsWith("닫기")),
    }
  })
  ctx.check(
    k48.desc === "이 회의실을 지금부터 바로 씁니다. 길이와 제목을 고릅니다" &&
      k48.described,
    `KI-48 설명 한 줄 · 대화상자 설명 — ${JSON.stringify(k48)}`
  )
  ctx.check(
    k48.buttons.join(" · ") === "지금 예약 닫기 · 취소",
    `KI-48 닫는 단추 이름(× 「지금 예약 닫기」 · 바닥 「취소」) — ${k48.buttons.join(" · ")}`
  )
  const radios = dialog.getByRole("radio")
  ctx.check(
    (await radios.count()) === 2,
    `KI-49 길이 고르기가 둘이 아님 — ${await radios.count()}`
  )
  const lengths = await dialog.locator('[data-part="book-length"]').innerText()
  const l30 = /30분 · (\d{2}:\d{2})-(\d{2}:\d{2})/.exec(lengths)
  const l60 = /60분 · (\d{2}:\d{2})-(\d{2}:\d{2})/.exec(lengths)
  ctx.check(
    l30 !== null &&
      l60 !== null &&
      spanOk(l30[1], l30[2], 30) &&
      spanOk(l60[1], l60[2], 60) &&
      l30[1] === l60[1],
    `KI-48 길이 둘에 끝 시각 — ${lengths}`
  )
  ctx.check(
    await dialog.getByRole("radio", { name: /^30분/ }).isChecked(),
    "KI-48 누른 길이(30분)가 골라져 있지 않음"
  )
  const title = dialog.getByRole("textbox", { name: "예약 제목" })
  ctx.check(
    (await title.inputValue()) === "현장 예약",
    `KI-48 제목 기본 — ${await title.inputValue()}`
  )
  await ctx.fixedSize(ctx, page, "KI-48 즉시 예약 대화상자", "door", {
    oneScreen: true,
  })
  // KI-60 5 한글 제목 · 40자에서 자름
  await title.fill(LONG_TITLE)
  const typed = await title.inputValue()
  ctx.check(
    typed === LONG_TITLE.slice(0, 40),
    `KI-48 제목이 40자에서 잘리지 않음 — ${typed.length}자`
  )
  const created = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname === "/api/kiosk/reservations"
  )
  await dialog.getByRole("button", { name: "예약", exact: true }).click()
  const res = await created
  ctx.check(res.status() === 201, `KI-48 즉시 예약 → ${res.status()}`)
  const made = (await res.json()).reservation
  await ctx.waitFor(
    "KI-48 대화상자 닫힘",
    async () => (await ctx.kioskDialog(page).count()) === 0
  )
  const range = `${ctx.seoulHm(Date.parse(made.startAt))}-${ctx.seoulHm(Date.parse(made.endAt))}`
  await ctx.waitFor(
    "KI-45 K-2 사용 중 · 현장 예약",
    async () => (await ctx.doorView(page)).band === "busy"
  )
  const after = await ctx.doorView(page)
  ctx.check(
    after.bandText === "사용 중" &&
      after.now.includes(`${typed} · ${range} · 현장 예약`),
    `KI-45 K-2 반영 — ${JSON.stringify({ band: after.bandText, now: after.now })}`
  )
  const result = await page
    .locator('[data-part="result"]')
    .evaluate((e) => e.textContent.replace(/\s+/g, " ").trim())
  ctx.check(
    result.includes(`${range} 예약했습니다`) &&
      result.includes("자동 켜기와 끄기는 서버가 깨어 있을 때만 돕니다"),
    `KI-45 성공 글 — ${result}`
  )
  await ctx.fixedSize(ctx, page, "KI-48 예약 뒤 K-2", "door", {
    oneScreen: true,
  })
  const listed = (await ctx.api.reservations(user)).reservations.find(
    (r) => r.id === made.id
  )
  ctx.check(
    listed?.organizer?.name === "현장 예약" &&
      listed.title === LONG_TITLE.slice(0, 40) &&
      Date.parse(listed.endAt) - Date.parse(listed.startAt) === 30 * MIN,
    `KI-48 웹 사용자가 보는 예약 — ${JSON.stringify(listed)}`
  )
  ctx.note(`KI-48 ${range} · 웹 사용자 목록 주최 ${listed?.organizer?.name}`)

  // ── KI-50 다음 예약과 겹침 — 회의실 D(시드 예약 +240분) ──
  const d = await ctx.issueTerminal(ctx, "room-d")
  const dRest = await ctx.issueTerminal(ctx, "room-d", { name: "E2E REST" })
  const dToken = (await ctx.terminalSession(ctx, dRest.code)).token
  const p2 = (await ctx.kioskOpen(ctx, "door")).page
  await ctx.registerCode(p2, ctx.base, d.code)
  const now = await ctx.serverNow(ctx.api)
  const s = ctx.nextSlot(now + 30 * MIN + 1_000)
  await ctx.api.reserve(user, {
    roomId: "room-d",
    title: "곧 회의",
    startAt: ctx.seoulIso(s),
    endAt: ctx.seoulIso(s + 15 * MIN),
  })
  await ctx.waitFor("KI-50 다음 예약이 들어옴", async () =>
    (await ctx.doorView(p2)).now.includes(`${ctx.seoulHm(s)}까지 비어 있음`)
  )
  const d2 = ctx.kioskDialog(p2)
  await p2
    .locator('[data-part="door-actions"] [data-part="book"][data-minutes="30"]')
    .click()
  await d2.waitFor()
  ctx.check(
    !(await d2.getByRole("radio", { name: /^30분/ }).isDisabled()) &&
      (await d2.getByRole("radio", { name: /^60분/ }).isDisabled()),
    "KI-50 다음 예약이 30-60분 사이인데 60분이 꺼지지 않음(또는 30분이 꺼짐)"
  )
  const why = await d2.locator('[data-part="book-length"]').innerText()
  ctx.check(
    why.includes(`${ctx.seoulHm(s)}에 다음 예약이 있어 고를 수 없습니다`),
    `KI-50 꺼 둔 칸의 까닭 — ${why}`
  )
  await ctx.fixedSize(ctx, p2, "KI-50 60분 꺼 둠", "door", { oneScreen: true })
  await ctx.closeKioskDialog(p2)
  const r60 = await ctx.kioskCall(ctx, "POST", "/kiosk/reservations", {
    token: dToken,
    body: { minutes: 60 },
  })
  ctx.check(
    r60.status === 409 && r60.body?.code === "CONFLICT",
    `KI-50 꺼 둔 60분을 REST로 → ${r60.status} ${r60.body?.code}`
  )

  // 다음 예약이 30분 안 → 빈 상태
  const s0 = ctx.nextSlot(now + 1_000)
  await ctx.api.reserve(user, {
    roomId: "room-d",
    title: "바로 회의",
    startAt: ctx.seoulIso(s0),
    endAt: ctx.seoulIso(Math.min(s0 + 15 * MIN, s)),
  })
  await ctx.waitFor("KI-50 30분 안 다음 예약이 들어옴", async () =>
    (await ctx.doorView(p2)).now.includes(`${ctx.seoulHm(s0)}까지 비어 있음`)
  )
  await p2
    .locator('[data-part="door-actions"] [data-part="book"][data-minutes="30"]')
    .click()
  await d2.waitFor()
  const empty = await d2.evaluate((e) => e.textContent.replace(/\s+/g, " "))
  ctx.check(
    empty.includes(
      `다음 예약이 ${ctx.seoulHm(s0)}에 시작해 지금 예약할 수 없습니다`
    ) && (await d2.getByRole("radio").count()) === 0,
    `KI-50 빈 상태 — ${empty}`
  )
  // 빈 상태는 보내기 잠금 — 까닭이 저장 단추 아래 · 단추는 흐린 채(장부 K-13)
  const k50 = await d2.evaluate((el) => ({
    locked:
      el
        .querySelector('[data-slot="form-submit"]')
        ?.getAttribute("aria-disabled") === "true",
    reason: el
      .querySelector('[data-slot="form-submit-reason"]')
      ?.textContent?.trim(),
  }))
  ctx.check(
    k50.locked &&
      k50.reason ===
        `다음 예약이 ${ctx.seoulHm(s0)}에 시작해 지금 예약할 수 없습니다`,
    `KI-50 빈 상태 보내기 잠금 · 까닭 — ${JSON.stringify(k50)}`
  )
  await ctx.fixedSize(ctx, p2, "KI-50 빈 상태", "door", { oneScreen: true })
  await ctx.closeKioskDialog(p2)
  const r30 = await ctx.kioskCall(ctx, "POST", "/kiosk/reservations", {
    token: dToken,
    body: { minutes: 30 },
  })
  ctx.check(
    r30.status === 409 && r30.body?.code === "CONFLICT",
    `KI-50 빈 상태에서 REST 30분 → ${r30.status} ${r30.body?.code}`
  )
  ctx.note(
    `KI-50 다음 예약 ${ctx.seoulHm(s)}(60분 꺼 둠 · REST ${r60.status}) · ${ctx.seoulHm(s0)}(빈 상태 · REST ${r30.status})`
  )
}
