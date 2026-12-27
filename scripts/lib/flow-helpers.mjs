// 화면 흐름 E2E 도우미 — 흐름 모듈(apps/web/e2e/*.mjs)이 ctx로 받는다
// 고정 sleep 대신 사건 · 상태를 기다린다(waitFor — 조건이 참이 될 때까지 짧게 되풀이해 읽고, 한도를 넘으면 마지막 값과 함께 실패)
// 시험 약속(검토 모드 — B-6 · D-026): 처음 상태로 · 시계 옮기기 · 기기 값 넣기 · 방 인원 넣기. 장애 주입은 사람 토큰(관리자)으로 /api/faults
import {
  ANOMALY_RESOLVE_WAIT_MS,
  DEVICE_STALE_MS,
  THRESHOLDS,
} from "../../packages/core/src/index.ts"
import { RESERVATIONS } from "../../apps/simulator/src/seed.ts"

export { ANOMALY_RESOLVE_WAIT_MS, DEVICE_STALE_MS, THRESHOLDS }

/**
 * 조건이 참(또는 값)이 될 때까지 — 고정 시간 sleep을 쓰지 않는다.
 * 조건 한 번 읽기는 `probe`(기본 5초)까지만 기다리고, 넘으면 그 읽기를 버리고 다시 읽는다. 조건 안의 Playwright 글 읽기
 * (`textContent` · `innerText`)는 요소가 나타날 때까지 스스로 기다리므로, 개수를 본 직후 닫힌 대화상자의 글을 읽으면 그 한 번이
 * 30초를 붙잡아 바깥 한도를 다 썼다(37 W3-6 — 성공한 쪽 대화상자가 닫힘 · CI chromium 6c91ae8 · 검증기록 13 §11-13)
 */
export async function waitFor(
  what,
  fn,
  { timeout = 15_000, every = 100, probe = 5_000 } = {}
) {
  const end = Date.now() + timeout
  let last
  let dropped = 0
  for (;;) {
    let timer
    try {
      const run = Promise.resolve().then(fn)
      run.catch(() => {}) // 버린 읽기가 늦게 실패해도 처리되지 않은 거절로 남지 않게
      const result = await Promise.race([
        run,
        new Promise((r) => {
          timer = setTimeout(() => r(DROPPED), probe)
        }),
      ])
      if (result === DROPPED) {
        dropped += 1
        last = `조건 한 번 읽기가 ${probe}ms 넘게 막혀 버림(${dropped}번)`
      } else {
        last = result
        if (last) return last
      }
    } catch (e) {
      last = e instanceof Error ? e.message.split("\n")[0] : String(e)
    } finally {
      clearTimeout(timer)
    }
    if (Date.now() > end)
      throw new Error(
        `${what} — ${timeout}ms 안에 되지 않음(마지막: ${JSON.stringify(last)?.slice(0, 300)})`
      )
    await new Promise((r) => setTimeout(r, every))
  }
}
const DROPPED = Symbol("dropped")

export function check(ok, message) {
  if (!ok) throw new Error(message)
}

/** simulator REST — 시험 약속 · 관리자 연산 */
/** 한국 시간 = UTC + 9시간(일광 절약 없음) */
const SEOUL = 9 * 3_600_000

/** 가장 늦은 시드 예약 끝(뜬 때에서 ms) — simulator 시드에서 읽는다(시드를 바꾸면 따라감) */
export const SEED_SPAN_MS =
  Math.max(...RESERVATIONS.map((r) => r.endMin)) * 60_000

/**
 * 처음 상태로 뒤 시계를 다음 04:00:30(한국 시간)으로 옮길지 — 옮길 때만 { to, why }.
 * (가) 03:00-04:00 · (나) 뜬 때 + 가장 늦은 시드 끝이 자정을 넘음(리셋 도우미 `reset` 머리 주석)
 */
export function dailyResetShift(now) {
  const day = Math.floor((now + SEOUL) / 86_400_000) * 86_400_000 - SEOUL
  const four = day + 4 * 3_600_000
  if (now >= four - 3_600_000 && now < four)
    return { to: four + 30_000, why: "04:00 되돌림 한 시간 앞" }
  const midnight = day + 86_400_000
  if (now + SEED_SPAN_MS >= midnight)
    return {
      to: midnight + 4 * 3_600_000 + 30_000,
      why: "시드 예약이 자정을 넘는 저녁",
    }
  return undefined
}

/** 그 시각 뒤 첫 매일 04:00(한국 시간) — simulator server.ts nextDailyReset과 같은 꼴(그 시각이 04:00이면 다음 날) */
export function nextDailyReset(now) {
  const day = Math.floor((now + SEOUL) / 86_400_000) * 86_400_000 - SEOUL
  const four = day + 4 * 3_600_000
  return four > now ? four : four + 86_400_000
}

/**
 * simulator 시험 약속 · REST 한 벌. openingRule: 모듈이 시드 「영업 시작 09:00」 규칙을 켠 채 보는가(`export const openingRule = true`).
 * 끄지 않는 모듈이면 세대가 바뀔 때마다(처음 상태로 · 시계가 매일 04:00 되돌림을 지남 · 관리자 초기화 — 다시 뜸은 실행기가 pair로) 규칙을 다시 끈다.
 * 모듈 앞 리셋 한 번만 끄면 모듈 안에서 바뀐 새 세대는 시드대로 켜진 채라, 시계가 09:00(한국 시간)을 지나는지에 따라 방 넷이 켜져 결과가
 * 실제 시각에 따라 갈렸다(45 W3-39 — 칸이 09:00이면 예약 시작이 「이미 켜져 있어 그대로 둠」 · CI 5994e12 · D-069)
 */
export function simApi(simUrl, { openingRule = false } = {}) {
  const call = async (method, path, { token, body } = {}) => {
    const r = await fetch(`${simUrl}/api${path}`, {
      method,
      headers: {
        ...(body === undefined ? {} : { "content-type": "application/json" }),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await r.text()
    let json
    try {
      json = text ? JSON.parse(text) : undefined
    } catch {
      json = undefined
    }
    if (r.status >= 400)
      throw new Error(
        `${method} ${path} → ${r.status} ${json?.code ?? text.slice(0, 120)}`
      )
    return json
  }
  const adminLogin = () =>
    call("POST", "/login", { body: { userId: "demo-admin" } })
  /**
   * 지금 세대의 시드 영업 시작 규칙을 끈다 — 켜져 있을 때만(수정 순번은 읽어서 · 이미 꺼졌으면 아무것도 안 함) · 모듈이 openingRule을 켰으면 그대로.
   * 데모 모드(시험 약속 없음)에서도 같은 연산. 세대를 바꾸는 길은 모두 이것을 부른다 — 페이지가 낸 초기화는 모듈이 바로 뒤에 부른다
   * (check-flow-engines 정적 검사). 끈 수(0 · 1)를 돌려준다
   */
  const openingRuleOff = async () => {
    if (openingRule) return 0
    const { token } = await adminLogin()
    const { rules } = await call("GET", "/rules", { token })
    const rule = rules.find((r) => r.id === "rule-opening")
    if (rule === undefined || !rule.enabled) return 0
    await call("PUT", "/rules/rule-opening/enabled", {
      token,
      body: { revision: rule.revision, enabled: false },
    })
    return 1
  }
  /**
   * 시계를 옮기는 한 곳(`/review/clock` POST — 정적 검사가 다른 곳을 막음). 옮김이 매일 04:00(한국 시간) 되돌림을 지나면 새 세대가 선 뒤
   * 시드 영업 시작 규칙을 끈다. 같은 옮김이 그 날 09:00까지 넘으면 04:00:30에서 한 번 멈춰 끈 뒤 나머지를 옮긴다(새 세대의 09:00 작업이
   * 끄기 전에 돌지 않게). body: { shiftMs } · { at } · {}(실제 시각) — 뒤로 옮기면 되돌림을 지나지 않는다
   */
  const moveClock = async (body) => {
    for (;;) {
      const c = await call("GET", "/review/clock")
      const now = Date.parse(c.now)
      const target =
        body.at != null
          ? Date.parse(body.at)
          : now - c.shiftMs + (body.shiftMs ?? 0)
      const four = nextDailyReset(now)
      const crosses = !openingRule && target >= four
      const whole = !crosses || target < four + 5 * 3_600_000
      const stop = four + 30_000
      const before = crosses ? (await adminLogin()).generation : undefined
      const result = await call("POST", "/review/clock", {
        body: whole
          ? body
          : body.at != null
            ? { at: new Date(stop).toISOString() }
            : { shiftMs: c.shiftMs + (stop - now) },
      })
      if (crosses) {
        await waitFor(
          "시계 옮김 — 매일 04:00 되돌림 뒤 새 세대",
          async () => (await adminLogin()).generation !== before
        )
        await openingRuleOff()
      }
      if (whole) return result
    }
  }
  return {
    openingRuleOff,
    /**
     * 처음 상태로 — 시드 예약(뜬 때 + 상대 분)이 한 날 안에 들도록 시험 시계를 매일 04:00(한국 시간) 되돌림 뒤 04:00:30으로
     * 옮겨 시작하는 때가 둘이다(그 뒤 시드는 옮긴 시각 기준 — 되돌림이 다시 놓음). 화면 · 시험은 오늘을 서버 시각으로 정한다
     * (W-3 `clockOffset` · W-1 가장 늦은 보고 · 시험 `serverNow`) — 시계를 옮겨도 날이 엇갈리지 않는다.
     * (가) 되돌림 한 시간 앞(03:00-04:00): 모듈이 시계를 +15분 · +21분 옮기다 04:00을 넘으면 세대가 바뀌어 시드 예약 · 재실이
     *     달라졌다(03:51에 05가 10번 모두 빨강 — 07 검증기록 7 · W1-49 같은 입력 같은 결과)
     * (나) 시드가 한국 시간 자정을 넘는 저녁(자정 − 가장 늦은 시드 끝 이후): 시드를 「오늘」로 가정한 시험이 시각에 따라 갈렸다
     *     (21:27에 58 W3-70이 매번 빨강 — 시드 C +120분을 30분 옮기면 다음 날 00:00 · 10 검증기록). 옮김은 몇 ms(10시간 3ms 잼)
     */
    reset: async () => {
      await call("POST", "/review/reset")
      // 시드 「영업 시작 09:00」 규칙은 끈다 — 실제 시각에 따라 모듈이 09:00(한국 시간)을 지나면 방 넷이 켜져 결과가 갈린다
      // ((가) · (나)와 같은 까닭 · D-059). 규칙을 보는 모듈만 `export const openingRule = true`로 켠 채 시작한다.
      // 04:00:30으로 옮기면 되돌림이 세대를 다시 바꾼다 — 옮김(moveClock)이 새 세대에서 다시 끈다(전에는 저녁 · 03시대에 켜진 채 시작 · D-069)
      await openingRuleOff()
      const now = Date.parse((await call("GET", "/review/clock")).now)
      const why = dailyResetShift(now)
      if (why === undefined) return { movedPastDailyReset: false }
      await moveClock({ shiftMs: why.to - now })
      return { movedPastDailyReset: true, why: why.why }
    },
    clock: () => call("GET", "/review/clock"),
    shift: async (ms) => {
      const now = await call("GET", "/review/clock")
      return moveClock({ shiftMs: now.shiftMs + ms })
    },
    setClock: (body) => moveClock(body),
    setValues: (deviceId, values) =>
      call("POST", `/review/devices/${deviceId}/values`, { body: { values } }),
    setPeople: (roomId, count) =>
      call("POST", `/review/rooms/${roomId}/people`, { body: { count } }),
    login: (userId) => call("POST", "/login", { body: { userId } }),
    state: (token) => call("GET", "/state", { token }),
    fault: (token, deviceId, scenario) =>
      call("POST", "/faults", { token, body: { deviceId, scenario } }),
    updateAccount: (token, userId, patch) =>
      call("PATCH", `/admin/accounts/${userId}`, { token, body: patch }),
    /** 관리자 초기화(새 세대) — 응답 뒤 새 세대의 시드 영업 시작 규칙을 끈다(D-069) */
    adminReset: async (token) => {
      const result = await call("POST", "/admin/reset", { token })
      await openingRuleOff()
      return result
    },
    // ── 예약(판정 표 09) ──
    reservations: (token) => call("GET", "/reservations", { token }),
    reserve: (token, body) => call("POST", "/reservations", { token, body }),
    retime: (token, id, body) =>
      call("PATCH", `/reservations/${id}`, { token, body }),
    cancel: (token, id) =>
      call("POST", `/reservations/${id}/cancel`, { token }),
    extend: (token, id, minutes) =>
      call("POST", `/reservations/${id}/extend`, { token, body: { minutes } }),
    kioskTrial: () => call("POST", "/terminal/trial"),
    kioskReserve: (token, body) =>
      call("POST", "/kiosk/reservations", { token, body }),
    faults: (token) => call("GET", "/faults", { token }),
    // ── 이상 기록(판정 표 07 W1-56-W1-60 · 계약 1.6.0) ──
    anomalies: (token) => call("GET", "/anomalies", { token }),
    ack: (token, id, key) =>
      fetch(`${simUrl}/api/anomalies/${id}/ack`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "idempotency-key": key,
        },
      }).then(async (r) => ({
        status: r.status,
        body: await r.json().catch(() => undefined),
      })),
    /** 시험 시계를 지금 시각에 멈춘다(1초 보고가 멈춤 — 화면 값과 /api/state를 같은 때로 견줄 때만 잠깐) */
    freeze: async () => {
      const now = await call("GET", "/review/clock")
      return moveClock({ at: now.now })
    },
    /** 멈춘 시각에서 다시 흐르게(옮긴 ms를 그대로 두고 고정만 푼다) */
    resume: async () => {
      const now = await call("GET", "/review/clock")
      return moveClock({ shiftMs: now.shiftMs })
    },
  }
}

// ── 화면 ──────────────────────────────────────────────────────────

export const ROLE_LABEL = {
  user: "일반 사용자",
  operator: "운영자",
  admin: "관리자",
}

/** 데모 로그인 단추로 W-1까지 — 실시간이 맞춰질(서버 연결 · 값이 그려짐) 때까지 */
export async function signIn(page, base, role) {
  await page.goto(`${base}/`)
  await page
    .getByRole("button", { name: `${ROLE_LABEL[role]}로 들어가기` })
    .click()
  await page.waitForURL(/\/dashboard$/)
  await waitLive(page)
}

/**
 * 주소마다 그 화면의 표지(W-1은 `waitLive`) — 메뉴로 옮겨 다니는 시험이 기다리는 것은 이 표 한 곳에서만 고른다.
 * 자리 화면(`pending-screen`)이 실제 화면으로 바뀌면 여기 한 줄만 고친다(판정 표 08 — /control이 자리에서 W-2로 바뀌자 04 · 19가 옛 자리를 기다린 실패).
 * 모듈이 `pending-screen`을 곧바로 기다리면 실행기가 막는다.
 */
export const SCREEN_MARK = {
  "/control": '[data-part="control"]',
  "/rooms": '[data-part="rooms"]',
}

/**
 * 데모 안내 둘러보기(W1-11 · D-077) — 로그인하고 들어간 첫 화면에서 첫 안내(화면을 덮는 투어)가 저절로 열리고, 저장 키 값이
 * 「hide:<그날 한국 날짜>」(오늘 하루 보지 않기)면 그날은 열지 않는다(D-092 · D-093). 실행기 `ctx.open`은 이 값을 미리 넣어 「오늘 하루 보지 않기를 누른
 * 브라우저」로 시작한다(열린 둘러보기가 조작을 막지 않게 — 한 곳). 첫 안내를 보는 모듈(04 · 52 · admin 22)만 `ctx.open({ demoGuide: "first" })`.
 * 키 · 앞머리는 앱 `apps/web/src/shell/Tour.tsx` · `apps/admin/src/shell/Tour.tsx` `DEMO_CARD_KEY` · hideValue와 같아야 한다 — 실행기가 시작 때 맞춰 본다.
 * 앞 값 "collapsed"는 D-092부터 앱이 읽지 않아 모든 모듈이 첫 안내에 막혔다(CI 83a06f5부터 — 실행기 값만 고침)
 */
export const DEMO_GUIDE_CLOSED = {
  key: "vso-web-demo-card",
  prefix: "hide:",
}

/**
 * 브라우저 안에서 도는 초기 스크립트(addInitScript) — 키마다 「hide:<그날 한국 날짜>」를 넣는다. 날짜는 문서를 열 때 브라우저 시계로 셈(자정을 넘는 긴
 * 실행에도 그날 값 · 한국은 일광 절약 시간이 없어 UTC+9 고정 — @vso/core seoulDate와 같은 YYYY-MM-DD). 비었거나 지난 날의 hide 값일 때만 넣어,
 * 모듈이 스스로 넣은 다른 값은 건드리지 않는다. 함수 본문만 브라우저로 가므로 바깥 이름을 쓰지 않는다
 */
export function hideDemoGuides({ keys, prefix }) {
  try {
    const today = `${prefix}${new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)}`
    for (const key of keys) {
      const v = localStorage.getItem(key)
      if (v === null || (v.startsWith(prefix) && v !== today))
        localStorage.setItem(key, today)
    }
  } catch {
    // about:blank 등 저장소가 없는 문서
  }
}

/** 누름 감쌈을 깐 표시(Locator 원형에 한 번) */
export const STEADY_CLICK = Symbol.for("vso.steadyClick")
/** 누르기 전에 과녁을 보이게 두고 자리가 멈추기를 기다리는 동작(Locator 원형에서 감쌈) */
export const STEADY_ACTIONS = [
  "click",
  "dblclick",
  "hover",
  "tap",
  "check",
  "uncheck",
]

/**
 * 누르기 전에 과녁을 보이게 두고 자리가 멈출 때까지 — Locator의 누름 · 올림을 한 번 감싼다(실행기가 페이지를 만들 때 · 같은 원형이라 모든 페이지에 걸림).
 * 까닭: 과녁이 안쪽 스크롤 칸(W-3 격자 가로 · W-1 보조 칸 세로 · 대화상자 본문) 속에서 다 보이지 않으면 Playwright click이 누르면서 스스로
 * 스크롤하는데, 웹킷은 그 칸의 스크롤을 늦게 반영해 옮기기 전 좌표로 눌렀다 — pointerdown은 막대 · 5ms 뒤 칸이 598px 옮겨 pointerup은
 * 빈 칸 · click은 BODY로 가 예약 상세가 열리지 않음(47 W3-80 웹킷 · 게이트 동시 3에서 열다섯에 둘). Playwright 문서도 「움직이는 중이면
 * 한가운데를 눌러 다른 요소를 누를 수 있고 알아채지 못한다」고 적는다 → 자리 잡기를 페이지 JS(scrollIntoView — 동기)로 먼저 하고,
 * 자리가 두 그림 연달아 같아진 뒤 원래 동작을 부른다(그때는 Playwright가 스크롤할 일이 없음 · 판정 표 09 검증기록)
 */
export function installSteadyClick(page) {
  const proto = Object.getPrototypeOf(page.locator("body"))
  if (proto[STEADY_CLICK]) return
  for (const name of STEADY_ACTIONS) {
    const original = proto[name]
    proto[name] = async function steady(options = {}) {
      if (!options.trial) await settleInView(this, options.timeout)
      return original.call(this, options)
    }
  }
  proto[STEADY_CLICK] = true
}

/**
 * 웹킷 페이지 오류 중 「문서를 내리는 동안 시작된 같은 출처 fetch를 막은 기록」인가 — 예외가 아니라 엔진의 콘솔 오류다.
 * 웹킷은 새로고침 · 이동으로 문서를 내리는 사이 시작된 fetch를 막으며 「Fetch API cannot load <주소> due to access control checks.」를
 * 콘솔(출처 JS · 단계 error)에 남기고, Playwright 웹킷은 그런 콘솔 메시지를 모두 페이지 오류로 넘긴다(playwright-core wkPage
 * _onConsoleMessage). 최소 재현(5ms마다 fetch하는 쪽을 새로고침 · 이동 · 새 탭 열 번): 웹킷 맥 25 · 리눅스 22 · 크로뮴 · 파이어폭스 0 ·
 * fetch 거절은 쪽 안에서 잡힘(52 W1-52 CI 웹킷 — 검증기록 07 §13-1). 다른 출처면 진짜 접근 제어 실패이므로 거르지 않는다 ·
 * 잡지 않은 거절은 따로 「Unhandled Promise Rejection」 페이지 오류로 오므로 그대로 실패한다
 */
export function isWebkitUnloadFetch(error, pageUrl) {
  const line =
    String(error?.stack ?? "").split("\n")[0] ||
    `${error?.name ?? ""}: ${error?.message ?? ""}`
  const m =
    /^Fetch API cannot load (\S+) due to access control checks\.?$/.exec(line)
  if (m === null) return false
  try {
    return new URL(m[1]).origin === new URL(pageUrl).origin
  } catch {
    return false
  }
}

/** 키 누름 감쌈을 깐 표시(페이지의 keyboard 하나에 한 번) */
export const STEADY_KEYS = Symbol.for("vso.steadyKeys")
/** 누르기 전에 페이지에 걸린 초점 옮김을 먼저 돌리는 키 동작(page.keyboard에서 감쌈) */
export const STEADY_KEY_ACTIONS = ["press", "type", "down", "insertText"]

/**
 * 키를 누르기 전 · 초점을 옮기기 전에 페이지에 걸려 있는 초점 옮김을 먼저 돌린다 — page.keyboard의 키 동작과 Locator.focus를 한 번 감싼다\n * (실행기가 페이지를 만들 때 · 같은 문맥의 새 탭도). 페이지 안에서 초점을 옮기는 도우미(closeDialogs · holdToast)는 settleFocus를 먼저 부른다.
 * 까닭: 대화상자 · 목록 · 팝오버는 뜬 뒤 · 빠진 뒤 초점을 한 박자 늦게 옮긴다(React Aria FocusScope · useDialog는 rAF ·
 * kriedombu-ui overlay restore는 setTimeout 0). 그 틈에 누른 키는 아직 초점이 있는 곳(연 칸 · 본문 · 목록 단추)으로 간다 —
 * 대화상자가 뜨자마자 누른 Esc가 칸으로 가 「닫으면 연 칸으로 초점」 15초(48 점검 7 · CI 웹킷) · 닫자마자 붙잡은 토스트의 초점을
 * 늦게 돌아온 초점이 빼앗음(47 W3-50) · 목록이 뜨자마자 누른 화살표가 목록 단추로 감(48 시각 고르기 · 로컬 웹킷).
 * 주입(페이지의 rAF · setTimeout 0을 300ms 늦춤)으로 크롬 · 웹킷 모두 매번 재현했다(검증기록 09 §7-4).
 * 키를 누르기 전에 페이지 안에서 rAF → setTimeout 0을 두 번 기다리면 그때까지 걸려 있던 rAF · setTimeout 0 콜백이 먼저 돈다
 * (같은 늦춤을 받아도 차례가 같음). 숨은 탭 · 멈춘 페이지 시계(page.clock)는 rAF가 돌지 않으므로 2초면 그대로 누른다(Node 쪽 시계) · 문서가 바뀌는 중이면 기다리지 않는다
 */
export function installSteadyKeys(page) {
  // Locator.focus도 — 늦게 돌아오는 초점이 방금 옮긴 초점을 빼앗지 않게(같은 원형이라 모든 페이지에 한 번)
  const proto = Object.getPrototypeOf(page.locator("body"))
  if (!proto[STEADY_KEYS]) {
    const focus = proto.focus
    proto.focus = async function steadyFocus(options) {
      await settleFocus(this.page())
      return focus.call(this, options)
    }
    proto[STEADY_KEYS] = true
  }
  const keyboard = page.keyboard
  if (keyboard[STEADY_KEYS]) return
  for (const name of STEADY_KEY_ACTIONS) {
    const original = keyboard[name].bind(keyboard)
    keyboard[name] = async (...args) => {
      await settleFocus(page)
      return original(...args)
    }
  }
  keyboard[STEADY_KEYS] = true
}

/** 페이지에 걸린 rAF · setTimeout 0 콜백(늦은 초점 옮김)이 돌 때까지 — 숨은 탭 · 바뀌는 문서는 기다리지 않음 */
export async function settleFocus(page) {
  // 포기 시계는 Node 쪽에 — 페이지 시계를 멈춘 모듈(page.clock · kiosk 15 KI-46)에서는 페이지 안 rAF · setTimeout이 돌지 않아
  // 페이지 안 포기 시계로는 끝없이 기다렸다(그때는 늦은 초점 옮김도 돌지 않으므로 기다릴 것이 없음)
  let give
  await Promise.race([
    page
      .evaluate(async () => {
        const frame = () => new Promise((r) => requestAnimationFrame(() => r()))
        const task = () => new Promise((r) => setTimeout(r, 0))
        for (let i = 0; i < 2; i++) {
          await frame()
          await task()
        }
      })
      .catch(() => {}),
    new Promise((r) => (give = setTimeout(r, SETTLE_GIVE_MS))),
  ])
  clearTimeout(give)
}

/** settleFocus가 기다리는 상한 — 숨은 탭(rAF 멈춤) · 멈춘 페이지 시계 */
export const SETTLE_GIVE_MS = 2_000

/**
 * 누르기 전 자리가 그대로여야 하는 시간 — 「두 그림 연달아 같음」은 자리를 여러 번 다시 잡는 사이의 잠깐 멈춤을 끝으로 잘못 봤다:
 * 폭 셋을 돈 뒤 팝오버 카드가 337 → 321 → 329px로 두세 번 옮겨 앉고(움직임이 아니라 자리 계산이라 animationsDone도 못 봄), 옮김 사이에
 * 최대 85ms 멈췄다(27 W2-22 탐침 30번 중 8번 · 마지막 옮김이 누르기 4-5ms 앞인 회차 둘). 그 틈에 누르면 24px 높이 Switch를 빗나가
 * 카드 빈 곳을 누르고 명령이 생기지 않았다(파이어폭스 27 — CI 51478305485 · 맥 181번 중 1번 · 초점이 카드에 남음 · 검증기록 08)
 */
export const STEADY_STILL_MS = 150
/** 자리를 기다리는 상한 — 끝없이 도는 움직임이면 그대로 누른다 */
export const STEADY_GIVE_MS = 2_000

/** 과녁을 보이게 두고(가장 가까운 쪽 · 바깥 칸까지) 자리가 STEADY_STILL_MS 동안 그대로일 때까지(STEADY_GIVE_MS 넘으면 그대로) */
async function settleInView(locator, timeout) {
  await locator.waitFor({ state: "visible", timeout })
  await locator.evaluate(
    async (el, [still, give]) => {
      el.scrollIntoView({ block: "nearest", inline: "nearest" })
      const frame = () => new Promise((r) => requestAnimationFrame(() => r()))
      const start = performance.now()
      let last = ""
      let since = start
      while (performance.now() - start < give) {
        await frame()
        const r = el.getBoundingClientRect()
        const at = `${r.x}|${r.y}|${r.width}|${r.height}`
        const now = performance.now()
        if (at !== last) {
          last = at
          since = now
        } else if (now - since >= still) return
      }
    },
    [STEADY_STILL_MS, STEADY_GIVE_MS],
    { timeout }
  )
}

/** 데모 안내 둘러보기의 설명 카드(비모달 대화상자 「데모 안내」 — D-077) */
// 카드의 접근 이름은 단계 글이라(D-094 ① — 카드에 role=dialog · aria-label=단계 제목) 이름이 아니라 표지로 잡는다
export const demoDrawer = (page) => page.locator('[data-part="tour-card"]')

/**
 * 머리의 「데모 안내」 단추로 둘러보기를 연다(첫 안내부터) — 보조 단추가 하나라 좁은 폭에서도 「더보기」로 접지 않는다(kriedombu-ui v0.10.1 · 장부 K-6).
 * 이미 열려 있으면 그대로. 카드가 제자리를 잡을 때까지(크기를 재기 전 첫 그림은 투명)
 */
export async function openDemoGuide(page) {
  const card = demoDrawer(page)
  // 떠 있는 것이 닫은 뒤 「데모 안내」 단추 짚기(D-094)면 확인으로 거두고 연다 — 그 카드를 둘러보기로 알고 다음을 찾다 멈췄다
  const tour = page.locator('[data-part="tour"]')
  if (
    (await tour.count()) > 0 &&
    (await tour.getAttribute("data-tour-step")) === "pointer"
  ) {
    await page.locator('[data-part="tour-pointer-ok"]').click()
    await tour.waitFor({ state: "detached" })
  }
  if ((await card.count()) === 0)
    await page.locator('[data-part="demo-guide-open"]').click()
  await page.locator('[data-part="tour-card"][data-measured="true"]').waitFor()
  return card
}

/** 둘러보기를 카드의 닫기 단추로 닫고 문서에서 빠질 때까지 */
export async function closeDemoGuide(page) {
  const card = demoDrawer(page)
  if ((await card.count()) === 0) return
  await card.locator('[data-part="tour-close"]').click()
  // 처음 닫으면 「데모 안내」 단추 자리를 짚는 한 장이 뜬다(D-094 — 앱을 연 뒤 한 번) → 확인
  const tour = page.locator('[data-part="tour"]')
  const step =
    (await tour.count()) > 0 ? await tour.getAttribute("data-tour-step") : null
  if (step === "pointer")
    await page.locator('[data-part="tour-pointer-ok"]').click()
  else {
    const ok = page.locator('[data-part="tour-pointer-ok"]')
    await ok
      .waitFor({ timeout: 1_500 })
      .then(() => ok.click())
      .catch(() => {})
  }
  await tour.waitFor({ state: "detached" })
}

/** 주소의 화면 표지가 보일 때까지 */
export async function waitScreen(page, path, timeout = 20_000) {
  const mark = SCREEN_MARK[path]
  if (!mark) throw new Error(`화면 표지가 없는 주소 ${path}`)
  await page.locator(mark).first().waitFor({ timeout })
}

/**
 * 서버 연결 · 맞춤 끝 · 타일이 그려짐 · 첫 갱신이 그려짐(헤더 meta 「마지막 갱신 hh:mm:ss」).
 * 마지막 조건이 없을 때는 타일이 먼저 그려지고 첫 보고 전의 「1초마다 갱신」만 보이는 짧은 틈에 헤더를 한 번 읽어 null이 됐다(05 W1-29 · 06 W1-22 — 셸이 AdminFrame으로 바뀐 뒤)
 */
export async function waitLive(page, timeout = 20_000) {
  await waitFor(
    "W-1 서버 연결 · 맞춤 끝 · 첫 갱신",
    () =>
      page.evaluate(
        () =>
          document
            .querySelector('[data-part="connection"]')
            ?.getAttribute("data-mode") === "server" &&
          !document.querySelector('[data-part="syncing"]') &&
          [...document.querySelectorAll("li")].some((li) =>
            li.textContent?.includes("연결된 기기")
          ) &&
          /마지막 갱신 \d{2}:\d{2}:\d{2}/.test(document.body.textContent ?? "")
      ),
    { timeout }
  )
}

/** 화면이 보이는 숫자 글 「1,234.5」 → 수 */
export const parseNum = (text) => Number(String(text).replace(/,/g, ""))

/**
 * 숫자 타일 여섯 — 「전력 사용량 0.8kW」 · 「연결된 기기 60/ 60」 …(LiveStatTiles의 li 글)
 * 끊긴 동안 붙는 「마지막 수신」 글은 떼고 앞 숫자만 읽는다
 */
export async function tiles(page) {
  const texts = await page.evaluate(() =>
    [...document.querySelectorAll("li")].map(
      (l) => l.textContent?.replace(/\s+/g, " ").trim() ?? ""
    )
  )
  const pick = (label) => {
    const t = texts.find((x) => x.startsWith(label))
    if (t === undefined) return undefined
    const m = new RegExp(`^${label} ?([\\d,.]+|—)(?:[^\\d]*?/ ?(\\d+))?`).exec(
      t
    )
    if (!m) return { text: t }
    return {
      text: t,
      value: m[1] === "—" ? null : parseNum(m[1]),
      of: m[2] === undefined ? undefined : Number(m[2]),
    }
  }
  return {
    power: pick("전력 사용량"),
    connected: pick("연결된 기기"),
    temperature: pick("평균 온도"),
    humidity: pick("평균 습도"),
    pm25: pick("평균 미세먼지"),
    occupied: pick("재실 있는 방"),
  }
}

/**
 * 기기 표의 줄(넓은 폭의 표) — [기기 · 종류 · 값 · 연결 · 마지막 수신 · 이상].
 * 표는 보이는 행 + 앞뒤 여유 행만 그린다(kriedombu-ui DataTable virtualize — PF-24 · D-072): 그린 행이 모두가 아니면(aria-rowcount)
 * 문서를 반 화면씩 내리며 모아 표 차례(aria-rowindex)로 돌려주고 스크롤 자리를 되돌린다. 자리 행(aria-hidden spacer)은 세지 않는다
 */
export async function deviceRows(page) {
  return page.evaluate(async () => {
    const table = document.querySelector('[data-part="devices"] table')
    if (table === null) return []
    const two = () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const seen = new Map()
    const read = () => {
      for (const r of table.querySelectorAll("tbody > tr[data-row-id]"))
        seen.set(r.getAttribute("data-row-id"), {
          index: Number(r.getAttribute("aria-rowindex") ?? 0),
          cells: [...r.children].map(
            (x) => x.textContent?.replace(/\s+/g, " ").trim() ?? ""
          ),
        })
    }
    read()
    // 머리 행 하나를 뺀 몸 행 수 — 속성이 없으면 창 그리기가 아님(모두 그림)
    const total = Number(table.getAttribute("aria-rowcount") ?? 0) - 1
    if (total > 0 && seen.size < total) {
      const y0 = scrollY
      const box = table.getBoundingClientRect()
      const end = box.bottom + scrollY
      for (
        let y = box.top + scrollY - innerHeight / 2;
        seen.size < total && y < end;
        y += innerHeight / 2
      ) {
        scrollTo(0, Math.max(0, y))
        await two()
        read()
      }
      scrollTo(0, y0)
      await two()
    }
    return [...seen.values()]
      .sort((a, b) => a.index - b.index)
      .map(({ cells: c }) => ({
        name: c[0],
        kind: c[1],
        value: c[2],
        // 보이는 글로 가른다(끊김 · 연결됨) — 데이터 속성은 부품이 넘기지 않을 수 있다
        link:
          c[3] === "끊김" ? "stale" : c[3] === "연결됨" ? "connected" : null,
        last: c[4],
        alert: c[5],
      }))
  })
}

/** 방 패널 글(data-room) */
export async function roomText(page, roomId) {
  return page.evaluate(
    (id) =>
      document
        .querySelector(`[data-part="room"][data-room="${id}"]`)
        ?.textContent?.replace(/\s+/g, " ") ?? null,
    roomId
  )
}

/**
 * W-1 이상 목록(보조 칸 — 접힘 · 판정 표 07 W1-23 · W1-54)을 펼친다 — 이미 펼쳐져 있으면 그대로.
 * 펼친 뒤 「지금」 목록 · 불러오는 중 · 오류 가운데 하나가 그려질 때까지
 */
export async function openAnomalies(page) {
  const fold = page.locator('[data-part="anomalies"]')
  const button = fold.getByRole("button", { name: /^이상 목록/ }).first()
  if ((await button.getAttribute("aria-expanded")) !== "true")
    await button.click()
  // 웹킷에서 Playwright의 「보임」은 접힌 칸(hidden="until-found") 안도 보임으로 센다 → 칸이 펼쳐진 뒤에 기다림(openFold 설명)
  await foldOpened(button, "이상 목록")
  await fold
    .locator(
      '[data-part="anomalies-now"], [data-part="anomalies-loading"], [data-part="anomalies-failed"]'
    )
    .first()
    .waitFor()
}

/**
 * 지금 있으면 그 글 · 없으면 "" — 기다리지 않는다(기다림 조건 · 한 번 읽기용).
 * `locator.innerText()`는 요소가 생길 때까지 기다려, 빨강일 때 기다림 조건 안의 읽기 한 번이 수 초씩 막혔다(갈래 C 보고 · D-112) —
 * 실행기 정적 검사가 모듈의 `.innerText().catch(` 꼴을 막고 이것으로 바꾸게 한다
 */
export async function textNow(locator) {
  if ((await locator.count()) === 0) return ""
  return locator
    .first()
    .innerText({ timeout: 1000 })
    .catch(() => "")
}

/** W-1 이상 목록 묶음 글 — now 「지금」 · resolved 「오늘 해소됨」(펼친 뒤 · 없으면 "") */
export async function anomalyText(page, group = "now") {
  const l = page.locator(`[data-part="anomalies-${group}"]`)
  return (await l.count()) === 0 ? "" : l.first().innerText()
}

/** 연결 모드 표시(data-mode — server · offline · local) */
export async function modeOf(page) {
  return page.evaluate(
    () =>
      document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode") ?? null
  )
}

/** 헤더 보조 줄 「1초마다 갱신 · 마지막 갱신 hh:mm:ss」 */
export async function headerLine(page) {
  return page.evaluate(() => {
    const t = document.body.textContent ?? ""
    return (
      /(1초마다 갱신 · 마지막 갱신 \d{2}:\d{2}:\d{2}|갱신 멈춤 · 마지막 갱신 \d{2}:\d{2}:\d{2})/.exec(
        t
      )?.[1] ?? null
    )
  })
}

/**
 * /api/state 한 벌에서 화면 타일이 보여야 할 값을 따로 계산한다(판정 기준 — 화면 코드를 가져다 쓰지 않는다)
 * 전력 = 콘센트 watts 합 ÷ 1000 소수 한 자리(사람이 정할 것 1번) · 끊김 = 가장 늦은 보고보다 DEVICE_STALE_MS 넘게 늦음(4번)
 * 평균 = 환경 센서의 산술 평균 소수 한 자리(W1-18) · 재실 있는 방 = view present
 */
export function expectBoard(state) {
  const devs = state.devices
  const at = (d) =>
    d.state === null ? undefined : Date.parse(d.state.lastReportAt)
  const latest = Math.max(...devs.map(at).filter((x) => x !== undefined))
  const stale = devs.filter(
    (d) => at(d) === undefined || latest - at(d) > DEVICE_STALE_MS
  )
  const vals = (kind) =>
    devs
      .filter((d) => d.kind === kind && d.state !== null)
      .map((d) => d.state.values)
  const mean = (xs) =>
    xs.length === 0 ? null : round1(xs.reduce((a, b) => a + b, 0) / xs.length)
  const env = vals("envSensor")
  return {
    total: devs.length,
    connected: devs.length - stale.length,
    staleIds: stale.map((d) => d.id),
    powerKw: round1(vals("outlet").reduce((a, v) => a + v.watts, 0) / 1000),
    temperature: mean(env.map((v) => v.temperature)),
    humidity: mean(env.map((v) => v.humidity)),
    pm25: mean(env.map((v) => v.pm25)),
    occupied: state.rooms.filter((r) => r.occupancy.view === "present").length,
    roomCount: state.rooms.length,
    latestHms: hms(devs.find((d) => at(d) === latest)?.state.lastReportAt),
  }
}

/** 타일 여섯이 expectBoard와 같은지 — 다른 칸 목록(빈 배열이면 같음) */
export function tileDiff(t, e) {
  const bad = []
  const eq = (name, got, want) => {
    if (got !== want) bad.push(`${name} 화면 ${got} · 기대 ${want}`)
  }
  eq("전력 kW", t.power?.value, e.powerKw)
  eq("연결된 기기", t.connected?.value, e.connected)
  eq("연결된 기기 전체", t.connected?.of, e.total)
  eq("평균 온도", t.temperature?.value, e.temperature)
  eq("평균 습도", t.humidity?.value, e.humidity)
  eq("평균 미세먼지", t.pm25?.value, e.pm25)
  eq("재실 있는 방", t.occupied?.value, e.occupied)
  eq("방 수", t.occupied?.of, e.roomCount)
  return bad
}

/**
 * 관제 타일이 /api/state와 같아질 때까지 기다린다 — 시험 시계를 멈춰(1초 보고가 멈춤) 화면이 따라잡은 뒤 견주고,
 * `during({ expect, state })`는 멈춘 채로 돈다(같은 때의 화면 · 서버를 더 견줄 때). 타일과 서버 기대값을 한 번 읽어 견주면
 * 시계를 옮긴 뒤 보고가 차례로 들어오는 동안의 중간 값을 읽었다(09 — 화면 2/60 · 서버 58 · 3초 뒤 58/60 · 검증기록 13 §11-13).
 * 모듈은 `ctx.expectBoard`를 기다림(`ctx.waitFor`) 밖에서 부르지 않는다 — 실행기 정적 검사
 */
export async function boardSameAsState(ctx, page, what, during) {
  // 토큰은 견줄 때마다 새로 — 시계를 15분 넘게 옮기면 앞 토큰은 끝난다
  const token = await ctx.tokenOf(ctx.api, "admin")
  await ctx.api.freeze()
  try {
    let e
    await ctx.waitFor(what, async () => {
      e = expectBoard(await ctx.api.state(token))
      const diff = tileDiff(await ctx.tiles(page), e)
      if (diff.length) throw new Error(diff.join(" · "))
      return true
    })
    const result = { expect: e, state: await ctx.api.state(token) }
    if (during) await during(result)
    return result
  } finally {
    await ctx.api.resume()
  }
}

/** 로그인 응답의 토큰(사람 토큰 — 시험이 /api/state · 관리자 연산을 부를 때) */
/**
 * 기준 값을 모두 기준 안 가운데로 넣는다(시험 약속 「기기 값 넣기」) — 이상 수를 세는 줄(W1-23)의 출발점을 정한다.
 * 시드 습도가 하한 40에 붙어 있고(40 · 42 · 44%) 값이 1초마다 무작위로 걸어(core evolveValues), 시계를 옮긴 만큼 걸으면
 * 저절로 「기준 넘음」이 하나 더 생겼다(04:00 앞 시계 옮김 뒤 07이 4번 중 4번 「5개」 — 검증기록 7)
 */
export async function calmValues(api) {
  const s = await api.state(await tokenOf(api, "admin"))
  for (const d of s.devices) {
    const kind = d.state?.values?.kind
    if (kind === "envSensor")
      await api.setValues(d.id, { temperature: 22, humidity: 50, pm25: 12 })
    else if (kind === "outlet" && d.state.values.power === "on")
      await api.setValues(d.id, { watts: 50 })
  }
}

export async function tokenOf(api, role) {
  return (await api.login(`demo-${role}`)).token
}

/** 계정 메뉴에서 로그아웃 */
export async function signOut(page) {
  await page.getByRole("button", { name: /^사용자 메뉴/ }).click()
  await page.getByRole("menuitem", { name: "로그아웃" }).click()
  await page.waitForURL((u) => new URL(u).pathname === "/")
}

/** 타일 하나의 글 — 「전력 사용량 1.2 kW」 */
export async function tileText(page, label) {
  return page.evaluate((label) => {
    const li = [...document.querySelectorAll("li")].find((l) =>
      l.textContent?.startsWith(label)
    )
    return li?.textContent?.replace(/\s+/g, " ").trim() ?? null
  }, label)
}

/**
 * 가로채기를 페이지가 사는 동안 켜 둔다 — 아무 주소에도 맞지 않는 route 하나를 모든 엔진에.
 * 마지막 route를 걷으면 Playwright가 가로채기를 끄며 그때 처리 중인 요청을 서버 쪽에서 먼저 넘겨 버린다(1.63 `Route.removeHandler`):
 * - 파이어폭스: 가로챈 채 끊기는 중인 요청을 되돌리다 `NS_BINDING_ABORTED [nsIInterceptedChannel.resetInterceptionWithURI]`로
 *   `unroute`가 던진다(판정 표 10 AD-31 — 요청을 끊는 route를 1,500번 걷음 → 옛 꼴 오류 338 · 이 route를 둔 꼴 0)
 * - 크로뮴 · 웹킷: `route.fetch()`를 기다리던 손잡이가 뒤늦게 `fulfill`하면 서버가 「Route is already handled!」로 거절해
 *   기다리지 않은 실패가 된다(CI web 크로뮴 — 2초 주기 받기를 `rewriteJson`으로 바꾸던 route를 걷음 · 앱 밖 최소 재현: 받는 중 걷기 5번 →
 *   옛 꼴 크로뮴 5/5 · 웹킷 5/5 · 이 route를 둔 꼴 0/5 · 0/5)
 * 패턴 목록이 비지 않으면 서버가 가로채기를 끄지 않아 둘 다 나지 않는다
 */
export const NEVER_URL = /^vso-never:/
export async function keepInterception(page) {
  await page.route(NEVER_URL, (route) => route.fallback())
}

export async function holdRoute(page, pattern) {
  let open
  const gate = new Promise((r) => (open = r))
  const handler = async (route) => {
    await gate
    await route.fallback().catch(() => {})
  }
  await page.route(pattern, handler)
  return {
    async release() {
      open()
      await page.unroute(pattern, handler)
    },
  }
}

/**
 * 로딩 스켈레톤 조각이 모두 보이는 크기인가 — kriedombu-ui 상자 스켈레톤(`shape="box"`)은 감싼 것의 높이를 채워
 * 높이 없는 칸(Stack 등) 안에서는 0으로 접힌다(S-1 단추 자리가 보이지 않았음 — W1-2). 「있다」만 보면 못 가른다.
 * 그래서 보이는 조각은 모두 0보다 커야 한다(숨긴 꼴의 조각은 세지 않음)
 */
export async function skeletonsShown(ctx, page, selector, where) {
  // 숨긴 꼴의 조각은 뺀다 — DataTable은 넓은 표와 좁은 목록을 둘 다 그리고 하나를 숨긴다(v0.13.0 isLoading — 장부 K-10).
  // 보이는 조각이 하나도 없으면 sizes가 비어 실패한다
  const sizes = await page
    .locator(`${selector} .kui-skeleton`)
    .evaluateAll((els) =>
      els
        .filter((e) => e.checkVisibility())
        .map((e) => {
          const r = e.getBoundingClientRect()
          return [Math.round(r.width), Math.round(r.height)]
        })
    )
  ctx.check(
    sizes.length > 0 && sizes.every(([w, h]) => w > 0 && h > 0),
    `${where} 스켈레톤 조각이 보이는 크기 — ${JSON.stringify(sizes)}`
  )
}

/** 화면 숫자 글 — 브라우저와 같은 ko-KR 꼴(천 단위 쉼표 · 소수 한 자리까지) */
export const num = (n) =>
  new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 1 }).format(n)
export const round1 = (n) => Math.round(n * 10) / 10

/** 「2026-12-18T14:03:12+09:00」 → 「14:03:12」 */
export const hms = (iso) => /T(\d{2}:\d{2}:\d{2})/.exec(iso)?.[1]

// ── 폭 셋 · axe ───────────────────────────────────────────────────

export const WIDTHS = [360, 768, 1280]

/**
 * 그 상태에서 360 · 768 · 1280 가로 스크롤 0(엔진 셋 — B2B check:layout-engines 꼴)
 * 폭을 바꾼 뒤 크기를 늦게 잡는 것(차트 SVG — ResizeObserver 뒤 다음 그림에서 다시 그림)이 있어 그림 몇 장으로 정하지 않고,
 * 가로 스크롤이 0이 될 때까지 그림마다 다시 잰다(한도 3초 — 넘으면 마지막 값과 가장 넓은 요소로 실패)
 */
/**
 * 바탕이 비치는 내용 칸 — 카드 꼴(카드 모서리 + 테두리 · 40px 넘음)인데 바탕이 투명한 본문 안 요소의 이름.
 * 본문 바탕에 브랜드 기운을 주고 내용 칸만 흰 바탕(surface)으로 두므로(D-040) 앱이 만든 칸이 바탕을 비치면 그 칸만 색이 다르다
 * (W-3 시간표 격자 감싸개가 그랬음). 폭 셋 검사(layout3)가 폭마다 부른다.
 * kriedombu-ui 빈 상태 · 오류 상태도 센다(v0.12.0 — 본문 바탕 위 상자는 앱이 `variant="card"`를 고름 · 장부 K-5 · D-072).
 * 다른 서피스(패널 · 창) 안이라 패키지가 선을 뗀 칸(선 색 투명)은 놓인 서피스 바탕을 따르므로 세지 않는다
 */
export async function seeThroughCards(page) {
  return page.evaluate(() => {
    const probe = document.createElement("div")
    probe.style.borderRadius = "var(--kui-card-r)"
    document.body.append(probe)
    const cardR = getComputedStyle(probe).borderTopLeftRadius
    probe.remove()
    const found = []
    for (const el of document.querySelectorAll("main *")) {
      const cs = getComputedStyle(el)
      if (
        cs.borderTopLeftRadius !== cardR ||
        cs.borderTopWidth === "0px" ||
        cs.borderTopStyle === "none"
      )
        continue
      const r = el.getBoundingClientRect()
      if (r.width < 40 || r.height < 40) continue
      if (cs.borderTopColor === "rgba(0, 0, 0, 0)") continue
      if (cs.backgroundColor === "rgba(0, 0, 0, 0)")
        found.push(
          `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]}`
        )
    }
    return found
  })
}

export async function layout3(page, where, widths = WIDTHS) {
  const height = page.viewportSize()?.height ?? 900
  const bad = []
  const card = await openCard(page)
  for (const width of widths) {
    await page.setViewportSize({ width, height })
    const r = await page.evaluate(
      (limit) =>
        new Promise((done) => {
          const end = performance.now() + limit
          const measure = () => {
            const d = document.documentElement
            const scroll = d.scrollWidth - d.clientWidth
            if (scroll <= 0) return done({ scroll: 0 })
            if (performance.now() > end) {
              let widest = null
              for (const el of document.querySelectorAll("body *")) {
                const right = el.getBoundingClientRect().right
                if (right > d.clientWidth && (!widest || right < widest.right))
                  widest = {
                    right,
                    name: `${el.tagName.toLowerCase()}[${el.getAttribute("data-slot") ?? ""}]`,
                  }
              }
              return done({ scroll, widest: widest?.name })
            }
            requestAnimationFrame(measure)
          }
          requestAnimationFrame(measure)
        }),
      3_000
    )
    if (r.scroll > 0)
      bad.push(`${width} 가로 스크롤 ${r.scroll}px(${r.widest})`)
    const see = await seeThroughCards(page)
    if (see.length > 0)
      bad.push(`${width} 바탕이 비치는 내용 칸 ${see.join(" · ")}`)
  }
  await page.setViewportSize({ width: 1280, height })
  if (bad.length) throw new Error(`${where}: ${bad.join(" · ")}`)
  if (card !== null) await cardBack(page, where, card)
}

/**
 * 열린 W-2 카드(기기 카드 · 방 카드) — 폭과 관계없이 같은 팝오버(D-038)라 폭을 바꿔도 열린 채여야 한다(판정 표 08 W2-8).
 * 폭 셋을 돈 뒤 같은 카드가 열려 있는지 본다 — 닫혔으면 실패(다시 열리기 전에 읽거나 axe를 돌리면 카드 없는 화면을 보게 된다)
 */
async function openCard(page) {
  return page.evaluate(() => {
    const d = document.querySelector('[data-part="device-detail"][data-device]')
    if (d)
      return `[data-part="device-detail"][data-device="${d.getAttribute("data-device")}"]`
    const r = document.querySelector('[data-part="room-detail"][data-room]')
    if (r)
      return `[data-part="room-detail"][data-room="${r.getAttribute("data-room")}"]`
    return null
  })
}

async function cardBack(page, where, card) {
  await cardSettled(page)
  await page
    .locator(card)
    .waitFor({ timeout: 10_000 })
    .catch(() => {
      throw new Error(`${where}: 폭을 바꾼 뒤 카드가 열려 있지 않음(${card})`)
    })
}

/**
 * axe 예외는 두지 않는다 — 앞의 패키지 원인 셋(AdminFrame 사람 단추 이름 · 사이드 브랜드 줄 · Popover 칸 aria-labelledby)은
 * kriedombu-ui v0.12.0에서 고쳐져 지움(장부 K-1 · K-2 · K-4 · D-072).
 * React Aria 알림(LiveAnnouncer `[data-live-announcer="true"]`)은 걸러내지 않고 검사에서 뺀다(아래 ANNOUNCER) — 버튼 처리 중 알림(role=log 안
 * role=img가 단추를 aria-labelledby로 가리킴)이 단추가 사라진 뒤(로그인 → W-1) 7초 동안 남아 role-img-alt가 난다. 위반 노드를 axe가 본 뒤
 * 다시 찾아 조건을 보는 꼴은, 부하로 axe가 느려지면 그 사이 알림이 만료돼 노드를 못 찾아 빨강이 됐다(부하 10번 — 검증기록 7) → 알림 영역을 axe 범위 밖으로
 */
/** axe 위반 0(chromium — B2B check:a11y 꼴) · 대비 1:1 「검토 필요」도 위반으로 셈(판정 표 06 U-16 · D-025) */
const ANNOUNCER = '[data-live-announcer="true"]'

/**
 * 포인터를 왼쪽 위 구석(위 띠 글)으로 옮기고 툴팁이 닫힐 때까지. 기기 표시를 누른 뒤 포인터가 그 위에 남으면 툴팁이 뜨고, 툴팁이
 * 열린 동안 Esc는 React Aria 툴팁이 문서 캡처에서 먼저 받아 툴팁만 닫는다(useTooltipTrigger — 전파를 멈춤 · APG 툴팁 꼴).
 * 그래서 카드를 Esc로 닫는 시험은 앞에서 이것을 부른다(22 「360 팝오버 Esc」 부하 10번 중 1번 — 그때 툴팁이 열려 있었음)
 */
export async function restPointer(page, where) {
  await page.mouse.move(0, 0)
  await page
    .waitForFunction(
      () => document.querySelector('[role="tooltip"]') === null,
      null,
      { timeout: 30_000 }
    )
    .catch(() => {
      throw new Error(`${where}: 툴팁이 30초 안에 닫히지 않음`)
    })
}

/**
 * axe 앞 쉼 상태 — 마우스를 왼쪽 위 구석(위 띠 글)으로 옮기고 툴팁이 닫힐 때까지 기다린다.
 * 방금 누른 단추 위에 마우스가 남으면 툴팁(포털 — 랜드마크 밖)이 뜨고, 그것이 axe 도중에 뜨면 region이 난다(부하에서만 — 검증기록 7)
 */
/**
 * 움직임이 끝났는가 — 페이지 안에서 도는 술어(page.evaluate · waitForFunction에 그대로 넘김). `within`(선택자)이 있으면 그 안의 움직임만 본다.
 * 끝없이 도는 움직임(스피너 — iterations Infinity) · 스크롤에 묶인 움직임(duration auto — 스크롤 그림자)은 시간이 흘러도 끝나지 않으므로 뺀다.
 * 움직임을 기다리는 곳은 모두 이것을 쓴다(실행기가 다른 곳의 getAnimations를 막음) — cardSettled가 스피너를 빼지 않아 명령 진행 중인
 * 카드에서 5초(명령 시간 초과까지)를 기다렸고, 그 사이 「응답 성공(반영 전)」 상태가 끝나 26 W2-32가 360 걸음을 마치지 못했다
 */
// 그려지지 않는 요소(checkVisibility 거짓 — display none · content-visibility hidden 안)의 움직임도 뺀다: 사람이 볼 수 없고 누를 수도 없다.
// 파이어폭스는 그런 요소의 전환(접힌 칸 안 스위치 손잡이 margin-left)을 pending · startTime null로 끝없이 두어 W2-35 32가 카드 움직임 끝 5초를
// 넘겼다(고치기 전 코드로 부하 3쌍 2/5 · 3/5 · 0/3 통과 — 2026-12-19 탐침: pending=true t=0 vis=false). 크로뮴 · 웹킷은 그런 전환을 두지 않음
function animationsDone(within = null) {
  return document
    .getAnimations()
    .every(
      (a) =>
        a.playState !== "running" ||
        a.effect?.getTiming().iterations === Infinity ||
        a.effect?.getTiming().duration === "auto" ||
        (a.effect?.target instanceof Element &&
          !a.effect.target.checkVisibility()) ||
        (within !== null &&
          !(
            a.effect?.target instanceof Element &&
            a.effect.target.closest(within) !== null
          ))
    )
}

/**
 * within(선택자) 안의 움직임이 끝날 때까지 — 「같은 그림이 두 번」만으로는 옮김(transition)이 도는 도중 잠깐 멈춘 순간을 끝으로 잘못 본다
 * (CI 웹킷 52 W1-52 둘러보기 카드가 옮겨 가는 도중의 자리로 재어 「밝힌 곳을 가림」 · 검증기록 13 §11-15)
 */
export async function motionDone(page, within, where, timeout = 10_000) {
  await page.waitForFunction(animationsDone, within, { timeout }).catch(() => {
    throw new Error(
      `${where}: ${within} 안의 움직임이 ${timeout}ms 안에 끝나지 않음`
    )
  })
}

async function rest(page, where) {
  await restPointer(page, where)
  // 움직임(대화상자 · 토스트가 나타나는 opacity 전환)이 끝날 때까지 — axe는 부른 그때의 계산 값으로 대비를 재므로
  // 흐려지는 중인 글을 대비 미달로 셈(판정 표 09 W3-3 바꾸기 대화상자 · 검증기록 09)
  await page
    .waitForFunction(animationsDone, null, { timeout: 30_000 })
    .catch(() => {
      throw new Error(`${where}: 움직임이 30초 안에 끝나지 않음`)
    })
}

/**
 * 토스트(기본 3초 뒤 닫힘)가 axe 도는 사이에 닫히기 시작하면 닫히는 토스트(aria-hidden) 안 단추를 aria-hidden-focus로 셈 —
 * 그래서 axe 앞에서 열린 토스트가 모두 닫힐 때까지 기다린다(판정 표 09 W3-48 · 검증기록 09).
 * 토스트 자체를 검사할 때는 부르는 쪽이 맨 앞 토스트에 초점을 두어 타이머를 멈추고 `{ toasts: "paused" }`를 준다(W3-47 · W3-50)
 */
async function toastsSettled(page, where, toasts) {
  if (toasts === "paused") {
    const paused = await page.evaluate(() => {
      const t = document.querySelector('[data-slot="toast"][data-frontmost]')
      return t !== null && t.contains(document.activeElement)
    })
    if (!paused)
      throw new Error(
        `${where}: 토스트를 검사한다면서 맨 앞 토스트에 초점이 없음(타이머가 돎)`
      )
    return
  }
  await page
    .waitForFunction(
      () => document.querySelector('[data-slot="toast"]') === null,
      null,
      { timeout: 15_000 }
    )
    .catch(() => {
      throw new Error(`${where}: 토스트가 15초 안에 닫히지 않음`)
    })
}

export async function axe(
  ctx,
  page,
  where,
  { exclude = [], toasts = "wait" } = {}
) {
  if (ctx.engine !== "chromium") return 0
  const AxeBuilder = ctx.AxeBuilder
  await toastsSettled(page, where, toasts)
  await rest(page, where)
  let builder = new AxeBuilder({ page }).exclude(ANNOUNCER)
  for (const sel of exclude) builder = builder.exclude(sel)
  const r = await builder.analyze()
  const bad = []
  for (const v of r.violations)
    for (const n of v.nodes) bad.push(`${v.id} ${n.target.join(" ")}`)
  for (const v of r.incomplete.filter((v) => v.id === "color-contrast"))
    for (const n of v.nodes)
      if (
        n.any.some(
          (a) =>
            a.data?.messageKey === "equalRatio" || a.data?.contrastRatio === 1
        )
      )
        bad.push(`color-contrast 1:1 ${n.target.join(" ")}`)
  if (bad.length) throw new Error(`${where}: axe ${bad.join(" · ")}`)
}

/** 폭 셋 + axe 한 번에 */
export async function wide(ctx, page, where, options) {
  await layout3(page, where)
  await axe(ctx, page, where, options)
}

/**
 * 오래 가지 않는 상태(끊김 · 다시 맞추는 중 — 끊긴 때부터 10초면 로컬로 넘어감 · W1-37)에서 폭 셋 + axe.
 * 한 걸음(폭 하나 · axe)마다 끝난 뒤에도 그 상태인지 보고(`holds`), 상태가 끝났으면 `enter`로 다시 만들어 남은 걸음만 잇는다.
 * 그 상태는 한 번 끝나면 같은 창 안에서 되돌아오지 않으므로(로컬 → 실시간이 되어야 풀림) 「걸음 뒤에도 그 상태」면 그 걸음은 그 상태를 본 것이다.
 * 고치기 전: 한 창에 폭 셋 + axe를 몰아 부하(쌍 넷)에서 2.3-10초 걸려 창을 넘겼다(14 부하 30번 중 17번 — 검증기록 9)
 */
export async function wideWhile(ctx, page, where, { holds, enter, options }) {
  const steps = [
    ...WIDTHS.map((w) => [`${w}`, () => layout3(page, where, [w])]),
    ["axe", () => axe(ctx, page, where, options)],
  ]
  let i = 0
  let entered = 0
  while (i < steps.length) {
    if (!(await holds())) {
      if (++entered > steps.length)
        throw new Error(
          `${where}: 상태를 ${entered - 1}번 다시 만들어도 한 걸음을 마치지 못함(${steps[i][0]})`
        )
      await enter()
      continue
    }
    await steps[i][1]()
    if (await holds()) i++
  }
  return entered
}

// ── MQTT 흐름(시험 쪽에서 읽기 · 고쳐 쓰기) ─────────────────────────

/**
 * WebSocket 프레임을 이어 붙여 온전한 MQTT 패킷으로 자른다 — 한 패킷이 프레임 여럿으로 쪼개져 오고, 한 프레임에 패킷 여럿이 올 수 있다
 * (MQTT over WebSocket은 프레임 경계를 패킷 경계로 쓰지 않는다 — MQTT 5 6장). 방향마다 하나씩 쓴다
 */
export function mqttStream() {
  let pending = Buffer.alloc(0)
  return (chunk) => {
    pending = Buffer.concat([pending, Buffer.from(chunk)])
    const out = []
    for (;;) {
      if (pending.length < 2) break
      let len = 0
      let mul = 1
      let j = 1
      let whole = false
      while (j < pending.length && j <= 4) {
        const b = pending[j++]
        len += (b & 0x7f) * mul
        mul *= 128
        if ((b & 0x80) === 0) {
          whole = true
          break
        }
      }
      if (!whole || pending.length < j + len) break
      out.push({
        type: pending[0] >> 4,
        bodyStart: j,
        buf: Buffer.from(pending.subarray(0, j + len)),
      })
      pending = pending.subarray(j + len)
    }
    return out
  }
}

/** 가변 길이 정수 — [값, 다음 자리] */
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

/** SUBSCRIBE 패킷 하나의 토픽 필터들(MQTT 5 — 패킷 ID 2바이트 · 속성 · [길이 · 필터 · 옵션 1바이트]…) */
export function subscribeTopics(packet) {
  if (packet.type !== 8) return []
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

/** SUBACK 패킷 하나의 이유 코드 가운데 마지막 것을 code로 바꾼 새 버퍼(세대 알림 토픽은 늘 처음 — 마지막은 범위 토픽). 코드가 둘 넘을 때만 */
export function rejectLastSuback(packet, code) {
  if (packet.type !== 9) return undefined
  const buf = Buffer.from(packet.buf)
  const [plen, k0] = varint(buf, packet.bodyStart + 2)
  if (buf.length - (k0 + plen) < 2) return undefined
  buf[buf.length - 1] = code
  return buf
}

// ── W-2 도면 제어(판정 표 08) ─────────────────────────────────────

/** W-2 서버 연결 · 맞춤 끝 · 도면(또는 표)이 그려짐 */
export async function waitControl(page, timeout = 20_000) {
  await waitFor(
    "W-2 서버 연결 · 맞춤 끝 · 도면",
    () =>
      page.evaluate(
        () =>
          document
            .querySelector('[data-part="connection"]')
            ?.getAttribute("data-mode") === "server" &&
          !document.querySelector('[data-part="syncing"]') &&
          (document.querySelectorAll('[data-part="plan-device"]').length > 0 ||
            document.querySelector('[data-part="control-table"]') !== null)
      ),
    { timeout }
  )
}

/** W-2 주소로 바로(새로고침과 같음 — 새 연결) · 기기를 주면 그 상세까지 */
export async function openControl(page, base, deviceId) {
  await page.goto(
    `${base}/control${deviceId === undefined ? "" : `?device=${encodeURIComponent(deviceId)}`}`
  )
  await waitControl(page)
  if (deviceId !== undefined) {
    await page
      .locator(`[data-part="device-detail"][data-device="${deviceId}"]`)
      .waitFor()
    await cardSettled(page)
  }
}

/**
 * 열리고 닫히는 팝오버(카드)의 움직임이 끝날 때까지 — React Aria data-entering · data-exiting이 없고 팝오버 칸의 움직임이 멈춤
 * (카드 안 스피너처럼 끝없이 도는 것은 뺌 — animationsDone).
 * 열리는 움직임(칸이 커지며 자리가 바뀜) 중에 카드 안을 누르면 Playwright가 「안정되지 않음」으로 다시 시도하며 대상을 다른 정렬로
 * 스크롤하고, 그 문서 스크롤에 비모달 팝오버가 닫힌다(D-038 · kriedombu-ui isNonModal은 스크롤에 닫힘 — 파이어폭스 55에서 닫기 단추
 * 누름이 30초 시간 초과). 사람의 누름은 스크롤하지 않으므로 화면 결함이 아니라 시험의 누름 때 문제다
 */
export async function cardSettled(page) {
  await waitFor(
    "카드 움직임 끝",
    async () =>
      (await page.evaluate(
        () => document.querySelector("[data-entering], [data-exiting]") === null
      )) &&
      (await page.evaluate(animationsDone, '[data-slot="popover-panel"]')),
    { timeout: 5_000 }
  )
}

/**
 * 열린 카드(팝오버)가 누를 대상을 덮으면 닫는다 — 사람도 덮인 것은 누르지 못한다. 덮지 않으면 카드를 연 채 바로 누른다
 * (비모달 팝오버 — 다른 기기 · 방을 한 번에 누름 · D-038 · 판정 표 08 W2-8 · W2-50)
 */
async function uncover(page, target) {
  await cardSettled(page)
  await target.scrollIntoViewIfNeeded()
  const covered = await target.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const hit = document.elementFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2
    )
    return (
      hit !== null &&
      !el.contains(hit) &&
      hit.closest('[data-part="device-card"], [data-part="room-card"]') !== null
    )
  })
  if (covered) await closeCard(page)
}

/**
 * 도면의 기기 표시를 눌러 그 기기 카드를 엶(폭과 관계없이 비모달 팝오버 — 판정 표 08 W2-8 · W2-50 · D-038).
 * 다른 카드가 열려 있어도 닫지 않고 누른다(그 기기 카드로 바뀜). 이미 그 기기 카드면 누르지 않음(연 표시를 다시 누르면 닫힘)
 */
export async function openDevice(page, deviceId) {
  const card = page.locator(
    `[data-part="device-detail"][data-device="${deviceId}"]`
  )
  if ((await card.count()) > 0) return
  const marker = page.locator(
    `[data-part="plan-device"][data-device="${deviceId}"] [data-part="device-marker"]`
  )
  await uncover(page, marker)
  await marker.click()
  await card.waitFor()
  await cardSettled(page)
}

/** 도면의 방 이름을 눌러 방 카드를 엶(W2-54) — 열린 카드가 있어도 닫지 않고 누름(덮였을 때만 닫음) */
export async function openRoomCard(page, roomId) {
  const card = page.locator(`[data-part="room-detail"][data-room="${roomId}"]`)
  if ((await card.count()) > 0) return
  const name = page.locator(
    `[data-part="plan-room-name"][data-room="${roomId}"]`
  )
  await uncover(page, name)
  await name.click()
  await card.waitFor()
  await cardSettled(page)
}

/**
 * 열린 카드(기기 · 방)를 카드의 「닫기」 단추로 닫고 사라질 때까지 — 열린 카드가 없으면 아무것도 하지 않음.
 * Esc는 초점이 카드 안에 있을 때만 닫는다(비모달 팝오버 — 초점이 카드 밖에 있을 수 있음) — Esc 자체는 22 W2-9가 본다
 */
export async function closeCard(page) {
  const open = () =>
    page.evaluate(
      () =>
        document.querySelector(
          '[data-part="device-detail"], [data-part="room-detail"]'
        ) !== null
    )
  if (!(await open())) return
  await cardSettled(page)
  await page
    .locator(
      '[data-part="device-detail"] [data-part="card-close"], [data-part="room-detail"] [data-part="card-close"]'
    )
    .first()
    .click()
  await waitFor("카드 닫힘", async () => !(await open()), { timeout: 10_000 })
}

/**
 * 고르기(React Aria Select)에서 이름이 label인 선택지를 키보드로 고름 — 트리거에 초점 → Enter로 목록 → 화살표로 그 선택지까지 → Enter(walkList).
 * 팝오버 · 대화상자 안의 고르기는 마우스로 누르지 않는다: 고르기는 누름이 시작될 때(pointerdown) 모달 목록을 열고, 바로 앞의 펼침 ·
 * 팝오버 자리 옮김이 아직 움직이는 동안 Playwright의 실제 포인터 누름이 부하 아래에서 끝나지 않고 멈췄다(동시 3 · 28 W2-10 — 트리거가
 * 눌린 채(data-pressed) 목록만 열려 30초 시간 초과). 키보드 입력은 화면 움직임 · 맞춤 확인을 거치지 않는다
 */
export async function chooseOption(page, trigger, label) {
  await pickFromList(page, trigger, label, "고르기")
}

/**
 * 목록을 열어 label 칸까지 걸어가 고르고, 고른 값이 트리거에 label로 보일 때까지(chooseOption · chooseTime).
 * 고른 Enter가 다른 칸에서 받혔으면(아래 walkList — 우리 키가 아닌 초점 옮김) 그 고름은 다른 값이므로 목록을 다시 열어 한 번 더 고른다 —
 * 받은 Enter를 다시 누르는 것이 아니라 다른 칸에서 받힌 고름을 바로잡는 것이고, 그래도 다르면 실패한다
 */
async function pickFromList(page, trigger, label, kind) {
  for (let round = 0; ; round++) {
    const { list, options } = await openList(page, trigger)
    const target = options.findIndex((o) => o.label === label)
    if (target < 0 || options[target].disabled)
      throw new Error(
        `${kind}에 「${label}」 선택지가 없음(${kind === "시각 고르기" ? "고를 수 없는 값 — " : ""}${target < 0 ? "목록에 없음" : "막힘"})`
      )
    const what = `${kind} 「${label}」`
    const landed = await walkList(page, list, target, what, options)
    const shown = async () =>
      ((await trigger.textContent()) ?? "").replace(/\s+/g, " ").trim()
    try {
      await waitFor(
        `${what} 고른 값이 트리거에`,
        async () => (await shown()).includes(label),
        { timeout: 3_000 }
      )
      return
    } catch (e) {
      if (landed !== label && round === 0) {
        page[KEY_DROP]?.(
          `${what} — 고른 Enter가 「${landed}」 칸에서 받혀(우리 키가 아닌 초점 옮김) 「${await shown()}」이 골라짐 · 목록을 다시 열어 고름`
        )
        continue
      }
      e.message = `${e.message} · 트리거 「${await shown()}」 · Enter를 받은 칸 「${landed}」 · ${keysText(await keysSeen(page))}`
      throw e
    }
  }
}

/**
 * 펼친 목록(listbox)의 키 자리 — 고른 칸 표시(data-focused)가 붙은 선택지에 실제 초점(document.activeElement)도 와 있으면
 * 그 번호, 아니면 -1. 목록 안 키(화살표 · Enter · Esc)는 이것이 0 이상일 때만 누른다(walkList · openList).
 * 까닭: React Aria는 목록이 뜨면 팝오버(role=dialog · tabIndex -1) 자체에 먼저 초점을 주고(react-aria-components Popover 효과),
 * 고른 칸 표시를 그린 다음 실제 초점은 그 칸의 뒤 효과(useSelectableItem useEffect → focusSafely)에서 옮긴다. 그 효과가 부하로
 * 늦으면 data-focused만 보고 누른 화살표는 팝오버가 받아 버려진다 — 목록의 키 처리(useSelectableCollection)는 listbox에 걸려 있다
 * (CI 웹킷 c484b1d 48 「시각 고르기 「18:00」 화살표 뒤 초점 옮김(57)」 — 그때 초점 칸 · 활성 칸 모두 57 · 검증기록 09 §7-5).
 * data-focused를 읽는 곳은 여기 하나 — 실행기가 다른 곳을 막는다
 */
async function listCursor(list) {
  return list.evaluate((l) => {
    const opts = [...l.querySelectorAll('[role="option"]')]
    const i = opts.findIndex((o) => o.getAttribute("data-focused") === "true")
    return i >= 0 && opts[i] === document.activeElement ? i : -1
  })
}

/** 키 자리(listCursor)가 설 때까지 — from을 주면 그 번호와 다른 자리가 설 때까지 · 돌려준 값은 번호 */
async function waitCursor(list, what, from = -1, timeout = 5_000) {
  const r = await waitFor(
    what,
    async () => {
      const at = await listCursor(list)
      return at >= 0 && at !== from ? { at } : false
    },
    { timeout }
  )
  return r.at
}

/**
 * 페이지 키 기록(문맥마다 addInitScript — 실행기) — window 캡처 단계에서 keydown을 센다(받은 수 · 마지막 키 · 그 대상 · 시각),
 * window 거품 단계에서 그 키를 누가 처리했는지(defaultPrevented — React Aria 목록은 처리한 화살표를 막는다).
 * 「누른 키가 페이지에 닿지 않음(자동화가 잃음)」과 「닿았는데 목록이 처리하지 않음(앱 · 부품)」을 가른다(pressToMove ·
 * CI 웹킷 d3c94dc 36 「시각 고르기 「23:00」 화살표 뒤 초점 옮김(86)」 — 초점 칸 · 활성 칸 모두 86 · 검증기록 09 §7-10)
 */
export const KEY_PROBE = () => {
  const rec = {
    n: 0,
    key: "",
    target: "",
    at: 0,
    prevented: null,
    focused: "",
    marked: "",
  }
  globalThis.__vsoKeys = rec
  globalThis.addEventListener(
    "keydown",
    (e) => {
      const t = e.target
      rec.n += 1
      rec.key = e.key
      rec.target = t?.getAttribute
        ? [
            t.tagName.toLowerCase(),
            t.getAttribute("role"),
            t.textContent?.trim().slice(0, 16),
          ]
            .filter(Boolean)
            .join(" ")
        : String(t)
      rec.at = Date.now()
      rec.prevented = null
      rec.focused = ""
      // 키가 닿은 순간 목록이 고른 칸으로 표시한 선택지(data-focused — 부품 상태) — 키 앞에 상태가 되돌아갔는지(walkList)
      rec.marked =
        document
          .querySelector('[role="option"][data-focused="true"]')
          ?.textContent?.trim()
          .slice(0, 16) ?? ""
    },
    true
  )
  // 마지막 키 뒤 처음 초점을 받은 선택지(role=option)의 글 — 옮긴 뒤 곧 되돌아가도 「그 키가 옮겼다」를 남긴다(walkList)
  globalThis.addEventListener(
    "focusin",
    (e) => {
      const t = e.target
      if (
        rec.n > 0 &&
        rec.focused === "" &&
        t?.getAttribute?.("role") === "option"
      )
        rec.focused = t.textContent?.trim().slice(0, 16) ?? ""
    },
    true
  )
  globalThis.addEventListener("keydown", (e) => {
    rec.prevented = e.defaultPrevented
  })
}

/** 페이지에 키 자리 잃음을 알리는 손잡이(실행기가 페이지마다 둠 — 모듈 알림으로 적음) */
export const KEY_DROP = Symbol.for("vso.keyDrop")
/** 자동화가 잃은 키로 볼 때까지 기다리는 시간 — 페이지 타이머 틈은 CI 웹킷에서도 1.1초 안팎(검증기록 09 §7-10) */
export const LOST_KEY_MS = 2_000
/** 잃은 키를 다시 누르는 횟수 한도 */
const LOST_KEY_RETRIES = 2

/** 페이지 키 기록(KEY_PROBE) 한 번 읽기 — 기록이 없거나 읽지 못하면 undefined */
async function keysSeen(page) {
  return page
    .evaluate(() => {
      const r = globalThis.__vsoKeys
      return r ? { ...r, ago: Date.now() - r.at } : undefined
    })
    .catch(() => undefined)
}

/** 키 기록 한 줄(실패 글에 붙임) */
const keysText = (k) =>
  k === undefined
    ? "키 기록 없음"
    : `키 기록 ${k.n}번 · 마지막 ${k.key || "없음"} → ${k.target || "없음"} · ${(k.ago / 1000).toFixed(1)}초 전 · 처리(막음) ${k.prevented === null ? "거품 단계에 닿지 않음" : k.prevented ? "예" : "아니오"}`

/**
 * 옮기는 키(화살표 · Home · End · PageUp · PageDown — Shift 포함) 한 번 — 누른 뒤 moved()가 참 값을 돌려줄 때까지 기다려 그 값을 돌려준다.
 * 목록 · 표 · 격자에서 옮기는 키는 모두 이것으로 누른다(실행기 정적 검사 — 모듈은 ctx.pressToMove).
 * LOST_KEY_MS 안에 옮기지 않았는데 페이지 키 기록(KEY_PROBE)의 수가 그대로면 그 키는 페이지에 닿지 않은 것(자동화가 잃음 —
 * 페이지 · 앱은 받은 적이 없음)이라 다시 누르고 모듈 알림으로 적는다(LOST_KEY_RETRIES번까지 — 페이지가 받지 않은 키라 다시 눌러도 두 번
 * 누른 것이 아니다). 키가 닿았는데 옮기지 않으면 다시 누르지 않고 남은 시간(timeout까지)을 기다린 뒤 키 기록과 함께 실패한다 —
 * 앱 · 부품이 받은 키를 처리하지 못한 것은 덮지 않는다
 * (주입: 첫 ArrowDown을 보내지 않음 → 고치기 전 빨강 · 고친 뒤 초록 + 알림 / 페이지 캡처에서 막음 → 고친 뒤에도 빨강 + 「닿음」 기록 · 검증기록 09 §7-10)
 */
export async function pressToMove(page, key, what, moved, timeout = 15_000) {
  for (let lost = 0; ; lost++) {
    const before = await keysSeen(page)
    await page.keyboard.press(key)
    try {
      return await waitFor(what, moved, { timeout: LOST_KEY_MS })
    } catch {
      const after = await keysSeen(page)
      const notReached =
        before !== undefined && after !== undefined && after.n === before.n
      if (!notReached || lost >= LOST_KEY_RETRIES) {
        try {
          return await waitFor(what, moved, { timeout: timeout - LOST_KEY_MS })
        } catch (e) {
          e.message = `${e.message} · ${keysText(await keysSeen(page))}${notReached ? ` · 페이지에 닿지 않은 키를 ${lost}번 다시 누름` : ""}`
          throw e
        }
      }
      page[KEY_DROP]?.(
        `${what} — ${key}가 ${LOST_KEY_MS}ms 안에 페이지에 닿지 않아(키 기록 ${after.n}번 그대로) 다시 누름(${lost + 1}번째 · 받음)`
      )
    }
  }
}

/** 트리거에 초점 → Enter로 목록을 열고 실제 초점이 선택지에 올 때까지 — { list, options: [{ label, disabled }] } */
async function openList(page, trigger) {
  await trigger.focus()
  await page.keyboard.press("Enter")
  const list = page.getByRole("listbox")
  await list.waitFor()
  await waitCursor(list, "목록이 뜬 뒤 초점이 선택지에")
  const options = await list.evaluate((l) =>
    [...l.querySelectorAll('[role="option"]')].map((o) => ({
      label: o.textContent?.trim() ?? "",
      disabled: o.getAttribute("aria-disabled") === "true",
    }))
  )
  return { list, options }
}

/** 키 기록(KEY_PROBE)의 대상 글에서 선택지 이름 — 「div option 19:15」 → 「19:15」(선택지가 아니면 undefined) */
const optionOf = (k) => k?.target.match(/^\S+ option (.+)$/)?.[1]

/**
 * 펼친 목록에서 target번 선택지까지 화살표로 한 칸씩 옮긴 뒤 Enter로 고르고 목록이 닫힐 때까지 — 돌려준 값은 Enter를 받은 칸의 이름.
 * 키마다 앞에서 실제 초점이 선 칸(listCursor)을 다시 읽고 그 자리에서 방향을 정한다 — 늦어도 결과가 같다.
 * 우리 키가 아닌 초점 옮김: 부하 아래 웹킷에서 화살표로 옮긴 뒤 0.1-0.2초 만에 초점이 앞 칸으로 되돌아가는 일이 있다(키 없이 focusin —
 * 늦춤 주입 · 검증기록 13 §11-18). 되돌아간 뒤 누른 화살표는 그 앞 칸에서 받혀 「누르기 전에 읽은 칸」으로 다시 오므로 자리가 바뀌지 않는다 —
 * 그래서 「누르기 전 칸에서 옮김」 또는 「키가 페이지에 닿았는데 누르기 전 칸이 아닌 칸에서 받힘(키 기록 대상)」을 옮긴 것으로 보고
 * 다음 걸음에서 지금 자리를 다시 읽는다. 받은 키를 다시 누르지는 않는다 — 닿고 같은 칸에서 받혔는데 옮기지 않으면 pressToMove가 실패한다
 */
async function walkList(page, list, target, what, options) {
  for (let step = 0; step <= 200; step++) {
    const at = await waitCursor(list, `${what} 목록 초점`)
    if (at === target) {
      const before = await keysSeen(page)
      await page.keyboard.press("Enter")
      await list.waitFor({ state: "detached" })
      const after = await keysSeen(page)
      return after !== undefined && after.n !== before?.n
        ? (optionOf(after) ?? options[at].label)
        : options[at].label
    }
    const from = at
    const before = await keysSeen(page)
    const key = at < target ? "ArrowDown" : "ArrowUp"
    await pressToMove(
      page,
      key,
      `${what} 화살표 뒤 초점 옮김(${from})`,
      async () => {
        const now = await listCursor(list)
        if (now >= 0 && now !== from) return true
        const k = await keysSeen(page)
        const ours =
          k !== undefined &&
          before !== undefined &&
          k.n > before.n &&
          k.key === key
        const elsewhere =
          ours &&
          optionOf(k) !== undefined &&
          optionOf(k) !== options[from].label
        // 그 키가 다른 칸으로 초점을 옮겼다가(focusin) 지금은 누르기 전 칸으로 되돌아가 있음 · 또는 키가 닿기 전에 목록의 고른 칸 상태가
        // 앞 칸으로 되돌아가 있어(data-focused — focusin 없이) 그 키가 앞 칸에서 누르기 전 칸으로 옮김
        const bounced =
          ours &&
          ((k.focused !== "" && k.focused !== options[from].label) ||
            (k.marked !== "" && k.marked !== options[from].label))
        if (now >= 0 && (elsewhere || bounced))
          page[KEY_DROP]?.(
            elsewhere
              ? `${what} — ${key}가 누르기 전 칸 「${options[from].label}」이 아니라 「${optionOf(k)}」에서 받힘(우리 키가 아닌 초점 옮김) · 지금 자리에서 다시 걸음`
              : k.focused !== "" && k.focused !== options[from].label
                ? `${what} — ${key}가 「${options[from].label}」 → 「${k.focused}」로 옮긴 뒤 초점이 「${options[from].label}」로 되돌아감(우리 키가 아닌 초점 옮김) · 지금 자리에서 다시 걸음`
                : `${what} — ${key}가 닿기 전 목록의 고른 칸이 「${options[from].label}」에서 「${k.marked}」로 되돌아가 있었음(우리 키가 아닌 상태 되돌림) · 지금 자리에서 다시 걸음`
          )
        return now >= 0 && (elsewhere || bounced)
      },
      5_000
    )
  }
  throw new Error(`${what}에서 ${target}번 칸까지 옮기지 못함`)
}

/**
 * 접힌 칸(Disclosure — data-part)을 펼침 · 이미 펼쳐져 있으면 그대로. 펼친 안은 그다음에 읽는다.
 * 펼침 = 단추 aria-expanded true + 그 칸(aria-controls)의 hidden이 풀림 — React Aria 접힌 칸은 hidden="until-found"(content-visibility: hidden)라
 * 안의 요소는 접혀도 문서에 있고, aria-expanded가 먼저 바뀐 그 사이에 읽으면 innerText가 빈다(웹킷 51 W1-55 「50㎍/㎥ 없음」).
 * hidden이 풀린 뒤에도 웹킷은 잠깐 그리지 않는다 — 읽히는 글(innerText)이 생길 때까지 기다린다(2026-12-23 고치기 전 5번에 2-4번 실패)
 */
export async function openFold(page, part) {
  const trigger = page
    .locator(`[data-part="${part}"] button[aria-expanded]`)
    .first()
  if ((await trigger.getAttribute("aria-expanded")) !== "true")
    await trigger.click()
  await foldOpened(trigger, part)
}

/** 접힌 칸 단추(trigger)의 칸이 펼쳐짐 — aria-expanded true + aria-controls 칸의 hidden이 풀림(openFold 설명) */
async function foldOpened(trigger, what) {
  await waitFor(
    `${what} 펼침`,
    () =>
      trigger.evaluate((t) => {
        const panel = document.getElementById(
          t.getAttribute("aria-controls") ?? ""
        )
        // hidden이 풀린 뒤에도 웹킷은 잠깐 그 칸을 그리지 않아(content-visibility) innerText가 빈다 — 글이 있는 칸은 읽히는 글이 생길 때까지
        return (
          t.getAttribute("aria-expanded") === "true" &&
          panel !== null &&
          !panel.hasAttribute("hidden") &&
          (panel.textContent.trim() === "" || panel.innerText.trim() !== "")
        )
      }),
    { timeout: 5_000 }
  )
}

/**
 * 도면 기기 표시의 읽는 이름(「이름 상태 [덧표시]」 — 아래 층 U-3). 기기 표시는 화면에 글이 없고(아이콘 + 상태 점) 이름 · 상태 · 센서 값은
 * 읽는 이름 · 툴팁에만 있다 → 보이는 글(innerText · textContent)로 읽으면 빈 글이다. 도면의 기기 값은 이 함수 하나로만 읽는다
 */
export async function markerName(page, deviceId) {
  return (
    (await page
      .locator(
        `[data-part="plan-device"][data-device="${deviceId}"] [data-part="device-marker"]`
      )
      .getAttribute("aria-label")
      .catch(() => null)) ?? ""
  )
}

/** 고른 기기의 가장 새 명령 — { status, text, note } (없으면 null) */
export async function latestCommand(page) {
  return page.evaluate(() => {
    const el = document.querySelector('[data-part="latest-command"]')
    if (!el) return null
    return {
      commandId: el.getAttribute("data-command"),
      status: el.getAttribute("data-status"),
      text:
        el
          .querySelector('[data-part="command-state"]')
          ?.textContent?.replace(/\s+/g, " ")
          .trim() ?? "",
      note:
        el
          .querySelector('[data-part="command-note"]')
          ?.getAttribute("data-note") ??
        (el.querySelector('[data-part="action-denied"]') ? "denied" : null),
      noteText: [
        ...el.querySelectorAll(
          '[data-part="command-note"], [data-part="action-denied"]'
        ),
      ]
        .map((n) => n.textContent?.replace(/\s+/g, " ").trim())
        .join(" | "),
    }
  })
}

/** 한 기기의 기기 표시 — 도면 · 기기 카드(보이는 것만 · data-power on · off · none) · 도면 글은 읽는 이름(markerName과 같음) */
export async function shownPower(page, deviceId) {
  return page.evaluate((id) => {
    const plan = document.querySelector(
      `[data-part="plan-device"][data-device="${id}"]`
    )
    const table = document.querySelector(
      `[data-part="table-reported"][data-device="${id}"]`
    )
    const detail = document.querySelector(
      `[data-part="device-detail"][data-device="${id}"] [data-part="detail-reported"]`
    )
    return {
      plan: plan?.getAttribute("data-power") ?? null,
      planText:
        plan
          ?.querySelector('[data-part="device-marker"]')
          ?.getAttribute("aria-label") ?? null,
      table: table?.getAttribute("data-power") ?? null,
      detail: detail?.getAttribute("data-power") ?? null,
      detailText: detail?.textContent?.replace(/\s+/g, " ").trim() ?? null,
    }
  }, deviceId)
}

/** 최근 명령 기록 줄 — [{ commandId, status, text }] · 기록은 기기 카드 안 접힌 칸 「최근 명령 기록」 → 펼친 뒤 읽음(W2-50) */
export async function historyRows(page) {
  await openFold(page, "history-fold")
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-part="history"] [data-command]')].map(
      (r) => ({
        commandId: r.getAttribute("data-command"),
        status: r.getAttribute("data-status"),
        text: r.textContent?.replace(/\s+/g, " ").trim() ?? "",
      })
    )
  )
}

/**
 * 그림마다(rAF) 가장 새 명령 상태 · 얼럿 · 기기 표시를 적는다 — 바뀐 때만 한 줄(시각은 이 페이지 performance.now).
 * 짧게 지나가는 상태(응답 성공 등)도 놓치지 않게 고정 시간 읽기 대신 쓴다
 */
export async function watchControl(page, deviceId) {
  await page.evaluate((id) => {
    const read = () => {
      const el = document.querySelector('[data-part="latest-command"]')
      const plan = document.querySelector(
        `[data-part="plan-device"][data-device="${id}"]`
      )
      const detail = document.querySelector(
        `[data-part="device-detail"][data-device="${id}"] [data-part="detail-reported"]`
      )
      return {
        command: el?.getAttribute("data-command") ?? null,
        status: el?.getAttribute("data-status") ?? null,
        // 앱이 그 상태로 바꾼 때(앱 시계 ms) — 단계 길이는 이것으로(stateSpan)
        statusAt: el ? Number(el.getAttribute("data-status-at")) : null,
        text:
          el
            ?.querySelector('[data-part="command-state"]')
            ?.textContent?.trim() ?? null,
        tone:
          el
            ?.querySelector('[data-part="command-state"]')
            ?.getAttribute("data-tone") ?? null,
        note:
          el
            ?.querySelector('[data-part="command-note"]')
            ?.getAttribute("data-note") ??
          (el?.querySelector('[data-part="action-denied"]') ? "denied" : null),
        plan: plan?.getAttribute("data-power") ?? null,
        detail: detail?.getAttribute("data-power") ?? null,
        locked: document.querySelector('[data-part="control-locked"]') !== null,
        // 그 기기 방의 칠(레이어의 tone · 방 이름 옆 글) — 명령 진행으로 바뀌지 않아야 함(W2-1)
        paint: (() => {
          const room = plan?.getAttribute("data-room")
          if (!room) return null
          const fill = document.querySelector(
            `[data-part="plan-room-fill"][data-room="${room}"]`
          )
          const text = document.querySelector(
            `[data-part="room-paint-text"][data-room="${room}"]`
          )
          return `${fill?.getAttribute("data-tone") ?? ""}|${text?.textContent?.trim() ?? ""}`
        })(),
      }
    }
    const key = (s) => JSON.stringify(s)
    window.__w2 = [{ at: performance.now(), ...read() }]
    window.__w2stop = false
    // 지금 화면을 한 줄 적는다(바뀐 때만) — 그림마다 부르고, 읽기(watched) 때도 한 번 부른다
    window.__w2flush = () => {
      const s = read()
      const prev = { ...window.__w2.at(-1) }
      delete prev.at
      if (key(prev) !== key(s))
        window.__w2.push({ at: performance.now(), ...s })
    }
    const tick = () => {
      if (window.__w2stop) return
      window.__w2flush()
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }, deviceId)
}

/**
 * 그림 기록 읽기 — 읽는 그 자리에서 지금 화면을 한 줄 더 적은 뒤(__w2flush) 돌려준다. 기록은 다음 그림(rAF)에 적히므로 곧바로 읽으면
 * 화면(DOM)에서 막 본 상태가 기록에 아직 없을 수 있다(웹킷 26 W2-16에서 6번에 1번 — 검증기록). 그림 수를 기다리는 꼴(rAF 두 번)은
 * 기록이 두 그림 넘게 늦으면 다시 놓친다 — 읽는 때 적으면 늦음과 상관없다. 기록 읽기는 이 함수 하나로만 한다(실행기가 막음)
 */
export async function watched(page) {
  return page.evaluate(() => {
    window.__w2flush?.()
    return window.__w2 ?? []
  })
}

/**
 * 그림 기록 두 줄 사이의 단계 길이(ms) — 앱이 상태를 바꾼 때(`data-status-at` · 앱 시계)끼리 뺀다. 그림 시각(`at`)끼리 빼면 앞 상태를
 * 그린 때가 늦을수록(화면 알림 간격 · 바쁜 주 스레드) 길이가 짧게 잡혀, 5초 타이머가 4718ms로 보였다(CI 웹킷 26 W2-16 — 검증기록 13 §11-7).
 * 실행기가 모듈의 그림 시각 빼기를 막는다
 */
export function stateSpan(from, to) {
  if (!Number.isFinite(from?.statusAt) || !Number.isFinite(to?.statusAt))
    throw new Error(
      `단계 길이 — 그림 기록에 statusAt이 없음(${JSON.stringify([from, to])})`
    )
  return to.statusAt - from.statusAt
}

/** 관리자 토큰으로 /api/state의 기기 하나 */
export async function deviceNow(api, deviceId) {
  const s = await api.state(await tokenOf(api, "admin"))
  return s.devices.find((d) => d.id === deviceId)
}

/** 이름 붙인 장애 시나리오(관리자 토큰) */
export async function injectFault(api, deviceId, scenario) {
  return api.fault(await tokenOf(api, "admin"), deviceId, scenario)
}

/** 기기 카드의 전원 Switch(D-068) — 켜짐 · 꺼짐은 기기가 보고한 상태 · 누르면 목표 상태 명령 · 그 명령이 끝날 때까지 isPending */
export const powerSwitch = (page) =>
  page.locator('[data-part="device-detail"] [data-part="power-switch"]')

/** 전원 Switch의 지금 — 보고 상태(data-power) · 켜짐 표시 · 진행 중(data-pending-field) · 잠김 */
export async function powerState(page) {
  return page.evaluate(() => {
    const el = document.querySelector(
      '[data-part="device-detail"] [data-part="power-switch"]'
    )
    if (!el) return null
    const input = el.querySelector("input")
    return {
      power: el.getAttribute("data-power"),
      checked: input?.checked ?? null,
      pending: el.hasAttribute("data-pending-field"),
      disabled:
        input?.disabled === true || el.getAttribute("data-disabled") === "true",
    }
  })
}

/**
 * 전원 Switch를 target 쪽으로 누른다(명령을 기다리지 않음) — 보고 상태가 반대이고 진행 중 · 잠김이 아닐 때까지 기다린 뒤.
 * 이미 target이면 Switch로는 같은 목표를 낼 수 없다(뒤집는 Switch — 같은 목표를 다시 내는 시험은 방 카드 「모두 켜기」로 · D-068)
 */
export async function flipPower(page, target) {
  const want = target === "on" ? "off" : "on"
  await waitFor(
    `전원 Switch ${want === "on" ? "켜짐" : "꺼짐"} · 누를 수 있음`,
    async () => {
      const s = await powerState(page)
      return s !== null && s.power === want && !s.pending && !s.disabled
    }
  )
  await powerSwitch(page).click()
}

/** 기기 카드 「장애 주입」 접힌 칸의 Switch(뿌리 — data-part를 받은 부품) */
export const faultSwitch = (page) => page.locator('[data-part="fault-switch"]')

/**
 * 처리 중이 끝난 뒤 누름(결과는 기다리지 않음 — 부르는 쪽이 단언). kriedombu-ui Switch는 처리 중(뿌리 data-pending-field)이면 읽기 전용이 되어
 * 누름을 오류 없이 버린다. 앱 명령 훅은 요청 뒤 조회 다시 받기가 끝날 때까지 처리 중이라, 주기 조회로 「켜짐」이 먼저 보이는 동안 다시 누르면
 * 버려졌다(CI 2코어 웹킷 · 파이어폭스 65 ④ 「끄면 그 자리에서 꺼짐」 · 33 끈 뒤 장애가 남음 — D-108). 장애 스위치는 이것으로만 누른다(실행기 정적 검사)
 */
export async function pressReady(sw, what) {
  await waitFor(`${what} — 처리 중 끝 · 누를 수 있음`, () =>
    sw
      .evaluate(
        (el) =>
          !el.hasAttribute("data-pending-field") &&
          el.querySelector("input")?.disabled !== true
      )
      .catch(() => false)
  )
  await sw.click()
}

/**
 * 지금 보고의 반대 목표 — Switch를 누르면 낼 명령(보고가 켜짐이면 "off"). 앞 흐름에 따라 켜져 있을 수도 있는 기기에 쓴다
 * (옛 「켜기」 단추는 이미 켜진 기기에도 눌렸다 — Switch는 같은 목표를 낼 수 없음 · D-068)
 */
export async function oppositePower(page) {
  const s = await waitFor("전원 Switch 보고 · 누를 수 있음", async () => {
    const now = await powerState(page)
    return now !== null &&
      (now.power === "on" || now.power === "off") &&
      !now.pending &&
      !now.disabled
      ? now
      : false
  })
  return s.power === "on" ? "off" : "on"
}

/** 목표 → 명령 진행 글의 앞(「켜기」 · 「끄기」) */
export const powerWord = (target) => (target === "on" ? "켜기" : "끄기")

/**
 * 전원 Switch를 누르고 새 명령(앞 가장 새 명령과 다른 ID)이 그 상태가 될 때까지 — 누른 직후 스냅숏이 다음 그림에 오기 전,
 * 앞 명령의 「반영 확인」을 새 명령의 것으로 읽지 않게(검증기록 — 23 W2-5 첫 실행)
 */
export async function powerFor(
  page,
  target,
  status = "applied",
  timeout = 15_000
) {
  const before = (await latestCommand(page))?.commandId ?? null
  await flipPower(page, target)
  try {
    return await newCommand(page, before, status, timeout)
  } catch (e) {
    throw new Error(
      `${e.message} · 누른 뒤 Switch 둘레 ${JSON.stringify(await switchEvidence(page))}`,
      { cause: e }
    )
  }
}

/**
 * 누른 Switch가 명령을 만들지 못했을 때의 증거 — 가운데를 덮은 요소 · 입력 상태 · 거절 글 · 카드의 명령 목록.
 * 파이어폭스 27 W2-22 첫 누름이 명령을 만들지 못한 일(CI 51478305485 · 맥 181번 중 1번 — 그때 최근 명령이 앞 명령 그대로)의 원인을
 * 다음에 날 때 정하려고 남긴다(검증기록 08 — 원인 미정)
 */
export async function switchEvidence(page) {
  return page.evaluate(() => {
    const sw = document.querySelector(
      '[data-part="device-detail"] [data-part="power-switch"]'
    )
    if (!sw) return { switch: null }
    const r = sw.getBoundingClientRect()
    const hit = document.elementFromPoint(
      r.left + r.width / 2,
      r.top + r.height / 2
    )
    const input = sw.querySelector("input")
    const tag = (el) =>
      el &&
      `${el.tagName.toLowerCase()}[${el.getAttribute("data-part") ?? el.getAttribute("data-slot") ?? ""}]`
    return {
      rect: [r.left, r.top, r.width, r.height].map(Math.round),
      viewport: [innerWidth, innerHeight, scrollX, scrollY],
      hit: tag(hit),
      hitInSwitch: hit !== null && sw.contains(hit),
      focus: tag(document.activeElement),
      input: input && {
        checked: input.checked,
        readOnly: input.readOnly,
        disabled: input.disabled,
      },
      attrs: [...sw.attributes]
        .filter((a) => a.name.startsWith("data-"))
        .map((a) => `${a.name}=${a.value}`),
      refusal:
        document
          .querySelector('[data-part="device-detail"] [data-reason]')
          ?.getAttribute("data-reason") ?? null,
      commands: [
        ...document.querySelectorAll(
          '[data-part="device-detail"] [data-command][data-status]'
        ),
      ].map(
        (x) =>
          `${x.getAttribute("data-command")}:${x.getAttribute("data-status")}`
      ),
    }
  })
}

/** 앞 명령 ID(before)와 다른 가장 새 명령이 그 상태가 될 때까지 */
export async function newCommand(page, before, status, timeout = 15_000) {
  return waitFor(
    `새 명령 ${status}`,
    async () => {
      const c = await latestCommand(page)
      return c && c.commandId !== before && c.status === status ? c : false
    },
    { timeout }
  )
}

/** PUBLISH 패킷 하나의 토픽(MQTT 5 — 가변 머리 맨 앞 [길이 2바이트 · 토픽]) — PUBLISH가 아니면 undefined */
export function publishTopic(packet) {
  if (packet.type !== 3) return undefined
  const { buf, bodyStart } = packet
  const n = (buf[bodyStart] << 8) | buf[bodyStart + 1]
  return buf.subarray(bodyStart + 2, bodyStart + 2 + n).toString("utf8")
}

/**
 * MQTT WebSocket을 서버와 이어 두고 손잡이를 준다 — 막기(새 연결 곧바로 닫음) · 지금 연결 끊기 · 명령 발행 직후 끊기 · 위로 간 발행 토픽 기록
 * (판정 표 08 W2-13(나) · W2-33 · W2-34 — 07 14-offline의 꼴에 명령 발행 읽기를 더함)
 */
export async function mqttGate(context) {
  const g = {
    blocked: false,
    cutAfterCommand: false,
    open: new Set(),
    published: [],
    attempts: 0,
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
        const topic = publishTopic(p)
        server.send(p.buf)
        if (topic?.startsWith("vso/cmd/")) {
          g.published.push({ topic, at: Date.now() })
          if (g.cutAfterCommand) {
            g.cutAfterCommand = false
            void g.cut()
          }
        }
      }
    })
    server.onMessage((m) => {
      for (const p of down(m)) ws.send(p.buf)
    })
    ws.onClose(() => {
      g.open.delete(pair)
      server.close().catch(() => {})
    })
    server.onClose(() => {
      g.open.delete(pair)
      ws.close().catch(() => {})
    })
  })
  return g
}

// ── W-3 회의실 예약(판정 표 09) ───────────────────────────────────

/** 예약 시각의 칸(R2 — core BOOKING_STEP_MS와 같은 값) */
export const SLOT_MS = 15 * 60_000

/** 그 시각 이후 첫 15분 칸 시각(그 시각이 칸이면 그대로) — 예약을 만드는 시험은 시각을 이것으로만 고른다(R2 · BAD_STEP) */
export function nextSlot(ms) {
  return Math.ceil(ms / SLOT_MS) * SLOT_MS
}

/**
 * 서버 지금에서 다음 15분 칸(지금이 칸이면 다음 칸) — lead를 주면 시험 시계를 그 칸 lead ms 앞으로 옮긴다
 * (예약 시작을 곧 지나야 하는 모듈 — 칸까지 15분 가까이 남아 있으면 기다리지 않고 옮김 · D-021 건너뛰기). 돌려준 것은 칸 시각(ms)
 */
export async function slotAhead(api, { lead } = {}) {
  const now = await serverNow(api)
  const slot = nextSlot(now + 1)
  if (lead !== undefined && slot - lead > now)
    await api.shift(slot - lead - now)
  return slot
}

/** W-3 서버 연결 · 맞춤 끝 · 격자(좁은 폭은 방 카드 · 도면 탭이면 도면)가 그려짐 */
export async function waitRooms(page, timeout = 20_000) {
  await waitFor(
    "W-3 서버 연결 · 맞춤 끝 · 격자",
    () =>
      page.evaluate(
        () =>
          document
            .querySelector('[data-part="connection"]')
            ?.getAttribute("data-mode") === "server" &&
          !document.querySelector('[data-part="syncing"]') &&
          document.querySelector('[data-part="rooms"][data-wide]') !== null &&
          document.querySelector(
            '[data-part="rooms-grid"], [data-part="room-cards"], [data-part="rooms-plan"]'
          ) !== null
      ),
    { timeout }
  )
}

/** W-3 주소로 바로(새로고침과 같음) — 날짜 · 방(방 상세) · 탭 · 구역 */
export async function openRooms(page, base, pick = {}) {
  const q = new URLSearchParams()
  for (const k of ["date", "room", "view", "zone"])
    if (pick[k]) q.set(k, pick[k])
  const text = q.toString()
  await page.goto(`${base}/rooms${text ? `?${text}` : ""}`)
  await waitRooms(page)
  if (pick.room)
    await page
      .locator(`[data-part="room-detail"][data-room="${pick.room}"]`)
      .waitFor()
}

/**
 * 방마다 칸(넓은 폭 = 격자 행 머리 · 좁은 폭 = 방 카드) — { [방]: { occupancy, occupancyText, auto, autoText, current, next } }.
 * current · next는 지금 · 다음 예약 ID(행 머리 · 카드의 data-current · data-next — 화면 정리 W-3 「지금 예약」 · 「다음 예약」)
 */
export async function roomCells(page) {
  return page.evaluate(() => {
    const vis = (el) => el && el.getClientRects().length > 0
    const out = {}
    for (const h of document.querySelectorAll(
      '[data-part="row-head"][data-room], [data-part="room-card"][data-room]'
    )) {
      if (!vis(h)) continue
      const id = h.getAttribute("data-room")
      const a = h.querySelector('[data-part="room-auto"]')
      const occ = h.querySelector('[data-part="room-occupancy"]')
      out[id] = {
        auto: a?.getAttribute("data-auto") ?? null,
        autoText: a?.textContent?.trim() ?? "",
        occupancy: occ?.getAttribute("data-view") ?? null,
        occupancyText: occ?.textContent?.replace(/\s+/g, " ").trim() ?? "",
        current: h.getAttribute("data-current"),
        next: h.getAttribute("data-next"),
      }
    }
    return out
  })
}

/** 보이는 예약 막대(격자 · 방 카드 조각) — [{ id, room, status, tone, text, label, missed, local }] */
export async function bars(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-part="rsv-bar"]')]
      .filter((b) => b.getClientRects().length > 0)
      .map((b) => ({
        id: b.getAttribute("data-id"),
        room: b.getAttribute("data-room"),
        status: b.getAttribute("data-status"),
        tone: b.getAttribute("data-tone"),
        text: b.textContent?.replace(/\s+/g, " ").trim() ?? "",
        label: b.getAttribute("aria-label") ?? "",
        missed: b.getAttribute("data-missed") === "true",
        local: b.getAttribute("data-local") === "true",
      }))
  )
}

/** 열린 대화상자가 모두 닫힐 때까지 Esc 하나씩(예약 상세 양식 → 상세 → 닫힘 · 겹친 방 상세 → 닫힘) */
export async function closeDialogs(page) {
  const open = page.locator('[role="dialog"]:not([data-exiting])')
  // 대화상자 수 + 예약 상세의 모드(양식에서 Esc는 닫지 않고 상세로 돌아감 — W3-64)
  const sig = () =>
    page.evaluate(
      () =>
        `${document.querySelectorAll('[role="dialog"]:not([data-exiting])').length}|${[
          ...document.querySelectorAll('[data-part="rsv-detail"][data-mode]'),
        ]
          .map((d) => d.getAttribute("data-mode"))
          .join(",")}`
    )
  for (let i = 0; i < 8; i++) {
    if ((await open.count()) === 0) break
    const before = await sig()
    await settleFocus(page)
    // 초점이 대화상자 밖이면(폭 셋 검사로 창 폭이 바뀐 뒤 등) 맨 위 대화상자에 두고 Esc — Esc는 초점이 든 대화상자가 받는다
    await page.evaluate(() => {
      const left = [
        ...document.querySelectorAll('[role="dialog"]:not([data-exiting])'),
      ]
      if (!left.some((d) => d.contains(document.activeElement)))
        left.at(-1)?.focus()
    })
    await page.keyboard.press("Escape")
    await waitFor(
      `대화상자 Esc(${before})`,
      async () => (await sig()) !== before,
      { timeout: 5_000 }
    )
    // 아직 열린 대화상자가 있으면 초점이 그 안으로 돌아온 뒤 다음 Esc(돌려주기는 다음 틱 — 그 전 Esc는 대화상자 밖에서 눌려 버려짐)
    await waitFor(
      "대화상자 Esc 뒤 초점이 남은 대화상자 안으로",
      () =>
        page.evaluate(() => {
          const left = [
            ...document.querySelectorAll('[role="dialog"]:not([data-exiting])'),
          ]
          return (
            left.length === 0 ||
            left.some((d) => d.contains(document.activeElement))
          )
        }),
      { timeout: 5_000 }
    )
  }
  await waitFor(
    "대화상자 모두 닫힘",
    async () => (await page.getByRole("dialog").count()) === 0,
    { timeout: 5_000 }
  )
  // 마지막 대화상자의 초점 되돌림까지 — 뒤에서 옮긴 초점(토스트 붙잡기 등)을 빼앗지 않게
  await settleFocus(page)
}

/** 방 상세(주소 `?room=`)를 열어 그날 예약 줄 — [{ id, status, cancelled, local, text }] · 열었던 방 상세는 닫는다 */
export async function dayItems(page, roomId) {
  const open = page.locator(`[data-part="room-detail"][data-room="${roomId}"]`)
  const opened = (await open.count()) === 0
  if (opened) {
    await page
      .locator(`[data-part="room-open"][data-room="${roomId}"]:visible`)
      .first()
      .click()
    await open.waitFor()
  }
  const items = await open.evaluate((d) =>
    [...d.querySelectorAll('[data-part="room-rsv"]')].map((r) => ({
      id: r.getAttribute("data-id"),
      status: r.getAttribute("data-status"),
      cancelled: r.getAttribute("data-cancelled") === "true",
      local: r.getAttribute("data-local") === "true",
      text: r.textContent?.replace(/\s+/g, " ").trim() ?? "",
    }))
  )
  if (opened) await closeDialogs(page)
  return items
}

/** 열린 예약 상세 대화상자 읽기(열고 닫는 것은 부르는 쪽) */
export async function readDetail(page, id) {
  const d = page.locator(`[data-part="rsv-detail"][data-id="${id}"]`)
  await d.waitFor()
  return d.evaluate((r) => ({
    id: r.getAttribute("data-id"),
    mode: r.getAttribute("data-mode"),
    status: r.getAttribute("data-status"),
    revision: Number(r.getAttribute("data-revision")),
    cancelled: r.getAttribute("data-cancelled") === "true",
    local: r.getAttribute("data-local") === "true",
    manual: r.getAttribute("data-manual") === "true",
    text: r.textContent?.replace(/\s+/g, " ").trim() ?? "",
    statusText:
      r.querySelector('[data-part="rsv-status"]')?.textContent?.trim() ?? "",
    lines: [...r.querySelectorAll('[data-part="automation-line"]')].map(
      (l) => ({
        kind: l.getAttribute("data-kind"),
        text: l.textContent?.replace(/\s+/g, " ").trim() ?? "",
      })
    ),
    missed:
      r
        .querySelector('[data-part="automation-missed"]')
        ?.textContent?.replace(/\s+/g, " ")
        .trim() ?? null,
    actions: [
      ...r.querySelectorAll('[data-part="reservation-actions"] button'),
    ].map((b) => b.textContent?.trim()),
  }))
}

/**
 * 예약 상세 대화상자를 연다 — 보이는 막대(격자 · 카드)를 누르고, 막대가 없으면(취소 · 풀림 · 다른 줄) 방 상세의 그날 목록에서.
 * roomId를 모르면 방 상세를 차례로 연다. 돌려준 것은 연 길(`bar` · `room`) — 없으면 null
 */
export async function openDetail(page, id, roomId) {
  const bar = page.locator(`[data-part="rsv-bar"][data-id="${id}"]:visible`)
  if ((await bar.count()) > 0) {
    await bar.first().click()
    await page.locator(`[data-part="rsv-detail"][data-id="${id}"]`).waitFor()
    return "bar"
  }
  const rooms = roomId
    ? [roomId]
    : await page.evaluate(() => [
        ...new Set(
          [...document.querySelectorAll('[data-part="room-open"][data-room]')]
            .filter((b) => b.getClientRects().length > 0)
            .map((b) => b.getAttribute("data-room"))
        ),
      ])
  for (const room of rooms) {
    const detail = page.locator(
      `[data-part="room-detail"][data-room="${room}"]`
    )
    if ((await detail.count()) === 0) {
      await page
        .locator(`[data-part="room-open"][data-room="${room}"]:visible`)
        .first()
        .click()
      await detail.waitFor()
    }
    const row = detail.locator(`[data-part="room-rsv"][data-id="${id}"] button`)
    if ((await row.count()) > 0) {
      await row.first().click()
      await page.locator(`[data-part="rsv-detail"][data-id="${id}"]`).waitFor()
      return "room"
    }
    await closeDialogs(page)
  }
  return null
}

/** 예약 상세를 열어 읽고 닫음 — 화면에 없으면 undefined(옛 「하루 목록 한 줄」 자리 — W3-64) */
export async function dayItem(page, id, roomId) {
  if ((await openDetail(page, id, roomId)) === null) return undefined
  const r = await readDetail(page, id)
  await closeDialogs(page)
  return r
}

/** 대화상자 안 예약 상세의 단추(data-part)를 누름 — 대화상자는 열려 있어야 함 */
export async function detailAction(page, id, part) {
  await page
    .locator(`[data-part="rsv-detail"][data-id="${id}"] [data-part="${part}"]`)
    .click()
}

/** 보이는 토스트 글 — [{ kind, text }] · 앱 표지 영역(<Toaster data-part="toasts" /> — 데모 안내가 알림을 거르는 표지 · D-106) 안의 것만 센다 — 표지가 빠지면 알림을 보는 시험이 빨강 */
export async function toasts(page) {
  return page.evaluate(() =>
    [
      ...document.querySelectorAll(
        '[data-part="toasts"] [data-slot="toast"]:not([data-hidden]):not([data-exiting])'
      ),
    ].map((t) => ({
      kind: t.getAttribute("data-kind"),
      text: t.textContent?.replace(/\s+/g, " ").trim() ?? "",
    }))
  )
}

/** 둘러보기 어두운 막이 누름을 막지 못했을 때의 증거 — 네 모서리에 닿은 요소 · 창 폭과 문서 폭(스크롤 막대 자리) · 스크롤 잠금 표지 */
export function shadeEvidence(page) {
  return page.evaluate(() => {
    const root = document.documentElement
    const at = (x, y) => {
      const el = document.elementFromPoint(x, y)
      return el === null
        ? "없음"
        : `${el.tagName}${el.getAttribute("data-part") ? `[${el.getAttribute("data-part")}]` : ""}`
    }
    return JSON.stringify({
      view: `${innerWidth}x${innerHeight}`,
      clientWidth: root.clientWidth,
      tourOpen: root.dataset.tourOpen ?? null,
      gutter: getComputedStyle(root).scrollbarGutter,
      overflow: getComputedStyle(root).overflow,
      corners: [
        at(2, 2),
        at(innerWidth - 2, 2),
        at(2, innerHeight - 2),
        at(innerWidth - 2, innerHeight - 2),
      ],
    })
  })
}

/**
 * 둘러보기(데모 안내) 카드 · 밝힌 칸 자리를 그림마다 적음 — 움직임 단언(tourMotionProblems)의 재료.
 * 사용자 2026-12-24 「처음 등장할때는 중앙에 바로 · 한 위치에서 다른 위치로 변경된다면 첫 위치에서 다음 위치로 이동」(웹 · 관리자 웹 Tour.tsx)
 */
export function recordTourMotion(page) {
  return page.evaluate(() => {
    window.__tourTrace = []
    // 그림마다(rAF) + 둘러보기 DOM이 바뀔 때마다 — 헤드리스 Chromium은 바뀐 그림이 없으면 rAF를 돌리지 않아, rAF만으로는 단계 하나를 통째로 놓친다
    // (부하 10번 중 9번 마지막 단계 「기록 없음」 · 모두 579그림 · 검증기록 09 §7-9)
    const record = () => {
      const tour = document.querySelector('[data-part="tour"]')
      const c = document.querySelector('[data-part="tour-card"]')
      const h = document.querySelector('[data-part="tour-hole"]')
      if (tour && c) {
        const r = c.getBoundingClientRect()
        const hr = h?.getBoundingClientRect()
        const id = tour.getAttribute("data-tour-step")
        // 실패 증거 — 창 스크롤 · 옮김 표지 · 짚은 곳 첫 요소의 위 끝(밝힌 칸이 움직인 까닭을 가름)
        const target = id
          ? document.querySelector(`[data-tour~="${id}"]`)
          : null
        window.__tourTrace.push({
          id,
          x: r.left,
          y: r.top,
          o: Number(getComputedStyle(c).opacity),
          hx: hr ? hr.left : null,
          hy: hr ? hr.top : null,
          sy: Math.round(scrollY),
          m: tour.getAttribute("data-moving") === "true" ? 1 : 0,
          ty: target ? Math.round(target.getBoundingClientRect().top) : null,
          t: Math.round(performance.now()),
        })
      }
    }
    const tick = () => {
      record()
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    new MutationObserver(record).observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: [
        "style",
        "data-tour-step",
        "data-measured",
        "data-moving",
      ],
    })
  })
}

/** 점 p와 선분 a-b 사이 거리 */
function offSegment(p, a, b) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = dx * dx + dy * dy
  const t =
    len === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/**
 * 그 단계의 움직임 문제(없으면 빈 배열) — 처음 엶(앞 단계 없음)은 보이는 그림이 모두 제자리 · 단계를 옮기면 앞 단계 끝 자리에서 출발해
 * 끝 자리까지 한 줄로(옮기는 도중 다른 곳으로 꺾지 않음 — 팝오버가 열리는 움직임을 따라 흔들리지 않음). 카드와 밝힌 칸 둘 다.
 * 단계가 자리를 잡은 뒤(settled · motionDone) 부른다
 */
export async function tourMotionProblems(page, id) {
  const t = await page.evaluate(() => window.__tourTrace ?? [])
  let end = t.length - 1
  while (end >= 0 && t[end].id !== id) end -= 1
  let start = end
  while (start > 0 && t[start - 1].id === id) start -= 1
  const frames = t.slice(start, end + 1).filter((f) => f.o > 0.01)
  const last = frames.at(-1)
  if (last === undefined) {
    const mine = t.filter((f) => f.id === id)
    return [
      `${id} 움직임 기록 없음 — 모두 ${t.length}그림 · 이 단계 ${mine.length}그림(보이는 것 0 · 투명도 ${JSON.stringify([...new Set(mine.map((f) => f.o))].slice(0, 5))}) · 끝 ${JSON.stringify(t.slice(-2))}`,
    ]
  }
  const before = start > 0 ? t[start - 1] : undefined
  const out = []
  if (before === undefined) {
    const off = frames.filter((f) => Math.hypot(f.x - last.x, f.y - last.y) > 1)
    if (off.length > 0)
      out.push(
        `${id} 처음 열 때 제자리에서 나타나지 않음 — 다른 자리 ${off.length}그림(첫 ${JSON.stringify(frames[0])} · 끝 ${JSON.stringify(last)})`
      )
    return out
  }
  const first = frames[0]
  if (Math.hypot(first.x - before.x, first.y - before.y) > 1)
    out.push(
      `${id} 카드가 앞 단계 자리에서 출발하지 않음 — 앞 ${JSON.stringify(before)} · 첫 ${JSON.stringify(first)}`
    )
  const bent = frames.filter((f) => offSegment(f, before, last) > 3)
  // 증거 — 밝힌 칸 · 스크롤 · 옮김 표지 · 짚은 곳 위 끝이 바뀐 그림만(시각 ms)
  const changes = frames
    .filter(
      (f, i) =>
        i === 0 ||
        f.hy !== frames[i - 1].hy ||
        f.sy !== frames[i - 1].sy ||
        f.m !== frames[i - 1].m ||
        f.ty !== frames[i - 1].ty
    )
    .slice(0, 24)
    .map((f) => `${f.t}:h${Math.round(f.hy ?? -1)}/s${f.sy}/m${f.m}/t${f.ty}`)
    .join(" ")
  if (bent.length > 0)
    out.push(
      `${id} 카드가 한 번에 옮기지 않음 — 앞 자리 → 끝 자리 선 밖 ${bent.length}그림(예 ${JSON.stringify(bent[0])} · 앞 ${JSON.stringify(before)} · 끝 ${JSON.stringify(last)}) · 바뀐 그림 ${changes}`
    )
  if (before.hy !== null && last.hy !== null) {
    const ring = (f) => ({ x: f.hx, y: f.hy })
    const holes = frames.filter((f) => f.hy !== null)
    if (Math.hypot(holes[0].hx - before.hx, holes[0].hy - before.hy) > 1)
      out.push(
        `${id} 밝힌 칸이 앞 단계 자리에서 출발하지 않음 — 앞 ${JSON.stringify(before)} · 첫 ${JSON.stringify(holes[0])}`
      )
    const bentHole = holes.filter(
      (f) => offSegment(ring(f), ring(before), ring(last)) > 3
    )
    if (bentHole.length > 0)
      out.push(
        `${id} 밝힌 칸이 한 번에 옮기지 않음 — 선 밖 ${bentHole.length}그림(예 ${JSON.stringify(bentHole[0])})`
      )
  }
  return out
}

/**
 * 토스트 지켜보기 — 지금부터 그 글이 든 토스트가 한 번이라도 뜨면 「봤음」으로 남는다(페이지 안 MutationObserver).
 * 토스트는 3초 뒤 저절로 닫히므로, 다른 조건(다른 화면의 충돌 경고 등)과 함께 기다리면 그 조건이 늦게 참이 될 때 토스트가 이미 없다
 * (37 W3-6 — CI 크롬 · 검증기록 09 §7-8). 토스트를 일으키는 동작 앞에서 부르고 `seen()`으로 읽는다
 */
export async function watchToast(page, text) {
  const key = `vsoToast${Math.random().toString(36).slice(2)}`
  await page.evaluate(
    ([key, text]) => {
      const has = () =>
        [
          ...document.querySelectorAll(
            '[data-slot="toast"]:not([data-hidden]):not([data-exiting])'
          ),
        ].some((t) =>
          (t.textContent?.replace(/\s+/g, " ") ?? "").includes(text)
        )
      globalThis[key] = has()
      if (globalThis[key]) return
      const watch = new MutationObserver(() => {
        if (!has()) return
        globalThis[key] = true
        watch.disconnect()
      })
      watch.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
      })
    },
    [key, text]
  )
  return { seen: () => page.evaluate((key) => globalThis[key] === true, key) }
}

/**
 * 토스트를 붙잡는다 — 그 글이 든 맨 앞 토스트에 초점을 주어 닫히는 시계(기본 3초)를 멈춘다. 토스트를 검사하는 폭 셋 + axe(`{ toasts: "paused" }`) 앞에.
 * 토스트가 뜬 뒤 초점을 옮기는 조작(누름 · 날짜 이동 · Esc) 없이 바로 부른다 — 사이에 다른 단계를 두면 그동안 시계가 돌아
 * 부하 아래에서 3초를 넘겨 닫히는 중인 토스트를 잡았다(47 W3-50 — 「맨 앞 토스트에 초점이 없음」). 실행기가 모듈의 토스트 직접 초점을 막는다
 */
export async function holdToast(page, where, text) {
  // 방금 닫은 대화상자의 초점 되돌림이 붙잡은 토스트의 초점을 빼앗지 않게(47 W3-50 — installSteadyKeys)
  await settleFocus(page)
  const held = await page.evaluate((text) => {
    const t = document.querySelector(
      '[data-slot="toast"][data-frontmost]:not([data-exiting]):not([data-hidden])'
    )
    if (!t?.textContent?.includes(text)) return false
    t.focus()
    return t.contains(document.activeElement)
  }, text)
  if (!held)
    throw new Error(`${where}: 붙잡을 토스트가 맨 앞에 없음 — 「${text}」`)
}

/** 날짜 칸(React Aria 세그먼트)에 쳐 넣기 — 칸 이름으로 찾아 첫 세그먼트부터 숫자만 */
export async function typeSegments(scope, label, digits) {
  const group = scope.getByRole("group", { name: label, exact: true })
  const first = group.getByRole("spinbutton").first()
  await first.click()
  await first.page().keyboard.type(digits)
}

/**
 * 시각 고르기(15분 칸 Select — W3-78)에서 「14:00」을 키보드로 고름 — 목록을 열고 화살표로 그 선택지까지 한 칸씩 옮긴 뒤 Enter
 * (chooseOption과 같은 키보드 길 walkList — 마우스로 선택지를 누르지 않음).
 * 글자를 쳐서 옮기는 타입어헤드는 쓰지 않는다 — React Aria는 마지막 키 1초 뒤 검색어를 비워(TYPEAHEAD_DEBOUNCE_WAIT_MS),
 * 부하로 키 사이가 1초를 넘으면 「18:00」이 「0」 검색이 되어 다른 칸으로 갔다(48 firefox · 동시 3).
 * 화살표 한 번마다 실제 초점이 옮겨 간 것을 보고 다음 키를 누르므로 늦어도 결과가 같다
 */
export async function chooseTime(page, trigger, label) {
  await pickFromList(page, trigger, label, "시각 고르기")
}

/** 고르기 목록을 열어 선택지를 읽고 Esc로 닫음 — [{ label, disabled }](W3-78 「고를 수 있는 값만」) */
export async function optionsOf(page, trigger) {
  const { list, options } = await openList(page, trigger)
  await page.keyboard.press("Escape")
  await list.waitFor({ state: "detached" })
  return options
}

/** 예약 대화상자 시각 넷 —{ startDate: "2026-12-18", startTime: "14:00", endDate, endTime } · 시각은 고르기 */
export async function fillTimes(dialog, times) {
  const page = dialog.page()
  const d = (v) => v.replaceAll("-", "")
  if (times.startDate)
    await typeSegments(dialog, "시작 날짜", d(times.startDate))
  if (times.startTime)
    await chooseTime(
      page,
      dialog.locator('[data-part="field-start-time"] button').first(),
      times.startTime
    )
  if (times.endDate) await typeSegments(dialog, "끝 날짜", d(times.endDate))
  if (times.endTime)
    await chooseTime(
      page,
      dialog.locator('[data-part="field-end-time"] button').first(),
      times.endTime
    )
}

/** 「예약하기」 대화상자를 열어 채움(보내지 않음) — 돌려준 것은 대화상자 locator. 방은 고르기(키보드 — chooseOption) */
export async function bookForm(page, { room, title, ...times }) {
  await page.locator('[data-part="book"]:visible').first().click()
  const dialog = page.locator('[data-part="book-dialog"]')
  await dialog.waitFor()
  if (room)
    await chooseOption(
      page,
      dialog.locator('[data-part="field-room"] button').first(),
      room
    )
  if (title !== undefined)
    await dialog.getByRole("textbox", { name: "제목" }).fill(title)
  await fillTimes(dialog, times)
  return dialog
}

/**
 * 칸을 채우고 그 칸의 읽어 주기(라이브 영역 — kriedombu-ui use-field-live)에 text가 들 때까지.
 * 읽어 준 글은 4초 뒤 치워지므로(같은 파일 CLEAR_MS) 채운 바로 뒤에만 본다 — 다른 단계(날짜 · 시각 고르기 · 보내기)를 거친 뒤 읽던
 * 36 W3-52는 누름마다 자리 잡기가 늘자 리눅스 웹킷에서 4초를 넘겨 매번 빨강(맥 잼: 알림 → 확인 1.4초 → 2.0초 · 검증기록 09 §7-7).
 * 라이브 영역 글을 읽는 곳은 여기 하나 — 실행기가 다른 곳을 막는다
 */
export async function fillAndHear(field, value, text, timeout = 3_000) {
  await field.fill(value)
  await waitFor(
    `「${text}」 읽어 주기`,
    async () =>
      field.evaluate((el, want) => {
        for (let up = el.parentElement; up; up = up.parentElement) {
          const live = up.querySelector("[data-field-live]")
          if (live) return (live.textContent ?? "").includes(want)
        }
        return false
      }, text),
    { timeout }
  )
}

/** 「12:00」 꼴(Asia/Seoul) */
export function seoulHm(ms) {
  return new Date(ms + SEOUL).toISOString().slice(11, 16)
}

/** 「2026-12-18」 꼴(Asia/Seoul) */
export function seoulDay(ms) {
  return new Date(ms + SEOUL).toISOString().slice(0, 10)
}

/** 서버 시계의 Asia/Seoul 날짜 · 시각(「2026-12-18」 · 「14:03」) — 상대 분만큼 뒤 */
export async function seoulAt(api, plusMinutes = 0) {
  const now = Date.parse((await api.clock()).now) + plusMinutes * 60_000
  const iso = new Date(now + SEOUL).toISOString()
  return { ms: now, date: iso.slice(0, 10), time: iso.slice(11, 16) }
}

/** 관리자 토큰으로 /api/reservations의 예약 하나(없으면 undefined) */
export async function reservationNow(api, id) {
  const list = await api.reservations(await tokenOf(api, "admin"))
  return list.reservations.find((r) => r.id === id)
}

/** Asia/Seoul ISO 8601(초까지 · +09:00) — 서버에 보낼 예약 시각 */
export function seoulIso(ms) {
  const iso = new Date(ms + SEOUL).toISOString()
  return `${iso.slice(0, 19)}+09:00`
}

/**
 * 응답 본문 바꾸기(page.route 손잡이 안) — 서버에서 받은 응답이 성공(2xx)일 때만 change(본문)의 결과로 바꾸고, 실패 응답(401 등)은 그대로 넘긴다.
 * 손잡이마다 따로 쓰던 꼴은 실패 응답 본문(problem+json)을 성공 꼴로 펼치다 던져 「기다리지 않은 실패」가 됐다
 * (38 — 시계 옮김으로 토큰이 끝난 다시 받기 · 검증기록 13 §11-12). 실행기가 손잡이 안 route.fetch() → route.fulfill({ response, json }) 꼴을 막는다
 */
export async function rewriteJson(route, change) {
  const res = await route.fetch()
  if (!res.ok()) return route.fulfill({ response: res })
  return route.fulfill({ response: res, json: await change(await res.json()) })
}

/** 페이지가 토큰을 두는 세션 저장 키(web · admin — kiosk는 토큰을 메모리에 둠) */
export const PAGE_SESSION_KEYS = ["vso-web-session", "vso-admin-session"]

/** 페이지 세션 토큰의 만료(서버 시계 ms) — 세션이 없거나 읽지 못하면 undefined */
async function pageTokenExp(page) {
  if (page.isClosed()) return undefined
  return page
    .evaluate((keys) => {
      for (const key of keys) {
        try {
          const body = JSON.parse(
            sessionStorage.getItem(key) ?? "null"
          )?.token?.split(".")[0]
          if (!body) continue
          const json = atob(body.replace(/-/g, "+").replace(/_/g, "/"))
          const exp = JSON.parse(json).exp
          if (typeof exp === "number") return exp
        } catch {
          // 저장소가 없는 문서 · 다른 꼴 — 다음 키
        }
      }
      return undefined
    }, PAGE_SESSION_KEYS)
    .catch(() => undefined)
}

/** 페이지가 서버 연결 표시(`data-part="connection"` · server)를 보이는가 */
async function serverAttached(page) {
  if (page.isClosed()) return false
  return page
    .evaluate(
      () =>
        document
          .querySelector('[data-part="connection"]')
          ?.getAttribute("data-mode") === "server"
    )
    .catch(() => false)
}

/**
 * 시계 옮김이 끝낸 토큰의 페이지가 다시 자리 잡음 — 새 토큰(지금보다 늦은 만료) + 서버 연결 · 맞춤 끝.
 * 로그인 필요 화면 · 로컬 시뮬레이션도 끝난 상태로 본다(그 화면을 보는 것은 모듈의 몫)
 */
async function settledAfterShift(page, now) {
  if (page.isClosed()) return true
  const exp = await pageTokenExp(page)
  return page
    .evaluate(
      ({ fresh }) => {
        if (document.querySelector('[data-part="sign-in-required"]'))
          return true
        const mode = document
          .querySelector('[data-part="connection"]')
          ?.getAttribute("data-mode")
        if (mode === "local") return true
        return (
          fresh &&
          (mode === undefined || mode === "server") &&
          !document.querySelector('[data-part="syncing"]')
        )
      },
      { fresh: exp !== undefined && exp > now }
    )
    .catch(() => page.isClosed())
}

/**
 * 시험 시계 옮기기(`api.shift`)를 감싼다 — 옮김으로 토큰이 끝난 열린 페이지가 새 토큰으로 다시 붙을 때까지 기다린 뒤 돌아온다.
 * 기다리지 않으면 15분 넘는 옮김을 잇달아 할 때, 앞 옮김에 끊겨 새 토큰으로 다시 붙는 중인 페이지의 그 새 토큰까지 다음 옮김이 끝내
 * 인증 거절이 두 번 나 로그인 필요 화면이 됐다(CI web chromium 38 W3-17 · 실제 시간에는 갓 받은 토큰이 붙기 전에 끝나지 않음 — 검증기록 13 §11-12).
 * 시계를 옮길 때마다 화면이 자리 잡았는지 확인하고 다음으로(Playwright clock 문서의 꼴)
 */
export function settlingShift(api, openPages, { timeout = 30_000 } = {}) {
  return {
    ...api,
    async shift(ms) {
      const pages = openPages().filter((p) => !p.isClosed())
      const before = Date.parse((await api.clock()).now)
      // 옮기기 전 서버에 붙어 있던 페이지만 — 일부러 거절 · 로그인 화면에 둔 페이지(admin 03)는 다시 붙을 것이 없다
      const exps = await Promise.all(
        pages.map(async (p) =>
          (await serverAttached(p)) ? pageTokenExp(p) : undefined
        )
      )
      const result = await api.shift(ms)
      const now = Date.parse((await api.clock()).now)
      const due = pages.filter(
        (_, i) => exps[i] !== undefined && exps[i] > before && exps[i] <= now
      )
      await Promise.all(
        due.map((page) =>
          waitFor(
            `시계 옮김 뒤 새 토큰으로 다시 붙음 ${new URL(page.url()).pathname}`,
            () => settledAfterShift(page, now),
            { timeout }
          )
        )
      )
      return result
    },
  }
}

/** 서버 시계 지금(ms) */
export async function serverNow(api) {
  return Date.parse((await api.clock()).now)
}

/** 서버 시계를 그 시각(ms)으로 건너뛴다(시험 시계 건너뛰기 — 고정 아님 · D-021) */
export async function shiftTo(api, ms) {
  const now = await serverNow(api)
  if (ms > now) await api.shift(ms - now)
}

/**
 * 시계를 크게 옮기는 모듈의 앞 — 앞으로 옮길 분 안에 매일 04:00(한국 시간) 되돌림이 끼면 먼저 04:00:30으로 옮겨 되돌림을 지나게 한다
 * (세대가 바뀌어 시드 예약 시각이 새 뜬 때 기준이 됨 — 리셋 도우미의 03:00-04:00 꼴을 옮길 분만큼 넓힘). 페이지를 열기 전에 부른다
 */
export async function clearDailyReset(api, minutes) {
  const now = await serverNow(api)
  const day = Math.floor((now + SEOUL) / 86_400_000) * 86_400_000 - SEOUL
  let four = day + 4 * 3_600_000
  if (four <= now) four += 86_400_000
  if (now + (minutes + 5) * 60_000 < four) return false
  await api.shift(four + 30_000 - now)
  return true
}

/** 관리자 토큰으로 기기 하나가 그 전원이 될 때까지 — 돌려준 것은 기기 */
export async function waitPower(api, deviceId, power, timeout = 15_000) {
  return waitFor(
    `${deviceId} ${power}`,
    async () => {
      const d = await deviceNow(api, deviceId)
      return d?.state?.values?.power === power ? d : false
    },
    { timeout }
  )
}

/** 예약의 실행 기록이 그 수를 넘을 때까지 — 돌려준 것은 예약 */
export async function waitRecords(api, id, count, timeout = 15_000) {
  return waitFor(
    `${id} 실행 기록 ${count}개`,
    async () => {
      const r = await reservationNow(api, id)
      return r && r.automation.length >= count ? r : false
    },
    { timeout }
  )
}

/**
 * 시작한 예약이 재실 보고로 체크인될 때까지(R5 — 시작 뒤 첫 「있음」 보고가 자동 체크인 · S-53).
 * 체크인 없이 인원을 0으로 넣으면 시작 + 10분 풀림(release)이 재실 0명 10분 끄기와 같은 때에 기기를 끈다(41 · 42가 기대는 앞 조건).
 * 지금은 시계 옮기기 응답 안에 첫 재실 보고가 와서 옮긴 직후 이미 체크인돼 있다(2026-12-19 잼 — 3번 모두) — 그 조건을 단언으로 적어 둔다
 */
export async function waitCheckedIn(api, id, timeout = 15_000) {
  return waitFor(
    `${id} 체크인(재실 보고)`,
    async () => {
      const r = await reservationNow(api, id)
      return r?.checkIn ? r : false
    },
    { timeout }
  )
}

/** 방 재실(/api/state — { view, count, lastOkAt }) */
export async function occupancyNow(api, roomId) {
  const s = await api.state(await tokenOf(api, "admin"))
  return s.rooms.find((r) => r.id === roomId)?.occupancy
}

/**
 * 시계를 옮긴 뒤 그 방 재실 보고가 두 번 더 들어올 때까지 — 1초마다 도는 재실 0명 끄기 검사가 옮긴 뒤의 새 보고로 한 번은 돌았음을 보장
 * (옮긴 순간의 검사는 마지막 보고가 옛 것이라 「알 수 없음」으로 건너뜀 — 고정 시간 대기 대신 보고 시각으로)
 */
export async function settleRoom(api, roomId, timeout = 15_000) {
  const from = await serverNow(api)
  return waitFor(
    `${roomId} 새 재실 보고 둘`,
    async () => {
      const o = await occupancyNow(api, roomId)
      return o?.lastOkAt && Date.parse(o.lastOkAt) >= from + 1000 ? o : false
    },
    { timeout }
  )
}

/**
 * W-3에서 그 예약의 날을 보고 있게 — 주소의 날짜가 예약 시작 날(Asia/Seoul)이 아니면 그 날로 다시 연다
 * (시계를 몇 시간씩 옮기는 모듈이 자정을 넘어도 같은 예약을 보게). 방 상세는 열지 않는다(예약 상세는 dayItem이 막대 · 방 상세로 엶)
 */
export async function showDayOf(page, base, reservation) {
  const date = reservation.startAt.slice(0, 10)
  const url = new URL(page.url())
  if (
    url.pathname.endsWith("/rooms") &&
    url.searchParams.get("date") === date &&
    !url.searchParams.get("room")
  )
    return
  await openRooms(page, base, { date })
}

/** 시계를 한 번에 크게 옮길 때 재실 센서 셈이 끊기지 않게 나눠 옮기는 걸음(재실 유효 30초 · 늦은 보고 한도 30초보다 짧게) */
export const WALK_STEP_MS = 20_000

/**
 * 서버 시계를 그 시각까지 20초씩 걸어서 옮긴다 — 한 번에 크게 건너뛰면 옮긴 순간 마지막 재실 보고가 30초보다 옛 것이 되어
 * 서버가 「알 수 없음」(끊김과 같음)으로 0명 셈을 다시 시작한다(D-017 · simulator server.ts 1초 감시). 재실 0명 10분 같은 셈을 이어 재는 줄에서만 쓴다.
 * 시험 시계 타이머는 옮긴 시각에 한 번씩 돌므로 걸음마다 재실 보고가 하나 나온다(그 보고의 만든 때 = 옮긴 시각)
 */
export async function walkTo(api, ms, step = WALK_STEP_MS) {
  for (;;) {
    const now = await serverNow(api)
    if (now >= ms) return now
    await api.shift(Math.min(step, ms - now))
  }
}

/**
 * 이상 기록의 해소 대기(core ANOMALY_RESOLVE_WAIT_MS)를 지나도록 시험 시계를 4초씩 옮긴다(판정 표 07 W1-57).
 * 한 걸음이 끊김 판정(DEVICE_STALE_MS 5초)을 넘으면 그 사이를 「보고 없는 동안」으로 보고 대기를 새로 시작한다(core AnomalyLog) —
 * 한 번에 30초를 건너뛰면 해소되지 않는다
 */
export async function passResolveWait(api) {
  const from = await serverNow(api)
  return walkTo(
    api,
    from + ANOMALY_RESOLVE_WAIT_MS + 4_000,
    DEVICE_STALE_MS - 1_000
  )
}

/** 페이지가 보낸 예약 요청 본문(POST /api/reservations · PATCH /api/reservations/{id}) — 화면이 보낸 시각 꼴을 서버가 바꾸기 전에 본다 */
export function sentReservations(page) {
  const sent = []
  page.on("request", (r) => {
    if (
      /\/api\/reservations(\/[^/]+)?$/.test(r.url()) &&
      (r.method() === "POST" || r.method() === "PATCH")
    ) {
      try {
        sent.push(JSON.parse(r.postData() ?? "null"))
      } catch {
        sent.push(null)
      }
    }
  })
  return sent
}
