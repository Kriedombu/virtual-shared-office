// 사례 — 살아 있기 · 보관(판정 표 12 DT-8 · DT-10 · DT-11 · DT-23 · DT-30 - DT-33). 층 a · b가 함께 쓴다(DT-33은 개발 층만 — 판정 표 층)
import { existsSync } from "node:fs"
import { createServer } from "node:net"
import { join } from "node:path"
import { check, waitFor } from "../../../scripts/lib/flow-helpers.mjs"
import * as k from "../../../scripts/lib/flow-kiosk.mjs"
import { HOST, PLATFORMS } from "../platform.mjs"
import { BASIC_TEXT } from "../src/credential.js"
import { CREDENTIAL_FILE, RETRY_STEPS_MS } from "../src/values.js"
import { filesContaining, tag, tempDir } from "./harness.mjs"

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

/** @param {"a" | "b"} L */
export const lifeCases = (L) => {
  const T = tag(L)
  return [
    {
      id: `${T(30)} · ${T(31)} · ${T(32)}`,
      name: "갱신 자격을 보안 저장소에 · 다시 띄워도 이어짐 · 원문 없음 · 폐기하면 지움",
      async run(ctx) {
        const ud = tempDir("ud30")
        const file = join(ud, CREDENTIAL_FILE)
        const a = await ctx.launch({ userData: ud })
        await waitK1(a.page)
        // 개발 층은 Playwright 로더가 --use-mock-keychain을 더해 가짜 저장소를 쓰고, 묶음 층은 운영체제 보안 저장소를 쓴다(검증 기록 12 §15 —
        // 저장소 이름은 platform.mjs secureStore · 칸이 빈 운영체제는 「운영체제 보안 저장소」로 적는다)
        // 스위치가 이 운영체제에서 실제로 저장소를 바꾸는지는 운영체제 표 mockKeychain(맥만 — Windows는 스위치가 있어도 DPAPI)
        const keychain =
          (await a.app.evaluate(({ app }) =>
            app.commandLine.hasSwitch("use-mock-keychain")
          )) && PLATFORMS[HOST]?.mockKeychain === true
            ? "가짜"
            : "운영체제"
        // 저장소 이름을 알리는 Electron이면 그 이름(묻기 전에는 unknown이라 쓸 수 있는지 먼저 묻는다 · 알리지 않으면 null)
        const backend = await a.app.evaluate(async ({ safeStorage }) => {
          await safeStorage.isAsyncEncryptionAvailable()
          const name = safeStorage.getSelectedStorageBackend?.()
          return name && name !== "unknown" ? name : null
        })
        // 개발 층은 Playwright Electron 로더가 --password-store=basic도 붙인다(--use-mock-keychain의 짝) → 실제 저장소는 묶음 층에서만
        const forcedBasic = await a.app.evaluate(
          ({ app }) =>
            app.commandLine.getSwitchValue("password-store") === "basic"
        )
        if (backend === BASIC_TEXT) {
          // 소스에 박힌 키(basic_text)는 쓸 수 없음으로 본다(credential.js) → 이 환경에서는 운영체제 보안 저장소를 잴 수 없다.
          // 대신 실제 저장소의 물러섬을 잰다(DT-33은 주입 · 여기는 실제): 메모리에만 · 파일 · 렌더러 저장소 · 폴더에 원문 없음 · 다시 띄우면 K-1
          const { body } = await registerIn(ctx, a.page, "room-c", "DT-30 단말")
          await a.waitEvent("credential-memory-only")
          const st = await k.kioskStorage(a.page)
          check(
            !existsSync(file) &&
              Object.keys(st.session).length === 0 &&
              Object.keys(st.local).length === 0 &&
              filesContaining(ud, body.refreshCredential).hits.length === 0,
            `${T(30)} basic_text인데 디스크 · 렌더러 저장소에 둠`
          )
          await a.close()
          // 닫은 뒤 다시 훑는다 — 떠 있는 동안 잠겨 읽지 못한 파일까지(harness filesContaining)
          const closed = filesContaining(ud, body.refreshCredential)
          check(
            closed.hits.length === 0 && closed.locked.length === 0,
            `${T(30)} basic_text 닫은 뒤 앱 데이터 폴더 — 원문 ${closed.hits.join(",")} · 읽지 못함 ${closed.locked.join(",")}`
          )
          const b = await ctx.launch({ userData: ud })
          await waitK1(b.page)
          check(
            (await rejectionOf(b.page)) === null &&
              b.count("credential-loaded") === 0,
            `${T(30)} basic_text 다시 띄운 뒤 K-1이 아님`
          )
          await b.close()
          throw Object.assign(
            new Error(
              `저장소 basic_text(소스에 박힌 키 — ${forcedBasic ? "시험 도구가 --password-store=basic을 붙임 · 실제 저장소는 묶음 층" : "데스크톱 환경 · Secret Service 없음"}) → 운영체제 보안 저장소를 잴 수 없음 · 대신 잰 물러섬 통과: 메모리에만 · 파일 · 렌더러 저장소에 원문 0 · 다시 띄우면 K-1`
            ),
            { skip: true }
          )
        }
        const { terminal, body } = await registerIn(
          ctx,
          a.page,
          "room-c",
          "DT-30 단말"
        )
        await a.waitEvent("credential-saved")
        check(existsSync(file), `${T(30)} 암호문 파일이 없음`)
        const st = await k.kioskStorage(a.page)
        check(
          Object.keys(st.session).length === 0 &&
            Object.keys(st.local).length === 0 &&
            st.dbs.length === 0 &&
            st.cookies.length === 0,
          `${T(31)} 렌더러 저장소 ${JSON.stringify({ s: Object.keys(st.session), l: Object.keys(st.local), d: st.dbs, c: st.cookies })}`
        )
        // 떠 있는 동안 읽을 수 있는 파일 — 잠긴 파일은 닫은 뒤 다시 훑는다(harness filesContaining)
        const leakCred = filesContaining(ud, body.refreshCredential)
        const leakToken = filesContaining(ud, body.token)
        check(
          leakCred.hits.length === 0 && leakToken.hits.length === 0,
          `${T(31)} 앱 데이터 폴더에 원문 — 갱신 자격 ${leakCred.hits.join(",")} · 토큰 ${leakToken.hits.join(",")}`
        )
        check(
          !a.raw().includes(body.refreshCredential) &&
            !a.raw().includes(body.token),
          `${T(31)} 기록에 원문이 찍힘`
        )
        await a.close()
        // 닫은 뒤 — 떠 있는 동안 잠겨 읽지 못한 파일까지 모두 읽고 원문이 없음
        const closedCred = filesContaining(ud, body.refreshCredential)
        const closedToken = filesContaining(ud, body.token)
        check(
          closedCred.hits.length === 0 &&
            closedToken.hits.length === 0 &&
            closedCred.locked.length === 0,
          `${T(31)} 닫은 뒤 앱 데이터 폴더 — 원문 ${[...closedCred.hits, ...closedToken.hits].join(",")} · 읽지 못함 ${closedCred.locked.join(",")}`
        )

        // 다시 띄움 → K-1을 거치지 않고(거절 없이 · 사람 손 없이) K-2 · 보안 저장소에서 꺼낸 자격이 있음.
        // 꺼냄 기록(credential-loaded)은 뜨자마자 나서 묶은 앱에서는 시험 도구가 붙기 전일 수 있다(검증 기록 12 §16) → 꺼내기를 한 번 더 불러 본다
        const b = await ctx.launch({ userData: ud })
        await k.waitKiosk(b.page)
        const v = await k.doorView(b.page)
        check(v.room === "회의실 C", `${T(30)} 다시 띄운 뒤 방 「${v.room}」`)
        const stored = await b.page.evaluate(() =>
          globalThis.vsoDesktop.loadCredential()
        )
        check(
          typeof stored === "string" && stored.length > 0,
          `${T(30)} 다시 띄운 뒤 보안 저장소에 자격이 없음`
        )
        await b.waitEvent("credential-loaded")

        // 폐기 → K-1 · 저장한 자격 지움 → 다시 띄우면 K-1(꺼낼 것 없음)
        await k.revokeTerminal(ctx.flow, terminal.terminalId)
        await waitFor(
          `${T(32)} K-1 폐기 글`,
          async () => (await rejectionOf(b.page)) === "revoked"
        )
        await b.waitEvent("credential-cleared")
        check(!existsSync(file), `${T(32)} 폐기 뒤 암호문이 남음`)
        await b.close()
        const c = await ctx.launch({ userData: ud })
        await waitK1(c.page)
        check(
          (await rejectionOf(c.page)) === null &&
            c.count("credential-loaded") === 0,
          `${T(32)} 폐기 뒤 다시 띄웠는데 자격을 꺼냄`
        )
        ctx.note(
          `${T(30)} 보안 저장소 ${backend ?? (keychain === "가짜" ? "가짜" : (PLATFORMS[HOST]?.secureStore ?? "운영체제 보안 저장소"))} · 암호문 ${CREDENTIAL_FILE} · 다시 띄움 → K-2(회의실 C) · ${T(31)} 렌더러 저장소 0 · 폴더(떠 있는 동안 · 닫은 뒤 — 떠 있는 동안 잠긴 파일 ${leakCred.locked.length}개는 닫은 뒤 읽음) · 기록에 원문 0 · ${T(32)} 폐기 → 지움 → K-1`
        )
        await c.close()
      },
    },
    {
      id: "DT-33",
      name: "보안 저장소를 쓸 수 없을 때 — 메모리에만 · 다시 띄우면 K-1",
      layers: ["a"],
      async run(ctx) {
        const ud = tempDir("ud33")
        const a = await ctx.launch({ userData: ud })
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
            filesContaining(ud, body.refreshCredential).hits.length === 0,
          "DT-33 디스크 · 렌더러 저장소로 물러섬"
        )
        // 렌더러가 죽어 다시 떠도 메모리의 자격으로 이어짐
        await crash(a)
        await a.waitEvent("renderer-gone")
        await k.waitKiosk(a.view)
        await a.close()
        const closed = filesContaining(ud, body.refreshCredential)
        check(
          closed.hits.length === 0 && closed.locked.length === 0,
          `DT-33 닫은 뒤 앱 데이터 폴더 — 원문 ${closed.hits.join(",")} · 읽지 못함 ${closed.locked.join(",")}`
        )
        const b = await ctx.launch({ userData: ud })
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
      id: T(8),
      name: "렌더러 죽음 · 이어 죽음 · 멈춤 → 다시 띄움 · 보안 저장소로 이어짐",
      async run(ctx) {
        const a = await ctx.launch()
        await waitK1(a.page)
        await registerIn(ctx, a.page, "room-d", "DT-8 단말")
        // 보안 저장소를 쓸 수 있으면 암호문(credential-saved) · 쓸 수 없으면(basic_text 등) 메인 메모리(credential-memory-only) —
        // 렌더러가 죽은 뒤 이어지는 것은 어느 쪽이든 메인 프로세스가 쥔 자격으로 같다(credential.js)
        const kept = await waitFor(
          `${T(8)} 자격 보관`,
          async () =>
            a.events.find(
              (e) =>
                e.desktop === "credential-saved" ||
                e.desktop === "credential-memory-only"
            ),
          { timeout: 15_000 }
        )
        // 죽음 → 곧(0초) 다시 → K-2(K-1 거절 없이) — 죽은 뒤에는 a.view로 읽는다(harness 주석)
        const v = a.view
        await crash(a)
        const g1 = await a.waitEvent("renderer-gone")
        await k.waitKiosk(v)
        check(
          g1.streak === 1 &&
            g1.delayMs === 0 &&
            (await k.doorView(v)).room === "회의실 D",
          `${T(8)} 첫 죽음 ${JSON.stringify(g1)}`
        )
        // 곧 이어 죽음 → 다시 붙기 간격 첫 값(1초 ±20%)
        await crash(a)
        const g2 = await a.waitEvent("renderer-gone", (e) => e.streak === 2)
        check(
          within(g2.delayMs, 1000),
          `${T(8)} 이어 죽음 간격 ${g2.delayMs}ms`
        )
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
          `${T(8)} 풀린 멈춤인데 다시 띄움`
        )
        // 10초 넘게 이어지면 다시 띄움
        await emit("unresponsive")
        const u2 = await a.waitEvent(
          "unresponsive",
          (e) => e._at > u._at + 5_000
        )
        const r = await a.waitEvent("unresponsive-restart", () => true, 30_000)
        const gap = r._at - u2._at
        check(
          gap >= 9_500 && gap <= 12_000,
          `${T(8)} 멈춤 뒤 다시 띄우기까지 ${gap}ms`
        )
        await a.waitEvent("renderer-gone", (e) => e._at >= r._at)
        await k.waitKiosk(v, 30_000)
        check(
          (await k.doorView(v)).room === "회의실 D" &&
            (await a.info()).count === 1,
          `${T(8)} 멈춤 뒤 K-2로 이어지지 않음`
        )
        ctx.note(
          `${T(8)} 자격 ${kept.desktop === "credential-saved" ? "보안 저장소" : "메모리(보안 저장소 없음)"} · 죽음 → ${g1.delayMs}ms · 이어 죽음 → ${g2.delayMs}ms · 멈춤(실제 고리 + unresponsive 사건) → 다시 띄움까지 ${gap}ms · 곧 풀린 멈춤은 그대로`
        )
        await a.close()
      },
    },
    {
      id: T(10),
      name: "떠 있는 동안 네트워크 끊김 → K 화면 끊김 안내 · 되살리면 다시 맞춤 · 창 그대로",
      async run(ctx) {
        const a = await ctx.launch()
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
          `${T(10)} 끊김 안내`,
          async () => {
            const mode = await k.kioskMode(a.page)
            const text = await a.page.evaluate(() =>
              document.body.innerText.replace(/\s+/g, " ")
            )
            return mode === "offline" &&
              text.includes("네트워크가 끊겼습니다") &&
              /다시 연결하는 중입니다\(\d+초 뒤\)|지금 다시 연결합니다/.test(
                text
              )
              ? text
              : false
          },
          { timeout: 30_000 }
        )
        const view = await k.doorView(a.page)
        check(
          view.actions.length > 0 && view.actions.every((b) => b.locked),
          `${T(10)} 끊긴 동안 단추 잠금(KI-41) ${JSON.stringify(view.actions)}`
        )
        // KI-41과 같은 잼 — 끊은 뒤 다시 붙기 세 번 · 간격이 늘어남(1 · 2 · 4초 …)
        await waitFor(
          `${T(10)} 끊긴 동안 다시 붙기 세 번`,
          () => sock.attemptAt.filter((t) => t > cutAt).length >= 3,
          { timeout: 12_000 }
        )
        const tries = sock.attemptAt.filter((t) => t > cutAt)
        const gaps = tries.slice(1).map((t, i) => t - tries[i])
        check(
          gaps.length >= 2 && gaps[1] > gaps[0],
          `${T(10)} 다시 붙기 간격이 늘지 않음 — ${gaps.join(",")}ms`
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
          `${T(10)} 창 · 문서가 바뀜 ${JSON.stringify({ same, id: i.id, id0 })}`
        )
        ctx.note(
          `${T(10)} enableNetworkEmulation offline + 웹소켓 끊음 → 「${off.match(/네트워크가 끊겼습니다[^·]*/)?.[0] ?? ""}」 · 다시 붙기 간격 ${gaps.join(" · ")}ms · 되살린 뒤 서버 연결 · 같은 문서`
        )
        await a.close()
      },
    },
    {
      id: `${T(11)} · ${T(23)}`,
      name: "처음 띄울 때 네트워크 없음 → 안내 쪽(사용자 프로토콜) · 다시 붙기 간격 · 되살리면 kiosk",
      async run(ctx) {
        const port = await freePort()
        const a = await ctx.launch({ port })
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
            shown.title === "네트워크에 연결할 수 없습니다" &&
            /^(\d+초 뒤 다시 엽니다|지금 다시 엽니다)$/.test(
              shown.countdown ?? ""
            ) &&
            shown.require === "undefined" &&
            shown.process === "undefined",
          `${T(11)} 안내 쪽 ${JSON.stringify(shown)}`
        )
        const p = (await a.info()).prefs
        check(
          p.sandbox && p.contextIsolation && !p.nodeIntegration,
          `${T(11)} 안내 쪽 보안 기본값 ${JSON.stringify(p)}`
        )
        // 다시 붙기 간격 — 본 시도 셋(이어진 번호)이 저마다 그 번호의 승인 값(1 · 2 · 4 · 8초 … ±20%)인가.
        // 묶은 앱은 시험 도구가 붙기 전에 시작해 첫 시도 기록을 놓칠 수 있다(검증 기록 12 §16) — 번호로 견줘 두 층이 같은 단언을 쓴다
        const tried = () =>
          a.events.filter(
            (e) => e.desktop === "notice" && e.reason === "unreachable"
          )
        await waitFor(`${T(11)} 다시 시도 셋`, () => tried().length >= 3, {
          timeout: 25_000,
        })
        const seen = tried().slice(0, 3)
        check(
          seen.every(
            (e, i) =>
              (i === 0 || e.attempt === seen[i - 1].attempt + 1) &&
              within(e.delayMs, RETRY_STEPS_MS[e.attempt - 1])
          ),
          `${T(11)} 다시 시도 간격 ${seen.map((e) => `${e.attempt}번 ${e.delayMs}ms`).join(" · ")}`
        )
        const steps = seen.map((e) => `${e.attempt}번 ${e.delayMs}ms`)
        // 되살림 — 같은 주소에 미리 보기를 띄움 → 다음 시도에 kiosk K-1
        const pv = await ctx.startKiosk(port)
        try {
          await waitK1(a.page, 30_000)
          await a.waitEvent("kiosk-loaded")
          check(
            a.errors.length === 0,
            `${T(11)} 콘솔 오류 ${a.errors.join(" · ")}`
          )
          ctx.note(
            `${T(11)} 안내 쪽 ${shown.url} 「${shown.title} · ${shown.countdown}」 · 간격 ${steps.join(" · ")} · 되살린 뒤 K-1`
          )
          await a.close()
        } finally {
          await pv.stop()
        }
      },
    },
  ]
}
