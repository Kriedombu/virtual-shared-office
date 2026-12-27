// 대량 기기 성능 기록(판정 표 17) — 기기 1,000대 × 1초 갱신을 세 영역(서버 · 실시간 전달 · 브라우저)으로 따로 잰다
// 사용: pnpm perf(빌드 + 승인된 반복) · pnpm perf:pilot(예비 측정 한 번 — PF-1) — 사람이 터미널에서 · 세션은 요약만 읽는다
// · pnpm check:perf(게이트 — 되돌아감을 막는 짧은 검사 PF-35 · 「묶음 + 가상화」 판 한 번 30초 · 받음 → 그려짐 p95와 긴 작업 최대를 정한 값과 견줌 · 넘으면 종료 1)
// - 한 실행 = simulator(검토 모드 · 성능 시드 · 성능 기록기 — scripts/perf/server.mjs) + web 빌드(vite preview) + 크롬 W-1 한 탭(관리자 · 1280 · 서버 연결)
//   셋을 함께 재고 영역마다 따로 적는다(사람이 정할 것 3번 · D-029) — 서버와 브라우저가 같은 맥의 CPU를 나눈다는 것을 조건에 적는다
// - 시간: 맞춤이 끝난 뒤부터 PERF_SECONDS(기본 600) · 앞 PERF_WARM_SECONDS(기본 60)는 데우기 — 판정 값은 데우기 뒤 표본으로(사람이 정할 것 4번)
// - 반복: PERF_RUNS(기본 3 — 사람이 정할 것 8번) · 실행마다 서버 · 브라우저를 새로 띄운다(같은 서버 처음 상태 — PF-4)
// - 판(PF-25): PERF_VARIANTS(본 측정 기본 before,batch,full · 예비 측정 full) — 같은 빌드 하나를 페이지 기록기의 판 값으로 가른다
//   (before = 묶음 처리 전 꼴 · batch = 묶음 처리 · full = 묶음 + 표 가상화 — 앱 `perfHook().variant` · D-072). 판을 번갈아 돈다(1회차 셋 → 2회차 셋 — 맥 상태가 한 판에 몰리지 않게)
// - 무효(PF-8): 벽시계와 단조 시계가 1초 넘게 벌어짐(맥이 잠듦) · 표본 간격이 3초를 넘음 — 무효 실행은 지우지 않고 「무효 — 까닭」으로 남긴다
// - 위반 주입: PERF_END=accepted(전달 구간의 끝을 상태 저장소 반영 직후로 — PF-13) · PERF_RECORD=0(서버 기록 끔 — PF-16 처리량 견줌)
//   · PERF_SERVER_FAIL=exit:<초> | throw:<초>(재기 시작 뒤 서버 프로세스가 끝남 · 잡지 않은 예외 — 실행 실패 기록 확인)
// - 서버 프로세스가 도중에 끝나면 그 실행을 실패로 적고(종료 코드 · 신호 · 시각 · 출력 끝 — .perf-runs/<시각>-실행<n>-<판>-서버.log) 다음 실행으로 간다
//   (20261228-004643 — 서버가 먼저 끝났는데 실행기가 닫힌 채널에 보내다 죽어 까닭을 잃은 일)
// 출력: .perf-runs/<시각>.json(실행마다 모든 표본) · <시각>-요약.txt · 끝에 알림 도우미(notify-done.sh — gate-run과 같은 꼴)
// 백그라운드 실행 없음 — 띄운 것은 모두 이 스크립트 안에서 닫는다(레포 CLAUDE.md 「금지 사항」)
import { execSync, fork, spawnSync } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { cpus, homedir, platform, release, totalmem } from "node:os"
import { join } from "node:path"
import { performance } from "node:perf_hooks"

import { load, ROOT, startPreview } from "./lib/flow-env.mjs"
import {
  DEMO_GUIDE_CLOSED,
  hideDemoGuides,
  signIn,
} from "./lib/flow-helpers.mjs"
import {
  clockDrift,
  distribution,
  droppedFrames,
  frameLength,
  growth,
  maxAfter,
  SLEEP_LIMIT_MS,
  worstWindow,
} from "./lib/perf-stats.mjs"

const PILOT = process.argv.includes("--pilot")
const GATE = process.argv.includes("--gate")
// 게이트 값(PF-35 — 사람이 정할 것 8번 권고 「값은 PF-25 뒤」): PF-25 「묶음 + 가상화」 가장 나쁜 실행 그려짐 p95 123.0ms · 긴 작업 가장 긴 것 57ms
// · 「전」은 p95 1,689ms · 긴 작업 p50 639ms → 기기 차이(CI 리눅스 2코어)를 넉넉히 두고 전 꼴은 확실히 걸리는 값 · 값 승인은 협업 요청 C-117
const GATE_PAINT_P95_MS = Number(process.env.PERF_GATE_PAINT_P95 ?? 300)
const GATE_LONGTASK_MAX_MS = Number(process.env.PERF_GATE_LONGTASK_MAX ?? 250)
const RUNS = PILOT || GATE ? 1 : Number(process.env.PERF_RUNS ?? 3)
const VARIANT_NAMES = {
  before: "전(PF-22 — 묶음 처리 없음)",
  batch: "묶음(PF-23)",
  full: "묶음 + 가상화(PF-24)",
}
const VARIANTS = (
  process.env.PERF_VARIANTS ?? (PILOT || GATE ? "full" : "before,batch,full")
)
  .split(",")
  .map((v) => v.trim())
  .filter(Boolean)
for (const v of VARIANTS)
  if (!(v in VARIANT_NAMES))
    throw new Error(
      `PERF_VARIANTS의 「${v}」를 모릅니다 — ${Object.keys(VARIANT_NAMES).join(" · ")}`
    )
const SECONDS = Number(process.env.PERF_SECONDS ?? (GATE ? 30 : 600))
const WARM = Number(process.env.PERF_WARM_SECONDS ?? (GATE ? 5 : 60))
const VIEWPORT = { width: 1280, height: 800 }
const HEAP_EVERY_S = 10
const GAP_LIMIT_S = 3

const pad = (v) => String(v).padStart(2, "0")
const stamp = () => {
  const d = new Date()
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}
const runDir = join(ROOT, ".perf-runs")
mkdirSync(runDir, { recursive: true })
const id = stamp()
const jsonFile = join(runDir, `${id}.json`)
const summaryFile = join(runDir, `${id}-요약.txt`)
const clock = () => new Date().toTimeString().slice(0, 8)
const say = (s) => console.log(`[${clock()}] ${s}`)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const notifyPath =
  process.env.PERF_NOTIFY ??
  join(homedir(), ".claude", "hooks", "notify-done.sh")
function notify(file) {
  // 게이트는 gate:run이 끝에 한 번 알림(D-047) — 단계마다 울리지 않음
  if (GATE || notifyPath === "" || !existsSync(notifyPath)) return
  spawnSync(notifyPath, [PILOT ? "perf:pilot" : "perf", file], {
    stdio: "ignore",
    timeout: 30_000,
  })
}
const sh = (cmd) => {
  try {
    return execSync(cmd, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
  } catch {
    return ""
  }
}

// ── 페이지 기록기 — 측정 때만 심는다(앱은 `globalThis.__vsoPerf`가 있을 때만 알린다 — apps/web/src/dashboard/measure.ts) ──
// 받음 → 화면에 넘김 → 커밋 → rAF 안 rAF(그려짐 — W1-48과 같은 재는 법) · rAF 간격 · 긴 작업. 표본은 고정 크기 버퍼(재는 동안 늘지 않게 — PF-16)
function pageProbe(variant) {
  const CAP = 1_500_000
  const latency = new Float64Array(CAP)
  const frames = new Float64Array(200_000)
  let nLat = 0
  let nFrame = 0
  let overflow = 0
  let on = false
  // 받았으나 아직 적용 전 → 적용됨(다음 화면 넘김에 실림)
  let pending = []
  let ready = []
  const batches = []
  let lastFrame = 0
  const longtasks = []
  const tick = (t) => {
    if (on && lastFrame !== 0 && nFrame < frames.length)
      frames[nFrame++] = t - lastFrame
    lastFrame = t
    requestAnimationFrame(tick)
  }
  requestAnimationFrame(tick)
  new PerformanceObserver((list) => {
    if (!on) return
    for (const e of list.getEntries()) longtasks.push(e.duration)
  }).observe({ type: "longtask", buffered: false })
  const marks = {}
  globalThis.__vsoPerf = {
    // 앱이 처음 그릴 때 읽는 판(apps/web `perfHook().variant`)
    variant,
    received() {
      if (on) pending.push(performance.now())
    },
    applied() {
      if (!on || pending.length === 0) return
      for (const t of pending) ready.push(t)
      pending = []
    },
    published(state) {
      if (!on || ready.length === 0) return
      batches.push({ state, times: ready })
      ready = []
    },
    committed(state) {
      if (!on) return
      const i = batches.findIndex((b) => b.state === state)
      if (i < 0) return
      // React가 건너뛴 앞 상태의 받음도 이 커밋에 함께 그려졌다
      const taken = batches.splice(0, i + 1)
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const painted = performance.now()
          for (const b of taken)
            for (const r of b.times) {
              if (nLat < CAP) latency[nLat++] = painted - r
              else overflow += 1
            }
        })
      )
    },
    begin() {
      on = true
      nLat = 0
      nFrame = 0
      overflow = 0
      pending = []
      ready = []
      batches.length = 0
      longtasks.length = 0
      marks.begin = { wall: Date.now(), mono: performance.now() }
    },
    warm() {
      marks.warm = { lat: nLat, frame: nFrame, longtask: longtasks.length }
    },
    end() {
      on = false
      marks.end = { wall: Date.now(), mono: performance.now() }
      return {
        latency: Array.from(latency.subarray(0, nLat)),
        frames: Array.from(frames.subarray(0, nFrame)),
        longtasks: [...longtasks],
        overflow,
        marks,
        waitingBatches: batches.length,
      }
    },
  }
}

// ── 서버 프로세스 ──────────────────────────────────────────────────

// 서버 출력(표준 출력 · 오류)은 끝 OUTPUT_TAIL 바이트만 붙든다 — 재는 동안 메모리가 늘지 않게
const OUTPUT_TAIL = 64 * 1024

function startServerProcess() {
  const child = fork(join(ROOT, "scripts/perf/server.mjs"), [], {
    cwd: ROOT,
    env: { ...process.env, DEMO_MODE: "" },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
  })
  let output = ""
  const keep = (b) => {
    output = (output + b.toString()).slice(-OUTPUT_TAIL)
  }
  child.stdout.on("data", keep)
  child.stderr.on("data", keep)
  let exit
  const exited = new Promise((done) =>
    child.on("exit", (code, signal) => {
      exit = { code, signal, at: new Date().toISOString() }
      done(exit)
    })
  )
  // 닫힌 채널에 보내면 자식이 'error'를 낸다 — 듣지 않으면 실행기가 통째로 죽고 까닭이 사라진다
  child.on("error", () => {})
  const failure = () => {
    const why =
      exit === undefined
        ? "서버 프로세스와 연결이 끊김(종료 전)"
        : `서버 프로세스가 끝남(코드 ${exit.code ?? "없음"} · 신호 ${exit.signal ?? "없음"} · ${exit.at})`
    // 요약 줄에는 오류 줄(잡지 않은 예외의 「Error: …」)을 — 없으면 출력 끝 세 줄
    const lines = output.split("\n").filter((l) => l.trim() !== "")
    const tail =
      lines.findLast((l) => /^\s*\w*Error\b/.test(l)) ??
      lines.slice(-3).join(" / ")
    const e = new Error(tail ? `${why}: ${tail.slice(-400)}` : why)
    e.server = { exit: exit ?? null, output }
    return e
  }
  // 끊김을 안 뒤 종료 까닭(코드 · 신호)이 닿을 때까지 잠깐 기다려 함께 적는다
  const failSoon = async () => {
    await Promise.race([exited, sleep(2000)])
    return failure()
  }
  const next = (type) =>
    new Promise((done, fail) => {
      const on = (m) => {
        if (m?.type !== type) return
        child.off("message", on)
        done(m)
      }
      child.on("message", on)
      void exited.then(() => fail(failure()))
    })
  return {
    child,
    next,
    send: (type) =>
      new Promise((done, fail) => {
        if (!child.connected) return void failSoon().then(fail)
        child.send({ type }, (e) => (e ? void failSoon().then(fail) : done()))
      }),
    // 재는 동안 서버가 살아 있는지 — 끝났으면 그 자리에서 실행을 멈춘다(남은 시간을 헛되이 재지 않게)
    alive() {
      if (exit !== undefined || !child.connected) throw failure()
    },
    async close() {
      if (exit !== undefined) return
      if (child.connected) child.send({ type: "close" })
      else child.kill("SIGTERM")
      const t = setTimeout(() => child.kill("SIGTERM"), 10_000)
      await exited
      clearTimeout(t)
    },
  }
}

// ── 한 실행 ───────────────────────────────────────────────────────

async function oneRun(n, variant, chromium) {
  const server = startServerProcess()
  const { port } = await server.next("listening")
  const simUrl = `http://127.0.0.1:${port}`
  const preview = await startPreview(simUrl)
  const browser = await chromium.launch()
  const context = await browser.newContext({
    viewport: VIEWPORT,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
  })
  // 첫 안내를 그날 보지 않게(저장소를 못 쓰면 열린 채 — 재는 화면은 같다)
  await context.addInitScript(hideDemoGuides, {
    keys: [DEMO_GUIDE_CLOSED.key],
    prefix: DEMO_GUIDE_CLOSED.prefix,
  })
  await context.addInitScript(pageProbe, variant)
  const page = await context.newPage()
  try {
    // 화면 재생률 — 부하가 걸리기 전(로그인 화면)에 2초 동안 rAF 간격을 잰다(사람이 정할 것 5번 · 1번 「화면 재생률과 한 프레임 길이를 함께 적고」)
    await page.goto(`${preview.url}/`)
    const refresh = await page.evaluate(
      () =>
        new Promise((done) => {
          const gaps = []
          let last = 0
          const until = performance.now() + 2000
          const step = (t) => {
            if (last !== 0) gaps.push(t - last)
            last = t
            if (t < until) requestAnimationFrame(step)
            else done(gaps)
          }
          requestAnimationFrame(step)
        })
    )
    say(`실행 ${n}: 로그인 · W-1 맞춤 기다림`)
    await signIn(page, preview.url, "admin")
    const cdp = await context.newCDPSession(page)
    await cdp.send("Performance.enable")
    const metrics = async () => {
      const { metrics: m } = await cdp.send("Performance.getMetrics")
      return Object.fromEntries(m.map((x) => [x.name, x.value]))
    }
    const heap = []
    const started = { wall: Date.now(), mono: performance.now() }
    await server.send("begin")
    await page.evaluate(() => globalThis.__vsoPerf.begin())
    const m0 = await metrics()
    let mWarm
    say(`실행 ${n}: 재는 중 ${SECONDS}초(데우기 ${WARM}초)`)
    for (let s = HEAP_EVERY_S; s <= SECONDS; s += HEAP_EVERY_S) {
      const target = started.mono + s * 1000
      if (WARM > s - HEAP_EVERY_S && WARM <= s) {
        await sleep(Math.max(0, started.mono + WARM * 1000 - performance.now()))
        server.alive()
        await server.send("warm")
        await page.evaluate(() => globalThis.__vsoPerf.warm())
        mWarm = await metrics()
      }
      await sleep(Math.max(0, target - performance.now()))
      server.alive()
      const m = await metrics()
      heap.push({
        t: s,
        heapMb: m.JSHeapUsedSize / 1024 / 1024,
        taskS: m.TaskDuration,
      })
      if (s % 60 === 0) say(`실행 ${n}: ${s}초`)
    }
    const page1 = await page.evaluate(() => globalThis.__vsoPerf.end())
    const m1 = await metrics()
    server.alive()
    const result = server.next("result")
    await server.send("end")
    const srv = await result
    const ended = { wall: Date.now(), mono: performance.now() }
    return {
      run: n,
      variant,
      started,
      ended,
      server: srv,
      page: page1,
      refresh,
      cdp: { m0, mWarm: mWarm ?? m0, m1, heap },
      chrome: browser.version(),
    }
  } finally {
    await context.close().catch(() => {})
    await browser.close().catch(() => {})
    await preview.stop().catch(() => {})
    await server.close()
  }
}

// ── 셈 ────────────────────────────────────────────────────────────

function analyse(r) {
  const s = r.server
  const p = r.page
  const invalid = []
  const runnerDrift = clockDrift({
    wallStart: r.started.wall,
    wallEnd: r.ended.wall,
    monoStart: r.started.mono,
    monoEnd: r.ended.mono,
  })
  const serverDrift = clockDrift(s.clock)
  const pageDrift = clockDrift({
    wallStart: p.marks.begin.wall,
    wallEnd: p.marks.end.wall,
    monoStart: p.marks.begin.mono,
    monoEnd: p.marks.end.mono,
  })
  for (const [who, d] of [
    ["실행기", runnerDrift],
    ["서버", serverDrift],
    ["페이지", pageDrift],
  ])
    if (d > SLEEP_LIMIT_MS)
      invalid.push(
        `${who} 벽시계 · 단조 시계 차이 ${Math.round(d)}ms(맥이 잠듦 추정)`
      )
  const maxGap = Math.max(...s.samples.map((x) => x.dt))
  if (maxGap > GAP_LIMIT_S) invalid.push(`서버 표본 간격 최대 ${maxGap}초`)

  const warmS = WARM
  const after = s.samples.filter((x) => x.t >= warmS)
  const sum = (k) => after.reduce((a, x) => a + x[k], 0)
  const secs = after.reduce((a, x) => a + x.dt, 0)
  const frames = p.frames.slice(p.marks.warm?.frame ?? 0)
  const frameMs = frameLength(r.refresh)
  const longtasks = p.longtasks.slice(p.marks.warm?.longtask ?? 0)
  const lt = distribution(longtasks)
  const wallS = (r.ended.mono - r.started.mono) / 1000
  const taskWarm = r.cdp.m1.TaskDuration - r.cdp.mWarm.TaskDuration
  const browserSecs = SECONDS - WARM
  return {
    invalid,
    server: {
      perSecond: {
        emitted: sum("emitted") / secs,
        accepted: sum("accepted") / secs,
        rejected: sum("rejected") / secs,
        written: sum("written") / secs,
      },
      backlogMax: maxAfter(s.samples, "backlog", warmS),
      unwrittenMax: maxAfter(s.samples, "unwritten", warmS),
      bufMax: maxAfter(s.samples, "bufMax", warmS),
      eldP99Max: maxAfter(s.samples, "eldP99", warmS),
      eldMax: maxAfter(s.samples, "eldMax", warmS),
      cpu: distribution(after.map((x) => x.cpuPct)),
      heap: growth(s.samples, "heapMb", SECONDS),
      rss: growth(s.samples, "rssMb", SECONDS),
      heapEndMb: s.samples.at(-1)?.heapMb,
      rssEndMb: s.samples.at(-1)?.rssMb,
    },
    delivery: { ...s.latency, end: s.end },
    browser: {
      paint: {
        ...distribution(p.latency.slice(p.marks.warm?.lat ?? 0)),
        overflow: p.overflow,
        waitingBatches: p.waitingBatches,
      },
      frames: {
        ...droppedFrames(frames, frameMs),
        worst60s: worstWindow(frames, frameMs),
      },
      longtasks: {
        count: lt.count,
        totalMs: longtasks.reduce((a, b) => a + b, 0),
        p50: lt.p50,
        max: lt.max,
      },
      mainThreadPct: (taskWarm / browserSecs) * 100,
      heap: growth(
        r.cdp.heap.map((h) => ({ t: h.t, heapMb: h.heapMb })),
        "heapMb",
        SECONDS
      ),
      heapStartMb: r.cdp.m0.JSHeapUsedSize / 1024 / 1024,
      heapEndMb: r.cdp.m1.JSHeapUsedSize / 1024 / 1024,
    },
    wallS,
  }
}

const f1 = (v) => (v === null || v === undefined ? "—" : Number(v).toFixed(1))
const f0 = (v) =>
  v === null || v === undefined
    ? "—"
    : Math.round(Number(v)).toLocaleString("en-US")
const pct = (g) =>
  g === null || g?.percent === null || g === undefined
    ? "—"
    : `${f1(g.early)} → ${f1(g.late)}(${g.percent >= 0 ? "+" : ""}${f1(g.percent)}%)`

function summaryLines(conditions, results) {
  const lines = []
  const valid = results.filter((r) => r.a.invalid.length === 0)
  lines.push(
    `성능 기록 ${PILOT ? "예비 측정(PF-1)" : "본 측정"} · 실행 ${results.length}(유효 ${valid.length}) · 커밋 ${conditions.commit} · ${new Date().toISOString()}`,
    `전체 기록: .perf-runs/${id}.json`,
    "",
    "조건(PF-4 — 전후 · 세 영역 모두 같은 값이어야 같은 표에 견줌)",
    ...Object.entries(conditions).map(([k, v]) => `  ${k}: ${v}`),
    ""
  )
  for (const r of results) {
    const a = r.a
    lines.push(
      `── 실행 ${r.run} · ${VARIANT_NAMES[r.variant]}${a.invalid.length ? ` — 무효: ${a.invalid.join(" · ")}` : ""} (벽시계 ${f1(a.wallS)}초)`,
      "서버(PF-9 - PF-12 · 데우기 뒤)",
      `  초당 낸 보고 ${f1(a.server.perSecond.emitted)} · 받아들임 ${f1(a.server.perSecond.accepted)} · 거절 ${f1(a.server.perSecond.rejected)} · 구독자에게 다 씀 ${f1(a.server.perSecond.written)}`,
      `  쌓임 최대: 서버 안 보고 ${f0(a.server.backlogMax)} · 아직 못 쓴 상태 이벤트 ${f0(a.server.unwrittenMax)} · 연결 쓰기 버퍼 ${f0(a.server.bufMax)}바이트`,
      `  사건 고리 늦음: 초마다 p99의 최대 ${f1(a.server.eldP99Max)}ms · 최대 ${f1(a.server.eldMax)}ms`,
      `  CPU(한 코어 = 100%) p50 ${f1(a.server.cpu.p50)}% · p95 ${f1(a.server.cpu.p95)}% · 최대 ${f1(a.server.cpu.max)}%`,
      `  heapUsed 2-4분 평균 → 마지막 3분 평균(MB) ${pct(a.server.heap)} · rss ${pct(a.server.rss)} · 끝 heap ${f1(a.server.heapEndMb)} · rss ${f1(a.server.rssEndMb)}`,
      `실시간 전달(PF-13 - PF-15 · 받음 → ${a.delivery.end === "written" ? "구독자 연결에 다 씀" : "상태 저장소 반영 직후(위반 주입)"} · 데우기 뒤)`,
      `  표본 ${f0(a.delivery.count)} · p50 ${f1(a.delivery.p50)}ms · p95 ${f1(a.delivery.p95)}ms · p99 ${f1(a.delivery.p99)}ms · 최대 ${f1(a.delivery.max)}ms${a.delivery.overflow ? ` · 버림 ${a.delivery.overflow}` : ""}`,
      "브라우저(PF-17 - PF-21 · W-1 · 관리자 · 데우기 뒤)",
      `  받음 → 그려짐 표본 ${f0(a.browser.paint.count)} · p50 ${f1(a.browser.paint.p50)}ms · p95 ${f1(a.browser.paint.p95)}ms · p99 ${f1(a.browser.paint.p99)}ms · 최대 ${f1(a.browser.paint.max)}ms${a.browser.paint.overflow ? ` · 버림 ${a.browser.paint.overflow}` : ""}`,
      `  한 프레임(부하 전 로그인 화면 2초 · rAF 간격 중앙값) ${f1(a.browser.frames.frameMs)}ms · 떨어뜨린 프레임 ${f0(a.browser.frames.dropped)} / 기대 ${f0(a.browser.frames.expected)} = ${f1(a.browser.frames.ratio * 100)}% · 가장 나쁜 60초 창 ${a.browser.frames.worst60s ? `${f1(a.browser.frames.worst60s.ratio * 100)}%` : "—"}`,
      `  긴 작업 ${f0(a.browser.longtasks.count)}개 · 합 ${f1(a.browser.longtasks.totalMs / 1000)}초 · p50 ${f1(a.browser.longtasks.p50)}ms · 가장 긴 것 ${f1(a.browser.longtasks.max)}ms`,
      `  주 스레드 작업 시간 ${f1(a.browser.mainThreadPct)}%(CDP TaskDuration) · JS 힙(MB) ${pct(a.browser.heap)} · 시작 ${f1(a.browser.heapStartMb)} · 끝 ${f1(a.browser.heapEndMb)}`,
      ""
    )
  }
  lines.push(...compareLines(valid))
  lines.push(
    GATE
      ? gateVerdict(valid, results)
      : PILOT
        ? "판정: 예비 측정은 통과 · 실패를 가리지 않는다(PF-1) — 이 값을 근거로 기준 · 반복 횟수를 승인받는다(PF-2)"
        : "판정: 승인된 기준(PF-2 · 결정 기록)과 견준다 — 기준을 낮춰 통과시키지 않는다(PF-3)"
  )
  return lines
}

/** 게이트 판정(PF-35) — 유효 실행 모두가 값 안이어야 통과 · 무효 실행이 있으면 실패(재지 못한 것을 통과로 두지 않음) */
function gateFailures(valid, all) {
  const out = []
  if (valid.length === 0 || valid.length !== all.length)
    out.push(`유효 실행 ${valid.length} / ${all.length}`)
  for (const r of valid) {
    const p95 = r.a.browser.paint.p95
    const lt = r.a.browser.longtasks.max ?? 0
    if (!(typeof p95 === "number" && p95 <= GATE_PAINT_P95_MS))
      out.push(
        `${VARIANT_NAMES[r.variant]} 받음 → 그려짐 p95 ${f1(p95)}ms > ${GATE_PAINT_P95_MS}ms`
      )
    if (lt > GATE_LONGTASK_MAX_MS)
      out.push(
        `${VARIANT_NAMES[r.variant]} 긴 작업 가장 긴 것 ${f1(lt)}ms > ${GATE_LONGTASK_MAX_MS}ms`
      )
  }
  return out
}

function gateVerdict(valid, all) {
  const bad = gateFailures(valid, all)
  return bad.length === 0
    ? `판정: 통과(PF-35 게이트 — 받음 → 그려짐 p95 ≤ ${GATE_PAINT_P95_MS}ms · 긴 작업 가장 긴 것 ≤ ${GATE_LONGTASK_MAX_MS}ms)`
    : `판정: 실패(PF-35 게이트) — ${bad.join(" · ")}`
}

// 전후 견줌 표(PF-25) — 판마다 유효 실행의 가운데값 · 세 영역 따로(한 숫자로 뭉치지 않음)
function compareLines(valid) {
  const median = (xs) => {
    const v = xs.filter((x) => typeof x === "number").sort((a, b) => a - b)
    if (v.length === 0) return null
    const m = Math.floor(v.length / 2)
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
  }
  const rows = [
    ["서버 거절(초당)", (a) => a.server.perSecond.rejected, f1],
    ["서버 쌓임 최대", (a) => a.server.backlogMax, f0],
    ["연결 쓰기 버퍼 최대(바이트)", (a) => a.server.bufMax, f0],
    ["사건 고리 늦음 초마다 p99 최대(ms)", (a) => a.server.eldP99Max, f1],
    ["서버 heapUsed 늘어남(%)", (a) => a.server.heap?.percent, f1],
    ["전달 p95(ms)", (a) => a.delivery.p95, f1],
    ["받음 → 그려짐 p95(ms)", (a) => a.browser.paint.p95, f1],
    ["떨어뜨린 프레임(%)", (a) => a.browser.frames.ratio * 100, f1],
    ["긴 작업 p50(ms)", (a) => a.browser.longtasks.p50, f1],
    ["주 스레드 작업 시간(%)", (a) => a.browser.mainThreadPct, f1],
    ["JS 힙 늘어남(%)", (a) => a.browser.heap?.percent, f1],
  ]
  const by = VARIANTS.map((v) => [v, valid.filter((r) => r.variant === v)])
  const out = [
    "전후 견줌(PF-25 — 판마다 유효 실행의 가운데값 · 판정은 승인된 기준(D-056)과)",
    `  항목 | ${by.map(([v, rs]) => `${VARIANT_NAMES[v]} n=${rs.length}`).join(" | ")}`,
  ]
  for (const [name, get, fmt] of rows)
    out.push(
      `  ${name} | ${by.map(([, rs]) => fmt(median(rs.map((r) => get(r.a))))).join(" | ")}`
    )
  out.push("")
  return out
}

// ── 시작 ──────────────────────────────────────────────────────────

const cpu = cpus()
const conditions = {
  commit:
    sh("git rev-parse --short HEAD") +
    (sh("git status --porcelain") ? " + 커밋 안 한 변경" : ""),
  기계: `${cpu[0]?.model ?? "?"} · 코어 ${cpu.length} · 메모리 ${Math.round(totalmem() / 1024 ** 3)}GB · ${platform()} ${release()}`,
  전원:
    platform() === "darwin"
      ? sh("pmset -g batt | head -1").replace(/^Now drawing from /, "") || "—"
      : "—",
  Node: process.version,
  "기기 · 갱신": "1,000대(시드 60 + 합성 940 — 성능 시드) × 1초 주기 보고",
  "서버 처음 상태":
    "검토 모드 · 성능 시드 · 장애 주입 끔 · 센서 시드 고정(SEED_RNG) · 실행마다 새로 띄움",
  "재는 시간": `${SECONDS}초(데우기 ${WARM}초 뺌) · 반복 ${RUNS}`,
  판: `${VARIANTS.map((v) => VARIANT_NAMES[v]).join(" · ")} — 같은 빌드 · 판을 번갈아 돎`,
  화면: `W-1 관제 대시보드 · 관리자(1,000대 모두 구독) · 크롬 한 탭 · ${VIEWPORT.width}×${VIEWPORT.height} · 헤드리스 · 서버 연결 모드 · 맞춤 끝난 뒤부터`,
  "함께 돎": "simulator · vite preview · 크롬이 같은 맥의 CPU를 나눔(PF-7)",
  "다른 앱": "사람이 닫고 돌림(확인: 실행 전 다른 앱 종료)",
  위반주입: `PERF_END=${process.env.PERF_END ?? "written"} · PERF_RECORD=${process.env.PERF_RECORD ?? "1"}`,
}

const chromium = await load("playwright", "chromium")
const results = []
let exitCode = 0
// 한 실행이 실패해도 까닭(서버 종료 코드 · 신호 · 출력 끝)을 적고 다음 실행으로 간다 — 남은 실행은 그대로 잰다
for (let n = 1; n <= RUNS; n += 1)
  for (const variant of VARIANTS) {
    try {
      const r = await oneRun(n, variant, chromium)
      conditions.크롬 = r.chrome
      r.a = analyse(r)
      results.push(r)
      say(
        `실행 ${n} · ${VARIANT_NAMES[variant]} 끝${r.a.invalid.length ? ` — 무효: ${r.a.invalid.join(" · ")}` : ""}`
      )
    } catch (e) {
      exitCode = 1
      const failed = { run: n, variant, at: new Date().toISOString() }
      failed.failed = String(e instanceof Error ? e.message : e)
      failed.stack = e instanceof Error ? e.stack : undefined
      if (e?.server !== undefined) {
        failed.serverExit = e.server.exit
        const log = `${id}-실행${n}-${variant}-서버.log`
        writeFileSync(join(runDir, log), e.server.output)
        failed.serverLog = `.perf-runs/${log}`
      }
      results.push(failed)
      say(`실행 ${n} · ${VARIANT_NAMES[variant]} 실패: ${failed.failed}`)
      if (failed.serverLog) say(`서버 출력: ${failed.serverLog}`)
    }
    writeFileSync(jsonFile, JSON.stringify({ conditions, results }, null, 0))
  }
const ok = results.filter((r) => r.a !== undefined)
const lines = summaryLines(conditions, ok)
for (const r of results.filter((x) => x.failed).reverse())
  lines.splice(
    3,
    0,
    `실패한 실행 ${r.run} · ${VARIANT_NAMES[r.variant]}: ${r.failed}${r.serverLog ? ` · 서버 출력 ${r.serverLog}` : ""}`
  )
writeFileSync(summaryFile, `${lines.join("\n")}\n`)
console.log(`\n${lines.join("\n")}\n요약: .perf-runs/${id}-요약.txt`)
notify(summaryFile)
if (
  GATE &&
  exitCode === 0 &&
  gateFailures(
    ok.filter((r) => r.a.invalid.length === 0),
    ok
  ).length > 0
)
  exitCode = 1
process.exit(exitCode)
