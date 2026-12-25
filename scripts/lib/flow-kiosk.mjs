// kiosk 화면 흐름 E2E 도우미 — 흐름 모듈(apps/kiosk/e2e/*.mjs)이 ctx로 받는다(APP=kiosk일 때 실행기가 flow-helpers · flow-admin 위에 얹음)
// 판정 표 11(먼저 순서 11). 이름이 flow-helpers · flow-admin과 겹치지 않게 kiosk 쪽 이름을 쓴다(실행기가 겹침을 막음)
// 고정 sleep 없이 사건 · 상태를 기다린다(flow-helpers waitFor). 누름은 Locator로만(실행기 정적 검사 — installSteadyClick)
import { adminCall } from "./flow-admin.mjs"
import {
  check,
  closeDemoGuide,
  mqttStream,
  tokenOf,
  waitFor,
} from "./flow-helpers.mjs"

/** 갱신 자격을 두는 sessionStorage 키(apps/kiosk/src/config.ts REFRESH_KEY와 같아야 함 — 실행기가 시작 때 맞춰 봄) */
export const KIOSK_REFRESH_KEY = "vso-kiosk-refresh"

/**
 * 한국 시간 조각 — 고정 +09:00(서머타임 없음)으로 셈한다. Intl은 ICU 판마다 글이 달라 쓰지 않는다(kriedombu-ui 린트 no-runtime-date-format)
 * 돌려준 것: month · day(앞 0 없음) · hm 「14:03」 · hms 「14:03:09」
 */
export function seoulClock(ms) {
  const iso = new Date(ms + 9 * 3_600_000).toISOString()
  return {
    month: String(Number(iso.slice(5, 7))),
    day: String(Number(iso.slice(8, 10))),
    hm: iso.slice(11, 16),
    hms: iso.slice(11, 19),
  }
}

/** 고정 크기(화면 정리 7절 1번 · 판정 표 11 머리 「+고정」) — 문 앞(K-1 · K-2 · K-3) · 층 입구(K-4) */
export const KIOSK_SIZE = {
  door: { width: 1280, height: 800 },
  floor: { width: 1920, height: 1080 },
}

/** K-1 단추 둘의 이름(apps/kiosk/src/messages.ts start.trialDoor · trialFloor) */
export const TRIAL_BUTTON = {
  door: "문 앞 현황판으로 시작",
  floor: "층 입구 안내로 시작",
}

/** 시드 체험 단말이 맡은 방(계약 1.8.0 · simulator seed — 판정 표 11 머리 (참고)) */
export const TRIAL_ROOM = { id: "room-b", name: "회의실 B" }

/**
 * kiosk 문맥 하나 — 고정 크기 · ko-KR. 데모 안내 저장 값(web localStorage)을 넣지 않는다(키오스크는 localStorage를 쓰지 않음 — KI-23)
 * options는 browser.newContext 그대로(timezoneId 등)
 */
export async function kioskOpen(ctx, kind = "door", options = {}) {
  return ctx.open({
    viewport: KIOSK_SIZE[kind],
    demoGuide: "first",
    ...options,
  })
}

/**
 * K-2 · K-4가 서버와 맞춤 끝 · 값이 그려짐 — 연결 모드 server · 다시 맞추는 중 없음 · 스켈레톤 없음 · 띠(K-2) 또는 방 목록(K-4)
 */
export async function waitKiosk(page, timeout = 20_000) {
  await waitFor(
    "kiosk 서버 연결 · 맞춤 끝 · 화면 값",
    () =>
      page.evaluate(() => {
        const q = (s) => document.querySelector(s)
        if (
          q('[data-part="connection"]')?.getAttribute("data-mode") !== "server"
        )
          return false
        if (q('[data-part="syncing"]')) return false
        if (q('[data-part="door-loading"], [data-part="floor-loading"]'))
          return false
        return q('[data-part="band"], [data-part="floor-list"]') !== null
      }),
    { timeout }
  )
}

/** K-1이 보임(시작 단추 둘) */
export async function waitStart(page, timeout = 20_000) {
  await page
    .locator('[data-part="start"] [data-part="trial-door"]')
    .waitFor({ timeout })
}

/**
 * 등록 · 체험 시작 직후 저절로 뜨는 데모 안내(D-093)가 열렸는지 보고 닫는다 — 열린 채 두면 어두운 막이 누름을 막아 등록 뒤 첫 누름이
 * 모두 걸렸다(키오스크 11 · 17 — D-104). 안내 자체를 보는 시험은 guide: "keep"
 */
export async function closeAutoGuide(page) {
  await waitFor(
    "kiosk 등록 · 체험 시작 뒤 데모 안내가 저절로 열림(D-093)",
    async () =>
      (await page
        .locator('[data-part="tour-card"][data-measured="true"]')
        .count()) > 0,
    { timeout: 10_000 }
  )
  await closeDemoGuide(page)
}

/** K-1에서 체험 단말로 시작 → K-2(문 앞) · K-4(층 입구) 맞춤 끝 · 저절로 뜬 안내를 닫음(guide: "keep"이면 둠) */
export async function startTrial(page, base, kind = "door", { guide } = {}) {
  await page.goto(`${base}/`)
  await waitStart(page)
  await page.getByRole("button", { name: TRIAL_BUTTON[kind] }).click()
  await waitKiosk(page)
  if (guide !== "keep") await closeAutoGuide(page)
}

/** K-1 등록 코드 칸에 넣고 「등록」 — 맞춤 끝까지 기다릴지는 wait(기다리면 저절로 뜬 안내를 닫음 — guide: "keep"이면 둠) */
export async function registerCode(
  page,
  base,
  code,
  { wait = true, guide } = {}
) {
  if (!(await page.locator('[data-part="start"]').count())) {
    await page.goto(`${base}/`)
    await waitStart(page)
  }
  await page.getByLabel("등록 코드").fill(code)
  await page.getByRole("button", { name: "등록", exact: true }).click()
  if (!wait) return
  await waitKiosk(page)
  if (guide !== "keep") await closeAutoGuide(page)
}

/** 관리자 토큰(demo-admin) */
export const adminTokenFor = (api) => tokenOf(api, "admin")

let keySeq = 0
const nextKey = () => `kiosk-e2e-${Date.now()}-${++keySeq}`

/** 관리자 REST로 문 앞 단말을 만들고 등록 코드를 받는다(AD-43과 같은 연산) — { terminal, code } */
export async function issueTerminal(
  ctx,
  roomId,
  {
    abilities = { instant: true, extend: true, cancel: true },
    name = "E2E 단말",
  } = {}
) {
  const token = await adminTokenFor(ctx.api)
  const r = await adminCall(kioskSimUrl(ctx), "POST", "/admin/terminals", {
    token,
    key: nextKey(),
    body: { roomId, abilities, name },
  })
  check(r.status === 201, `단말 만들기 → ${r.status} ${r.body?.code ?? ""}`)
  return { terminal: r.body.terminal, code: r.body.registrationCode }
}

/** 관리자 REST — 재발급(새 코드) · 폐기 */
export async function reissueTerminal(ctx, terminalId) {
  const r = await adminCall(
    kioskSimUrl(ctx),
    "POST",
    `/admin/terminals/${terminalId}/reissue`,
    { token: await adminTokenFor(ctx.api), key: nextKey() }
  )
  check(r.status === 200, `재발급 ${terminalId} → ${r.status}`)
  return { terminal: r.body.terminal, code: r.body.registrationCode }
}
export async function revokeTerminal(ctx, terminalId) {
  const r = await adminCall(
    kioskSimUrl(ctx),
    "POST",
    `/admin/terminals/${terminalId}/revoke`,
    { token: await adminTokenFor(ctx.api), key: nextKey() }
  )
  check(r.status === 200, `폐기 ${terminalId} → ${r.status}`)
  return r.body
}

/** 시험 쪽 단말 자격(REST 직접 — 화면을 거치지 않는 거절 줄) — 등록 코드로 { token, refreshCredential, terminal } */
export async function terminalSession(ctx, code) {
  const r = await adminCall(kioskSimUrl(ctx), "POST", "/terminal/register", {
    body: { code },
  })
  check(r.status === 200, `등록 → ${r.status} ${r.body?.code ?? ""}`)
  return r.body
}

/** 체험 단말 토큰(REST 직접) */
export async function trialSession(ctx, kind = "door") {
  const r = await adminCall(kioskSimUrl(ctx), "POST", "/terminal/trial", {
    body: { kind },
  })
  check(r.status === 200, `체험 → ${r.status}`)
  return r.body
}

/** 토큰을 실어 REST 하나 — { status, body }(거절도 돌려줌) */
export const kioskCall = (ctx, method, path, opts = {}) =>
  adminCall(kioskSimUrl(ctx), method, path, {
    key: method === "GET" ? undefined : nextKey(),
    ...opts,
  })

/** 실행기 ctx의 simulator 주소 */
export function kioskSimUrl(ctx) {
  return ctx.sim.simUrl
}

/** K-2 띠 · 방 이름 · 지금 줄 · 단추 이름(보이는 것) */
export async function doorView(page) {
  return page.evaluate(() => {
    const t = (s) =>
      (document.querySelector(s)?.textContent ?? "").replace(/\s+/g, " ").trim()
    const actions = [
      ...document.querySelectorAll('[data-part="door-actions"] button'),
    ].map((b) => ({
      part: b.getAttribute("data-part"),
      name: b.innerText.trim(),
      locked:
        b.hasAttribute("disabled") ||
        b.getAttribute("aria-disabled") === "true" ||
        b.hasAttribute("data-disabled"),
    }))
    return {
      band: document
        .querySelector('[data-part="band"]')
        ?.getAttribute("data-band"),
      bandText: t('[data-part="band"]'),
      room: t('[data-part="room-head"] h2'),
      now: t('[data-part="room-head"]'),
      next: t('[data-part="next"]'),
      facts: t('[data-part="room-facts"]'),
      lockReason: t('[data-part="lock-reason"]'),
      schedule: [
        ...document.querySelectorAll('[data-part="schedule-item"]'),
      ].map((li) => ({
        id: li.getAttribute("data-id"),
        current: li.hasAttribute("data-current"),
        text: (li.textContent ?? "").replace(/\s+/g, " ").trim(),
      })),
      actions,
    }
  })
}

/** K-4 방 목록 줄 · 도면 칠하기 */
export async function floorView(page) {
  return page.evaluate(() => {
    const clean = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim()
    return {
      lead: clean(document.querySelector('[data-part="lead"]')),
      rows: [...document.querySelectorAll('[data-part="floor-room"]')].map(
        (r) => ({
          room: r.getAttribute("data-room"),
          band: r.getAttribute("data-band"),
          text: clean(r),
        })
      ),
      fills: [...document.querySelectorAll('[data-part="plan-room-fill"]')].map(
        (f) => ({
          room: f.getAttribute("data-room"),
          band: f.getAttribute("data-band"),
          tone: f.getAttribute("data-tone"),
          fill: f.getAttribute("fill"),
        })
      ),
    }
  })
}

/** 연결 모드(server · offline · local) */
export async function kioskMode(page) {
  return page.evaluate(
    () =>
      document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode") ?? null
  )
}

/**
 * 고정 크기 판정(판정 표 11 머리 「+고정」) — 그 크기에서 가로 스크롤 0(K-2 · K-4는 세로 스크롤도 0) · 확대 200%(같은 문맥에서 CSS 너비 · 높이 절반)에서
 * 가로 스크롤 0 · 글이 칸 밖으로 잘리지 않음 · axe 위반 0(크롬 — flow-helpers axe). 끝나면 원래 크기로 돌려 놓는다.
 * holds · enter를 주면 걸음마다 상태가 그대로인지 보고, 끝났으면 enter로 다시 만들어 남은 걸음만 잰다(끊김처럼 10초면 끝나는 상태)
 */
export async function fixedSize(
  ctx,
  page,
  where,
  kind,
  { oneScreen = false, holds, enter } = {}
) {
  const size = KIOSK_SIZE[kind]
  const measure = () =>
    page.evaluate(() => {
      const d = document.documentElement
      // 잘림 — overflow를 감추는 요소 안에서 글이 칸보다 넓음(말줄임 포함)
      const clipped = [...document.querySelectorAll("body *")]
        .filter((el) => {
          const cs = getComputedStyle(el)
          if (!/(hidden|clip)/.test(cs.overflowX)) return false
          if (!el.checkVisibility()) return false
          // 화면 낭독기 전용 글(1px로 잘라 감춤)은 잘림이 아니다
          if (el.clientWidth <= 1) return false
          return el.scrollWidth > el.clientWidth + 1 && el.textContent?.trim()
        })
        .map(
          (el) =>
            `${el.tagName.toLowerCase()}[${el.getAttribute("data-part") ?? el.className}] ${el.scrollWidth}>${el.clientWidth}`
        )
      // 맨 위 줄 지금 시각은 한 줄(끊김 얼럿이 넓어도 「01:5 / 5」로 쪼개지지 않음 — RowItem content · 장부 K-17 · KI-41)
      const clock = document.querySelector('[data-part="clock"]')
      const split =
        clock !== null &&
        clock.getBoundingClientRect().height >
          Number.parseFloat(getComputedStyle(clock).lineHeight) * 1.5
      return {
        sw: d.scrollWidth,
        cw: d.clientWidth,
        sh: d.scrollHeight,
        ch: d.clientHeight,
        clipped,
        split,
      }
    })
  const half = { width: size.width / 2, height: size.height / 2 }
  let at1
  // 걸음 넷 — 그 크기 재기 · axe · 200% 재기 · axe. 걸음마다 크기를 다시 정한다(상태를 다시 만든 뒤 이어 가도 같은 크기에서)
  const steps = [
    [
      "크기",
      async () => {
        await page.setViewportSize(size)
        at1 = await waitFor(
          `${where} ${size.width}×${size.height} 가로 스크롤 0${oneScreen ? " · 세로 스크롤 0" : ""}`,
          async () => {
            const m = await measure()
            if (m.sw > m.cw) throw new Error(`가로 ${m.sw}>${m.cw}`)
            if (m.split) throw new Error("지금 시각이 두 줄로 쪼개짐")
            if (oneScreen && m.sh > m.ch)
              throw new Error(`세로 ${m.sh}>${m.ch}`)
            return m
          },
          { timeout: 3_000 }
        )
      },
    ],
    [
      "axe",
      async () => {
        await page.setViewportSize(size)
        await ctx.axe(ctx, page, `${where} ${size.width}×${size.height}`)
      },
    ],
    [
      "200%",
      async () => {
        await page.setViewportSize(half)
        await waitFor(
          `${where} 확대 200% 가로 스크롤 0 · 잘림 없음`,
          async () => {
            const m = await measure()
            if (m.sw > m.cw) throw new Error(`가로 ${m.sw}>${m.cw}`)
            if (m.clipped.length)
              throw new Error(`잘림 ${m.clipped.join(" · ")}`)
            if (m.split) throw new Error("지금 시각이 두 줄로 쪼개짐")
            return true
          },
          { timeout: 3_000 }
        )
      },
    ],
    [
      "200% axe",
      async () => {
        await page.setViewportSize(half)
        await ctx.axe(ctx, page, `${where} 확대 200%`)
      },
    ],
  ]
  try {
    // 짧게 머무는 상태(끊김 — 10초 뒤 로컬)는 걸음마다 상태를 확인하고, 끝났으면 다시 만들어 남은 걸음만(web wideWhile 꼴)
    let i = 0
    let entered = 0
    while (i < steps.length) {
      if (holds !== undefined && !(await holds())) {
        if (++entered > steps.length)
          throw new Error(
            `${where}: 상태를 ${entered - 1}번 다시 만들어도 한 걸음을 마치지 못함(${steps[i][0]})`
          )
        await page.setViewportSize(size)
        await enter()
        continue
      }
      await steps[i][1]()
      if (holds === undefined || (await holds())) i++
    }
  } finally {
    await page.setViewportSize(size)
  }
  return at1
}

/**
 * kiosk MQTT WebSocket 손잡이 — 서버와 이어 두고 위로 간 SUBSCRIBE 토픽 · 아래로 온 DISCONNECT 이유 코드 · PUBLISH 원문을 적는다.
 * 막기(새 연결 곧바로 닫음) · 지금 연결 끊기. (flow-helpers mqttGate에 SUBSCRIBE · DISCONNECT · 내려온 PUBLISH 기록을 더한 꼴 — KI-8 · KI-14 · KI-39)
 */
export async function kioskSocket(context) {
  const g = {
    blocked: false,
    open: new Set(),
    attempts: 0,
    /** 연결 시도 시각(ms) — 다시 붙기 간격(KI-41) */
    attemptAt: [],
    subscribed: [],
    disconnects: [],
    passwords: [],
    downPublishes: [],
    /** Keep Alive — 위로 간 PINGREQ · 아래로 온 PINGRESP 수(KI-6 — 시계를 나눠 감을 때 응답을 기다림) */
    pingReq: 0,
    pingResp: 0,
    /** 닫힌 연결 수(어느 쪽이 닫았든) */
    closed: 0,
    async cut() {
      for (const pair of g.open) {
        await pair.ws.close().catch(() => {})
        await pair.server.close().catch(() => {})
      }
      g.open.clear()
    },
  }
  await context.routeWebSocket(/\/mqtt$/, (ws) => {
    g.attempts++
    g.attemptAt.push(Date.now())
    if (g.blocked) {
      ws.close()
      return
    }
    const server = ws.connectToServer()
    const pair = { ws, server }
    g.open.add(pair)
    const up = mqttStream()
    const down = mqttStream()
    ws.onMessage((m) => {
      for (const p of up(m)) {
        if (p.type === 8) g.subscribed.push(...subscribeFilters(p))
        if (p.type === 1) g.passwords.push(connectPassword(p))
        if (p.type === 12) g.pingReq++
        server.send(p.buf)
      }
    })
    server.onMessage((m) => {
      for (const p of down(m)) {
        if (p.type === 14)
          g.disconnects.push(
            p.buf.length > p.bodyStart ? p.buf[p.bodyStart] : 0
          )
        if (p.type === 3)
          g.downPublishes.push(p.buf.subarray(p.bodyStart).toString("utf8"))
        if (p.type === 13) g.pingResp++
        ws.send(p.buf)
      }
    })
    ws.onClose(() => {
      if (g.open.delete(pair)) g.closed++
      server.close().catch(() => {})
    })
    server.onClose(() => {
      if (g.open.delete(pair)) g.closed++
      ws.close().catch(() => {})
    })
  })
  return g
}

function varint(buf, k) {
  let n = 0
  let mul = 1
  for (;;) {
    const b = buf[k++]
    n += (b & 0x7f) * mul
    mul *= 128
    if ((b & 0x80) === 0) return [n, k]
  }
}

/** SUBSCRIBE 패킷의 토픽 필터들(MQTT 5) */
function subscribeFilters(packet) {
  const { buf } = packet
  const [plen, k0] = varint(buf, packet.bodyStart + 2)
  const topics = []
  for (let k = k0 + plen; k < buf.length;) {
    const n = (buf[k] << 8) | buf[k + 1]
    topics.push(buf.subarray(k + 2, k + 2 + n).toString("utf8"))
    k += 2 + n + 1
  }
  return topics
}

/** CONNECT 패킷의 password(MQTT 5 — 프로토콜 이름 · 판 · 플래그 · keepalive · 속성 · 클라이언트 ID · [will] · username · password) */
function connectPassword(packet) {
  const { buf } = packet
  let k = packet.bodyStart
  const str = () => {
    const n = (buf[k] << 8) | buf[k + 1]
    const s = buf.subarray(k + 2, k + 2 + n).toString("utf8")
    k += 2 + n
    return s
  }
  str() // "MQTT"
  k += 1 // 판
  const flags = buf[k]
  k += 1 + 2 // 플래그 · keepalive
  const [plen, k1] = varint(buf, k)
  k = k1 + plen
  str() // 클라이언트 ID
  if (flags & 0x04) {
    const [wl, k2] = varint(buf, k)
    k = k2 + wl
    str()
    const n = (buf[k] << 8) | buf[k + 1]
    k += 2 + n
  }
  if (flags & 0x80) str()
  return flags & 0x40 ? str() : undefined
}

/** 저장소 넷(localStorage · sessionStorage · 쿠키 · IndexedDB 이름)을 읽는다(KI-23) */
export async function kioskStorage(page) {
  const inPage = await page.evaluate(async () => {
    const all = (s) => Object.fromEntries(Object.entries(s))
    const dbs =
      typeof indexedDB.databases === "function"
        ? (await indexedDB.databases()).map((d) => d.name)
        : []
    return { local: all(localStorage), session: all(sessionStorage), dbs }
  })
  const cookies = await page.context().cookies()
  return { ...inPage, cookies: cookies.map((c) => c.name) }
}

/** K-3 열린 대화상자(FormDialog · ConfirmDialog) */
export const kioskDialog = (page) =>
  page.locator('[role="dialog"], [role="alertdialog"]').last()

/** K-3 대화상자를 바닥 단추로 닫고 닫힐 때까지 — FormDialog는 「취소」(×는 「{제목} 닫기」 — 장부 K-18) · ConfirmDialog는 「닫기」 */
export async function closeKioskDialog(page) {
  await kioskDialog(page)
    .getByRole("button", { name: /^(취소|닫기)$/ })
    .click()
  await waitFor(
    "K-3 대화상자 닫힘",
    async () => (await kioskDialog(page).count()) === 0
  )
}
