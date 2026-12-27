// 대량 기기 성능 기록(판정 표 17)의 서버 프로세스 — 실행기(scripts/perf.mjs)가 fork로 띄우고 IPC로 부린다
// - simulator를 검토 모드 · 성능 시드(시드 60대 + 합성 940대) · 성능 기록기로 띄운다. 장애 주입은 켜지 않는다(PF-4)
// - 초마다 표본: 낸 · 닿은 · 받아들인 · 거절한 보고 · 다 쓴 상태 이벤트 · CPU · 메모리 · 사건 고리 늦음 · 연결 쓰기 버퍼(PF-9 - PF-11)
// - 메시지: 부모 → begin · warm · end / 자식 → listening · result
// - 위반 주입 PERF_SERVER_FAIL=exit:<초> | throw:<초> — begin 뒤 그 초에 코드 3으로 끝남 · 잡지 않은 예외(실행기가 실행 실패로 적는지 확인)
import { monitorEventLoopDelay, performance } from "node:perf_hooks"

import { PerfRecorder } from "../../apps/simulator/src/perf.ts"
import { PERF_EXTRA_DEVICES } from "../../apps/simulator/src/seed.ts"
import { startServer } from "../../apps/simulator/src/server.ts"

const end = process.env.PERF_END === "accepted" ? "accepted" : "written"
const recording = process.env.PERF_RECORD !== "0"
const perf = new PerfRecorder({ end })
perf.enable(recording)

const server = await startServer({
  port: 0,
  host: "127.0.0.1",
  review: true,
  demo: false,
  perfDevices: PERF_EXTRA_DEVICES,
  perf,
})

const eld = monitorEventLoopDelay({ resolution: 10 })
const samples = []
let timer
let begun
let warm = { latencyIndex: 0, t: 0 }
let cum = { emitted: 0, accepted: 0, rejected: 0, written: 0 }
let last

const mb = (b) => Math.round((b / 1024 / 1024) * 10) / 10
const ms = (ns) => Math.round((ns / 1e6) * 100) / 100

function sample() {
  const now = performance.now()
  const counts = perf.snapshot()
  const cpu = process.cpuUsage()
  const mem = process.memoryUsage()
  const dt = (now - last.mono) / 1000
  const d = (k) => counts[k] - last.counts[k]
  cum = {
    emitted: counts.emitted,
    accepted: counts.accepted,
    rejected: counts.rejected,
    written: counts.written,
  }
  const cpuMs = (cpu.user - last.cpu.user + cpu.system - last.cpu.system) / 1000
  const buf = server.buffered()
  samples.push({
    t: Math.round((now - begun.mono) / 100) / 10,
    dt: Math.round(dt * 1000) / 1000,
    emitted: d("emitted"),
    arrived: d("arrived"),
    accepted: d("accepted"),
    rejected: d("rejected"),
    written: d("written"),
    // PF-11 ② 낸 수 − (받아들인 + 거절한) 누적 — 서버 안 전달에 쌓인 보고
    backlog: cum.emitted - cum.accepted - cum.rejected,
    // 받아들였는데 아직 구독자에게 다 쓰지 못한 상태 이벤트
    unwritten: cum.accepted - cum.written,
    cpuPct: Math.round((cpuMs / (dt * 1000)) * 1000) / 10,
    rssMb: mb(mem.rss),
    heapMb: mb(mem.heapUsed),
    // PF-11 ③ 사건 고리 늦음(1초 보고 시계의 실제 간격에 얹히는 늦음)
    eldP50: ms(eld.percentile(50)),
    eldP99: ms(eld.percentile(99)),
    eldMax: ms(eld.max),
    // PF-11 ① 구독자 연결의 쓰기 버퍼
    conns: buf.connections,
    bufTotal: buf.total,
    bufMax: buf.max,
  })
  eld.reset()
  last = { mono: now, counts, cpu }
}

function injectFailure() {
  const m = /^(exit|throw):(\d+(?:\.\d+)?)$/.exec(
    process.env.PERF_SERVER_FAIL ?? ""
  )
  if (m === null) return
  setTimeout(
    () => {
      if (m[1] === "throw") throw new Error("위반 주입: 서버 잡지 않은 예외")
      console.error("위반 주입: 서버가 코드 3으로 끝남")
      process.exit(3)
    },
    Number(m[2]) * 1000
  )
}

process.on("message", (msg) => {
  if (msg?.type === "begin") {
    perf.clear()
    samples.length = 0
    begun = { mono: performance.now(), wall: Date.now() }
    last = {
      mono: begun.mono,
      counts: perf.snapshot(),
      cpu: process.cpuUsage(),
    }
    eld.enable()
    eld.reset()
    timer = setInterval(sample, 1000)
    injectFailure()
  } else if (msg?.type === "warm") {
    warm = {
      latencyIndex: perf.sampleCount(),
      t: (performance.now() - begun.mono) / 1000,
    }
  } else if (msg?.type === "end") {
    clearInterval(timer)
    sample()
    eld.disable()
    const ended = { mono: performance.now(), wall: Date.now() }
    process.send({
      type: "result",
      end,
      recording,
      samples,
      warm,
      latencyAll: perf.latency(0),
      latency: perf.latency(warm.latencyIndex),
      counts: perf.snapshot(),
      clock: {
        wallStart: begun.wall,
        wallEnd: ended.wall,
        monoStart: begun.mono,
        monoEnd: ended.mono,
      },
      memory: process.memoryUsage(),
    })
  } else if (msg?.type === "close") {
    void server.close().then(() => process.exit(0))
  }
})

process.send({ type: "listening", port: server.port })
