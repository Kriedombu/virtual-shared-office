// 화면 사이 반영 시간 — 공개 주소 몫(판정 표 13 DR-26 · 08 W2-41 · W2-43의 재는 법을 공개 주소에서 · 플랜 618-629행 「로컬과 공개 주소를 따로」)
// 사람이 부르는 명령(게이트 · CI에 넣지 않음 — 공개 서버를 주기로 부르지 않게). 재는 법은 e2e/34-control-measure.mjs와 같다:
//   ① 명령 발행 — 내는 탭의 WebSocket send(MQTT PUBLISH vso/cmd/…)를 보내는 순간(페이지 시계 timeOrigin + now)
//   ⑤ 다른 화면이 그림 — 그 화면의 performance.mark "vso:painted"(반영 순번이 바뀐 값을 그린 뒤 rAF 안 rAF — 공개 빌드에도 있음)
//   같은 브라우저(chromium)의 다른 탭 W-1(관제) · W-2(도면 제어) — 한 기계의 같은 시계(timeOrigin + now)로 맞댄다(W2-41)
// 공개 주소에서 잴 수 없는 것(까닭을 요약에 적음): ② 서버 접수 · ③ 상태 반영 · ④ 이벤트 내보냄 — 서버 단조 시계는 시험 약속(/api/review/trace)에만 있고
//   공개 서버는 시험 약속이 닫혀 있다(DR-8 · check:review-off). 같은 까닭으로 다른 엔진 사이(W2-42 — 서버 기준 NTP)도 잴 수 없다.
//   대신 화면 안 구간 「받음 → 그림」(W-1 페이지 단조 시계)은 잰다. 서버 구간은 로컬 측정(검증기록 08)으로 본다
// 공개 데모는 여럿이 함께 쓴다 — 그 사이 다른 사람이 같은 기기를 누르면 반영 순번이 2 넘게 뛰어 그 표본은 「섞임」으로 빼고 센다
// 조건(요약에 적음): 서버 연결 모드 · 서버 깨어 있음(먼저 깨움) · 장애 주입 끔(화면에서 확인) · 처음 상태는 공개 데모 그대로(초기화하지 않음 — 함께 쓰는 주소) · 반복 횟수
// 사용: `pnpm measure:public`(기본 200개 × 3회) · `--commands n --rounds n` · `--local`(공개 꼴 빌드와 시험 약속 꺼진 simulator를 이 기계에서 — 배선 확인)
// 출력: .measure-runs/<시각>-public-latency.txt(요약) · 끝나면 성공 · 실패 모두 알림 도우미 한 번
import { spawnSync } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { parseArgs } from "node:util"

import { APPS, SERVER_URL } from "./deploy/targets.mjs"
import {
  flipPower,
  openControl,
  powerState,
  signIn,
  waitFor,
} from "./lib/flow-helpers.mjs"
import { load, ROOT } from "./lib/flow-env.mjs"
import { startLocalPublic } from "./lib/local-public.mjs"
import { wake } from "./lib/server-probe.mjs"

const DEVICE = "lounge-light-1"
const LIMIT_P95 = 2_000
const STALL_MS = 10_000

/** 내는 탭 — MQTT PUBLISH(vso/cmd/…)를 보내는 순간을 명령 ID와 적는다(e2e/34와 같은 꼴) */
function recordPublishes() {
  const send = WebSocket.prototype.send
  window.__pub = []
  const dec = new TextDecoder("utf-8", { fatal: false })
  WebSocket.prototype.send = function (data) {
    const at = performance.timeOrigin + performance.now()
    try {
      const bytes =
        data instanceof ArrayBuffer
          ? new Uint8Array(data)
          : ArrayBuffer.isView(data)
            ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
            : undefined
      if (bytes !== undefined && (bytes[0] & 0xf0) === 0x30) {
        const text = dec.decode(bytes)
        const id = /"commandId":"([^"]+)"/.exec(text)?.[1]
        if (id !== undefined && text.includes("vso/cmd/"))
          window.__pub.push({ commandId: id, at })
      }
    } catch {
      // 적기 실패는 측정 쪽 — 보내기는 그대로
    }
    return send.call(this, data)
  }
}

/** 발행 뒤 그 기기의 첫 그림 표지 — { seq, painted(timeOrigin + paintedAt), inPage(받음 → 그림 ms) } */
const paintedAfter = (page, after) =>
  page.evaluate(
    ({ deviceId, after }) => {
      const d = performance
        .getEntriesByName("vso:painted")
        .map((e) => e.detail)
        .filter(
          (x) =>
            x.deviceId === deviceId &&
            performance.timeOrigin + x.paintedAt > after
        )
        .sort((a, b) => a.appliedSeq - b.appliedSeq)[0]
      return d === undefined
        ? null
        : {
            seq: d.appliedSeq,
            painted: performance.timeOrigin + d.paintedAt,
            inPage: d.paintedAt - d.receivedAt,
          }
    },
    { deviceId: DEVICE, after }
  )

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b)
  if (s.length === 0) return NaN
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]
}
const fmt = (xs) =>
  xs.length === 0
    ? "표본 없음"
    : `p50 ${pct(xs, 50).toFixed(1)} · p95 ${pct(xs, 95).toFixed(1)} · 최대 ${Math.max(...xs).toFixed(1)}ms(${xs.length}개)`

function stampNow() {
  const d = new Date(Date.now() + 9 * 3600_000)
  return d.toISOString().slice(0, 19).replace(/[-:]/g, "").replace("T", "-")
}

function finish(code, summaryFile) {
  const notify =
    process.env.GATE_NOTIFY ??
    join(homedir(), ".claude", "hooks", "notify-done.sh")
  if (existsSync(notify))
    spawnSync(notify, ["measure:public", summaryFile], {
      stdio: "ignore",
      timeout: 30_000,
    })
  process.exit(code)
}

async function measure(urls, { commands, rounds, local }) {
  const lines = []
  const out = (s) => {
    lines.push(s)
    console.log(s)
  }
  const woke = await wake(urls.server)
  out(
    `조건: ${local ? "로컬 공개 꼴(시험 약속 꺼진 simulator · 공개 꼴 빌드 · 이 기계)" : "공개 주소"} · 서버 연결 모드 · 서버 깨움 ${JSON.stringify(woke)} · 기기 ${DEVICE} · ${commands}개 × ${rounds}회 · 같은 브라우저(chromium) 다른 탭 W-1(관제) · W-2(도면 제어) · 처음 상태는 공개 데모 그대로(함께 쓰는 주소라 조건이 같지 않을 수 있음)`
  )
  const chromium = await load("playwright", "chromium")
  const browser = await chromium.launch()
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: "ko-KR",
    })
    await context.addInitScript(recordPublishes)
    const sender = await context.newPage()
    await signIn(sender, urls.web, "admin")
    await openControl(sender, urls.web, DEVICE)
    const fault = await sender
      .locator('[data-part="device-detail"]')
      .innerText()
    if (fault.includes("장애 주입 켜짐"))
      throw new Error("시작 전 그 기기에 장애 주입이 켜져 있음 — 조건 어긋남")
    const w1 = await context.newPage()
    await signIn(w1, urls.web, "admin")
    const w2 = await context.newPage()
    await signIn(w2, urls.web, "admin")
    await openControl(w2, urls.web, DEVICE)

    const all = { w1: [], w2: [], inPage: [] }
    let mixed = 0
    let invalidRounds = 0
    for (let round = 1; round <= rounds; round++) {
      const rows = []
      let stalled = false
      let lastSeq
      for (let i = 1; i <= commands; i++) {
        const now = await powerState(sender)
        const target = now?.power === "on" ? "off" : "on"
        const t0 = Date.now()
        const before = await sender.evaluate(() => window.__pub.length)
        await flipPower(sender, target)
        const pub = await waitFor(
          `${round}회 ${i}번 발행`,
          () => sender.evaluate((n) => window.__pub[n] ?? null, before),
          { timeout: STALL_MS }
        )
        const marks = await waitFor(
          `${round}회 ${i}번 두 화면이 그림`,
          async () => {
            const [a, b] = await Promise.all([
              paintedAfter(w1, pub.at),
              paintedAfter(w2, pub.at),
            ])
            return a !== null && b !== null ? { a, b } : null
          },
          { timeout: STALL_MS }
        )
        await waitFor(`${round}회 ${i}번 내는 탭 반영 확인`, () =>
          sender.evaluate(
            (id) =>
              document
                .querySelector(
                  `[data-part="latest-command"][data-command="${id}"]`
                )
                ?.getAttribute("data-status") === "applied",
            pub.commandId
          )
        )
        if (Date.now() - t0 > STALL_MS) stalled = true
        // 다른 사람의 조작이 섞이면(순번이 2 넘게 뜀 · 두 화면의 순번이 다름) 그 표본은 뺀다
        const jumped =
          (lastSeq !== undefined && marks.a.seq - lastSeq > 1) ||
          marks.a.seq !== marks.b.seq
        lastSeq = marks.a.seq
        if (jumped) {
          mixed += 1
          continue
        }
        rows.push({
          w1: marks.a.painted - pub.at,
          w2: marks.b.painted - pub.at,
          inPage: marks.a.inPage,
        })
      }
      if (stalled) {
        invalidRounds += 1
        out(`${round}회: 무효 — 명령 하나가 ${STALL_MS}ms를 넘음(잠듦 · 멈춤)`)
        continue
      }
      out(
        `${round}회: 끝에서 끝 W-1 ${fmt(rows.map((r) => r.w1))} · W-2 ${fmt(rows.map((r) => r.w2))} · W-1 받음 → 그림 ${fmt(rows.map((r) => r.inPage))}`
      )
      for (const r of rows) {
        all.w1.push(r.w1)
        all.w2.push(r.w2)
        all.inPage.push(r.inPage)
      }
    }
    out(
      `모두: 끝에서 끝 W-1 ${fmt(all.w1)} · W-2 ${fmt(all.w2)} · W-1 받음 → 그림 ${fmt(all.inPage)} · 섞임으로 뺀 표본 ${mixed} · 무효 회차 ${invalidRounds}`
    )
    out(
      "잴 수 없음: ② 서버 접수 · ③ 상태 반영 · ④ 이벤트 내보냄 · 다른 엔진 사이(W2-42) — 서버 단조 시계가 시험 약속에만 있고 공개 서버는 시험 약속이 닫혀 있음(DR-8). 서버 구간은 로컬 측정(검증기록 08)으로 본다"
    )
    const p95 = Math.max(pct(all.w1, 95), pct(all.w2, 95))
    const ok = all.w1.length > 0 && invalidRounds < rounds && p95 <= LIMIT_P95
    out(
      `판정: ${ok ? "통과" : "실패"} — 끝에서 끝 p95 ${Number.isNaN(p95) ? "없음" : p95.toFixed(1)}ms · 기준 ${LIMIT_P95}ms(잠정 — D-010 6번)`
    )
    return { ok, lines }
  } finally {
    await browser.close()
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      commands: { type: "string", default: "200" },
      rounds: { type: "string", default: "3" },
      local: { type: "boolean", default: false },
    },
  })
  const opts = {
    commands: Number(values.commands),
    rounds: Number(values.rounds),
    local: values.local,
  }
  const dir = join(ROOT, ".measure-runs")
  mkdirSync(dir, { recursive: true })
  const summary = join(dir, `${stampNow()}-public-latency.txt`)
  let result
  try {
    if (opts.local) {
      const env = await startLocalPublic({ outDir: "dist-smoke" })
      try {
        result = await measure(env.urls, opts)
      } finally {
        await env.stop()
      }
    } else {
      result = await measure({ web: APPS.web.url, server: SERVER_URL }, opts)
    }
  } catch (e) {
    result = { ok: false, lines: [`판정: 중단 — ${e.message}`] }
    console.error(e.message)
  }
  writeFileSync(summary, `${result.lines.join("\n")}\n`)
  console.log(`요약: ${summary}`)
  finish(result.ok ? 0 : 1, summary)
}

main()
