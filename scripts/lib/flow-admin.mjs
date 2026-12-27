// admin 화면 흐름 E2E 도우미 — 흐름 모듈(apps/admin/e2e/*.mjs)이 ctx로 받는다(APP=admin일 때 실행기가 flow-helpers 위에 얹음)
// 판정 표 10(먼저 순서 10). 이름이 flow-helpers와 겹치지 않게 admin 쪽 이름을 쓴다(실행기가 겹침을 막음)
// 고정 sleep 없이 사건 · 상태를 기다린다(flow-helpers waitFor). 누름은 Locator로만(실행기 정적 검사 — installSteadyClick)
import { createRequire } from "node:module"
import { join } from "node:path"
import { pathToFileURL } from "node:url"
import { ROOT } from "./flow-env.mjs"
import { check, waitFor } from "./flow-helpers.mjs"

/** S-1 admin 단추 둘의 역할 이름 */
export const ADMIN_ROLE = { admin: "관리자", operator: "운영자" }
/** admin 출처 sessionStorage 세션 키 · 모드 저장 키 · 데모 안내를 닫아 본 표시(apps/admin/src/session.ts · config.ts · shell/Tour.tsx와 같아야 함 — 실행기가 시작 때 맞춰 봄) */
export const ADMIN_KEYS = {
  session: "vso-admin-session",
  theme: "vso-admin-theme",
  demoGuide: "vso-admin-demo-card",
}
/** 메뉴 일곱 — 주소 · 이름(apps/admin/src/messages.ts shell.nav · 자동화 규칙은 판정 표 18 AR-1 · 제안은 19 SG-1 · 오늘 회의실 사용 · 제어 기록은 D-083 — 와이어프레임 ④ 순서) */
export const ADMIN_NAV = {
  "/status": "서버 상태",
  "/usage": "오늘 회의실 사용",
  "/users": "사용자 · 권한",
  "/terminals": "단말",
  "/control-log": "제어 기록",
  "/rules": "자동화 규칙",
  "/suggestions": "제안",
}
/** 문구 둘 — 플랜 452행 그대로(판정 표 10 AD-13) */
export const CHANGES_NOTE = [
  "서버가 재시작되면 여기서 바꾼 권한과 등록한 단말이 초기 데이터로 되돌아갑니다",
  "여기서 바꾼 권한은 다른 방문자에게도 적용됩니다",
]
/** 시드 단말 셋(계약 1.8.0 · simulator seed — 판정 표 10 머리 (참고) · 체험 층 입구는 D-045) */
export const SEED_TERMINALS = [
  "kiosk-room-a",
  "kiosk-trial",
  "kiosk-trial-floor",
]
/** 층 입구 단말의 「지정 방」 칸(apps/admin/src/messages.ts terminals.floorWide — 계약 1.8.0 roomId null) */
export const FLOOR_WIDE = "층 입구 — 층 전체 보기만"

/**
 * 서버 연결 · 맞춤 끝 · 그 화면의 값이 그려짐.
 * A-1(관리자): 타일 · 헤더 meta 「…에 시작했습니다」 · 활성 연결 수 · 장애 기록 패널(스켈레톤 없음) / 운영자: 타일 · meta
 * A-2 · A-3(관리자): 표에 줄이 있고 스켈레톤 없음 · 활성 연결 칸이 「—」 아님 / 운영자 · 관리자만 화면: 그 화면
 * A-4: 규칙 표 · 빈 · 받기 실패 · 거절 가운데 하나(스켈레톤 없음) / A-5: 양식 · 없는 규칙 · 받기 실패 · 거절 가운데 하나(판정 표 18)
 */
export async function waitAdmin(page, timeout = 20_000) {
  await waitFor(
    "admin 서버 연결 · 맞춤 끝 · 화면 값",
    () =>
      page.evaluate(() => {
        const q = (s) => document.querySelector(s)
        if (
          q('[data-part="connection"]')?.getAttribute("data-mode") !== "server"
        )
          return false
        if (q('[data-part="syncing"]')) return false
        if (q('[data-part="admin-only"]')) return true
        // 목록 받기 실패(403 · 500)도 끝난 화면이다 — 기다림이 시간 초과로 끝나지 않고 뒤 단언이 줄 이름(AD-35 · AD-54)으로 실패하게
        // (운영자 화면 잠금을 푼 위반 주입이 「맞춤 끝 — 시간 초과」로만 빨강이었다 · 2026-12-19)
        if (q('[data-part="users-failed"], [data-part="terminals-failed"]'))
          return true
        const p = location.pathname
        if (p === "/rules")
          return (
            q('[data-part="rules-loading"]') === null &&
            q(
              '[data-part="rules-table"], [data-part="rules-empty"], [data-part="rules-failed"], [data-part="rules-forbidden"]'
            ) !== null
          )
        // A-7 · A-8(D-083): 표 · 빈 · 받기 실패 · 거절 가운데 하나(스켈레톤 없음)
        if (p === "/usage")
          return (
            q('[data-part="usage-loading"]') === null &&
            q(
              '[data-part="usage-table"], [data-part="usage-empty"], [data-part="usage-failed"], [data-part="usage-forbidden"]'
            ) !== null
          )
        if (p === "/control-log")
          return (
            q('[data-part="control-log-loading"]') === null &&
            q(
              '[data-part="control-log-table"], [data-part="control-log-empty"], [data-part="control-log-failed"], [data-part="control-log-forbidden"]'
            ) !== null
          )
        if (p === "/suggestions")
          return (
            q('[data-part="suggestions-loading"]') === null &&
            q(
              '[data-part="suggestions-table"], [data-part="suggestions-empty"], [data-part="suggestions-failed"], [data-part="suggestions-forbidden"]'
            ) !== null
          )
        // 규칙 폼은 이름 칸이 실시간 전체 상태보다 먼저 그려진다 — 방 칸(전체 상태의 방 목록)까지 와야 맞춤이 끝난 것
        // (이름 칸만 보고 끝내 맞춤 도중에 서버를 멈춘 AR-38이 「서버 상태를 받지 못했습니다」로 가 로컬로 넘어가지 않았다 · 2026-12-21)
        if (p === "/rules/new" || p === "/rules/edit")
          return (
            q(
              '[data-part="rule-form"] [data-part="rule-rooms"], [data-part="rule-not-found"], [data-part="rules-failed"], [data-part="rules-forbidden"]'
            ) !== null
          )
        const role = q("[data-role]")?.getAttribute("data-role")
        if (p === "/status") {
          const tiles = q('[data-part="status-tiles"]')
          if (
            !tiles ||
            !/에 시작했습니다/.test(document.body.textContent ?? "")
          )
            return false
          if (role !== "admin") return true
          const conn = [...tiles.querySelectorAll("li")].find((li) =>
            li.textContent?.startsWith("활성 연결")
          )
          return (
            conn !== undefined &&
            /\d/.test(conn.textContent ?? "") &&
            q('[data-part="faults"] .kui-skeleton') === null
          )
        }
        const table = q(
          p === "/users"
            ? '[data-part="users-table"]'
            : '[data-part="terminals-table"]'
        )
        if (!table || table.querySelector(".kui-skeleton")) return false
        // 끝 칸(활성 연결)이 「n개」로 채워짐 — 받기 전에는 「—」
        const rows = [...table.querySelectorAll("[data-row-id]")].filter((r) =>
          r.checkVisibility()
        )
        return (
          rows.length > 0 &&
          rows.every((r) => /\d+개$/.test((r.textContent ?? "").trim()))
        )
      }),
    { timeout }
  )
}

/** S-1 데모 로그인 단추로 A-1까지(맞춤 끝) — path를 주면 그 화면으로 옮김 */
export async function adminSignIn(page, base, role = "admin", path) {
  await page.goto(`${base}/`)
  await page
    .getByRole("button", { name: `${ADMIN_ROLE[role]}로 들어가기` })
    .click()
  await page.waitForURL(/\/status$/)
  await waitAdmin(page)
  if (path !== undefined && path !== "/status") await goAdmin(page, path)
}

/** 사이드 메뉴로 옮김(좁은 폭이라 사이드가 드로어면 주소로) — 그 화면 맞춤까지 */
export async function goAdmin(page, path, query = "") {
  const link = page.getByRole("link", { name: ADMIN_NAV[path], exact: true })
  if (query === "" && (await link.first().isVisible()))
    await link.first().click()
  else await page.goto(`${new URL(page.url()).origin}${path}${query}`)
  await page.waitForURL((u) => new URL(u).pathname === path)
  await waitAdmin(page)
}

/**
 * 보이는 표 줄(넓은 표 또는 좁은 목록) — [{ id, text, current, cells }]. cells는 넓은 표일 때 { 머리 글: 칸 글 }(좁은 목록이면 null).
 * 줄 전체 글로만 견주면 다른 칸 글이 기대를 채운다 — 단말 이름 「회의실 A 입구」가 지정 방 칸 「회의실 A」를 채워 지정 방 칸을 방 ID로 바꿔도 초록이었다(위반 주입 2026-12-19)
 */
export async function adminRows(page, part) {
  return page.evaluate((part) => {
    const table = document.querySelector(`[data-part="${part}"]`)
    if (!table) return []
    const clean = (el) => (el?.textContent ?? "").replace(/\s+/g, " ").trim()
    // 칸 · 머리 글은 aria-hidden(머리의 너비 맞춤 글 kui-table-fit 「등록됨폐기됨」 등)을 뺀 글
    const shown = (el) => {
      const c = el.cloneNode(true)
      for (const h of c.querySelectorAll('[aria-hidden="true"]')) h.remove()
      return clean(c)
    }
    const heads = [...table.querySelectorAll("thead th")].map(shown)
    return [...table.querySelectorAll("[data-row-id]")]
      .filter((r) => r.checkVisibility())
      .map((r) => {
        const own = [...r.children].filter((c) => /^T[DH]$/.test(c.tagName))
        return {
          id: r.getAttribute("data-row-id"),
          text: clean(r),
          current: r.hasAttribute("data-current"),
          cells:
            r.tagName === "TR" && own.length === heads.length
              ? Object.fromEntries(heads.map((h, i) => [h, shown(own[i])]))
              : null,
        }
      })
  }, part)
}

/**
 * 부품 안 가로 넘침 — selector 안 보이는 가로 스크롤 상자(`data-orientation="horizontal"`) 가운데 내용이 넘치는 것의 「넓이>보이는 폭」(없으면 빈 글).
 * 페이지 가로 스크롤(layout3)은 0인데 표가 칸 안에서 옆으로 밀리는 것을 가른다 — 1280에서 상세를 열면 목록 표가 최소 폭 760에 묶여 밀렸다(장부 K-9 · K-26) ·
 * Drawer 안 전후 비교가 panel 폭(384)을 넘어 밀렸다(K-22 · K-23)
 */
export async function sideScroll(page, selector) {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel)
    if (!root) return `${sel} 없음`
    return [...root.querySelectorAll('[data-orientation="horizontal"]')]
      .filter((b) => b.checkVisibility() && b.scrollWidth > b.clientWidth + 1)
      .map((b) => `${b.scrollWidth}>${b.clientWidth}`)
      .join(" · ")
  }, selector)
}

/** 숫자 타일 한 칸의 글(「초기화 회차 3f9a…」) */
export async function statusTile(page, label) {
  return page.evaluate((label) => {
    const li = [
      ...document.querySelectorAll('[data-part="status-tiles"] li'),
    ].find((l) => l.textContent?.startsWith(label))
    return li?.textContent?.replace(/\s+/g, " ").trim() ?? null
  }, label)
}

/** 화면 글 전부(공백 하나로) */
export async function bodyText(page) {
  return (await page.locator("body").innerText()).replace(/\s+/g, " ")
}

/** 「초기화」 단추(헤더 보조 동작 — R-16) */
export const resetButton = (page) =>
  page.locator('[data-part="reset-open"]').first()

/** 단추가 잠겼는가(isDisabled → aria-disabled 또는 disabled) */
export async function isLocked(locator) {
  return locator.evaluate(
    (el) =>
      el.hasAttribute("disabled") ||
      el.getAttribute("aria-disabled") === "true" ||
      el.hasAttribute("data-disabled")
  )
}

/** 화면 모드(라이트 · 다크) — 상단 바 모드 메뉴로 */
export async function chooseMode(page, mode) {
  const now = await page.evaluate(() =>
    document.documentElement.getAttribute("data-theme")
  )
  if (now === mode) return
  await page
    .getByRole("button", {
      name: now === "dark" ? "화면 모드: 다크" : "화면 모드: 라이트",
    })
    .click()
  await page
    .getByRole("menuitemradio", { name: mode === "dark" ? "다크" : "라이트" })
    .click()
  await waitFor(`화면 모드 ${mode}`, () =>
    page.evaluate(
      (m) => document.documentElement.getAttribute("data-theme") === m,
      mode
    )
  )
}

/** admin 출처 sessionStorage에 세션 값을 그대로 넣고 연다(AD-3 · AD-58 · AD-59 — 다른 앱에서 받은 토큰 · 고친 토큰) */
export async function openWithSession(page, base, value, path = "/status") {
  await page.goto(`${base}/`)
  await page.evaluate(({ key, value }) => sessionStorage.setItem(key, value), {
    key: ADMIN_KEYS.session,
    value,
  })
  await page.goto(`${base}${path}`)
}

/**
 * 서명이 맞지 않는 토큰 — 서명(마지막 `.` 뒤 base64url) 가운데 한 글자를 바꾼다.
 * 끝 글자는 바꾸지 않는다: 32바이트 서명의 base64url 끝 글자는 낮은 2비트를 쓰지 않아
 * (`A` ↔ `B` · `C` · `D`는 같은 바이트로 풀림) 서버가 그 토큰을 받아들일 수 있다(1/16 확률로 시험이 흔들림)
 */
export function tamperToken(token) {
  const at = token.length - 10
  if (token.lastIndexOf(".") >= at) throw new Error("서명이 짧은 토큰")
  return `${token.slice(0, at)}${token[at] === "A" ? "B" : "A"}${token.slice(at + 1)}`
}

/** admin 저장 세션 꼴(apps/admin/src/session.ts) — /api/login 응답으로 만든다 */
export function adminSessionOf(login) {
  return JSON.stringify({
    token: login.token,
    expiresAt: login.expiresAt,
    generation: login.generation,
    account: {
      userId: login.account.userId,
      role: login.account.role,
      label: login.account.label,
      name: login.account.name,
      zoneIds: login.account.zoneIds,
    },
    restarted: false,
  })
}

/** 활성 연결(서버 연결 목록) — 관리자 토큰으로 GET /api/admin/status */
export async function adminStatus(simUrl, token) {
  const r = await fetch(`${simUrl}/api/admin/status`, {
    headers: { authorization: `Bearer ${token}` },
  })
  check(r.ok, `GET /api/admin/status → ${r.status}`)
  return r.json()
}

/** 관리자 REST 하나(상태 · 본문 그대로 — 거절도 돌려줌) */
export async function adminCall(
  simUrl,
  method,
  path,
  { token, body, key } = {}
) {
  const r = await fetch(`${simUrl}/api${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(key ? { "idempotency-key": key } : {}),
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
  return { status: r.status, body: json }
}

// ── 시험 쪽 MQTT 연결(키오스크 문맥 대신 — 키오스크 화면은 먼저 순서 11 · AD-56 발행) ─────────

const simRequire = createRequire(join(ROOT, "apps/simulator/package.json"))
let mqttLib
async function mqttModule() {
  mqttLib ??= await import(pathToFileURL(simRequire.resolve("mqtt")).href)
  return mqttLib.default ?? mqttLib
}

/**
 * 토큰(단말 · 사람)으로 MQTT에 붙는다(화면이 여는 연결과 같은 꼴 — MQTT 5 · username vso · password 토큰).
 * 서버가 끊으면 DISCONNECT 이유 코드를 적는다(폐기 0x98 — D-017 · 토큰 만료 0x87 · 권한 바뀜). publish는 QoS 1 PUBACK 이유 코드(0 = 받음 · 135 = 거절)
 */
export async function mqttLink(simUrl, token) {
  const mqtt = await mqttModule()
  const url = `${simUrl.replace(/^http/, "ws")}/mqtt`
  const state = { closed: false, reason: undefined }
  const client = await new Promise((done, fail) => {
    const c = mqtt.connect(url, {
      protocolVersion: 5,
      clientId: "",
      reconnectPeriod: 0,
      connectTimeout: 5_000,
      keepalive: 10,
      username: "vso",
      password: token,
    })
    c.once("connect", () => done(c))
    c.once("error", (e) => fail(e))
  })
  client.on("disconnect", (packet) => {
    state.reason = packet?.reasonCode
  })
  client.on("close", () => {
    state.closed = true
  })
  return {
    state,
    publish: (topic, payload) =>
      new Promise((done) =>
        client.publish(topic, JSON.stringify(payload), { qos: 1 }, (err) =>
          done(err ? (err.code ?? -1) : 0)
        )
      ),
    async close() {
      if (!state.closed) await client.endAsync(true).catch(() => {})
    },
  }
}

/** 명령 추적(검토 모드) — 그 명령 ID가 서버에 접수됐는가 */
export async function accepted(simUrl, commandId) {
  const r = await fetch(`${simUrl}/api/review/trace`)
  const t = await r.json()
  return t.events.some(
    (e) => e.commandId === commandId && e.stage === "accepted"
  )
}
