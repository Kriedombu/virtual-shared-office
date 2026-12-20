// Render 무료 서버 측정(판정 표 13 DR-13 · DR-14 · DR-15 · DR-16 · DR-20) — 사람이 터미널에서 부르는 명령
// 게이트 · CI에 넣지 않는다(주기적으로 서버를 깨우지 않게 — DR-7). 끝나면 브라우저 · 연결을 모두 닫는다(DR-22)
// 차례(공개 — 약 2시간 15분 · 추정):
//   0. 시작 — 서버를 깨우고 로그인해 세대를 읽는다(서버가 다시 뜨면 세대가 바뀐다 → 잠들었다 깼는지 가르는 신호)
//   A. DR-13 MQTT만 — 연결 하나(Keep Alive 10초마다 PINGREQ) 말고 아무 요청 없이 17분 → 닫고 곧바로 세대를 읽는다
//      한계: 서버는 붙어 있는 동안 토큰(15분)이 만료되면 끊는다(DISCONNECT 0x87) — 토큰을 새로 받으면 HTTP 요청이라 시험이 깨지므로
//      공개 판에서는 15분에 끊겨 「판정 불가」가 나온다(검증기록 13 §11-6 · WebSocket 메시지가 깨워 두는지는 Render 변경 기록 2026-02-24)
//   B. DR-13 보이는 탭 — web 관제 화면(관리자) 하나를 17분 → 닫고 곧바로 세대를 읽는다. 화면이 서버로 보낸 요청을 분마다 센다
//      A · B가 「깨어 있음」이면 그 자리에서 알림(DR-13 「바로 보고」 — 열린 탭 하나가 하루 24시간을 씀)
//   C. DR-14 · DR-20 · DR-16 — web 회의실 화면을 연 채 예약 하나(서버가 잠든 뒤 시작해 끝나는 15분 칸)를 만들고 탭을 숨긴다
//      (헤드리스라 document.visibilityState를 흉내 — 사람이 실제 탭으로 보는 몫은 그대로 남음) → 2분 15초 뒤부터 화면이 보낸 요청 ·
//      열린 WebSocket이 0인지 → 예약 끝 + 1분까지 둔다 → 다시 보이게 → 「로컬 시뮬레이션」 · 「데모가 처음 상태로 돌아갔습니다」 ·
//      「서버 연결」이 처음 보인 때 → 화면 · REST에서 예약이 사라졌는지 · 세대가 바뀌었는지
//   R1-R3. DR-15 — 아무 요청 없이 17분 → 첫 요청부터 첫 200까지 · 세대가 바뀌었으면 잠들었던 것(바뀌지 않은 회는 표본에서 뺌)
// 출력: .measure-runs/<시각>.log(JSON 줄) · <시각>-요약.txt(세션은 요약만 읽음) · 끝에 알림 도우미(MEASURE_NOTIFY · 없으면 홈의
//   .claude/hooks/notify-done.sh — gate-run과 같은 꼴 · 빈 값이면 부르지 않음)
// 사용: pnpm measure:render · 로컬로 짧게(배선 확인 — 로컬 서버는 잠들지 않으니 「깨어 있음」이 맞음) pnpm measure:render --local
//   바꾸기: --idle-min <분>(기본 17 · 로컬 0.3) · --rounds <회>(기본 3 · 로컬 1) · --only a,b,c,r · --server · --web(기본 scripts/deploy/targets.mjs)
import { spawnSync } from "node:child_process"
import { randomUUID } from "node:crypto"
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { parseArgs } from "node:util"

import { APPS, SERVER_URL } from "./deploy/targets.mjs"
import { ROOT } from "./deploy/vercel-config.mjs"
import { load } from "./lib/flow-env.mjs"
import { startLocalPublic } from "./lib/local-public.mjs"
import { login, mqttVerdict, openMqtt, wake } from "./lib/server-probe.mjs"

const MIN = 60_000
const SLOT_MS = 15 * MIN
const SEOUL_MS = 9 * 60 * MIN
const RELEASE_MS = 2.25 * MIN // packages/realtime browser.ts — 숨긴 채 2분이면 연결을 놓음 + 여유
const SLEEP_AFTER_MS = 15 * MIN // Render 무료 — 들어오는 트래픽이 15분 없으면 잠듦(공식 문서)
const STEP_MS = 30_000
const ROOMS = ["room-a", "room-b", "room-c", "room-d"]
const TEXT = {
  local: "로컬 시뮬레이션",
  reset: ["데모가 처음 상태로 돌아갔습니다", "서버가 방금 재시작되어"],
  connected: "서버 연결",
}

const { values } = parseArgs({
  options: {
    local: { type: "boolean" },
    "idle-min": { type: "string" },
    rounds: { type: "string" },
    only: { type: "string" },
    server: { type: "string" },
    web: { type: "string" },
  },
})
const local = values.local === true
const idleMs = Number(values["idle-min"] ?? (local ? "0.3" : "17")) * MIN
const rounds = Number(values.rounds ?? (local ? "1" : "3"))
const only = new Set((values.only ?? "a,b,c,r").split(","))
if (!(idleMs > 0) || !Number.isInteger(rounds) || rounds < 0) {
  console.error("--idle-min은 0보다 큰 수 · --rounds는 0 이상 정수입니다")
  process.exit(2)
}
for (const p of only)
  if (!["a", "b", "c", "r"].includes(p)) {
    console.error(`--only는 a · b · c · r 중에서 고릅니다(받은 것: ${p})`)
    process.exit(2)
  }

// ---------- 기록 ----------
const pad = (v) => String(v).padStart(2, "0")
const stamp = () => {
  const d = new Date()
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}
const runDir = join(ROOT, ".measure-runs")
mkdirSync(runDir, { recursive: true })
const id = stamp()
const logFile = join(runDir, `${id}.log`)
const summaryFile = join(runDir, `${id}-요약.txt`)
const clock = () => new Date().toTimeString().slice(0, 8)
function record(event, fields = {}) {
  appendFileSync(
    logFile,
    `${JSON.stringify({ at: new Date().toISOString(), event, ...fields })}\n`
  )
  console.log(`[${clock()}] ${event} ${JSON.stringify(fields)}`)
}
const notifyPath =
  process.env.MEASURE_NOTIFY ??
  join(homedir(), ".claude", "hooks", "notify-done.sh")
function notify(name, file) {
  if (notifyPath === "" || !existsSync(notifyPath)) return
  spawnSync(notifyPath, [name, file], { stdio: "ignore", timeout: 30_000 })
}
const sec = (ms) =>
  ms === null || ms === undefined ? "—" : `${(ms / 1000).toFixed(1)}초`
const errText = (e) =>
  e instanceof Error ? e.message.split("\n")[0] : String(e)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** 오래 기다림 — 1분마다 남은 시간과 tick()의 값을 적는다 */
async function idle(ms, label, tick) {
  const end = Date.now() + ms
  for (;;) {
    const left = end - Date.now()
    if (left <= 0) return
    await sleep(Math.min(left, MIN))
    record(`${label}-tick`, {
      leftMin: Math.max(0, Math.round((end - Date.now()) / MIN)),
      ...(tick?.() ?? {}),
    })
  }
}

/** 깨우고(첫 요청 → 첫 200) 세대를 읽는다 — 앞 세대와 다르면 그 사이 다시 떴음(잠들었다 깸) */
async function check(label, before) {
  const w = await wake(server)
  const l = await login(server)
  const slept = l.generation !== before
  record(`${label}-check`, { wakeMs: w.ms, tries: w.tries, slept })
  generation = l.generation
  return { wakeMs: w.ms, slept }
}

// ---------- 화면 ----------
/**
 * 페이지가 서버로 보낸 REST 요청 · WebSocket 프레임을 센다(서버로 「들어오는 것」 — Render가 깨어 있는 근거)
 * 열린 WebSocket 수는 판정에 쓰지 않는다 — 문서를 옮기면 옛 연결의 close 사건이 오지 않아 셈이 남았다(잰 것: 관제 → 회의실)
 */
function watchTraffic(page) {
  const origin = new URL(server).origin
  const wsOrigin = origin.replace(/^http/, "ws")
  const t = { requests: [], frames: [] }
  page.on("request", (r) => {
    if (r.url().startsWith(origin)) t.requests.push(Date.now())
  })
  page.on("websocket", (ws) => {
    if (!ws.url().startsWith(wsOrigin)) return
    ws.on("framesent", () => t.frames.push(Date.now()))
  })
  const count = (list, at) => list.filter((x) => x >= at).length
  let mark = Date.now()
  return {
    since: (at) => ({
      requests: count(t.requests, at),
      frames: count(t.frames, at),
    }),
    tick() {
      const from = mark
      mark = Date.now()
      return {
        requests: count(t.requests, from),
        frames: count(t.frames, from),
      }
    },
  }
}

/** 관리자로 들어가 관제 화면이 서버에 붙은 뒤(세션이 저장된 뒤) 필요하면 다른 화면으로 — smoke.mjs browse와 같은 순서 */
async function enterAsAdmin(page, path) {
  const connected = () =>
    page
      .getByText(TEXT.connected, { exact: true })
      .first()
      .waitFor({ timeout: STEP_MS })
  await page.goto(web, { waitUntil: "domcontentloaded" })
  await page
    .getByRole("button", { name: "관리자로 들어가기" })
    .click({ timeout: STEP_MS })
  await connected()
  if (path === undefined) return
  await page.goto(new URL(path, web).href, { waitUntil: "domcontentloaded" })
  await connected()
}

// ---------- 예약 ----------
/** 시각 → `+09:00` ISO(서울은 일광 절약 시간이 없다 · 15분 칸은 UTC와 같은 경계) */
const seoulIso = (t) =>
  `${new Date(t + SEOUL_MS).toISOString().slice(0, 19)}+09:00`

/** at 뒤 첫 15분 칸에 15분 예약 — 겹치면(409) 다른 방 */
async function reserve(at, title) {
  const startMs = Math.ceil(at / SLOT_MS) * SLOT_MS
  const body = (roomId) =>
    JSON.stringify({
      roomId,
      startAt: seoulIso(startMs),
      endAt: seoulIso(startMs + SLOT_MS),
      title,
    })
  const { token } = await login(server)
  for (const roomId of ROOMS) {
    const r = await fetch(`${server}/api/reservations`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        "idempotency-key": randomUUID(),
      },
      body: body(roomId),
    })
    if (r.status === 409) continue
    if (r.status !== 201) throw new Error(`예약 만들기 ${r.status}`)
    const { reservation } = await r.json()
    return { id: reservation.id, roomId, startMs, endMs: startMs + SLOT_MS }
  }
  throw new Error("방 넷 모두 그 칸이 겹침(409)")
}

async function reservationExists(reservationId) {
  const { token } = await login(server)
  const r = await fetch(`${server}/api/reservations`, {
    headers: { authorization: `Bearer ${token}` },
  })
  if (r.status !== 200) throw new Error(`예약 목록 ${r.status}`)
  const { reservations } = await r.json()
  return reservations.some((x) => x.id === reservationId)
}

// ---------- 차례 ----------
const results = []
const errors = []
let generation
let server
let web
let browser

async function phaseMqtt() {
  const before = generation
  const { token } = await login(server)
  const conn = openMqtt(server, token)
  const code = await conn.connack
  if (code !== 0) throw new Error(`CONNACK ${code}`)
  const started = Date.now()
  let dropped = null
  void conn.closed.then((c) => {
    if (!c.byUs) {
      dropped = {
        at: c.at,
        afterMin: ((c.at - started) / MIN).toFixed(1),
        code: c.code,
        serverReason: c.serverReason,
      }
      record("A-dropped", {
        afterMin: dropped.afterMin,
        code: c.code,
        serverReason: c.serverReason,
      })
    }
  })
  await idle(idleMs, "A", () => ({
    ...conn.counts(),
    open: dropped === null,
  }))
  const counts = conn.counts()
  conn.close()
  const c = await check("A", before)
  const v = mqttVerdict({ slept: c.slept, dropped })
  const r = {
    id: "DR-13 MQTT 연결만",
    verdict: v.verdict,
    detail: `${(idleMs / MIN).toFixed(1)}분 · PINGREQ ${counts.pingSent} · PINGRESP ${counts.pingGot} · 서버가 끊은 때 ${dropped === null ? "끊지 않음" : `${dropped.afterMin}분`} · 깨우기 ${sec(c.wakeMs)}`,
    wakeMs: c.slept && dropped === null ? c.wakeMs : null,
  }
  results.push(r)
  if (v.urgent) urgent(r)
}

async function phaseTab() {
  const before = generation
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  })
  let r
  try {
    const page = await context.newPage()
    const traffic = watchTraffic(page)
    await enterAsAdmin(page)
    const started = Date.now()
    await idle(idleMs, "B", traffic.tick)
    r = traffic.since(started)
  } finally {
    await context.close()
  }
  const c = await check("B", before)
  const res = {
    id: "DR-13 보이는 탭(web 관제)",
    verdict: c.slept ? "잠듦" : "깨어 있음",
    detail: `${(idleMs / MIN).toFixed(1)}분 · 화면이 서버로 보낸 REST 요청 ${r.requests}건 · MQTT 프레임 ${r.frames}개 · 깨우기 ${sec(c.wakeMs)}`,
    wakeMs: c.slept ? c.wakeMs : null,
  }
  results.push(res)
  if (!c.slept) urgent(res)
}

async function phaseHidden() {
  const before = generation
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
  })
  // 숨김 흉내 — 실제 visibilitychange처럼 문서에서 창으로 올라가게(bubbles)
  await context.addInitScript(() => {
    let hidden = false
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (hidden ? "hidden" : "visible"),
    })
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => hidden,
    })
    window.__measureHidden = (v) => {
      hidden = v
      document.dispatchEvent(new Event("visibilitychange", { bubbles: true }))
    }
  })
  const title = `측정 예약 ${clock().slice(0, 5)}`
  let made
  const seen = { local: null, reset: null, connected: null }
  let onScreen
  let afterRelease
  try {
    const page = await context.newPage()
    const traffic = watchTraffic(page)
    await enterAsAdmin(page, "/rooms")
    // 잠든 뒤 시작하는 칸: 숨김 + 놓기 + 15분 + 2분 여유(로컬은 잠들지 않으니 1분 뒤 칸)
    const lead = local ? MIN : RELEASE_MS + SLEEP_AFTER_MS + 2 * MIN
    made = await reserve(Date.now() + lead, title)
    record("C-reserved", {
      roomId: made.roomId,
      startAt: seoulIso(made.startMs),
      endAt: seoulIso(made.endMs),
    })
    await page.evaluate(() => window.__measureHidden(true))
    record("C-hidden")
    await idle(RELEASE_MS, "C-release", traffic.tick)
    const releasedAt = Date.now()
    const until = local
      ? releasedAt + idleMs
      : Math.max(releasedAt + idleMs, made.endMs + MIN)
    await idle(until - releasedAt, "C-hidden", traffic.tick)
    afterRelease = traffic.since(releasedAt)
    const shown = Date.now()
    await page.evaluate(() => window.__measureHidden(false))
    record("C-visible")
    // 다시 보이게 한 뒤 글이 처음 보인 때 — 처음 상태 알림 뒤 서버 연결이 보이면 그만(공개 최대 4분 · 로컬 20초)
    const limit = shown + (local ? 20_000 : 4 * MIN)
    while (Date.now() < limit) {
      const text = await page.locator("body").innerText()
      const t = Date.now() - shown
      if (seen.local === null && text.includes(TEXT.local)) seen.local = t
      if (seen.reset === null && TEXT.reset.some((x) => text.includes(x)))
        seen.reset = t
      if (
        seen.reset !== null &&
        seen.connected === null &&
        text.includes(TEXT.connected)
      )
        seen.connected = t
      if (seen.connected !== null) break
      await sleep(500)
    }
    record("C-seen", seen)
    onScreen = (await page.locator("body").innerText()).includes(title)
  } finally {
    await context.close()
  }
  const c = await check("C", before)
  const exists = await reservationExists(made.id)
  results.push({
    id: "DR-14 숨긴 탭(흉내)",
    verdict:
      afterRelease.requests === 0 && afterRelease.frames === 0 && c.slept
        ? "연결을 놓고 잠듦"
        : "확인 필요",
    detail: `숨기고 2분 15초 뒤부터 화면이 보낸 REST 요청 ${afterRelease.requests}건 · MQTT 프레임 ${afterRelease.frames}개 · 세대 ${c.slept ? "바뀜(잠들었다 깸)" : "그대로"}`,
  })
  results.push({
    id: "DR-20 예약 시각을 사이에 둔 수면",
    verdict:
      c.slept && !exists && !onScreen
        ? "시드로 돌아감 · 예약 없음"
        : "확인 필요",
    detail: `예약 ${seoulIso(made.startMs)} - ${seoulIso(made.endMs)} · 세대 ${c.slept ? "바뀜" : "그대로"} · REST에 ${exists ? "있음" : "없음"} · 화면에 ${onScreen ? "있음" : "없음"}`,
  })
  results.push({
    id: "DR-16 다시 보이게 한 뒤 화면",
    verdict:
      seen.reset !== null && seen.connected !== null
        ? "새 세대로 다시 붙음"
        : "확인 필요",
    detail: `「${TEXT.local}」 ${sec(seen.local)} · 처음 상태 알림 ${sec(seen.reset)} · 그 뒤 「${TEXT.connected}」 ${sec(seen.connected)}(다시 보이게 한 때부터)`,
  })
}

async function phaseRound(n) {
  const before = generation
  await idle(idleMs, `R${n}`)
  const c = await check(`R${n}`, before)
  results.push({
    id: `DR-15 깨어나는 시간 ${n}회`,
    verdict: c.slept ? sec(c.wakeMs) : "잠들지 않음(표본에서 뺌)",
    detail: `${(idleMs / MIN).toFixed(1)}분 쉰 뒤 첫 요청 → 첫 200`,
    wakeMs: c.slept ? c.wakeMs : null,
  })
}

function urgent(r) {
  if (local) return
  const file = join(runDir, `${id}-바로보고.txt`)
  writeFileSync(
    file,
    `${r.id}: ${r.verdict} — ${r.detail}\n서버를 깨워 두는 것으로 나옴(DR-13 「바로 보고」). 측정은 계속 돕니다.\n`
  )
  notify("measure:render 바로 보고", file)
}

function writeSummary(env) {
  const lines = [
    `Render 측정 ${id} — ${errors.length === 0 ? "끝" : `오류 ${errors.length}`} · ${local ? "로컬(배선 확인)" : "공개"} · 서버 ${server}`,
    `쉬는 시간 ${(idleMs / MIN).toFixed(1)}분 · 회 ${rounds} · 차례 ${[...only].join(",")} · 시작 세대 → 끝 세대 바뀐 횟수는 각 줄의 「잠듦」`,
    "",
    ...results.map((r) => `${r.id}: ${r.verdict} — ${r.detail}`),
  ]
  const samples = results.filter((r) => r.wakeMs).map((r) => r.wakeMs)
  if (samples.length > 0)
    lines.push(
      "",
      `깨어난 표본 ${samples.length}개(DR-13 · DR-15 줄): ${samples.map(sec).join(" · ")} — 문서 값 「약 1분」과 견줌`
    )
  if (errors.length > 0) lines.push("", ...errors.map((e) => `오류 ${e}`))
  lines.push("", `전체 기록: .measure-runs/${id}.log`, env)
  writeFileSync(summaryFile, `${lines.join("\n")}\n`)
  console.log(`\n${lines[0]}\n요약: .measure-runs/${id}-요약.txt`)
}

async function main() {
  let env
  let stop = async () => {}
  if (local) {
    const e = await startLocalPublic({ outDir: "dist-smoke", log: record })
    server = e.urls.server
    web = e.urls.web
    stop = e.stop
  } else {
    server = (values.server ?? SERVER_URL).replace(/\/+$/, "")
    web = (values.web ?? APPS.web.url).replace(/\/+$/, "")
  }
  const estimate = local
    ? "몇 분"
    : `약 ${Math.round((idleMs * (2 + rounds) + 40 * MIN) / MIN)}분(추정)`
  record("measure-start", {
    mode: local ? "local" : "public",
    server,
    web,
    estimate,
  })
  try {
    const w = await wake(server)
    generation = (await login(server)).generation
    record("start-wake", { wakeMs: w.ms })
    const chromium = await load("playwright", "chromium")
    browser = await chromium.launch()
    const phases = [
      ["a", "A", phaseMqtt],
      ["b", "B", phaseTab],
      ["c", "C", phaseHidden],
      ...Array.from({ length: rounds }, (_, i) => [
        "r",
        `R${i + 1}`,
        () => phaseRound(i + 1),
      ]),
    ]
    for (const [key, name, run] of phases) {
      if (!only.has(key)) continue
      try {
        await run()
      } catch (e) {
        errors.push(`${name}: ${errText(e)}`)
        record(`${name}-error`, { error: errText(e) })
        // 오류 뒤 다음 차례가 앞 세대를 쓰지 않게 다시 읽는다
        generation = (await login(server).catch(() => ({ generation })))
          .generation
      }
    }
  } catch (e) {
    errors.push(`시작: ${errText(e)}`)
  } finally {
    await browser?.close()
    await stop()
    record("measure-end", { errors: errors.length, closed: true })
    env = `Node ${process.version}`
  }
  writeSummary(env)
  notify("measure:render", summaryFile)
  process.exit(errors.length === 0 ? 0 : 1)
}

await main()
