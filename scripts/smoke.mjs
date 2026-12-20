// 공개 주소 연기 시험(판정 표 13 DR-25 · 사람이 정할 것 8번 — B2B admin `smoke:api` 꼴 [추가]) — 배포 뒤 한 번 · 사람이 부르는 명령
// 게이트 · CI에 넣지 않는다(주기적으로 서버를 깨우지 않게 — DR-7). 끝나면 브라우저 · 연결을 모두 닫고 연 때 · 닫은 때를 적는다(DR-22)
//   1. 깨우기 — 서버 `/api/demo-accounts`가 200이 될 때까지(최대 3분) · 처음 부른 때와 걸린 시간(DR-15 재료)
//   2. 응답 머리글 — 앱 셋(scripts/checks/check-headers.mjs — CSP · 머리글 다섯 · Permissions-Policy · noindex · SPA 되돌림)
//   3. 시험 약속이 닫혀 있음 — scripts/checks/check-review-off.mjs <서버>(DR-8)
//   4. REST — 데모 계정 목록 · 로그인 · `/api/state` 200 · 허용 출처(앱 셋)에 CORS 머리글 · 다른 출처엔 없음
//   5. MQTT over WebSocket — CONNECT(MQTT 5 · 토큰) → CONNACK 0 → DISCONNECT(DR-17)
//   6. 브라우저(chromium) — web 「관리자로 들어가기」 → 관제 · 도면 제어 · 회의실 예약 / admin 「관리자로 들어가기」 → 서버 상태 /
//      kiosk 「문 앞 현황판으로 시작」 → 현황판. 화면마다 「서버 연결」 · 「지원자 개인 데모」가 보이고 CSP 위반 · 페이지 오류 0(DR-9 · DR-11 · DR-23 일부)
// 사용:
//   배포 뒤: `pnpm smoke:public`(= `--public` — 주소는 scripts/deploy/targets.mjs · 다르면 `--web <주소> --admin <주소> --kiosk <주소> --server <Render 주소>`로 덮음)
//   로컬(같은 시험을 이 기계에서 — 배포 전 확인): `pnpm smoke:local` — 공개 배포 꼴 빌드(VITE_SERVER_URL = 로컬 서버 · admin `--mode demo`)를
//     `dist-smoke`에 만들고, 앱마다 vercel.json대로 내는 로컬 정적 서버(서버 출처만 로컬로 바꾼 CSP) · simulator(DEMO_MODE=1 · REVIEW_MODE=0 ·
//     ALLOWED_ORIGINS = 로컬 앱 셋)를 스크립트 안에서 띄우고 끝에 닫는다
import { spawn } from "node:child_process"
import { join } from "node:path"
import { parseArgs } from "node:util"

import { checkHeaders } from "./checks/check-headers.mjs"
import { APPS, SERVER_URL } from "./deploy/targets.mjs"
import { ROOT } from "./deploy/vercel-config.mjs"
import { load } from "./lib/flow-env.mjs"
import { startLocalPublic } from "./lib/local-public.mjs"

const WAKE_LIMIT_MS = 180_000
const STEP_MS = 30_000
const log = (event, fields = {}) =>
  console.log(
    JSON.stringify({ at: new Date().toISOString(), event, ...fields })
  )

/** 서버가 답할 때까지 — 처음 부른 때부터 첫 200까지 */
async function wake(server) {
  const started = Date.now()
  let tries = 0
  for (;;) {
    tries += 1
    try {
      const r = await fetch(`${server}/api/demo-accounts`, {
        signal: AbortSignal.timeout(60_000),
      })
      if (r.status === 200) return { ms: Date.now() - started, tries }
    } catch {
      // 잠든 서버 — 다시
    }
    if (Date.now() - started > WAKE_LIMIT_MS)
      throw new Error(`서버가 ${WAKE_LIMIT_MS / 1000}초 안에 깨지 않음`)
    await new Promise((r) => setTimeout(r, 2_000))
  }
}

/** 시험 약속이 닫혀 있는가 — check-review-off.mjs를 그 주소로 */
function reviewOff(server) {
  return new Promise((done) => {
    const child = spawn(
      process.execPath,
      [join(ROOT, "scripts/checks/check-review-off.mjs"), server],
      { stdio: ["ignore", "pipe", "pipe"] }
    )
    let out = ""
    child.stdout.on("data", (b) => (out += b))
    child.stderr.on("data", (b) => (out += b))
    child.on("exit", (code) => done({ code, out: out.trim() }))
  })
}

/** REST 로그인 · 전체 상태 · CORS */
async function rest(server, origins) {
  const bad = []
  const accounts = await (await fetch(`${server}/api/demo-accounts`)).json()
  const ids = accounts.accounts.map((a) => a.userId)
  if (ids.length < 3) bad.push(`데모 계정 ${ids.length}개(기대 셋 이상)`)
  const login = await fetch(`${server}/api/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ userId: "demo-admin" }),
  })
  if (login.status !== 200) bad.push(`로그인 ${login.status}`)
  const { token } = await login.json()
  const state = await fetch(`${server}/api/state`, {
    headers: { authorization: `Bearer ${token}` },
  })
  if (state.status !== 200) bad.push(`/api/state ${state.status}`)
  const body = await state.json()
  for (const origin of origins) {
    const r = await fetch(`${server}/api/demo-accounts`, {
      headers: { origin },
    })
    if (r.headers.get("access-control-allow-origin") !== origin)
      bad.push(
        `CORS ${origin} → ${r.headers.get("access-control-allow-origin")}`
      )
  }
  const other = await fetch(`${server}/api/demo-accounts`, {
    headers: { origin: "https://not-allowed.example.test" },
  })
  const otherAcao = other.headers.get("access-control-allow-origin")
  if (otherAcao !== null)
    bad.push(`CORS 허용 목록 밖 출처에 ${otherAcao}(기대 없음)`)
  return {
    bad,
    token,
    devices: body.devices?.length,
    generation: body.generation,
  }
}

/** MQTT 5 CONNECT(사용자 이름 vso · 비밀번호 토큰 — packages/realtime client.ts와 같은 꼴) → CONNACK 이유 코드 */
async function mqtt(server, token) {
  const utf8 = (s) => {
    const b = Buffer.from(s, "utf8")
    return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b])
  }
  const body = Buffer.concat([
    utf8("MQTT"),
    Buffer.from([5, 0xc2, 0, 10, 0]), // 판 5 · 사용자 이름 · 비밀번호 · 새로 시작 · Keep Alive 10 · 속성 0
    utf8(""),
    utf8("vso"),
    utf8(token),
  ])
  const len = []
  for (let n = body.length; ;) {
    let byte = n % 128
    n = Math.floor(n / 128)
    if (n > 0) byte |= 128
    len.push(byte)
    if (n === 0) break
  }
  const packet = Buffer.concat([Buffer.from([0x10, ...len]), body])
  const url = `${server.replace(/^http/, "ws")}/mqtt`
  const ws = new WebSocket(url, ["mqtt"])
  ws.binaryType = "arraybuffer"
  try {
    return await new Promise((done, fail) => {
      const timer = setTimeout(
        () => fail(new Error("CONNACK 시간 초과")),
        STEP_MS
      )
      ws.onerror = () => fail(new Error("WebSocket 오류"))
      ws.onopen = () => ws.send(packet)
      // 브로커(aedes)는 패킷을 여러 WebSocket 메시지로 나눠 보낸다(잰 것: 1바이트씩) — 이어 붙여 CONNACK 머리를 읽는다
      let got = Buffer.alloc(0)
      ws.onmessage = (e) => {
        got = Buffer.concat([got, Buffer.from(e.data)])
        if (got[0] !== 0x20)
          return fail(new Error(`CONNACK이 아닌 첫 패킷 ${got[0]}`))
        let i = 1
        while (i < got.length && got[i] & 128) i += 1
        if (got.length < i + 3) return
        clearTimeout(timer)
        ws.send(new Uint8Array([0xe0, 0]))
        done(got[i + 2])
      }
    })
  } finally {
    ws.close()
  }
}

/** 브라우저로 앱 셋 — 화면마다 서버 연결 · 지원자 개인 데모 · CSP 위반 0 */
async function browse(urls) {
  const chromium = await load("playwright", "chromium")
  const browser = await chromium.launch()
  const bad = []
  const seen = []
  try {
    const visit = async (name, base, steps) => {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
      })
      const page = await context.newPage()
      const errors = []
      await page.addInitScript(() => {
        window.__cspViolations = []
        document.addEventListener("securitypolicyviolation", (e) =>
          window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`)
        )
      })
      page.on("pageerror", (e) => errors.push(`페이지 오류 ${e.message}`))
      page.on("console", (m) => {
        if (m.type() === "error" && /Content Security Policy/i.test(m.text()))
          errors.push(`콘솔 CSP ${m.text().slice(0, 200)}`)
      })
      try {
        await page.goto(base, { waitUntil: "domcontentloaded" })
        for (const [label, act] of steps) {
          await act(page)
          await page
            .getByText("서버 연결", { exact: true })
            .first()
            .waitFor({ timeout: STEP_MS })
          // 「지원자 개인 데모」 또는 함께 쓰는 데모 배지 — web W-2 · W-3은 배지 「함께 쓰는 데모」가 늘 보이고 글은 「데모 안내」 서랍 안(아래 층 W1-11 · D-037)
          const text = await page.locator("body").innerText()
          if (!/지원자 개인 데모|함께 쓰는 데모/.test(text))
            bad.push(
              `${name} ${label}: 「지원자 개인 데모」 · 「함께 쓰는 데모」가 보이지 않음`
            )
          seen.push(`${name} ${label}`)
        }
        const csp = await page.evaluate(() => window.__cspViolations)
        for (const v of csp) bad.push(`${name}: CSP 위반 ${v}`)
        for (const e of errors) bad.push(`${name}: ${e}`)
      } catch (e) {
        bad.push(
          `${name}: ${e instanceof Error ? e.message.split("\n")[0] : e}`
        )
      } finally {
        await context.close()
      }
    }
    const enter = (label) => async (page) => {
      await page
        .getByRole("button", { name: label })
        .click({ timeout: STEP_MS })
    }
    const go = (base, path) => async (page) => {
      await page.goto(new URL(path, base).href, {
        waitUntil: "domcontentloaded",
      })
    }
    await visit("web", urls.web, [
      ["관제", enter("관리자로 들어가기")],
      ["도면 제어", go(urls.web, "/control")],
      ["회의실 예약", go(urls.web, "/rooms")],
    ])
    await visit("admin", urls.admin, [
      ["서버 상태", enter("관리자로 들어가기")],
    ])
    await visit("kiosk", urls.kiosk, [
      ["문 앞 현황판", enter("문 앞 현황판으로 시작")],
    ])
  } finally {
    await browser.close()
  }
  return { bad, seen }
}

/** 시험 한 벌 — urls: web · admin · kiosk · server */
async function runSmoke(urls) {
  const failures = []
  const step = async (name, fn) => {
    const started = Date.now()
    try {
      const r = await fn()
      log(name, { ms: Date.now() - started, ...r.fields })
      failures.push(...(r.bad ?? []).map((b) => `${name}: ${b}`))
    } catch (e) {
      failures.push(
        `${name}: ${e instanceof Error ? e.message.split("\n")[0] : e}`
      )
      log(name, { ms: Date.now() - started, error: true })
    }
  }
  await step("wake", async () => ({ fields: await wake(urls.server) }))
  await step("headers", async () => ({
    bad: await checkHeaders(
      ["web", "admin", "kiosk"].map((name) => ({ name, url: urls[name] })),
      urls.server
    ),
  }))
  await step("review-off", async () => {
    const r = await reviewOff(urls.server)
    return { bad: r.code === 0 ? [] : [r.out], fields: { exit: r.code } }
  })
  let token
  await step("rest", async () => {
    const r = await rest(
      urls.server,
      [urls.web, urls.admin, urls.kiosk].map((u) => new URL(u).origin)
    )
    token = r.token
    return {
      bad: r.bad,
      fields: { devices: r.devices, generation: r.generation },
    }
  })
  await step("mqtt", async () => {
    if (token === undefined) return { bad: ["토큰 없음(rest 실패)"] }
    const code = await mqtt(urls.server, token)
    return {
      bad: code === 0 ? [] : [`CONNACK ${code}`],
      fields: { connack: code },
    }
  })
  await step("browser", async () => {
    const r = await browse(urls)
    return { bad: r.bad, fields: { screens: r.seen } }
  })
  return failures
}

/** 로컬 — 공개 배포 꼴 빌드 · 정적 서버 셋 · DEMO_MODE simulator */
async function local() {
  const env = await startLocalPublic({ outDir: "dist-smoke", log })
  try {
    return await runSmoke(env.urls)
  } finally {
    await env.stop()
  }
}

const { values } = parseArgs({
  options: {
    local: { type: "boolean" },
    public: { type: "boolean" },
    web: { type: "string" },
    admin: { type: "string" },
    kiosk: { type: "string" },
    server: { type: "string" },
  },
})
// --public: 주소를 scripts/deploy/targets.mjs에서(따로 준 주소가 앞섬)
if (values.public) {
  for (const name of ["web", "admin", "kiosk"]) values[name] ??= APPS[name].url
  values.server ??= SERVER_URL
}
log("smoke-start", { mode: values.local ? "local" : "public" })
let failures
if (values.local) failures = await local()
else {
  const missing = ["web", "admin", "kiosk", "server"].filter((k) => !values[k])
  if (missing.length > 0) {
    console.error(
      `주소가 빠졌습니다: ${missing.join(" · ")} — --web --admin --kiosk --server를 모두 줍니다(로컬은 --local)`
    )
    process.exit(2)
  }
  const strip = (u) => u.replace(/\/+$/, "")
  failures = await runSmoke({
    web: strip(values.web),
    admin: strip(values.admin),
    kiosk: strip(values.kiosk),
    server: strip(values.server),
  })
}
log("smoke-end", { failures: failures.length, closed: true })
if (failures.length > 0) {
  for (const f of failures) console.error(`✗ ${f}`)
  process.exit(1)
}
console.log("smoke: 통과")
