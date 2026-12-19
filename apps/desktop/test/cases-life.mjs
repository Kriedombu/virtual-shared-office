// 개발 실행 사례 — 살아 있기 · 보관(판정 표 12 DT-8a · DT-10a · DT-11a · DT-23a · DT-30a · DT-31a · DT-32a · DT-33)
import { existsSync } from "node:fs"
import { createServer } from "node:net"
import { join } from "node:path"
import { KIOSK, startPreview } from "../../../scripts/lib/flow-env.mjs"
import { check, waitFor } from "../../../scripts/lib/flow-helpers.mjs"
import * as k from "../../../scripts/lib/flow-kiosk.mjs"
import { CREDENTIAL_FILE } from "../src/values.js"
import { filesContaining, launch, tempDir } from "./harness.mjs"

const waitK1 = (page, timeout = 20_000) =>
  page
    .locator('[data-part="start"] [data-part="trial-door"]')
    .waitFor({ timeout })

/** K-1 거절 글(없으면 null) */
const rejectionOf = (page) =>
  page.evaluate(
    () =>
      document
        .querySelector('[data-part="start-rejection"]')
        ?.getAttribute("data-rejection") ?? null
  )

/** 빈 포트 하나(잡았다 놓음) */
async function freePort() {
  const s = createServer()
  await new Promise((r) => s.listen(0, "127.0.0.1", r))
  const { port } = s.address()
  await new Promise((r) => s.close(r))
  return port
}

/** 등록 코드로 K-2까지 — 응답(단말 토큰 · 갱신 자격) */
async function registerIn(ctx, page, roomId, name) {
  const { terminal, code } = await k.issueTerminal(ctx.flow, roomId, { name })
  const res = page.waitForResponse(
    (r) => new URL(r.url()).pathname === "/api/terminal/register"
  )
  await k.registerCode(page, ctx.kioskUrl, code)
  return { terminal, body: await (await res).json() }
}

const crash = (a) =>
  a.app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer()
  )

const within = (ms, base) => ms >= base * 0.8 - 1 && ms <= base * 1.2 + 1

export const lifeCases = [
  {
    id: "DT-30a · DT-31a · DT-32a",
    name: "갱신 자격을 보안 저장소에 · 다시 띄워도 이어짐 · 원문 없음 · 폐기하면 지움",
    async run(ctx) {
      const ud = tempDir("ud30")
      const file = join(ud, CREDENTIAL_FILE)
      const a = await launch({ kioskUrl: ctx.kioskUrl, userData: ud })
      await waitK1(a.page)
      const { terminal, body } = await registerIn(
        ctx,
        a.page,
        "room-c",
        "DT-30 단말"
      )
      await a.waitEvent("credential-saved")
      check(existsSync(file), "DT-30a 암호문 파일이 없음")
      const st = await k.kioskStorage(a.page)
      check(
        Object.keys(st.session).length === 0 &&
          Object.keys(st.local).length === 0 &&
          st.dbs.length === 0 &&
          st.cookies.length === 0,
        `DT-31a 렌더러 저장소 ${JSON.stringify({ s: Object.keys(st.session), l: Object.keys(st.local), d: st.dbs, c: st.cookies })}`
      )
      const leakCred = filesContaining(ud, body.refreshCredential)
      const leakToken = filesContaining(ud, body.token)
      check(
        leakCred.length === 0 && leakToken.length === 0,
        `DT-31a 앱 데이터 폴더에 원문 — 갱신 자격 ${leakCred.join(",")} · 토큰 ${leakToken.join(",")}`
      )
      check(
        !a.raw().includes(body.refreshCredential) &&
          !a.raw().includes(body.token),
        "DT-31a 기록에 원문이 찍힘"
      )
      await a.close()

      // 다시 띄움 → K-1을 거치지 않고(거절 없이 · 사람 손 없이) K-2
      const b = await launch({ kioskUrl: ctx.kioskUrl, userData: ud })
      await k.waitKiosk(b.page)
      await b.waitEvent("credential-loaded")
      const v = await k.doorView(b.page)
      check(v.room === "회의실 C", `DT-30a 다시 띄운 뒤 방 「${v.room}」`)

      // DT-32a 폐기 → K-1 · 저장한 자격 지움 → 다시 띄우면 K-1(꺼낼 것 없음)
      await k.revokeTerminal(ctx.flow, terminal.terminalId)
      await waitFor(
        "DT-32a K-1 폐기 글",
        async () => (await rejectionOf(b.page)) === "revoked"
      )
      await b.waitEvent("credential-cleared")
      check(!existsSync(file), "DT-32a 폐기 뒤 암호문이 남음")
      await b.close()
      const c = await launch({ kioskUrl: ctx.kioskUrl, userData: ud })
      await waitK1(c.page)
      check(
        (await rejectionOf(c.page)) === null &&
          c.count("credential-loaded") === 0,
        "DT-32a 폐기 뒤 다시 띄웠는데 자격을 꺼냄"
      )
      ctx.note(
        `DT-30a 암호문 ${CREDENTIAL_FILE} · 다시 띄움 → K-2(회의실 C) · DT-31a 렌더러 저장소 0 · 폴더 · 기록에 원문 0 · DT-32a 폐기 → 지움 → K-1`
      )
      await c.close()
    },
  },
  {
    id: "DT-33",
    name: "보안 저장소를 쓸 수 없을 때 — 메모리에만 · 다시 띄우면 K-1",
    async run(ctx) {
      const ud = tempDir("ud33")
      const a = await launch({ kioskUrl: ctx.kioskUrl, userData: ud })
      await waitK1(a.page)
      // 시험 주입 — 메인 프로세스의 safeStorage가 「쓸 수 없음」이라 답하게(앱 코드는 바꾸지 않음)
      await a.app.evaluate(({ safeStorage }) => {
        safeStorage.isAsyncEncryptionAvailable = async () => false
      })
      const { body } = await registerIn(ctx, a.page, "room-d", "DT-33 단말")
      await a.waitEvent("credential-memory-only")
      const st = await k.kioskStorage(a.page)
      check(
        !existsSync(join(ud, CREDENTIAL_FILE)) &&
          Object.keys(st.session).length === 0 &&
          Object.keys(st.local).length === 0 &&
          filesContaining(ud, body.refreshCredential).length === 0,
        "DT-33 디스크 · 렌더러 저장소로 물러섬"
      )
      // 렌더러가 죽어 다시 떠도 메모리의 자격으로 이어짐
      await crash(a)
      await a.waitEvent("renderer-gone")
      await k.waitKiosk(a.view)
      await a.close()
      const b = await launch({ kioskUrl: ctx.kioskUrl, userData: ud })
      await waitK1(b.page)
      check(
        (await rejectionOf(b.page)) === null,
        "DT-33 다시 띄운 뒤 K-1이 아님"
      )
      ctx.note(
        "DT-33 쓸 수 없음 주입 → 메모리에만 · 렌더러 죽음 뒤 이어짐 · 다시 띄우면 K-1"
      )
      await b.close()
    },
  },
  {
    id: "DT-8a",
    name: "렌더러 죽음 · 이어 죽음 · 멈춤 → 다시 띄움 · 보안 저장소로 이어짐",
    async run(ctx) {
      const a = await launch({ kioskUrl: ctx.kioskUrl })
      await waitK1(a.page)
      await registerIn(ctx, a.page, "room-d", "DT-8 단말")
      await a.waitEvent("credential-saved")
      // 죽음 → 곧(0초) 다시 → K-2(K-1 거절 없이) — 죽은 뒤에는 a.view로 읽는다(harness 주석)
      const v = a.view
      await crash(a)
      const g1 = await a.waitEvent("renderer-gone")
      await k.waitKiosk(v)
      check(
        g1.streak === 1 &&
          g1.delayMs === 0 &&
          (await k.doorView(v)).room === "회의실 D",
        `DT-8a 첫 죽음 ${JSON.stringify(g1)}`
      )
      // 곧 이어 죽음 → 다시 붙기 간격 첫 값(1초 ±20%)
      await crash(a)
      const g2 = await a.waitEvent("renderer-gone", (e) => e.streak === 2)
      check(within(g2.delayMs, 1000), `DT-8a 이어 죽음 간격 ${g2.delayMs}ms`)
      await k.waitKiosk(v)
      // 멈춤 — 렌더러를 끝없는 고리에 → unresponsive → 10초 뒤 다시 띄움
      await v.evaluate(() => {
        setTimeout(() => {
          for (;;) {
            // 멈춤 주입
          }
        }, 0)
      })
      // Chromium은 DevTools가 붙은 렌더러의 멈춤을 알리지 않는다(WebContentsImpl::ShouldIgnoreUnresponsiveRenderer —
      // 디버거가 붙으면 무시 · Playwright가 붙어 있음) → 렌더러는 실제로 멈추고, 창의 `unresponsive` 사건만 시험이 낸다.
      // 감지(Chromium 멈춤 감시) 자체는 이 시험 밖 — 검증 기록 · 사람 확인
      const emit = (name) =>
        a.app.evaluate(({ BrowserWindow }, n) => {
          BrowserWindow.getAllWindows()[0].emit(n)
        }, name)
      // 멈췄다 곧 풀리면(responsive) 다시 띄우지 않음
      await emit("unresponsive")
      await emit("responsive")
      const u = await a.waitEvent("unresponsive", () => true, 60_000)
      await new Promise((r) => setTimeout(r, 11_000))
      check(
        a.count("unresponsive-restart") === 0,
        "DT-8a 풀린 멈춤인데 다시 띄움"
      )
      // 10초 넘게 이어지면 다시 띄움
      await emit("unresponsive")
      const u2 = await a.waitEvent("unresponsive", (e) => e._at > u._at + 5_000)
      const r = await a.waitEvent("unresponsive-restart", () => true, 30_000)
      const gap = r._at - u2._at
      check(
        gap >= 9_500 && gap <= 12_000,
        `DT-8a 멈춤 뒤 다시 띄우기까지 ${gap}ms`
      )
      await a.waitEvent("renderer-gone", (e) => e._at >= r._at)
      await k.waitKiosk(v, 30_000)
      check(
        (await k.doorView(v)).room === "회의실 D" &&
          (await a.info()).count === 1,
        "DT-8a 멈춤 뒤 K-2로 이어지지 않음"
      )
      ctx.note(
        `DT-8a 죽음 → ${g1.delayMs}ms · 이어 죽음 → ${g2.delayMs}ms · 멈춤(실제 고리 + unresponsive 사건) → 다시 띄움까지 ${gap}ms · 곧 풀린 멈춤은 그대로`
      )
      await a.close()
    },
  },
  {
    id: "DT-10a",
    name: "떠 있는 동안 네트워크 끊김 → K 화면 끊김 안내 · 되살리면 다시 맞춤 · 창 그대로",
    async run(ctx) {
      const a = await launch({ kioskUrl: ctx.kioskUrl })
      await waitK1(a.page)
      // 판정 표의 방법(enableNetworkEmulation offline)은 웹소켓에 닿지 않는다(Chromium 오프라인 흉내 — 열린 것 · 새것 모두.
      // 잰 것: 오프라인 + closeAllConnections 뒤 12초 동안 「서버 연결」 그대로) → REST는 흉내로, MQTT 웹소켓은 kiosk 흐름
      // 시험과 같은 손잡이(kioskSocket — Playwright routeWebSocket)로 함께 끊는다. 손잡이는 새 문서부터 걸려 한 번 다시 읽음
      const sock = await k.kioskSocket(a.page.context())
      await a.page.reload()
      await waitK1(a.page)
      await k.startTrial(a.page, ctx.kioskUrl, "door")
      await a.page.evaluate(() => {
        globalThis.__dt10 = "same-document"
      })
      const id0 = (await a.info()).id
      const loads0 = a.count("kiosk-loaded")
      await a.app.evaluate(({ session }) => {
        session.defaultSession.enableNetworkEmulation({ offline: true })
      })
      sock.blocked = true
      const cutAt = Date.now()
      await sock.cut()
      const off = await waitFor(
        "DT-10a 끊김 안내",
        async () => {
          const mode = await k.kioskMode(a.page)
          const text = await a.page.evaluate(() =>
            document.body.innerText.replace(/\s+/g, " ")
          )
          return mode === "offline" &&
            text.includes("네트워크가 끊겼습니다") &&
            /다시 연결하는 중입니다\(\d+초 뒤\)|지금 다시 연결합니다/.test(text)
            ? text
            : false
        },
        { timeout: 30_000 }
      )
      const view = await k.doorView(a.page)
      check(
        view.actions.length > 0 && view.actions.every((b) => b.locked),
        `DT-10a 끊긴 동안 단추 잠금(KI-41) ${JSON.stringify(view.actions)}`
      )
      // 끊긴 동안 다시 붙기 시도가 이어짐(간격은 kiosk 판정 표 KI-41이 잼)
      // KI-41과 같은 잼 — 끊은 뒤 다시 붙기 세 번 · 간격이 늘어남(1 · 2 · 4초 …)
      await waitFor(
        "DT-10a 끊긴 동안 다시 붙기 세 번",
        () => sock.attemptAt.filter((t) => t > cutAt).length >= 3,
        { timeout: 12_000 }
      )
      const tries = sock.attemptAt.filter((t) => t > cutAt)
      const gaps = tries.slice(1).map((t, i) => t - tries[i])
      check(
        gaps.length >= 2 && gaps[1] > gaps[0],
        `DT-10a 다시 붙기 간격이 늘지 않음 — ${gaps.join(",")}ms`
      )
      await a.app.evaluate(({ session }) => {
        session.defaultSession.disableNetworkEmulation()
      })
      sock.blocked = false
      await k.waitKiosk(a.page, 60_000)
      const same = await a.page.evaluate(() => globalThis.__dt10)
      const i = await a.info()
      check(
        same === "same-document" &&
          i.id === id0 &&
          a.count("kiosk-loaded") === loads0,
        `DT-10a 창 · 문서가 바뀜 ${JSON.stringify({ same, id: i.id, id0 })}`
      )
      ctx.note(
        `DT-10a enableNetworkEmulation offline + 웹소켓 끊음 → 「${off.match(/네트워크가 끊겼습니다[^·]*/)?.[0] ?? ""}」 · 다시 붙기 간격 ${gaps.join(" · ")}ms · 되살린 뒤 서버 연결 · 같은 문서`
      )
      await a.close()
    },
  },
  {
    id: "DT-11a · DT-23a",
    name: "처음 띄울 때 네트워크 없음 → 안내 쪽(사용자 프로토콜) · 다시 붙기 간격 · 되살리면 kiosk",
    async run(ctx) {
      const port = await freePort()
      const url = `http://127.0.0.1:${port}`
      const a = await launch({ kioskUrl: url })
      const notice = a.page.locator(
        '[data-part="desktop-notice"][data-reason="unreachable"]'
      )
      await notice.waitFor({ timeout: 15_000 })
      const shown = await a.page.evaluate(() => ({
        url: location.href,
        title: document.querySelector("h1")?.textContent,
        countdown: document.querySelector('[data-part="countdown"]')
          ?.textContent,
        require: typeof require,
        process: typeof process,
      }))
      check(
        shown.url === "vso-desktop://notice/" &&
          shown.title === "네트워크에 닿지 않습니다" &&
          /^(\d+초 뒤 다시 엽니다|지금 다시 엽니다)$/.test(
            shown.countdown ?? ""
          ) &&
          shown.require === "undefined" &&
          shown.process === "undefined",
        `DT-11a 안내 쪽 ${JSON.stringify(shown)}`
      )
      const p = (await a.info()).prefs
      check(
        p.sandbox && p.contextIsolation && !p.nodeIntegration,
        `DT-11a 안내 쪽 보안 기본값 ${JSON.stringify(p)}`
      )
      // 다시 붙기 간격 1 · 2 · 4초(±20%)
      await a.waitEvent("notice", (e) => e.attempt === 3, 20_000)
      const steps = a.events
        .filter((e) => e.desktop === "notice")
        .slice(0, 3)
        .map((e) => e.delayMs)
      check(
        within(steps[0], 1000) &&
          within(steps[1], 2000) &&
          within(steps[2], 4000),
        `DT-11a 다시 시도 간격 ${steps.join(" · ")}ms`
      )
      // 되살림 — 같은 주소에 미리 보기를 띄움 → 다음 시도에 kiosk K-1
      const pv = await startPreview(ctx.simUrl, { root: KIOSK, port })
      try {
        await waitK1(a.page, 30_000)
        await a.waitEvent("kiosk-loaded")
        check(a.errors.length === 0, `DT-11a 콘솔 오류 ${a.errors.join(" · ")}`)
        ctx.note(
          `DT-11a 안내 쪽 ${shown.url} 「${shown.title} · ${shown.countdown}」 · 간격 ${steps.join(" · ")}ms · 되살린 뒤 K-1`
        )
        await a.close()
      } finally {
        await pv.stop()
      }
    },
  },
]
