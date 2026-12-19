// 개발 실행 사례 — 껍데기(판정 표 12 DT-1 · DT-5a · DT-6a · DT-7a · DT-14a · DT-15a · DT-16a · DT-17a · DT-18a · DT-19a · DT-21a · DT-22a · DT-23a)
// 사례 꼴: { id, name, run(ctx) } — ctx는 run.mjs(simulator · kiosk 미리 보기 · 도우미)
import { createServer } from "node:http"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { check, waitFor } from "../../../scripts/lib/flow-helpers.mjs"
import { forbiddenMenuItems } from "../src/policy.js"
import { BRIDGE_FUNCTIONS, BRIDGE_NAME } from "../src/values.js"
import { launch, ROOT } from "./harness.mjs"

const { contentSecurityPolicy } = await import(
  pathToFileURL(join(ROOT, "apps/kiosk/src/csp.ts")).href
)

/** K-1이 그려짐 */
const waitK1 = (page, timeout = 20_000) =>
  page
    .locator('[data-part="start"] [data-part="trial-door"]')
    .waitFor({ timeout })

/** 매 실행 다른 표시 — 기록 · 주소에 남는지 볼 글(토큰 꼴 흉내 · 레포에 적지 않는 합성 값) */
const marker = (tag) =>
  `${tag}${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`

/** 창 안 CSP 위반 모으기 — 문서마다(다음 문서부터 · reload로 지금 문서에도) */
async function watchCsp(page) {
  await page.addInitScript(() => {
    globalThis.__dtCsp = []
    document.addEventListener("securitypolicyviolation", (e) =>
      globalThis.__dtCsp.push(e.effectiveDirective)
    )
  })
}
const cspSeen = (page) => page.evaluate(() => globalThis.__dtCsp ?? null)

export const shellCases = [
  {
    id: "DT-1 · DT-5a · DT-6a · DT-14a · DT-22a",
    name: "띄움 · 전체 화면 · 키오스크 모드 · 보안 기본값",
    async run(ctx) {
      const a = await launch({ kioskUrl: ctx.kioskUrl })
      await waitK1(a.page)
      const w = await waitFor(
        "DT-5a 전체 화면",
        async () => {
          const i = await a.info()
          return i.fullScreen ? i : false
        },
        { timeout: 10_000 }
      )
      const display = await a.app.evaluate(
        ({ screen, BrowserWindow }) =>
          screen.getDisplayMatching(
            BrowserWindow.getAllWindows()[0].getBounds()
          ).bounds
      )
      check(
        w.count === 1 && w.url === `${ctx.kioskUrl}/`,
        `DT-1 창 ${w.count} · 주소 ${w.url}`
      )
      check(
        w.bounds.width === display.width && w.bounds.height === display.height,
        `DT-5a 창 크기 ${JSON.stringify(w.bounds)} ≠ 화면 ${JSON.stringify(display)}`
      )
      check(
        w.kiosk && !w.movable && !w.resizable && !w.minimizable,
        `DT-6a 키오스크 ${JSON.stringify({ kiosk: w.kiosk, movable: w.movable, resizable: w.resizable, minimizable: w.minimizable })}`
      )
      await a.app.evaluate(({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows()[0]
        win.minimize()
        win.setPosition(40, 40)
      })
      const after = await a.info()
      check(
        !after.minimized &&
          after.bounds.x === w.bounds.x &&
          after.bounds.y === w.bounds.y &&
          after.fullScreen,
        `DT-6a 작게 · 옮기기가 먹음 ${JSON.stringify(after)}`
      )
      const p = w.prefs
      check(
        p.nodeIntegration === false &&
          p.contextIsolation === true &&
          p.sandbox === true,
        `DT-14a 기본값 셋 ${JSON.stringify(p)}`
      )
      check(
        p.webSecurity === true &&
          p.allowRunningInsecureContent === false &&
          p.experimentalFeatures === false &&
          p.webviewTag === false &&
          p.nodeIntegrationInSubFrames === false &&
          p.nodeIntegrationInWorker === false &&
          p.enableBlinkFeatures === "",
        `DT-22a 위험 설정 ${JSON.stringify(p)}`
      )
      const inPage = await a.page.evaluate(() => ({
        require: typeof require,
        process: typeof process,
        module: typeof module,
        buffer: typeof Buffer,
        // webviewTag가 꺼져 있으면 <webview>는 웹뷰 요소가 아니다(Electron 웹뷰 메서드 없음)
        webview: ["loadURL", "getWebContentsId", "executeJavaScript"].filter(
          (k) => k in document.createElement("webview")
        ).length,
      }))
      check(
        inPage.require === "undefined" &&
          inPage.process === "undefined" &&
          inPage.module === "undefined" &&
          inPage.buffer === "undefined",
        `DT-14a 렌더러 ${JSON.stringify(inPage)}`
      )
      check(
        inPage.webview === 0,
        `DT-22a <webview>가 살아 있음 — ${inPage.webview}`
      )
      check(
        a.errors.length === 0,
        `DT-1 콘솔 · 페이지 오류 ${a.errors.join(" · ")}`
      )
      ctx.note(
        `DT-5a 창 ${w.bounds.width}×${w.bounds.height} = 화면 · DT-6a 작게 · 옮기기 안 먹음 · DT-14a · DT-22a 값 그대로`
      )
      await a.close()
    },
  },
  {
    id: "DT-7a",
    name: "창 닫기 단축키 막기 — 메뉴 역할 · close 막음",
    async run(ctx) {
      const a = await launch({ kioskUrl: ctx.kioskUrl })
      await waitK1(a.page)
      const menu = await a.app.evaluate(({ Menu }) => {
        const m = Menu.getApplicationMenu()
        const walk = (items) =>
          items.map((it) => ({
            role: it.role ?? null,
            accelerator: it.accelerator ?? null,
            label: it.label,
            submenu: it.submenu ? walk(it.submenu.items) : undefined,
          }))
        return m ? walk(m.items) : null
      })
      check(menu !== null, "DT-7a 앱 메뉴가 없음(기본 메뉴가 끼어들 수 있음)")
      const bad = forbiddenMenuItems(menu)
      check(
        bad.length === 0,
        `DT-7a 메뉴에 막을 역할 · 단축키 ${bad.join(" · ")}`
      )
      // 창.close()(창 닫기 단추 · 단축키와 같은 길) — 막음 · 창 수 1 · 같은 창
      const before = await a.info()
      await a.app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].close()
      )
      await a.waitEvent("blocked-close")
      const i = await a.info()
      check(
        i.count === 1 && i.id === before.id && a.proc.exitCode === null,
        `DT-7a 창 닫힘 — 창 ${i.count} · ${before.id} → ${i.id}`
      )
      await waitK1(a.page)
      // 렌더러 window.close()는 close 사건 없이 창을 없앤다(Electron) → 끝내기 요청이 아니면 창을 다시 만든다 · 앱 살아 있음
      const next = a.app.waitForEvent("window", { timeout: 15_000 })
      await a.page.evaluate(() => window.close())
      const page2 = await next
      await a.waitEvent("window-gone")
      await waitK1(page2)
      const j = await a.info()
      check(
        j.count === 1 && j.kiosk && a.proc.exitCode === null,
        `DT-7a window.close 뒤 ${JSON.stringify(j)}`
      )
      ctx.note(
        `DT-7a 메뉴 ${menu.map((m) => m.label).join(" · ")} · 막을 역할 0 · close 막음 ${a.count("blocked-close")}번 · window.close → 창 다시 만듦(${j.id})`
      )
      await a.close()
    },
  },
  {
    id: "DT-15a · DT-20",
    name: "허용 출처만 · 옮기기 · 리다이렉트 막기 · 기록에 경로 · 쿼리 없음",
    async run(ctx) {
      const a = await launch({ kioskUrl: ctx.kioskUrl })
      await waitK1(a.page)
      const secret = marker("dt15")
      const origin = ctx.kioskUrl
      const port = new URL(origin).port
      const targets = [
        ["다른 출처", `${ctx.simUrl}/?t=${secret}`],
        ["접두가 같은 글", `${origin}@attacker.example/?t=${secret}`],
        [
          "접두가 같은 호스트",
          `http://127.0.0.1.attacker.example:${port}/?t=${secret}`,
        ],
        ["같은 서버 다른 호스트", `http://localhost:${port}/?t=${secret}`],
        ["같은 호스트 다른 스킴", `https://127.0.0.1:${port}/?t=${secret}`],
        ["file:", `file:///etc/hosts?t=${secret}`],
      ]
      for (const [what, url] of targets) {
        const before = a.count("blocked-navigation")
        await a.page.evaluate((u) => location.assign(u), url).catch(() => {})
        if (what !== "file:")
          await a.waitEvent(
            "blocked-navigation",
            () => a.count("blocked-navigation") > before
          )
        const i = await a.info()
        check(i.url === `${origin}/`, `DT-15a ${what} — 창 주소 ${i.url}`)
      }
      // 링크 누름 · javascript: 링크(CSP가 막음)
      await a.page.evaluate(
        ({ other, secret }) => {
          const d = document.createElement("div")
          d.innerHTML = `<a id="dt15-link" href="${other}/?t=${secret}">x</a><a id="dt15-js" href="javascript:document.title='dt15'">y</a>`
          document.body.append(d)
        },
        { other: ctx.simUrl, secret }
      )
      // 막힌 이동 뒤에는 Playwright Locator 동작이 끝나지 않는 이동을 기다린다(Playwright #38077 — Electron이 막은 이동) →
      // 이 사례는 누름도 창 안 click()으로(앱 쪽은 isLoading 거짓 · 화면 그대로 — 검증 기록 12 §4)
      const n0 = a.count("blocked-navigation")
      await a.page.evaluate(() => document.getElementById("dt15-link").click())
      await a.waitEvent(
        "blocked-navigation",
        () => a.count("blocked-navigation") > n0
      )
      const title = await a.page.title()
      await a.page.evaluate(() => document.getElementById("dt15-js").click())
      check(
        (await a.page.title()) === title &&
          (await a.info()).url === `${origin}/`,
        "DT-15a javascript: 링크가 돌았음"
      )
      // 허용 출처에서 밖으로 리다이렉트
      await a.page.route(`${origin}/dt15-redirect`, (route) =>
        route.fulfill({
          status: 302,
          headers: { location: `${ctx.simUrl}/?t=${secret}` },
        })
      )
      const r0 = a.count("blocked-redirect")
      await a.page
        .evaluate((u) => location.assign(u), `${origin}/dt15-redirect`)
        .catch(() => {})
      await a.waitEvent(
        "blocked-redirect",
        () => a.count("blocked-redirect") > r0
      )
      const end = await a.info()
      check(
        !end.url.startsWith(ctx.simUrl) && end.count === 1,
        `DT-15a 리다이렉트로 나감 — ${end.url}`
      )
      check(
        !a.raw().includes(secret),
        "DT-15a 기록에 주소 쿼리(토큰 자리)가 찍힘"
      )
      const logged = a.events
        .filter((e) => /^blocked-(navigation|redirect)$/.test(e.desktop))
        .map((e) => e.to)
      check(
        logged.every((t) => typeof t === "string" && !t.includes("/?")),
        `DT-15a 기록이 출처 꼴이 아님 ${logged.join(" · ")}`
      )
      ctx.note(`DT-15a 막은 기록 ${logged.join(" · ")}`)
      await a.close()
    },
  },
  {
    id: "DT-16a · DT-20",
    name: "새 창 · 팝업 막기",
    async run(ctx) {
      const a = await launch({ kioskUrl: ctx.kioskUrl })
      await waitK1(a.page)
      await a.page.evaluate(
        ({ other, same }) => {
          const d = document.createElement("div")
          d.innerHTML = `<a id="dt16-blank" href="${other}/" target="_blank">a</a> <a id="dt16-mid" href="${same}/">b</a> <form id="dt16-form" action="${same}/" target="_blank" method="get"><button id="dt16-submit" type="submit">c</button></form>`
          document.body.append(d)
        },
        { other: ctx.simUrl, same: ctx.kioskUrl }
      )
      const opened = await a.page.evaluate(
        ({ other, same }) =>
          [window.open(other), window.open(same)].map((w) => w === null),
        { other: ctx.simUrl, same: ctx.kioskUrl }
      )
      await a.page.locator("#dt16-blank").click()
      await a.page.locator("#dt16-mid").click({ button: "middle" })
      await a.page.locator("#dt16-submit").click()
      await a.waitEvent("blocked-window", () => a.count("blocked-window") >= 5)
      const i = await a.info()
      check(
        opened.every(Boolean) && i.count === 1 && a.app.windows().length === 1,
        `DT-16a 창 ${i.count} · window.open null ${opened.join(",")}`
      )
      await waitK1(a.page)
      ctx.note(`DT-16a 막은 새 창 ${a.count("blocked-window")}번 · 창 수 1`)
      await a.close()
    },
  },
  {
    id: "DT-17a · DT-18a · DT-20",
    name: "preload 함수 셋 · IPC 채널 · 출처 · 입력 검사",
    async run(ctx) {
      const a = await launch({ kioskUrl: ctx.kioskUrl })
      await waitK1(a.page)
      const surface = await a.page.evaluate((name) => {
        const b = globalThis[name]
        return {
          keys: b ? Object.keys(b) : null,
          types: b ? Object.values(b).map((f) => typeof f) : null,
          // preload가 새로 놓을 수 있는 이름 — 우리 이름 하나만 · Electron · Node 이름 없음
          globals: [
            ...Object.getOwnPropertyNames(globalThis).filter((k) =>
              /^(vso|ipc|electron)/i.test(k)
            ),
            ...["require", "process", "module", "Buffer", "global"].filter(
              (k) => k in globalThis
            ),
          ],
        }
      }, BRIDGE_NAME)
      check(
        JSON.stringify(surface.keys) === JSON.stringify(BRIDGE_FUNCTIONS) &&
          surface.types.every((t) => t === "function") &&
          JSON.stringify(surface.globals) === JSON.stringify([BRIDGE_NAME]),
        `DT-17a 내보낸 것 ${JSON.stringify(surface)}`
      )
      const long = "A".repeat(44)
      const space = marker("dt18 ")
      const results = await a.page.evaluate(
        async ({ long, space }) => {
          const b = globalThis.vsoDesktop
          const tryIt = (f) =>
            f().then(
              (v) => ({ ok: true, v }),
              () => ({ ok: false })
            )
          return {
            number: await tryIt(() => b.saveCredential(123)),
            object: await tryIt(() => b.saveCredential({ v: "x" })),
            long: await tryIt(() => b.saveCredential(long)),
            empty: await tryIt(() => b.saveCredential("")),
            shape: await tryIt(() => b.saveCredential(space)),
            none: await tryIt(() => b.saveCredential()),
            two: await tryIt(() => b.saveCredential("abc", "def")),
            loadArg: await tryIt(() => b.loadCredential("x")),
            clearArg: await tryIt(() => b.clearCredential(1)),
            after: await tryIt(() => b.loadCredential()),
          }
        },
        { long, space }
      )
      const rejected = Object.entries(results).filter(([k]) => k !== "after")
      check(
        rejected.every(([, r]) => !r.ok),
        `DT-18a 틀린 입력이 통과 ${JSON.stringify(results)}`
      )
      check(
        results.after.ok && results.after.v === null,
        `DT-18a 거절 뒤 상태가 바뀜 ${JSON.stringify(results.after)}`
      )
      check(
        a.count("ipc-rejected", (e) => e.reason === "input") ===
          rejected.length,
        `DT-18a 거절 기록 ${a.count("ipc-rejected")}`
      )
      check(
        !a.raw().includes(long) && !a.raw().includes(space),
        "DT-18a 기록에 입력 원문이 찍힘"
      )
      // 허용하지 않은 출처(안내 쪽 — preload는 같은 창이라 붙는다)
      await a.app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].webContents.loadURL(
          "vso-desktop://notice/"
        )
      )
      await a.page.waitForURL(/^vso-desktop:/)
      const fromNotice = await a.page.evaluate(() =>
        globalThis.vsoDesktop.loadCredential().then(
          () => "ok",
          () => "rejected"
        )
      )
      check(
        fromNotice === "rejected" &&
          a.count("ipc-rejected", (e) => e.reason === "origin") === 1,
        `DT-18a 다른 출처 프레임 호출 ${fromNotice}`
      )
      // 하위 프레임(같은 출처 srcdoc iframe — kiosk 문서는 frame-ancestors 'none'이라 끼울 수 없음)에는 preload가 붙지 않는다
      await a.app.evaluate(
        ({ BrowserWindow }, u) =>
          BrowserWindow.getAllWindows()[0].webContents.loadURL(u),
        `${ctx.kioskUrl}/`
      )
      await waitK1(a.page)
      const inFrame = await a.page.evaluate(async () => {
        const f = document.createElement("iframe")
        f.srcdoc = "<p>x</p>"
        document.body.append(f)
        await new Promise((r) => f.addEventListener("load", r, { once: true }))
        return typeof f.contentWindow.vsoDesktop
      })
      check(inFrame === "undefined", `DT-18a iframe에 vsoDesktop ${inFrame}`)
      ctx.note(
        `DT-17a ${BRIDGE_NAME} { ${BRIDGE_FUNCTIONS.join(" · ")} } · DT-18a 거절 입력 ${rejected.length} · 출처 1 · iframe에 없음`
      )
      await a.close()
    },
  },
  {
    id: "DT-19a",
    name: "CSP — 머리글 정책 글 · 위반 0 · 위반 주입 · 머리글 없으면 띄우지 않음",
    async run(ctx) {
      // 게이트: 미리 보기 응답 머리글이 kiosk 함수의 정책 글과 같다(check:headers 꼴)
      const expected = contentSecurityPolicy({})
      for (const path of ["/", "/no-such-path"]) {
        const r = await fetch(`${ctx.kioskUrl}${path}`)
        check(
          r.headers.get("content-security-policy") === expected,
          `DT-19a ${path} 머리글 ${r.headers.get("content-security-policy")}`
        )
      }
      const a = await launch({ kioskUrl: ctx.kioskUrl })
      await waitK1(a.page)
      await watchCsp(a.page)
      await a.page.reload()
      await waitK1(a.page)
      // 체험 단말로 K-2까지(REST · MQTT · 글꼴 · 스타일이 모두 돎)
      await a.page.locator('[data-part="trial-door"]').click()
      await a.page.locator('[data-part="band"]').waitFor({ timeout: 20_000 })
      check(
        JSON.stringify(await cspSeen(a.page)) === "[]",
        `DT-19a 정상 화면에서 CSP 위반 ${JSON.stringify(await cspSeen(a.page))}`
      )
      check(a.errors.length === 0, `DT-19a 콘솔 오류 ${a.errors.join(" · ")}`)
      // 위반 주입 — 다른 출처 스크립트 · 연결 · 그림 · eval
      await a.page.evaluate((other) => {
        const s = document.createElement("script")
        s.src = `${other}/dt19.js`
        document.head.append(s)
        void fetch("https://example.invalid/dt19").catch(() => {})
        const i = document.createElement("img")
        i.src = `${other}/dt19.png`
        document.body.append(i)
        try {
          new Function("return 1")()
        } catch {
          // 막힘
        }
      }, ctx.simUrl)
      const seen = await waitFor(
        "DT-19a 위반 잡힘",
        async () => {
          const v = await cspSeen(a.page)
          return ["script-src-elem", "connect-src", "img-src"].every((d) =>
            v.includes(d)
          )
            ? v
            : false
        },
        { timeout: 5_000 }
      )
      await a.close()
      // 머리글 없는 서버 → 띄우지 않고 안내 쪽(정할 것 5번)
      let hits = 0
      const server = createServer((_req, res) => {
        hits += 1
        res.setHeader("content-type", "text/html; charset=utf-8")
        res.end('<!doctype html><title>x</title><p id="dt19-nocsp">x</p>')
      })
      await new Promise((r) => server.listen(0, "127.0.0.1", r))
      const bare = `http://127.0.0.1:${server.address().port}`
      try {
        const b = await launch({ kioskUrl: bare })
        await b.waitEvent("blocked-no-csp")
        await b.page
          .locator('[data-part="desktop-notice"][data-reason="policy"]')
          .waitFor({ timeout: 10_000 })
        check(
          (await b.page.locator("#dt19-nocsp").count()) === 0 && hits >= 1,
          `DT-19a 머리글 없는 문서가 그려짐(요청 ${hits})`
        )
        ctx.note(
          `DT-19a 위반 주입 잡힘 ${[...new Set(seen)].join(" · ")} · 머리글 없는 서버 요청 ${hits} → 안내 쪽(policy)`
        )
        await b.close()
      } finally {
        await new Promise((r) => server.close(r))
      }
    },
  },
  {
    id: "DT-21a",
    name: "권한 요청 모두 거절",
    async run(ctx) {
      const a = await launch({ kioskUrl: ctx.kioskUrl })
      await waitK1(a.page)
      await a.page.bringToFront()
      const r = await a.page.evaluate(async () => {
        const out = {}
        const name = (e) => (e && e.name) || String(e)
        try {
          await navigator.mediaDevices.getUserMedia({ video: true })
          out.camera = "granted"
        } catch (e) {
          out.camera = name(e)
        }
        try {
          await navigator.mediaDevices.getUserMedia({ audio: true })
          out.microphone = "granted"
        } catch (e) {
          out.microphone = name(e)
        }
        out.geolocation = await new Promise((res) =>
          navigator.geolocation.getCurrentPosition(
            () => res("granted"),
            (e) => res(e.code),
            { timeout: 5000 }
          )
        )
        out.notification = await Notification.requestPermission()
        try {
          await navigator.clipboard.readText()
          out.clipboard = "granted"
        } catch (e) {
          out.clipboard = name(e)
        }
        return out
      })
      // 카메라가 없는 기계는 권한을 묻기 전에 NotFoundError — 그때도 거절. 거절 처리기를 지났는지는 기록으로 본다
      const asked = new Set(
        a.events
          .filter((e) => e.desktop === "permission-denied")
          .map((e) => e.permission)
      )
      check(
        ["media", "geolocation", "notifications"].every((p) => asked.has(p)),
        `DT-21a 거절 처리기 기록 ${[...asked].join(" · ")}`
      )
      check(
        ["NotAllowedError", "NotFoundError"].includes(r.camera) &&
          r.microphone === "NotAllowedError" &&
          r.geolocation === 1 &&
          r.notification === "denied" &&
          r.clipboard === "NotAllowedError",
        `DT-21a 권한 ${JSON.stringify(r)}`
      )
      check(a.app.windows().length === 1, "DT-21a 대화상자 · 창이 생김")
      ctx.note(
        `DT-21a ${JSON.stringify(r)} · 거절 기록 ${a.events
          .filter((e) => e.desktop === "permission-denied")
          .map((e) => e.permission)
          .join(" · ")}`
      )
      await a.close()
    },
  },
]
