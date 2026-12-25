// 2-3분 웹 시연 녹화를 세션이 찍는다(판정 표 13 DR-54 - DR-56 · 사람이 정할 것 12번 — D-064 · 사용자 「녹화도 네가 해」)
// 차례는 docs/녹화-차례.md 그대로 — 사용자 웹 → 관리자 웹 → 키오스크(서버 연결 모드 · 로컬 `pnpm demo`)
// 1. `node scripts/demo.mjs`를 자식 프로세스로 띄우고(stdin 파이프 — 사람이 치던 번호 60 · 1 · 15 · q를 넣음) 열 주소 셋을 읽는다
// 2. 창 셋 = Playwright 크롬 문맥 셋(1280×800 · 라이트 · 문맥마다 영상). 페이지 위에 녹화 도구만의 커서 · 누름 물결을 얹는다(앱 코드는 그대로)
//    자막(창 이름 + 지금 하는 일)은 앱 화면 아래에 덧붙인 띠에 넣는다 — 화면 위에 얹으면 토스트 · 키오스크 아래 안내를 가렸다(첫 녹화 그림)
// 3. 걸음마다 「보일 것」을 기다려 본다 — 하나라도 안 보이면 실패로 끝낸다(영상을 성공으로 내지 않음)
// 4. 걸음 기록(창 · 시작 · 끝)대로 창 영상에서 구간을 잘라 ffmpeg로 이어 mp4 하나로(창이 바뀌는 곳은 잘라 붙임) · 자막 그림을 띠에 그 구간만 얹음
// 출력: .record-runs/<시각>/ — demo.mp4 · 녹화-조건.txt(DR-56 칸) · 창별 원본 webm · 자막/ 그림 · 걸음.json · 요약.txt(레포에 넣지 않음 — DR-54)
// 올리기 전 녹화 속 글자를 끝까지 보는 확인(DR-55)은 사람 몫이다
// 끝나면 성공 · 실패 모두 알림 도우미 한 번(GATE_NOTIFY · 없으면 홈의 .claude/hooks/notify-done.sh가 있을 때만 — scripts/deploy/eas.mjs와 같은 꼴)
// 백그라운드 실행 없음 — 띄운 demo 자식 · 브라우저는 어떤 실패에도 끝에서 닫는다(레포 CLAUDE.md 「금지 사항」)
import { spawn, spawnSync } from "node:child_process"
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"

import { ROOT, load } from "./lib/flow-env.mjs"
import { ADMIN_KEYS } from "./lib/flow-admin.mjs"
import { DEMO_GUIDE_CLOSED, hideDemoGuides } from "./lib/flow-helpers.mjs"

const FFMPEG = process.env.FFMPEG ?? "/opt/homebrew/bin/ffmpeg"
const SIZE = { width: 1280, height: 800 }
/** 창 셋 — 자막 앞머리에 쓰는 이름 */
export const WINDOWS = {
  web: "사용자 웹",
  admin: "관리자 웹",
  kiosk: "키오스크",
}
const LIGHT = "room-a-light-1"
const WAIT = 20_000
const MIN = 60_000
const SEOUL = 9 * 3_600_000
/** 녹화 길이(DR-54 2-3분) */
const LENGTH = { min: 120, max: 180 }
/** 명령 진행 글(apps/web/src/messages.ts 명령 상태) */
const STATUS_TEXT = {
  sent: "보냄",
  accepted: "접수됨",
  responded: "응답 받음",
  applied: "반영 확인",
}

// ── 순수 함수(scripts/record-demo.test.mjs) ─────────────────────────

/**
 * 걸음 기록 → 자를 구간(초 — 그 창 영상의 처음부터).
 * windows: { [창]: 그 창 페이지를 만든 시각(ms) } · steps: [{ name, window, start, end }](ms) — 걸음 차례 그대로 돌려준다.
 * 끝이 시작보다 앞서거나 · 앞 걸음과 겹치거나(차례가 거꾸로) · 영상이 시작되기 전 구간이면 던진다
 */
export function cutSegments(steps, windows) {
  const out = []
  let prevEnd = -Infinity
  for (const s of steps) {
    const t0 = windows[s.window]
    if (t0 === undefined)
      throw new Error(`걸음 「${s.name}」의 창 ${s.window}에 영상이 없음`)
    if (!(s.end > s.start))
      throw new Error(`걸음 「${s.name}」의 끝이 시작보다 앞서거나 같음`)
    if (s.start < prevEnd)
      throw new Error(`걸음 「${s.name}」이 앞 걸음과 겹치거나 차례가 거꾸로임`)
    if (s.start < t0)
      throw new Error(`걸음 「${s.name}」이 그 창 영상이 시작되기 전에 시작함`)
    prevEnd = s.end
    out.push({
      name: s.name,
      window: s.window,
      from: sec(s.start - t0),
      to: sec(s.end - t0),
    })
  }
  return out
}

const sec = (ms) => Math.round(ms) / 1000

/**
 * 자막 기록 → 이은 영상 위 자막 구간(초). 걸음 구간은 벽시계로 이어져 있어(앞 걸음 끝 = 다음 걸음 시작) 이은 영상의 t = 벽시계 − 첫 걸음 시작이다.
 * events: [{ at, text }](ms · 차례대로) · 빈 글은 자막 없음 · 같은 글이 잇달면 하나로 · 녹화 밖(첫 걸음 앞 · 끝 뒤)은 자름
 */
export function captionTimeline(events, first, last) {
  const out = []
  const sorted = [...events].sort((a, b) => a.at - b.at)
  sorted.forEach((e, i) => {
    const from = Math.max(e.at, first)
    const to = Math.min(sorted[i + 1]?.at ?? last, last)
    if (!e.text || !(to > from)) return
    const prev = out.at(-1)
    if (prev && prev.text === e.text && prev.to === sec(from - first)) {
      prev.to = sec(to - first)
      return
    }
    out.push({ text: e.text, from: sec(from - first), to: sec(to - first) })
  })
  return out
}

/** 자막 띠 높이(앱 화면 아래에 덧붙임 — 앱 글을 가리지 않게) */
export const BAND = 56

/**
 * 구간 → ffmpeg 인자 — 쓰는 창 영상만 입력으로(차례는 처음 쓰는 차례) · 입력마다 쓰는 횟수만큼 split →
 * 구간마다 trim · setpts(0부터) · fps · 크기 → 구간 차례대로 concat → 아래에 자막 띠(BAND)를 덧붙이고 자막 그림을 그 구간에만 얹음 → H.264 · yuv420p mp4.
 * captions: [{ path, from, to }](초 — captionTimeline 꼴에 그림 파일)
 */
export function ffmpegArgs(
  segments,
  videos,
  out,
  { captions = [], fps = 25, crf = 18, size = SIZE, band = BAND } = {}
) {
  if (segments.length === 0) throw new Error("이을 구간이 없음")
  const used = [...new Set(segments.map((s) => s.window))]
  const parts = []
  const labels = new Map()
  used.forEach((w, i) => {
    if (videos[w] === undefined) throw new Error(`창 ${w}의 영상 파일이 없음`)
    const n = segments.filter((s) => s.window === w).length
    const names = Array.from({ length: n }, (_, k) => `${w}${k}`)
    labels.set(w, names)
    parts.push(
      `[${i}:v]setpts=PTS-STARTPTS,split=${n}${names.map((l) => `[${l}]`).join("")}`
    )
  })
  segments.forEach((s, k) => {
    const label = labels.get(s.window).shift()
    parts.push(
      `[${label}]trim=start=${s.from}:end=${s.to},setpts=PTS-STARTPTS,fps=${fps},scale=${size.width}:${size.height},setsar=1[v${k}]`
    )
  })
  parts.push(
    `${segments.map((_, k) => `[v${k}]`).join("")}concat=n=${segments.length}:v=1:a=0,pad=${size.width}:${size.height + band}:0:0:color=0x111318[c0]`
  )
  captions.forEach((c, j) => {
    if (!(c.to > c.from)) throw new Error(`자막 ${j}의 끝이 시작보다 앞섬`)
    parts.push(
      `[c${j}][${used.length + j}:v]overlay=0:${size.height}:enable='between(t,${c.from},${c.to})'[c${j + 1}]`
    )
  })
  parts.push(`[c${captions.length}]format=yuv420p[out]`)
  return [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    ...used.flatMap((w) => ["-i", videos[w]]),
    ...captions.flatMap((c) => ["-i", c.path]),
    "-filter_complex",
    parts.join(";"),
    "-map",
    "[out]",
    "-c:v",
    "libx264",
    "-preset",
    "slow",
    "-crf",
    String(crf),
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    out,
  ]
}

/** 「1시간 뒤의 30분」 — 서버 시각 + 60분을 15분 칸(예약 시각 고르기 — W3-78)으로 올림 · 끝은 30분 뒤(Asia/Seoul) */
export function bookingSlot(nowMs) {
  const q = 15 * MIN
  const start = Math.ceil((nowMs + 60 * MIN) / q) * q
  const end = start + 30 * MIN
  return {
    today: seoulDay(nowMs),
    day: seoulDay(start),
    endDay: seoulDay(end),
    start: seoulHm(start),
    end: seoulHm(end),
  }
}
const seoulDay = (ms) => new Date(ms + SEOUL).toISOString().slice(0, 10)
const seoulHm = (ms) => new Date(ms + SEOUL).toISOString().slice(11, 16)

// ── 페이지 위 커서 · 누름 물결(녹화 도구만 — 앱 코드는 그대로) · 자막은 앱 화면 아래 띠에 ──

/** 문맥 init 스크립트 — html 바로 아래(body 밖 — 대화상자가 body 형제에 거는 inert · aria-hidden에 걸리지 않게)에 얹는다 */
function overlay() {
  if (window.top !== window || window.__recReady) return
  window.__recReady = true
  const state = { x: -50, y: -50 }
  const make = () => {
    const root = document.documentElement
    if (!root) return false
    if (document.getElementById("__rec-cursor")) return true
    const style = document.createElement("style")
    style.textContent = `
#__rec-cursor{position:fixed;left:0;top:0;width:28px;height:28px;z-index:2147483647;pointer-events:none;will-change:transform}
.__rec-ripple{position:fixed;z-index:2147483646;pointer-events:none;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;
  border:3px solid rgba(37,99,235,.95);background:rgba(37,99,235,.2);animation:__rec-ripple .65s ease-out forwards}
@keyframes __rec-ripple{from{transform:scale(.3);opacity:1}to{transform:scale(1.5);opacity:0}}`
    const cursor = document.createElement("div")
    cursor.id = "__rec-cursor"
    cursor.setAttribute("aria-hidden", "true")
    cursor.innerHTML =
      '<svg width="28" height="28" viewBox="0 0 28 28"><path d="M3 2 L3 22 L8.5 17 L12.5 26 L16 24.5 L12 15.8 L19.5 15.8 Z" fill="#fff" stroke="#111" stroke-width="1.6" stroke-linejoin="round"/></svg>'
    root.append(style, cursor)
    draw()
    return true
  }
  const draw = () => {
    const cursor = document.getElementById("__rec-cursor")
    if (cursor)
      cursor.style.transform = `translate(${state.x - 3}px, ${state.y - 2}px)`
  }
  window.__recCursor = (x, y) => {
    state.x = x
    state.y = y
    make()
    draw()
  }
  document.addEventListener(
    "pointermove",
    (e) => window.__recCursor(e.clientX, e.clientY),
    true
  )
  document.addEventListener(
    "pointerdown",
    (e) => {
      make()
      const r = document.createElement("div")
      r.className = "__rec-ripple"
      r.setAttribute("aria-hidden", "true")
      r.style.left = `${e.clientX}px`
      r.style.top = `${e.clientY}px`
      document.documentElement.append(r)
      setTimeout(() => r.remove(), 700)
    },
    true
  )
  if (!make()) {
    const obs = new MutationObserver(() => {
      if (make()) obs.disconnect()
    })
    obs.observe(document, { childList: true, subtree: true })
  }
}

// ── demo 자식 프로세스(사람이 치던 번호를 stdin으로) ──────────────────

function startDemo(log) {
  const child = spawn(process.execPath, ["scripts/demo.mjs"], {
    cwd: ROOT,
    stdio: ["pipe", "pipe", "pipe"],
  })
  let out = ""
  let err = ""
  child.stdout.on("data", (b) => {
    out += b.toString()
  })
  child.stderr.on("data", (b) => {
    err += b.toString()
  })
  const exited = new Promise((done) =>
    child.on("exit", (code, signal) => done(code ?? signal))
  )
  /** from 뒤 출력에서 re가 맞을 때까지 — demo가 먼저 끝나면 던진다 */
  const waitOut = async (re, from, what, timeout = 60_000) => {
    const until = Date.now() + timeout
    for (;;) {
      const m = re.exec(out.slice(from))
      if (m) return m
      if (child.exitCode !== null || child.signalCode !== null)
        throw new Error(
          `demo가 끝남(${child.exitCode ?? child.signalCode}) — ${what} 전 · ${err.slice(-300)}`
        )
      if (Date.now() > until) throw new Error(`demo 출력 시간 초과 — ${what}`)
      await new Promise((r) => setTimeout(r, 100))
    }
  }
  return {
    child,
    waitOut,
    /** 번호 하나 Enter → 응답 줄(「→ …」) · 실패 응답이면 던진다 */
    async key(k, more) {
      const from = out.length
      child.stdin.write(`${k}\n`)
      const m = await waitOut(/→ ([^\n]*)/, from, `번호 ${k} 응답`)
      if (m[1].startsWith("실패")) throw new Error(`번호 ${k} → ${m[1]}`)
      log("key", { key: k, reply: m[1].slice(0, 120) })
      if (more) return waitOut(more, from, `번호 ${k} 응답 뒤 줄`)
      return m
    },
    async close() {
      if (child.exitCode !== null || child.signalCode !== null) return
      if (child.stdin.writable) child.stdin.write("q\n")
      const quit = await Promise.race([
        exited.then(() => true),
        new Promise((r) => setTimeout(() => r(false), 15_000)),
      ])
      if (quit) return
      child.kill("SIGTERM")
      const term = await Promise.race([
        exited.then(() => true),
        new Promise((r) => setTimeout(() => r(false), 5_000)),
      ])
      if (!term) child.kill("SIGKILL")
    },
  }
}

// ── 화면 조작(보이는 움직임) ──────────────────────────────────────

const hold = (ms) => new Promise((r) => setTimeout(r, ms))
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)

/** 창 하나 — 자막은 captions에 (시각 · 글)로 적고 잇기에서 앱 화면 아래 띠에 얹는다(띠가 앱 글 · 토스트 · 키오스크 아래 안내를 가리지 않게) */
function windowOf(page, captions) {
  const pos = { x: SIZE.width / 2, y: SIZE.height / 2 }
  const self = {
    page,
    pos,
    async caption(text) {
      captions.push({ at: Date.now(), text })
      // 새 문서(주소 이동)면 커서를 마지막 자리에 다시 그린다
      await page.evaluate(
        ([x, y]) => window.__recCursor?.(x, y),
        [pos.x, pos.y]
      )
    },
    /** 커서를 x · y로 20걸음에 옮김(사람 손처럼 보이게 — 걸음 사이 16ms) */
    async moveTo(x, y) {
      const from = { ...pos }
      for (let i = 1; i <= 20; i++) {
        const t = ease(i / 20)
        await page.mouse.move(
          from.x + (x - from.x) * t,
          from.y + (y - from.y) * t,
          { steps: 1 }
        )
        await hold(16)
      }
      pos.x = x
      pos.y = y
    },
    /** 요소 상자의 가운데로 옮겨 누름 — 옮기는 동안 자리가 바뀌면 다시 옮김 */
    async press(locator, what) {
      await locator.waitFor({ state: "visible", timeout: WAIT })
      await locator.scrollIntoViewIfNeeded({ timeout: WAIT })
      await hold(150)
      for (let i = 0; i < 4; i++) {
        const b = await locator.boundingBox()
        if (!b) throw new Error(`${what}: 자리를 읽지 못함`)
        const x = b.x + b.width / 2
        const y = b.y + b.height / 2
        if (Math.abs(x - pos.x) < 2 && Math.abs(y - pos.y) < 2) break
        await self.moveTo(x, y)
        await hold(120)
      }
      await page.mouse.down()
      await hold(60)
      await page.mouse.up()
    },
    /** 칸을 눌러 초점을 두고 한 글자씩(약 60ms) */
    async type(locator, text, what, { clear = false } = {}) {
      await self.press(locator, what)
      if (clear) await locator.fill("")
      await locator.pressSequentially(text, { delay: 60 })
    },
  }
  return self
}

/** 보일 것 — 그 요소가 보일 때까지(안 보이면 「보이지 않음」으로 던짐) */
async function see(locator, what, timeout = WAIT) {
  try {
    await locator.first().waitFor({ state: "visible", timeout })
  } catch {
    throw new Error(`보이지 않음 — ${what}`)
  }
}

/** 보일 것 — 페이지 안 조건이 참이 될 때까지 */
async function until(page, what, fn, arg, timeout = WAIT) {
  try {
    await page.waitForFunction(fn, arg, { timeout, polling: 100 })
  } catch {
    throw new Error(`보이지 않음 — ${what}`)
  }
}

/** 고르기(Select)를 마우스로 — 단추를 누르고 목록에서 그 선택지(글이 꼭 같은 것)를 누름 */
async function choose(win, trigger, label, what) {
  await win.press(trigger, `${what} 열기`)
  const list = win.page.getByRole("listbox")
  await see(list, `${what} 목록`)
  const option = list
    .locator('[role="option"]')
    .filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) })
    .first()
  if ((await option.count()) === 0)
    throw new Error(`${what}: 목록에 「${label}」 선택지가 없음`)
  if ((await option.getAttribute("aria-disabled")) === "true")
    throw new Error(`${what}: 「${label}」 선택지가 막혀 있음`)
  await win.press(option, `${what} 「${label}」`)
  await list.waitFor({ state: "detached", timeout: WAIT })
}

// ── 본 흐름 ──────────────────────────────────────────────────────

const git = (args) =>
  spawnSync("/usr/bin/git", args, { cwd: ROOT, encoding: "utf8" }).stdout.trim()

function stampNow() {
  const d = new Date(Date.now() + SEOUL).toISOString()
  return `${d.slice(0, 10)}-${d.slice(11, 19).replaceAll(":", "")}`
}

function finish(code, summaryFile) {
  const notify =
    process.env.GATE_NOTIFY ??
    join(homedir(), ".claude", "hooks", "notify-done.sh")
  if (existsSync(notify))
    spawnSync(notify, ["record:demo", summaryFile], {
      stdio: "ignore",
      timeout: 30_000,
    })
  process.exit(code)
}

async function main() {
  const stamp = stampNow()
  const dir = join(ROOT, ".record-runs", stamp)
  mkdirSync(dir, { recursive: true })
  const started = Date.now()
  const log = (event, fields = {}) =>
    console.log(
      JSON.stringify({
        t: Math.round((Date.now() - started) / 100) / 10,
        event,
        ...fields,
      })
    )
  const summaryFile = join(dir, "요약.txt")
  let demo
  let browser
  const contexts = {}
  const wins = {}
  const created = {}
  const steps = []
  /** 자막 기록 — [{ at, text }](잇기에서 앱 화면 아래 띠로) */
  const captions = []
  const captionFiles = []
  const facts = {}
  let failure
  const recorded = {}

  const onSignal = () => {
    demo?.child.kill("SIGTERM")
    process.exit(130)
  }
  process.once("SIGINT", onSignal)
  process.once("SIGTERM", onSignal)

  try {
    if (!existsSync(FFMPEG)) throw new Error(`ffmpeg가 없음 — ${FFMPEG}`)
    // 1. 서버 · 앱
    demo = startDemo(log)
    const urls = await demo.waitOut(
      /열 주소: 사용자 웹 (\S+) · 관리자 웹 (\S+) · 키오스크 (\S+)/,
      0,
      "열 주소"
    )
    const url = { web: urls[1], admin: urls[2], kiosk: urls[3] }
    log("demo", url)

    const chromium = await load("playwright", "chromium")
    browser = await chromium.launch()
    facts.browser = `Chromium ${browser.version()}(Playwright 크롬 · 헤드리스)`

    // 2. 데워 두기(녹화 밖) — 개발 서버가 첫 요청에 모듈을 변환하는 시간이 녹화에 들지 않게 각 화면을 한 번 연다
    {
      const warm = await browser.newContext({ viewport: SIZE })
      const p = await warm.newPage()
      await p.goto(url.web, { waitUntil: "domcontentloaded" })
      await p.getByRole("button", { name: "관리자로 들어가기" }).click()
      await p.waitForURL(/\/dashboard$/, { timeout: 60_000 })
      for (const path of ["control", "rooms"]) {
        await p.goto(new URL(path, url.web).href, {
          waitUntil: "domcontentloaded",
        })
        await see(
          p.getByText("서버 연결", { exact: true }),
          "데워 두기",
          60_000
        )
      }
      await p.goto(url.admin, { waitUntil: "domcontentloaded" })
      await p.getByRole("button", { name: "관리자로 들어가기" }).click()
      await p.waitForURL(/\/status$/, { timeout: 60_000 })
      await p.goto(new URL("terminals", url.admin).href, {
        waitUntil: "domcontentloaded",
      })
      await see(p.locator('[data-part="issue-open"]'), "데워 두기", 60_000)
      await p.goto(url.kiosk, { waitUntil: "domcontentloaded" })
      await see(p.getByLabel("등록 코드"), "데워 두기", 60_000)
      await warm.close()
      log("warm")
    }

    // 3. 준비 — 번호 60(초기화 · 장애 주입 꺼짐)
    const reset = await demo.key("60", /초기화 회차 (\S+) · 시작 시각 (\S+)/)
    facts.generation = reset[1]
    facts.startedAt = reset[2]
    log("reset", { generation: facts.generation, startedAt: facts.startedAt })

    // 창 셋 — 아직 들어가지 않은 첫 화면
    for (const w of ["web", "admin", "kiosk"]) {
      const context = await browser.newContext({
        viewport: SIZE,
        deviceScaleFactor: 1,
        colorScheme: "light",
        locale: "ko-KR",
        timezoneId: "Asia/Seoul",
        recordVideo: { dir, size: SIZE },
      })
      await context.addInitScript(overlay)
      // 관리자 웹은 A-1 첫 방문에 데모 안내 둘러보기가 열린다(D-083) — 차례 표에 그 걸음이 없어 그날 「오늘 하루 보지 않기」를 누른 브라우저로(키는 apps/admin/src/shell/Tour.tsx DEMO_CARD_KEY · scripts/lib/flow-admin.mjs ADMIN_KEYS.demoGuide)
      if (w === "admin")
        await context.addInitScript(hideDemoGuides, {
          keys: [ADMIN_KEYS.demoGuide],
          prefix: DEMO_GUIDE_CLOSED.prefix,
        })
      const page = await context.newPage()
      created[w] = Date.now()
      contexts[w] = context
      wins[w] = windowOf(page, captions)
      await page.goto(url[w], { waitUntil: "domcontentloaded" })
    }
    await see(
      wins.web.page.getByRole("button", { name: "관리자로 들어가기" }),
      "사용자 웹 첫 화면"
    )
    await see(
      wins.admin.page.getByRole("button", { name: "관리자로 들어가기" }),
      "관리자 웹 첫 화면"
    )
    await see(wins.kiosk.page.getByLabel("등록 코드"), "키오스크 첫 화면")
    for (const w of Object.keys(wins)) await wins[w].caption("")
    await hold(1_000)

    // 4. 차례 — 걸음 시작 시각(차례 표의 시각 칸)까지 앞 걸음 화면을 그대로 둔다(사람이 읽을 틈 · 그 시간은 앞 걸음 구간에 듦)
    const t0 = Date.now()
    let open
    const step = async (at, window, name, text, fn) => {
      const due = t0 + at * 1000
      if (Date.now() < due) await hold(due - Date.now())
      const now = Date.now()
      if (open) steps.push({ ...open, end: now })
      open = { name, window, start: now }
      const win = wins[window]
      await win.caption(text)
      log("step", { at, name, late: Math.round((now - due) / 100) / 10 })
      try {
        await fn(win)
      } catch (e) {
        throw new Error(
          `${name}: ${e instanceof Error ? e.message.split("\n")[0] : e}`
        )
      }
    }
    const web = wins.web
    const webPage = web.page

    await step(
      0,
      "web",
      "0:00 사용자 웹 — 관리자로 들어가기",
      "사용자 웹 — 관리자로 들어갑니다",
      async (win) => {
        await win.press(
          webPage.getByRole("button", { name: "관리자로 들어가기" }),
          "관리자로 들어가기"
        )
        await webPage.waitForURL(/\/dashboard$/, { timeout: WAIT })
        await see(
          webPage.getByText("서버 연결", { exact: true }),
          "「서버 연결」"
        )
        await see(
          webPage.getByText("함께 쓰는 데모", { exact: true }),
          "배지 「함께 쓰는 데모」"
        )
        const drawer = webPage.getByRole("dialog", { name: "데모 안내" })
        await see(drawer, "「데모 안내」 첫 안내 카드")
        await see(
          drawer.getByText(/지원자 개인 데모/),
          "안내 카드의 「지원자 개인 데모」"
        )
        await win.caption(
          "사용자 웹 — 관제 대시보드 · 「서버 연결」 · 「데모 안내」 첫 안내 카드(지원자 개인 데모)"
        )
      }
    )

    await step(
      10,
      "web",
      "0:10 사용자 웹 — 데모 안내를 닫고 수치 카드 · 마지막 갱신",
      "사용자 웹 — 데모 안내를 닫고 수치 카드와 「마지막 갱신」을 봅니다",
      async (win) => {
        const drawer = webPage.getByRole("dialog", { name: "데모 안내" })
        const close = drawer.getByRole("button", { name: /닫기/ }).first()
        if ((await close.count()) > 0) await win.press(close, "데모 안내 닫기")
        else await webPage.keyboard.press("Escape")
        await drawer.waitFor({ state: "detached", timeout: WAIT })
        const line = () =>
          webPage.evaluate(
            () =>
              /1초마다 갱신 · 마지막 갱신 (\d{2}:\d{2}:\d{2})/.exec(
                document.body.textContent ?? ""
              )?.[1] ?? null
          )
        const first = await line()
        if (first === null) throw new Error("보이지 않음 — 「마지막 갱신」")
        // 수치 카드 → 머리의 「마지막 갱신」으로 커서를 옮겨 짚는다
        for (const target of [
          webPage.getByText("전력 사용량", { exact: true }).first(),
          webPage.getByText(/마지막 갱신 \d{2}:\d{2}:\d{2}/).first(),
        ]) {
          const b = await target.boundingBox()
          if (b) await win.moveTo(b.x + b.width / 2, b.y + b.height / 2)
          await hold(1_200)
        }
        await until(
          webPage,
          "「마지막 갱신」이 바뀜(1초마다 갱신)",
          (before) =>
            (/1초마다 갱신 · 마지막 갱신 (\d{2}:\d{2}:\d{2})/.exec(
              document.body.textContent ?? ""
            )?.[1] ?? before) !== before,
          first,
          5_000
        )
      }
    )

    await step(
      20,
      "web",
      "0:20 터미널 — 번호 1(회의실 A 미세먼지 80)",
      "터미널 — 번호 1: 회의실 A 미세먼지를 80으로 넣습니다",
      async (win) => {
        await demo.key("1")
        const fold = webPage.locator('[data-part="anomalies"]')
        const button = fold.getByRole("button", { name: /^이상 목록/ }).first()
        if ((await button.getAttribute("aria-expanded")) !== "true")
          await win.press(button, "이상 목록 펼치기")
        await see(
          fold.locator('[data-part="anomalies-now"]').filter({
            hasText: "회의실 A",
          }),
          "이상 목록의 회의실 A"
        )
        await see(webPage.getByText(/기준을 넘은 값/), "「기준을 넘은 값」")
        await see(
          webPage.locator(
            '[data-part="room"][data-room="room-a"] [data-part="room-exceed"]'
          ),
          "회의실 A 칸 경고"
        )
        // 회의실 A 칸은 첫 화면 아래에 있다 — 칸 머리가 화면 가운데 오도록 부드럽게 내려 경고를 보인다
        await hold(4_000)
        const roomA = webPage.locator('[data-part="room"][data-room="room-a"]')
        await roomA.evaluate((el) =>
          el.scrollIntoView({ block: "center", behavior: "smooth" })
        )
        await until(webPage, "회의실 A 칸 경고가 화면 안", () => {
          const r = document
            .querySelector(
              '[data-part="room"][data-room="room-a"] [data-part="room-exceed"]'
            )
            ?.getBoundingClientRect()
          return r !== undefined && r.top >= 0 && r.bottom <= innerHeight
        })
        await win.caption(
          "사용자 웹 — 이상 목록에 「기준을 넘은 값」 · 회의실 A 칸에 경고"
        )
      }
    )

    await step(
      35,
      "web",
      "0:35 터미널 — 번호 15(조명 응답 3초 늦춤)",
      "터미널 — 번호 15: 회의실 A 조명 1의 기기 응답을 3초 늦춥니다",
      async () => {
        await demo.key("15")
      }
    )

    await step(
      40,
      "web",
      "0:40 사용자 웹 — 도면 제어 → 회의실 A 조명 1 → 전원 Switch 켜기",
      "사용자 웹 — 도면 제어에서 회의실 A 조명 1을 켭니다",
      async (win) => {
        await win.press(
          webPage.getByRole("link", { name: "도면 제어", exact: true }).first(),
          "도면 제어"
        )
        await webPage.waitForURL(/\/control/, { timeout: WAIT })
        // 대시보드에서 내린 자리가 남으면 화면 머리가 가려진다 — 맨 위로 부드럽게
        await webPage.evaluate(() =>
          window.scrollTo({ top: 0, behavior: "smooth" })
        )
        await until(webPage, "도면 제어 맨 위", () => window.scrollY === 0)
        const marker = webPage.locator(
          `[data-part="plan-device"][data-device="${LIGHT}"] [data-part="device-marker"]`
        )
        await see(marker, "도면의 회의실 A 조명 1")
        await see(
          webPage.getByText("서버 연결", { exact: true }),
          "「서버 연결」"
        )
        await win.press(marker, "회의실 A 조명 1")
        const card = webPage.locator(
          `[data-part="device-detail"][data-device="${LIGHT}"]`
        )
        await see(card, "조명 1 기기 카드")
        await until(
          webPage,
          "카드 움직임 끝",
          () =>
            document.querySelector("[data-entering], [data-exiting]") === null
        )
        await hold(400)
        // 그림마다(rAF) 명령 진행 · 기기가 보고한 상태를 적는다 — 그려진 것만 「보였다」고 센다
        await webPage.evaluate((id) => {
          window.__recSeq = []
          const tick = () => {
            const s =
              document
                .querySelector('[data-part="latest-command"]')
                ?.getAttribute("data-status") ?? null
            const d =
              document
                .querySelector(
                  `[data-part="device-detail"][data-device="${id}"] [data-part="detail-reported"]`
                )
                ?.getAttribute("data-power") ?? null
            const last = window.__recSeq.at(-1)
            if (!last || last.s !== s || last.d !== d)
              window.__recSeq.push({ s, d, at: performance.now() })
            if (!window.__recStop) requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
        }, LIGHT)
        await win.press(
          card.locator('[data-part="power-switch"]'),
          "전원 Switch 켜기"
        )
        await until(
          webPage,
          "명령 진행 「반영 확인」",
          () =>
            document
              .querySelector('[data-part="latest-command"]')
              ?.getAttribute("data-status") === "applied",
          undefined,
          15_000
        )
        await hold(300)
        const seq = await webPage.evaluate(() => {
          window.__recStop = true
          return window.__recSeq
        })
        const order = []
        for (const r of seq) if (r.s && order.at(-1) !== r.s) order.push(r.s)
        // 「응답 받음」은 기기가 응답과 보고를 잇달아 보내(simulator devices.ts execute) 한 그림 안에 닿으면 그려지지 않고 건너뛴다
        // (앞으로만 — e2e 23 W2-27 · 응답 받음이 머무는 것은 W2-11 나 · W2-16의 다른 장애). 그려졌으면 접수됨과 반영 확인 사이여야 한다
        const want = ["sent", "accepted", "responded", "applied"]
        const missing = ["sent", "accepted", "applied"].filter(
          (s) => !order.includes(s)
        )
        const idx = want
          .filter((s) => order.includes(s))
          .map((s) => order.indexOf(s))
        if (
          missing.length > 0 ||
          order.some((s) => !want.includes(s)) ||
          idx.some((v, i) => i > 0 && v < idx[i - 1])
        )
          throw new Error(
            `보이지 않음 — 명령 진행 보냄 → 접수됨 → 반영 확인(그려진 차례 ${order.join(" → ")})`
          )
        const acceptedAt = seq.find((r) => r.s === "accepted")?.at
        const afterAccepted = seq.find(
          (r) => r.at > acceptedAt && r.s !== "accepted"
        )?.at
        facts.acceptedMs = Math.round(afterAccepted - acceptedAt)
        if (facts.acceptedMs < 2_000)
          throw new Error(
            `접수됨이 ${facts.acceptedMs}ms만 보임(기대 약 3초 — 번호 15)`
          )
        const powers = []
        for (const r of seq) if (r.d && powers.at(-1) !== r.d) powers.push(r.d)
        if (!(powers.includes("off") && powers.at(-1) === "on"))
          throw new Error(
            `보이지 않음 — 기기가 보고한 상태가 켜짐으로 바뀜(${powers.join(" → ")})`
          )
        facts.commandOrder = order.join(" → ")
        await win.caption(
          `사용자 웹 — 명령 진행 ${order
            .map((s) =>
              s === "accepted"
                ? `${STATUS_TEXT[s]}(약 ${Math.round(facts.acceptedMs / 100) / 10}초)`
                : STATUS_TEXT[s]
            )
            .join(" → ")} · 기기가 보고한 상태가 켜짐으로`
        )
      }
    )

    const clock = await (
      await fetch(new URL("/api/review/clock", url.web))
    ).json()
    const slot = bookingSlot(Date.parse(clock.now))
    if (slot.day !== slot.today || slot.endDay !== slot.today)
      throw new Error(
        `1시간 뒤의 30분(${slot.day} ${slot.start}-${slot.end})이 오늘(${slot.today})을 넘음 — 키오스크 오늘 일정에 보일 수 없어 자정 가까이에는 찍지 않음`
      )
    const range = `${slot.start}-${slot.end}`
    const TITLE = "주간 회의"
    facts.booking = `회의실 C · ${slot.today} ${range} · 「${TITLE}」`

    await step(
      60,
      "web",
      "1:00 사용자 웹 — 회의실 예약 → 예약하기 → 회의실 C",
      `사용자 웹 — 회의실 C를 오늘 ${range}(지금부터 1시간 뒤의 30분)로 예약합니다`,
      async (win) => {
        await win.press(
          webPage
            .getByRole("link", { name: "회의실 예약", exact: true })
            .first(),
          "회의실 예약"
        )
        await webPage.waitForURL(/\/rooms/, { timeout: WAIT })
        await see(webPage.locator('[data-part="rooms-grid"]'), "예약 격자")
        await win.press(
          webPage.locator('[data-part="book"]:visible').first(),
          "예약하기"
        )
        const dialog = webPage.locator('[data-part="book-dialog"]')
        await see(dialog, "예약 대화상자")
        await choose(
          win,
          dialog.locator('[data-part="field-room"] button').first(),
          "회의실 C",
          "방"
        )
        await win.type(
          dialog.getByRole("textbox", { name: "제목" }),
          TITLE,
          "제목",
          { clear: true }
        )
        await choose(
          win,
          dialog.locator('[data-part="field-start-time"] button').first(),
          slot.start,
          "시작 시각"
        )
        await choose(
          win,
          dialog.locator('[data-part="field-end-time"] button').first(),
          slot.end,
          "끝 시각"
        )
        await win.press(
          dialog.getByRole("button", { name: "예약", exact: true }),
          "예약"
        )
        await see(
          webPage
            .locator('[data-slot="toast"]')
            .filter({ hasText: `${range} 회의실 C를 예약했습니다` }),
          `성공 토스트 「${range} 회의실 C를 예약했습니다」`,
          10_000
        )
        await see(
          webPage
            .locator('[data-part="rsv-bar"][data-room="room-c"]')
            .filter({ hasText: TITLE }),
          "표에 회의실 C 예약"
        )
        await win.caption(`사용자 웹 — 예약 성공 · 표에 ${range} 「${TITLE}」`)
      }
    )

    const admin = wins.admin.page
    await step(
      80,
      "admin",
      "1:20 관리자 웹 — 관리자로 들어가기 → 서버 상태",
      "관리자 웹 — 관리자로 들어가 서버 상태를 봅니다",
      async (win) => {
        await win.press(
          admin.getByRole("button", { name: "관리자로 들어가기" }),
          "관리자로 들어가기"
        )
        await admin.waitForURL(/\/status$/, { timeout: WAIT })
        await see(
          admin.getByText("서버 연결", { exact: true }),
          "「서버 연결」"
        )
        await until(
          admin,
          "초기화 회차 · 활성 연결 · 「여기서 바꾼 것」",
          () => {
            const t = document.body.textContent ?? ""
            const tiles = document.querySelector('[data-part="status-tiles"]')
            const conn = [...(tiles?.querySelectorAll("li") ?? [])].find((li) =>
              li.textContent?.startsWith("활성 연결")
            )
            return (
              t.includes("초기화 회차") &&
              /에 시작했습니다/.test(t) &&
              conn !== undefined &&
              /\d/.test(conn.textContent ?? "") &&
              t.includes("여기서 바꾼 것")
            )
          }
        )
        const tiles = admin.locator('[data-part="status-tiles"]')
        const b = await tiles.boundingBox()
        if (b) await win.moveTo(b.x + b.width / 3, b.y + b.height / 2)
        await win.caption(
          "관리자 웹 — 현재 초기화 회차 · 활성 연결 · 「여기서 바꾼 것」 안내"
        )
      }
    )

    let code
    await step(
      90,
      "admin",
      "1:30 관리자 웹 — 단말 → 등록 코드 발급 → 회의실 C",
      "관리자 웹 — 단말 화면에서 회의실 C 문 앞 단말의 등록 코드를 발급합니다",
      async (win) => {
        try {
          await win.press(
            admin.getByRole("link", { name: "단말", exact: true }).first(),
            "단말"
          )
          await admin.waitForURL(/\/terminals$/, { timeout: WAIT })
          await win.press(
            admin.locator('[data-part="issue-open"]'),
            "등록 코드 발급"
          )
          const dialog = admin.locator('[data-part="issue-dialog"]')
          await see(dialog, "등록 코드 발급 대화상자")
          const labelOf = (input) => input.locator("xpath=ancestor::label[1]")
          await win.press(
            labelOf(
              dialog.getByRole("radio", { name: "회의실 C", exact: true })
            ),
            "지정 방 회의실 C"
          )
          const boxes = dialog.getByRole("checkbox")
          const n = await boxes.count()
          if (n === 0) throw new Error("보이지 않음 — 허용 기능")
          for (let i = 0; i < n; i++) {
            const box = boxes.nth(i)
            if (!(await box.isChecked()))
              await win.press(labelOf(box), "허용 기능 켜기")
            for (let k = 0; !(await box.isChecked()); k++) {
              if (k > 50) throw new Error("보이지 않음 — 허용 기능 켜짐")
              await hold(100)
            }
          }
          await win.press(
            dialog.getByRole("button", { name: "코드 만들기" }),
            "코드 만들기"
          )
          const shown = admin.locator(
            '[data-part="code-dialog"] [data-part="code"]'
          )
          await see(shown, "일회용 등록 코드")
          await see(
            admin.locator('[data-part="code-dialog"] [data-part="code-due"]'),
            "등록 코드 남은 시간(10분)"
          )
          code = (await shown.innerText()).trim()
          facts.codeVia = "화면(등록 코드 발급)"
          await win.caption(
            "관리자 웹 — 일회용 등록 코드(10분 · 한 번) — 키오스크 등록 칸에 넣습니다"
          )
        } catch (e) {
          // 차례 문서의 대체 길 — 화면에서 막히면 터미널 50이 같은 단말을 발급(자막으로 그 사실을 보임)
          log("issue-fallback", {
            reason: e instanceof Error ? e.message.split("\n")[0] : String(e),
          })
          await win.caption(
            "터미널 — 화면에서 막혀 번호 50으로 같은 단말(회의실 C · 허용 기능 모두)의 등록 코드를 발급합니다"
          )
          const m = await demo.key("50", /등록 코드 (\S+)/)
          code = m[1]
          facts.codeVia = `터미널 50(화면에서 막힘 — ${e instanceof Error ? e.message.split("\n")[0] : e})`
        }
        if (!code) throw new Error("등록 코드를 얻지 못함")
      }
    )

    const kiosk = wins.kiosk.page
    await step(
      105,
      "kiosk",
      "1:45 키오스크 — 등록 코드 → 등록",
      "키오스크 — 관리자 웹에서 받은 등록 코드로 회의실 C 문 앞 단말을 등록합니다",
      async (win) => {
        await win.type(kiosk.getByLabel("등록 코드"), code, "등록 코드 칸")
        await win.press(
          kiosk.getByRole("button", { name: "등록", exact: true }),
          "등록"
        )
        await see(kiosk.locator('[data-part="band"]'), "문 앞 현황판")
        await until(
          kiosk,
          "현황판 머리 「회의실 C」",
          () =>
            document
              .querySelector('[data-part="room-head"] h2')
              ?.textContent?.trim() === "회의실 C"
        )
        await see(
          kiosk
            .locator('[data-part="schedule-item"]')
            .filter({ hasText: range }),
          `오늘 일정에 사용자 웹에서 만든 예약 ${range}`
        )
        await win.caption(
          `키오스크 — 회의실 C 문 앞 현황판 · 오늘 일정에 사용자 웹에서 만든 ${range} 예약`
        )
      }
    )

    await step(
      120,
      "kiosk",
      "2:00 키오스크 — 지금 예약 30분 → 예약",
      "키오스크 — 「지금 예약 30분」으로 바로 씁니다(제목 기본 「현장 예약」)",
      async (win) => {
        await win.press(
          kiosk.locator(
            '[data-part="door-actions"] [data-part="book"][data-minutes="30"]'
          ),
          "지금 예약 30분"
        )
        const dialog = kiosk
          .locator('[role="dialog"], [role="alertdialog"]')
          .last()
        await see(dialog, "지금 예약 대화상자")
        const title = dialog.getByRole("textbox", { name: "예약 제목" })
        await see(title, "예약 제목 칸")
        if ((await title.inputValue()) !== "현장 예약")
          throw new Error(
            `제목 기본이 「현장 예약」이 아님 — ${await title.inputValue()}`
          )
        await hold(1_200)
        await win.press(
          dialog.getByRole("button", { name: "예약", exact: true }),
          "예약"
        )
        await until(
          kiosk,
          "지금 예약 — 사용 중",
          () =>
            document
              .querySelector('[data-part="band"]')
              ?.getAttribute("data-band") === "busy"
        )
        await see(
          kiosk
            .locator('[data-part="room-head"]')
            .filter({ hasText: "현장 예약" }),
          "지금 예약 「현장 예약」"
        )
        await see(
          kiosk
            .locator('[data-part="schedule-item"]')
            .filter({ hasText: "현장 예약" }),
          "오늘 일정에 더해진 현장 예약"
        )
        await win.caption("키오스크 — 지금 예약 · 오늘 일정에 더해짐")
      }
    )

    await step(
      135,
      "web",
      "2:15 사용자 웹 — 회의실 예약 → 회의실 C",
      "사용자 웹 — 회의실 C를 엽니다. 키오스크에서 만든 예약이 보입니다",
      async (win) => {
        await win.press(
          webPage
            .getByRole("link", { name: "회의실 예약", exact: true })
            .first(),
          "회의실 예약"
        )
        await see(webPage.locator('[data-part="rooms-grid"]'), "예약 격자")
        await win.press(
          webPage
            .locator('[data-part="room-open"][data-room="room-c"]:visible')
            .first(),
          "회의실 C"
        )
        const detail = webPage.locator(
          '[data-part="room-detail"][data-room="room-c"]'
        )
        await see(detail, "회의실 C 상세")
        await see(
          detail
            .locator('[data-part="room-rsv"]')
            .filter({ hasText: "현장 예약" }),
          "키오스크 예약이 「현장 예약」으로 보임"
        )
        await win.caption(
          "사용자 웹 — 키오스크에서 만든 예약이 「현장 예약」으로 보입니다"
        )
      }
    )

    // 2:30 녹화 끝
    const end = t0 + 150_000
    if (Date.now() < end) await hold(end - Date.now())
    steps.push({ ...open, end: Date.now() })
    facts.length = sec(Date.now() - t0)
    log("recorded", { seconds: facts.length })

    // 자막 그림 — 띠(1280×BAND) 하나에 글 한 줄을 같은 브라우저로 그려 둔다(ffmpeg에 drawtext가 없음)
    const timeline = captionTimeline(captions, steps[0].start, steps.at(-1).end)
    const capDir = join(dir, "자막")
    mkdirSync(capDir, { recursive: true })
    const band = await browser.newContext({
      viewport: { width: SIZE.width, height: BAND },
      deviceScaleFactor: 1,
    })
    const bp = await band.newPage()
    for (const [i, c] of timeline.entries()) {
      await bp.setContent(
        `<html><body style="margin:0;background:#111318"><div style="box-sizing:border-box;height:${BAND}px;padding:0 24px;display:flex;align-items:center;color:#fff;font:600 20px/1.3 'Apple SD Gothic Neo','Noto Sans KR',system-ui,sans-serif;white-space:nowrap;overflow:hidden"></div></body></html>`
      )
      await bp.locator("div").evaluate((el, t) => {
        el.textContent = t
      }, c.text)
      const over = await bp
        .locator("div")
        .evaluate((el) => el.scrollWidth > el.clientWidth)
      if (over) throw new Error(`자막이 띠보다 김 — 「${c.text}」`)
      const path = join(capDir, `${String(i).padStart(2, "0")}.png`)
      await bp.screenshot({ path })
      captionFiles.push({ ...c, path })
    }
    await band.close()
  } catch (e) {
    failure = e instanceof Error ? e.message : String(e)
    log("fail", { error: failure.split("\n")[0] })
  } finally {
    // 브라우저 · demo 자식은 어떤 실패에도 닫는다
    for (const [w, ctx] of Object.entries(contexts)) {
      const video = wins[w].page.video()
      await ctx.close().catch(() => {})
      try {
        const from = await video.path()
        const to = join(dir, `${w}.webm`)
        renameSync(from, to)
        recorded[w] = to
      } catch {
        // 영상이 없으면 잇기에서 실패로 잡힌다
      }
    }
    await browser?.close().catch(() => {})
    await demo?.close().catch(() => {})
    log("closed")
  }

  // 5. 잇기 · 기록
  const conditions = () =>
    [
      "웹 시연 녹화 조건(판정 표 13 DR-56 — pnpm record:demo가 적음)",
      `녹화한 날: ${new Date(Date.now() + SEOUL).toISOString().slice(0, 10)}`,
      `커밋 해시(git log -1): ${git(["log", "-1", "--format=%h %s"])}${git(["status", "--porcelain"]) ? " · 작업 트리에 커밋하지 않은 변경 있음" : ""}`,
      "주소: 로컬(pnpm demo)",
      `세 화면의 브라우저 · 판: ${facts.browser ?? "—"} · 창 셋 1280×800 · 라이트 · 영상 ${SIZE.width}×${SIZE.height + BAND}(앱 화면 아래 ${BAND}px 자막 띠)`,
      "장애 주입: 회의실 A 조명 1 응답 3초 늦춤(15)만 — 명령 진행 단계를 보이려고",
      `초기 데이터 판: ${seedVersion()} · 초기화 회차: ${facts.generation ?? "—"}(시작 시각 ${facts.startedAt ?? "—"})`,
      `등록 코드: ${facts.codeVia ?? "—"}`,
      `예약: ${facts.booking ?? "—"}`,
      `명령 진행(그려진 차례): ${facts.commandOrder ?? "—"} · 접수됨 ${facts.acceptedMs ?? "—"}ms`,
      `길이: ${facts.length ?? "—"}초`,
      "녹화 속 글자를 끝까지 본 사람 · 날(DR-55): (사람이 채움)",
      "",
    ].join("\n")

  if (!failure) {
    try {
      if (facts.length < LENGTH.min || facts.length > LENGTH.max)
        throw new Error(`녹화 길이 ${facts.length}초 — 2-3분 밖`)
      const segments = cutSegments(steps, created)
      writeFileSync(
        join(dir, "걸음.json"),
        `${JSON.stringify({ created, steps, segments }, null, 2)}\n`
      )
      const out = join(dir, "demo.mp4")
      const r = spawnSync(
        FFMPEG,
        ffmpegArgs(segments, recorded, out, { captions: captionFiles }),
        { cwd: ROOT, encoding: "utf8" }
      )
      if (r.status !== 0)
        throw new Error(
          `ffmpeg 종료 ${r.status} — ${(r.stderr ?? "").slice(0, 300)}`
        )
      facts.mp4 = `${out} · ${Math.round(statSync(out).size / 1024)}KB`
      writeFileSync(join(dir, "녹화-조건.txt"), conditions())
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e)
    }
  }
  const summary = failure
    ? `record:demo 실패 — ${failure}\n기록: ${dir}\n`
    : `record:demo 끝 — ${facts.mp4}\n${conditions()}`
  writeFileSync(summaryFile, summary)
  if (failure) {
    writeFileSync(
      join(dir, "걸음.json"),
      `${JSON.stringify({ created, steps }, null, 2)}\n`
    )
    console.error(`✗ ${summary}`)
    finish(1, summaryFile)
  }
  console.log(summary)
  finish(0, summaryFile)
}

function seedVersion() {
  const text = readFileSync(join(ROOT, "apps/simulator/src/seed.ts"), "utf8")
  return /^export const SEED_VERSION = "([^"]+)"/m.exec(text)?.[1] ?? "—"
}

if (import.meta.main) await main()
