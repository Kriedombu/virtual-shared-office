// 판정 표 11 KI-67 · KI-68 — 앱을 잇는 흐름(크롬)
// KI-67 web 문맥(일반 사용자)이 회의실 C를 예약 → 시계 건너뛰기로 시작을 지남 → 서버 자동화가 그 방 조명 · 냉난방을 켬(서버 기록 ·
//       web W-3 예약 상세 「자동으로 켰습니다」 — 서버 실행 기록이 있을 때만) → 그 방 K-2 · K-4가 「쓰는 중」(사람 2명 — 재실 보고로 체크인).
//       키오스크는 기기 상태를 보지 않음(D-014 — 「켜짐」 글 없음)
// KI-68 ① web에서 만든 예약이 K-2에 보임(주최 성만) ② admin 화면에서 코드를 내준 단말이 K-2를 띄움 · 목록 「등록됨」 · 활성 연결 1개(AD-44) · admin에서 폐기하면 K-1
//       ③ admin 「초기화」 → web · kiosk 모두 다시 맞춤 · 시드 예약으로 ④ K-3에서 만든 예약이 web 화면 W-3에 「현장 예약」
export const name = "KI-67 · KI-68 앱을 잇는 흐름"
export const only = "chromium"

const MIN = 60_000

export async function run(ctx) {
  await ctx.clearDailyReset(ctx.api, 30)
  await ctx.api.setPeople("room-c", 2)
  const web = (await ctx.open()).page
  await ctx.signIn(web, ctx.bases.web, "user")
  await ctx.openRooms(web, ctx.bases.web)
  const { code } = await ctx.issueTerminal(ctx, "room-c")
  const door = (await ctx.kioskOpen(ctx, "door")).page
  await ctx.registerCode(door, ctx.base, code)
  const floor = (await ctx.kioskOpen(ctx, "floor")).page
  await ctx.startTrial(floor, ctx.base, "floor")

  // ── KI-68 ① · KI-67 web 예약 ──
  const slot = ctx.nextSlot((await ctx.serverNow(ctx.api)) + 2 * MIN)
  const form = await ctx.bookForm(web, {
    room: "회의실 C",
    title: "자동 회의",
    startDate: ctx.seoulDay(slot),
    startTime: ctx.seoulHm(slot),
    endDate: ctx.seoulDay(slot + 30 * MIN),
    endTime: ctx.seoulHm(slot + 30 * MIN),
  })
  const made = web.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname === "/api/reservations"
  )
  await form.getByRole("button", { name: "예약", exact: true }).click()
  const res = await made
  ctx.check(res.status() === 201, `KI-67 web 예약 → ${res.status()}`)
  const id = (await res.json()).reservation.id
  const range = `${ctx.seoulHm(slot)}-${ctx.seoulHm(slot + 30 * MIN)}`
  await ctx.waitFor("KI-68 ① web 예약이 K-2 일정에", async () =>
    (await ctx.doorView(door)).schedule.some((s) => s.id === id)
  )
  const item = (await ctx.doorView(door)).schedule.find((s) => s.id === id)
  ctx.check(
    item.text.includes(range) && item.text.includes("자동 회의 · 김○○"),
    `KI-68 ① K-2에 주최 성만 — ${item.text}`
  )

  // ── KI-67 시작을 지남 → 자동화 → 쓰는 중 ──
  await ctx.shiftTo(ctx.api, slot + 1_000)
  const started = await ctx.waitRecords(ctx.api, id, 1)
  const rec = started.automation[0]
  ctx.check(
    rec.kind === "start" &&
      rec.commands.some((c) => c.deviceId === "room-c-light-1") &&
      rec.commands.some((c) => c.deviceId === "room-c-hvac"),
    `KI-67 서버 실행 기록 — ${JSON.stringify(rec)}`
  )
  await ctx.waitFor(
    "KI-67 조명 켜짐(서버)",
    async () =>
      (await ctx.deviceNow(ctx.api, "room-c-light-1")).state.values.power ===
      "on"
  )
  await ctx.waitFor(
    "KI-67 K-2 · K-4 사용 중",
    async () =>
      (await ctx.doorView(door)).band === "busy" &&
      (await ctx.floorView(floor)).rows.find((r) => r.room === "room-c")
        ?.band === "busy",
    { timeout: 20_000 }
  )
  ctx.check(
    !(await door.locator('[data-part="door"]').innerText()).includes("켜짐"),
    "KI-67 키오스크가 기기 상태(켜짐)를 보임 — D-014"
  )
  await ctx.showDayOf(web, ctx.bases.web, started)
  const detail = await ctx.dayItem(web, id, "room-c")
  ctx.check(
    detail?.lines.some((l) => l.text.includes("자동으로 켰습니다")),
    `KI-67 web W-3 실행 기록 — ${JSON.stringify(detail?.lines)}`
  )
  ctx.note(
    `KI-67 ${range} web 예약 → 시작 +1초 → 서버 기록 ${rec.commands.map((c) => c.deviceId).join(",")} → K-2 · K-4 사용 중`
  )

  // ── KI-68 ② admin 화면에서 코드 → K-2 · 등록됨 · 폐기 → K-1 ──
  const admin = (await ctx.open()).page
  await ctx.adminSignIn(admin, ctx.bases.admin, "admin", "/terminals")
  await admin.locator('[data-part="issue-open"]').click()
  const issue = admin.locator('[data-part="issue-dialog"]')
  await issue.waitFor()
  await issue.getByRole("textbox", { name: "단말 이름" }).fill("회의실 D 입구")
  await issue
    .getByRole("radio", { name: "회의실 D", exact: true })
    .locator("xpath=ancestor::label[1]")
    .click()
  const issued = admin.waitForResponse(
    (r) =>
      /\/api\/admin\/terminals$/.test(r.url()) &&
      r.request().method() === "POST"
  )
  await issue.getByRole("button", { name: "코드 만들기" }).click()
  const terminalId = (await (await issued).json()).terminal.terminalId
  const codeDialog = admin.locator('[data-part="code-dialog"]')
  await codeDialog.locator('[data-part="code"]').waitFor()
  const adminCode = (
    await codeDialog.locator('[data-part="code"]').innerText()
  ).trim()
  await codeDialog.getByRole("button", { name: "등록 코드 닫기" }).click()
  await codeDialog.waitFor({ state: "detached" })
  const dd = (await ctx.kioskOpen(ctx, "door")).page
  await ctx.registerCode(dd, ctx.base, adminCode)
  ctx.check(
    (await ctx.doorView(dd)).room === "회의실 D",
    "KI-68 ② admin이 내준 코드로 K-2(회의실 D)가 아님"
  )
  // 활성 연결은 키오스크 화면이 연 실제 연결(판정 표 10 AD-44 — admin 10은 등록 · 연결을 REST · 시험 쪽 mqtt.js로 대신해 화면 연결을 세지 못했다 · D-098)
  await ctx.waitFor(
    "KI-68 ② · AD-44 admin 목록 등록됨 · 활성 연결 1개",
    async () => {
      const row = (await ctx.adminRows(admin, "terminals-table")).find(
        (r) => r.id === terminalId
      )
      return (
        row?.cells?.["상태"] === "등록됨" && row.cells["활성 연결"] === "1개"
      )
    }
  )
  await ctx.goAdmin(admin, "/terminals", `?terminal=${terminalId}`)
  await admin.locator('[data-part="revoke-open"]').click()
  const revoke = admin.locator('[data-part="revoke-dialog"]')
  await revoke.waitFor()
  await revoke.getByRole("button", { name: "폐기하기" }).click()
  await revoke.waitFor({ state: "detached", timeout: 15_000 })
  const rejection = dd.locator('[data-part="start-rejection"]')
  await rejection.waitFor({ timeout: 20_000 })
  ctx.check(
    (await rejection.innerText()).includes("단말 등록이 없습니다"),
    `KI-68 ② admin 폐기 뒤 K-1 — ${await rejection.innerText()}`
  )

  // ── KI-68 ③ admin 「초기화」 → web · kiosk 다시 맞춤 · 시드 예약 ──
  const trialDoor = (await ctx.kioskOpen(ctx, "door")).page
  await ctx.startTrial(trialDoor, ctx.base, "door")
  await ctx.goAdmin(admin, "/status")
  await ctx.resetButton(admin).click()
  const resetDialog = admin.locator('[data-part="reset-dialog"]')
  await resetDialog.waitFor()
  await resetDialog.getByRole("button", { name: "초기화하기" }).click()
  await resetDialog.waitFor({ state: "detached", timeout: 15_000 })
  // 페이지가 낸 초기화 — 새 세대의 시드 영업 시작 규칙을 끈다(모듈 앞 리셋과 같은 처음 상태 · D-069)
  await ctx.api.openingRuleOff()
  await ctx.waitFor(
    "KI-68 ③ kiosk 두 화면 세대 바뀜 안내",
    async () =>
      (await trialDoor.locator('[data-part="generation-changed"]').count()) ===
        1 &&
      (await floor.locator('[data-part="generation-changed"]').count()) === 1,
    { timeout: 30_000 }
  )
  await ctx.waitKiosk(trialDoor, 30_000)
  await ctx.waitKiosk(floor, 30_000)
  const seedNow = (await ctx.doorView(trialDoor)).now
  ctx.check(
    seedNow.includes("입주 상담"),
    `KI-68 ③ 처음 상태로 뒤 K-2가 시드 예약이 아님 — ${seedNow}`
  )
  ctx.check(
    (await ctx.floorView(floor)).rows
      .find((r) => r.room === "room-b")
      ?.text.includes("입주 상담"),
    "KI-68 ③ 처음 상태로 뒤 K-4가 시드 예약이 아님"
  )
  const regRejection = door.locator('[data-part="start-rejection"]')
  await regRejection.waitFor({ timeout: 30_000 })
  ctx.check(
    (await regRejection.getAttribute("data-rejection")) === "notRegistered",
    "KI-68 ③ 처음 상태로 뒤 시드에 없는 단말이 K-1(등록 없음)이 아님"
  )
  await ctx.openRooms(web, ctx.bases.web)
  await ctx.waitFor(
    "KI-68 ③ web W-3 세대 바뀜 · 시드 예약",
    async () =>
      (await web.locator('[data-part="generation-changed"]').count()) > 0 ||
      (await web
        .locator('[data-part="rsv-bar"][data-id="rsv-seed-2"]')
        .count()) > 0,
    { timeout: 30_000 }
  )
  ctx.check(
    (await web.locator('[data-part="rsv-bar"][data-id="rsv-seed-2"]').count()) >
      0,
    "KI-68 ③ web W-3에 시드 예약(회의실 B 입주 상담)이 없음"
  )
  ctx.check(
    (await web.locator(`[data-part="rsv-bar"][data-id="${id}"]`).count()) === 0,
    "KI-68 ③ 처음 상태로 뒤에도 web W-3에 앞 세대 예약"
  )

  // ── KI-68 ④ K-3에서 만든 예약 → web W-3 「현장 예약」(회의실 D — 시드 예약 +240분) ──
  const { code: dCode } = await ctx.issueTerminal(ctx, "room-d")
  const p4 = (await ctx.kioskOpen(ctx, "door")).page
  await ctx.registerCode(p4, ctx.base, dCode)
  await p4
    .locator('[data-part="door-actions"] [data-part="book"][data-minutes="30"]')
    .click()
  const bd = ctx.kioskDialog(p4)
  await bd.waitFor()
  const kRes = p4.waitForResponse(
    (r) =>
      r.request().method() === "POST" &&
      new URL(r.url()).pathname === "/api/kiosk/reservations"
  )
  await bd.getByRole("button", { name: "예약", exact: true }).click()
  const kioskMade = (await (await kRes).json()).reservation
  await ctx.waitFor(
    "KI-68 ④ web W-3에 현장 예약 막대",
    async () =>
      (await web
        .locator(`[data-part="rsv-bar"][data-id="${kioskMade.id}"]`)
        .count()) > 0
  )
  const kd = await ctx.dayItem(web, kioskMade.id, "room-d")
  ctx.check(
    kd?.text.includes("현장 예약"),
    `KI-68 ④ web W-3 예약 상세에 현장 예약 — ${kd?.text}`
  )
  ctx.note(
    `KI-68 ② admin 코드 → 회의실 D K-2 · 폐기 → K-1 · ③ 처음 상태로 → 시드 · ④ 현장 예약 ${kioskMade.id}`
  )
}
