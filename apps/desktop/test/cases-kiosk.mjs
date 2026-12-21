// 사례 — 키오스크 흐름이 Electron 창에서(판정 표 12 DT-4a · DT-4b · DT-27). 층 a(개발) · b(묶음)가 함께 쓴다
// 순서 11 표의 KI 줄 가운데 DT-4가 짚은 일곱(KI-10 · KI-28 · KI-48 · KI-51 · KI-56 · KI-14 · KI-46)의 주 흐름을 Electron 창에서 돈다.
// 줄마다의 갈래 전부(엔진 셋 · 고정 크기 200% · axe)는 kiosk 화면 흐름 E2E(`pnpm check:flow:kiosk:<엔진>`)가 맡는다 — 검증 기록 §DT-4a
import { check, waitFor } from "../../../scripts/lib/flow-helpers.mjs"
import * as k from "../../../scripts/lib/flow-kiosk.mjs"
import { tag } from "./harness.mjs"

const DOOR = k.KIOSK_SIZE.door
const FLOOR = k.KIOSK_SIZE.floor

/** 가로 넘침(문서 너비 > 창 너비) */
const overflowX = (page) =>
  page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth
  )

const inDialog = (page) =>
  page.evaluate(
    () =>
      document.activeElement?.closest(
        '[role="dialog"], [role="alertdialog"]'
      ) !== null
  )

/** 지금 초점의 이름(꼴 · 이름 · data-part) */
const focusName = (page) =>
  page.evaluate(() => {
    const e = document.activeElement
    return `${e?.tagName}:${e?.getAttribute("aria-label") ?? e?.textContent?.trim().slice(0, 20)}:${e?.getAttribute("data-part") ?? ""}:${e?.getAttribute("value") ?? ""}`
  })

/**
 * 키 하나를 Electron 입력 길로 — 누름 · 뗌(메인의 before-input-event를 거침)
 * @param {{ app: import("playwright").ElectronApplication }} a
 * @param {string} keyCode
 * @param {string[]} [modifiers]
 */
async function key(a, keyCode, modifiers = []) {
  await a.app.evaluate(
    ({ BrowserWindow }, { keyCode, modifiers }) => {
      const c = BrowserWindow.getAllWindows()[0].webContents
      c.sendInputEvent({ type: "keyDown", keyCode, modifiers })
      c.sendInputEvent({ type: "keyUp", keyCode, modifiers })
    },
    { keyCode, modifiers }
  )
}

/** Tab 한 번 — 입력은 렌더러에 비동기로 닿으므로 초점이 옮겨질 때까지 기다린 뒤 대화상자 안인지 본다 */
async function tabInDialog(a, label, modifiers = []) {
  const before = await focusName(a.page)
  await key(a, "Tab", modifiers)
  await waitFor(
    `${label} 초점이 옮겨짐`,
    async () => (await focusName(a.page)) !== before,
    { timeout: 3_000 }
  )
  check(await inDialog(a.page), `${label}에 초점이 대화상자 밖`)
  return focusName(a.page)
}

/** K-2 단추 → 대화상자 → 단추 → 응답(상태 코드) · 닫힘 */
async function act(page, part, button, match) {
  await page.locator(`[data-part="door-actions"] ${part}`).first().click()
  const dialog = k.kioskDialog(page)
  await dialog.waitFor()
  const res = page.waitForResponse(
    (r) => r.request().method() === "POST" && match(new URL(r.url()).pathname)
  )
  await dialog.getByRole("button", { name: button, exact: true }).click()
  const r = await res
  await waitFor(
    "대화상자 닫힘",
    async () => (await k.kioskDialog(page).count()) === 0
  )
  return r
}

/** @param {"a" | "b"} L @param {(n: number) => string} [T] */
export const kioskCases = (L, T = tag(L)) => [
  {
    id: `${T(4)} 문 앞 · DT-27`,
    name: "1280×800 — KI-28 체험 · KI-10 등록 · K-3 Esc · 초점 가둠 · KI-48 예약 · KI-51 연장 · KI-56 취소 · KI-14 폐기",
    async run(ctx) {
      const a = await ctx.launch()
      const { page } = a
      await page.setViewportSize(DOOR)

      // K-1 안내 — Electron 안에서는 탭 안내(「탭을 닫으면 …」)가 사실이 아니라 보안 저장소 안내를 보인다(DT-30a)
      await page.goto(`${ctx.kioskUrl}/`)
      const notesBox = page.locator('[data-part="start-notes"]')
      await notesBox.waitFor()
      const notes = await notesBox.innerText()
      check(
        notes.includes("기기 보안 영역에 등록 정보를 저장합니다") &&
          !notes.includes("탭을 닫으면"),
        `${T(30)} K-1 안내 — ${notes}`
      )

      // KI-28 체험 단말(문 앞) → K-2 회의실 B · 성공 + 경고 글
      await k.startTrial(page, ctx.kioskUrl, "door")
      const started = await page
        .locator('[data-part="trial-started"]')
        .innerText()
      check(
        started.includes(
          `체험 단말로 시작했습니다. ${k.TRIAL_ROOM.name}만 예약할 수 있습니다`
        ) && (await k.doorView(page)).room === k.TRIAL_ROOM.name,
        `KI-28 K-2 — ${started}`
      )

      // KI-10 등록 코드 → K-2 회의실 C(빈 방 · 단추 30 · 60)
      const { terminal, code } = await k.issueTerminal(ctx.flow, "room-c", {
        name: "DT-4 단말",
      })
      await k.registerCode(page, ctx.kioskUrl, code)
      const v0 = await k.doorView(page)
      check(
        v0.room === "회의실 C" &&
          v0.band === "free" &&
          v0.actions.map((b) => b.part).join(",") === "book,book",
        `KI-10 등록 뒤 K-2 — ${JSON.stringify({ room: v0.room, band: v0.band, actions: v0.actions })}`
      )
      check(
        (await overflowX(page)) <= 0,
        `${T(4)} K-2 가로 넘침 ${await overflowX(page)}px`
      )

      // DT-27(KI-60 점검 7) — 키보드 막기가 있어도 K-3 초점 가둠 · Esc · 초점 돌아옴
      const b30 = page.locator(
        '[data-part="door-actions"] [data-part="book"][data-minutes="30"]'
      )
      await b30.click()
      await k.kioskDialog(page).waitFor()
      await waitFor("DT-27 열면 초점이 대화상자 안", () => inDialog(page))
      // 키는 Electron의 입력 길(webContents.sendInputEvent — before-input-event를 거침)로 보낸다.
      // Playwright keyboard(CDP Input.dispatchKeyEvent)는 before-input-event를 거치지 않아 메인의 키 막기를 시험하지 못한다(위반 주입으로 잼)
      const visited = new Set()
      for (let i = 0; i < 12; i++)
        visited.add(await tabInDialog(a, `DT-27 Tab ${i + 1}번`))
      for (let i = 0; i < 3; i++)
        visited.add(
          await tabInDialog(a, `DT-27 Shift+Tab ${i + 1}번`, ["shift"])
        )
      check(
        visited.size >= 3,
        `DT-27 Tab이 돈 초점 자리가 셋보다 적음 — ${[...visited].join(" · ")}`
      )
      await key(a, "Escape")
      await waitFor(
        "DT-27 Esc로 닫힘",
        async () => (await k.kioskDialog(page).count()) === 0
      )
      await waitFor("DT-27 초점이 연 단추로 돌아옴", () =>
        page.evaluate(
          () =>
            document.activeElement?.getAttribute("data-part") === "book" &&
            document.activeElement?.getAttribute("data-minutes") === "30"
        )
      )
      check(
        a.count("blocked-close") === 0 && (await a.info()).count === 1,
        "DT-27 Esc가 창 닫기로 감"
      )

      // KI-48 즉시 예약 30분 → 201 · 쓰는 중
      const booked = await act(
        page,
        '[data-part="book"][data-minutes="30"]',
        "예약",
        (p) => p === "/api/kiosk/reservations"
      )
      check(booked.status() === 201, `KI-48 즉시 예약 → ${booked.status()}`)
      await waitFor(
        "KI-48 K-2 사용 중",
        async () => (await k.doorView(page)).band === "busy"
      )

      // KI-51 연장 30분 → 200
      const ext = await act(page, '[data-part="extend"]', "30분 연장", (p) =>
        /\/api\/reservations\/[\w-]+\/extend$/.test(p)
      )
      check(ext.status() === 200, `KI-51 연장 → ${ext.status()}`)

      // KI-56 이 키오스크가 만든 예약 취소 → 200 · 빈 방
      const can = await act(page, '[data-part="cancel"]', "예약 취소", (p) =>
        p.endsWith("/cancel")
      )
      check(can.status() === 200, `KI-56 취소 → ${can.status()}`)
      await waitFor(
        "KI-56 K-2 빈 방",
        async () => (await k.doorView(page)).band === "free"
      )

      // KI-14 폐기 → K-1 폐기 글
      await k.revokeTerminal(ctx.flow, terminal.terminalId)
      await waitFor("KI-14 K-1 폐기 글", async () =>
        (
          await page.evaluate(() =>
            document.body.innerText.replace(/\s+/g, " ")
          )
        ).includes("이 단말의 등록이 폐기되었습니다")
      )
      check(
        (await overflowX(page)) <= 0,
        `${T(4)} K-1 가로 넘침 ${await overflowX(page)}px`
      )
      check(
        a.errors.length === 0,
        `${T(4)} 콘솔 · 페이지 오류 ${a.errors.join(" · ")}`
      )
      ctx.note(
        `${T(4)} 1280×800 KI-28 · KI-10 · KI-48 ${booked.status()} · KI-51 ${ext.status()} · KI-56 ${can.status()} · KI-14 K-1 · DT-27 Tab 12 · Shift+Tab 3 · Esc · 초점 돌아옴`
      )
      await a.close()
    },
  },
  {
    id: `${T(4)} 60초`,
    name: "1280×800 — KI-46 60초 손대지 않으면 처음 화면 · 입력 지움",
    async run(ctx) {
      const a = await ctx.launch()
      const { page } = a
      await page.setViewportSize(DOOR)
      await page.clock.install()
      await page.reload()
      const { code } = await k.issueTerminal(ctx.flow, "room-c", {
        name: "DT-4 단말",
      })
      await k.registerCode(page, ctx.kioskUrl, code)
      await page
        .locator(
          '[data-part="door-actions"] [data-part="book"][data-minutes="30"]'
        )
        .click()
      const dialog = k.kioskDialog(page)
      await dialog.waitFor()
      const title = dialog.getByRole("textbox", { name: "예약 제목" })
      await title.fill("")
      await title.focus()
      await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1_000)
      await page.keyboard.type("입력 중인 제목")
      await page.clock.runFor(59_000)
      check(
        (await k.kioskDialog(page).count()) === 1 &&
          (await title.inputValue()) === "입력 중인 제목",
        "KI-46 59초에 닫히거나 입력이 지워짐"
      )
      await page.clock.runFor(1_000)
      await waitFor(
        "KI-46 60초에 대화상자 닫힘",
        async () => (await k.kioskDialog(page).count()) === 0
      )
      await page.clock.resume()
      await page
        .locator(
          '[data-part="door-actions"] [data-part="book"][data-minutes="30"]'
        )
        .click()
      await dialog.waitFor()
      const again = await dialog
        .getByRole("textbox", { name: "예약 제목" })
        .inputValue()
      check(again === "현장 예약", `KI-46 다시 열었는데 입력이 남음 — ${again}`)
      ctx.note(
        `${T(4)} KI-46 59초 그대로 · 60초 닫힘 · 다시 열면 입력 지움(page.clock)`
      )
      await a.close()
    },
  },
  {
    id: `${T(4)} 층 입구`,
    name: "1920×1080 — 체험 단말(층 입구) → K-4 방 목록 · 가로 넘침 0",
    async run(ctx) {
      const a = await ctx.launch()
      const { page } = a
      await page.setViewportSize(FLOOR)
      await k.startTrial(page, ctx.kioskUrl, "floor")
      const fv = await k.floorView(page)
      check(
        fv.rows.length > 0,
        `${T(4)} K-4 방 목록 ${JSON.stringify(fv.rows)}`
      )
      const vp = await page.evaluate(() => [innerWidth, innerHeight])
      check(
        vp[0] === FLOOR.width && vp[1] === FLOOR.height,
        `${T(4)} 창 크기 ${vp.join("×")}`
      )
      check(
        (await overflowX(page)) <= 0,
        `${T(4)} K-4 가로 넘침 ${await overflowX(page)}px`
      )
      check(
        a.errors.length === 0,
        `${T(4)} 콘솔 · 페이지 오류 ${a.errors.join(" · ")}`
      )
      ctx.note(`${T(4)} 1920×1080 K-4 방 ${fv.rows.length}줄 · 가로 넘침 0`)
      await a.close()
    },
  },
]
