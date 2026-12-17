// 화면 흐름 E2E 도우미 — 흐름 모듈(apps/web/e2e/*.mjs)이 ctx로 받는다
// 고정 sleep 대신 사건 · 상태를 기다린다(waitFor — 조건이 참이 될 때까지 짧게 되풀이해 읽고, 한도를 넘으면 마지막 값과 함께 실패)
// 시험 약속(검토 모드 — B-6 · D-026): 처음 상태로 · 시계 옮기기 · 기기 값 넣기 · 방 인원 넣기. 장애 주입은 사람 토큰(관리자)으로 /api/faults
import { THRESHOLDS, DEVICE_STALE_MS } from "../../packages/core/src/index.ts"

export { THRESHOLDS, DEVICE_STALE_MS }

/** 조건이 참(또는 값)이 될 때까지 — 고정 시간 sleep을 쓰지 않는다 */
export async function waitFor(
  what,
  fn,
  { timeout = 15_000, every = 100 } = {}
) {
  const end = Date.now() + timeout
  let last
  for (;;) {
    try {
      last = await fn()
      if (last) return last
    } catch (e) {
      last = e instanceof Error ? e.message.split("\n")[0] : String(e)
    }
    if (Date.now() > end)
      throw new Error(
        `${what} — ${timeout}ms 안에 되지 않음(마지막: ${JSON.stringify(last)?.slice(0, 300)})`
      )
    await new Promise((r) => setTimeout(r, every))
  }
}

export function check(ok, message) {
  if (!ok) throw new Error(message)
}

/** simulator REST — 시험 약속 · 관리자 연산 */
/** 한국 시간 = UTC + 9시간(일광 절약 없음) */
const SEOUL = 9 * 3_600_000

export function simApi(simUrl) {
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
  return {
    /**
     * 처음 상태로 — 실제 시각이 매일 04:00(한국 시간) 되돌림 한 시간 앞(03:00-04:00)이면 시험 시계를 04:00:30으로 옮겨
     * 되돌림을 먼저 지나게 한다(그 뒤 시드는 옮긴 시각 기준). 모듈이 시계를 +15분 · +21분 옮기다 04:00을 넘으면
     * 세대가 바뀌어 시드 예약 · 재실이 달라졌다(03:51에 05가 10번 모두 빨강 — 검증기록 7 · W1-49 같은 입력 같은 결과)
     */
    reset: async () => {
      await call("POST", "/review/reset")
      const now = Date.parse((await call("GET", "/review/clock")).now)
      const day = Math.floor((now + SEOUL) / 86_400_000) * 86_400_000 - SEOUL
      const four = day + 4 * 3_600_000
      if (now >= four - 3_600_000 && now < four) {
        await call("POST", "/review/clock", {
          body: { shiftMs: four + 30_000 - now },
        })
        return { movedPastDailyReset: true }
      }
      return { movedPastDailyReset: false }
    },
    clock: () => call("GET", "/review/clock"),
    shift: async (ms) => {
      const now = await call("GET", "/review/clock")
      return call("POST", "/review/clock", {
        body: { shiftMs: now.shiftMs + ms },
      })
    },
    setClock: (body) => call("POST", "/review/clock", { body }),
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
    adminReset: (token) => call("POST", "/admin/reset", { token }),
    /** 시험 시계를 지금 시각에 멈춘다(1초 보고가 멈춤 — 화면 값과 /api/state를 같은 때로 견줄 때만 잠깐) */
    freeze: async () => {
      const now = await call("GET", "/review/clock")
      return call("POST", "/review/clock", { body: { at: now.now } })
    },
    /** 멈춘 시각에서 다시 흐르게(옮긴 ms를 그대로 두고 고정만 푼다) */
    resume: async () => {
      const now = await call("GET", "/review/clock")
      return call("POST", "/review/clock", { body: { shiftMs: now.shiftMs } })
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

/** 서버 연결 · 맞춤 끝 · 타일이 그려짐 */
export async function waitLive(page, timeout = 20_000) {
  await waitFor(
    "W-1 서버 연결 · 맞춤 끝",
    () =>
      page.evaluate(
        () =>
          document
            .querySelector('[data-part="connection"]')
            ?.getAttribute("data-mode") === "server" &&
          !document.querySelector('[data-part="syncing"]') &&
          [...document.querySelectorAll("li")].some((li) =>
            li.textContent?.includes("연결된 기기")
          )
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

/** 기기 표의 줄(넓은 폭의 표) — [기기 · 종류 · 값 · 연결 · 마지막 수신 · 이상] */
export async function deviceRows(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll('[data-part="devices"] table tbody tr')].map(
      (r) => {
        const c = [...r.children].map(
          (x) => x.textContent?.replace(/\s+/g, " ").trim() ?? ""
        )
        return {
          name: c[0],
          kind: c[1],
          value: c[2],
          // 보이는 글로 가른다(끊김 · 연결됨) — 데이터 속성은 부품이 넘기지 않을 수 있다
          link:
            c[3] === "끊김" ? "stale" : c[3] === "연결됨" ? "connected" : null,
          last: c[4],
          alert: c[5],
        }
      }
    )
  )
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
 * 응답을 붙잡아 두는 route — release()까지 요청을 서버로 넘기지 않는다(로딩 · 처리 중 · 다시 맞추는 중을 보려고).
 * 풀면 붙잡힌 요청 · 그 뒤 요청 모두 서버로(fallback) · route를 걷는다. 걷은 뒤 이미 처리된 route의 오류는 무시한다(풀림과 걷음의 순서 경합)
 */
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
export async function layout3(page, where, widths = WIDTHS) {
  const height = page.viewportSize()?.height ?? 900
  const bad = []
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
  }
  await page.setViewportSize({ width: 1280, height })
  if (bad.length) throw new Error(`${where}: ${bad.join(" · ")}`)
}

/**
 * 디자인 패키지 · React Aria가 만드는 것으로 원인을 밝힌 axe 위반 — 앱이 고칠 수 없어 패키지에 고칠 것으로 넘기고(보고 [추가]) 여기서는 그 꼴일 때만 뺀다.
 * 둘 모두 조건을 페이지에서 다시 확인한다(같은 규칙이라도 꼴이 다르면 위반으로 셈 — 앱이 만든 위반을 덮지 않게)
 * 1 label-content-name-mismatch: kriedombu-ui SiteFrame 계정 단추 — 아바타 첫 글자(aria-hidden)를 axe 4.14가 보이는 글로 셈.
 *   aria-hidden을 뺀 글이 이름 안에 있을 때만
 * 2 region: kriedombu-ui SiteFrame `top`(Banner strip)이 랜드마크 밖 — 셸 바로 아래 strip 띠일 때만
 * React Aria 알림(LiveAnnouncer `[data-live-announcer="true"]`)은 걸러내지 않고 검사에서 뺀다(아래 ANNOUNCER) — 버튼 처리 중 알림(role=log 안
 * role=img가 단추를 aria-labelledby로 가리킴)이 단추가 사라진 뒤(로그인 → W-1) 7초 동안 남아 role-img-alt가 난다. 위반 노드를 axe가 본 뒤
 * 다시 찾아 조건을 보는 꼴은, 부하로 axe가 느려지면 그 사이 알림이 만료돼 노드를 못 찾아 빨강이 됐다(부하 10번 — 검증기록 7) → 알림 영역을 axe 범위 밖으로
 */
const KNOWN = {
  "label-content-name-mismatch": (el) => {
    if (el.getAttribute("data-slot") !== "site-account") return false
    const copy = el.cloneNode(true)
    for (const h of copy.querySelectorAll('[aria-hidden="true"]')) h.remove()
    const text = copy.textContent.replace(/\s+/g, " ").trim()
    return text !== "" && (el.getAttribute("aria-label") ?? "").includes(text)
  },
  region: (el) =>
    el.getAttribute("data-slot") === "banner" &&
    el.getAttribute("data-variant") === "strip" &&
    el.parentElement?.getAttribute("data-slot") === "shell",
}
const KNOWN_SOURCE = Object.fromEntries(
  Object.entries(KNOWN).map(([k, f]) => [k, f.toString()])
)

/** axe 위반 0(chromium — B2B check:a11y 꼴) · 대비 1:1 「검토 필요」도 위반으로 셈(판정 표 06 U-16 · D-025) — 뺀 알려진 위반 수를 돌려준다 */
const ANNOUNCER = '[data-live-announcer="true"]'

/**
 * axe 앞 쉼 상태 — 마우스를 왼쪽 위 구석(위 띠 글)으로 옮기고 툴팁이 닫힐 때까지 기다린다.
 * 방금 누른 단추 위에 마우스가 남으면 툴팁(포털 — 랜드마크 밖)이 뜨고, 그것이 axe 도중에 뜨면 region이 난다(부하에서만 — 검증기록 7)
 */
async function rest(page, where) {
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

export async function axe(ctx, page, where, { exclude = [] } = {}) {
  if (ctx.engine !== "chromium") return 0
  const AxeBuilder = ctx.AxeBuilder
  await rest(page, where)
  let builder = new AxeBuilder({ page }).exclude(ANNOUNCER)
  for (const sel of exclude) builder = builder.exclude(sel)
  const r = await builder.analyze()
  const bad = []
  let known = 0
  for (const v of r.violations)
    for (const n of v.nodes) {
      const ok =
        KNOWN_SOURCE[v.id] !== undefined &&
        (await page.evaluate(
          ({ sel, src }) => {
            const el = document.querySelector(sel)
            return el !== null && new Function(`return (${src})`)()(el)
          },
          { sel: n.target.join(" "), src: KNOWN_SOURCE[v.id] }
        ))
      if (ok) known++
      else bad.push(`${v.id} ${n.target.join(" ")}`)
    }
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
  ctx.axeKnown = (ctx.axeKnown ?? 0) + known
  return known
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
