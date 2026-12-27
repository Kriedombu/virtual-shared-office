// 모바일 웹 내보내기 시험(판정 표 15 MB-57 · MB-17 · MB-22 · MB-39 · 정할 것 16 — chromium · 폭 360 · axe 위반 0 · 가로 스크롤 0)
// - 서버 없음: `pnpm export:mobile`이 만든 dist-web(EXPO_PUBLIC_SERVER_URL 없음)을 낸다 → 「서버 주소가 없습니다」(조용히 로컬로 가지 않음)
// - 서버 있음: simulator(검토 모드 · 빈 포트)를 띄우고 그 주소를 넣어 웹만 다시 내보낸다(apps/mobile/dist-web-check — git이 무시) →
//   M-0 로그인(로그인 → 로그아웃 세 번 뒤에도 역할 단추 — D-068 · 서버가 깨어나는 동안 안내 — D-068) · M-1 기기(타일 · 시트 · 전원 Switch → 반영 확인) · M-2 알림(빈 · 온도 기준 넘음 목록) · M-3 예약(시트 → 예약 → 입장권 QR)
// 상태 화면(MB-57 — 가짜 서버 응답 · 시험 약속): 로그인 오류 · 빈 · M-1 빈 · 끊김 · 로컬 시뮬레이션(M-1 · M-3 잠금) · M-2 거르기 빈 ·
//   M-3 거절(겹침) · 서버가 처음 상태로(세대 바뀜 → 로그인 화면 · 까닭) · 긴 방 이름 + 알림 여러 건(MB-37)
// 단언: 아래 탭 선택됨(MB-9) · 알림을 누르면 그 기기의 M-1 시트(MB-32) · 미세먼지 기준 도움말(MB-34) · 「뒤에 있는 동안」 한 줄(MB-35) ·
//   「예약 확인」 · 「연장」 두 번 눌러도 요청 하나(MB-44) · 끊김 동안 「예약하기」 열림 · 로컬이면 잠김(MB-43)
// 화면마다: 가로 스크롤 0(문서 · 세로 스크롤 칸) · axe 위반 0 · 누르는 대상 24px 이상(WCAG 2.5.8 — MB-17) · 페이지 오류 0 ·
//   1초마다 바뀌는 값 자리(보고 상태 · 연결 줄)가 라이브 영역 안에 없음(MB-29)
//   · 가로로 미는 줄(칩 줄)은 화면 끝에서 끝까지 · 첫 항목은 글 여백(gut)에서(시트 안에서 여백이 두 번 들던 결함 — 검증기록 15)
//   · 보이는 글은 모두 낱말 단위 줄바꿈(word-break keep-all · overflow-wrap anywhere — MB-81 · kriedombu-ui와 같은 값)
// 체크인 · 자동 해제 · 풀리기 전 알림 · 지금 끝내기(MB-73 - MB-78 — 시험 시계를 옮김 · 토큰 수명 안에서 두 묶음) · 방 단위 「모두 끄기」(MB-79 · MB-80)
// 백그라운드 실행 없음 — 띄운 정적 서버 둘 · simulator는 끝에서 모두 닫는다(레포 CLAUDE.md 「금지 사항」)
import { spawn } from "node:child_process"
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { ROOT, load, startSimulator } from "../lib/flow-env.mjs"
import { simApi } from "../lib/flow-helpers.mjs"
import { partSize, sheetParts } from "../lib/part-size.mjs"
import { startStatic } from "../lib/static-vercel.mjs"
import { readConfig, withServer } from "../deploy/vercel-config.mjs"
import { density } from "../../packages/tokens/src/values.ts"
import { toSeoulIso } from "../../packages/core/src/reservation.ts"

const MOBILE = join(ROOT, "apps/mobile")
const WIDTH = 360
const HEIGHT = 780
const STEP_MS = 30_000
const MIN_TARGET_PX = 24
/** 글 여백 — 화면 · 시트 모두 이 선에서 글과 가로 줄의 첫 항목이 시작한다(apps/mobile theme.ts의 size = compact) */
const GUTTER_PX = density.compact.gut
/** 배포와 같은 응답 머리글(apps/mobile/vercel.json — CSP · 보안 머리글 · SPA 되돌림). 서버 있음 쪽은 CSP 서버 출처만 로컬 simulator로 */
const DEPLOYED = readConfig("mobile")

const pick = (mod, name) => mod[name] ?? mod.default?.[name] ?? mod.default
const log = (event, fields = {}) =>
  console.log(JSON.stringify({ event, ...fields }))

function exportWeb(outDir, serverUrl) {
  return new Promise((done, fail) => {
    const child = spawn(
      "pnpm",
      ["exec", "expo", "export", "--platform", "web", "--output-dir", outDir],
      {
        cwd: MOBILE,
        stdio: ["ignore", "ignore", "inherit"],
        env: { ...process.env, EXPO_PUBLIC_SERVER_URL: serverUrl },
      }
    )
    child.on("exit", (code) =>
      code === 0 ? done() : fail(new Error(`expo export web 실패(${code})`))
    )
  })
}

let measured = 0
/** 디자인 확인 재료(사람이 부를 때만 — `CAPTURE_DIR=<폴더> pnpm check:mobile-web`) — 화면마다 그림 · 부품 치수(MB-16 간격 대조표) */
const CAPTURE_DIR = process.env.CAPTURE_DIR
const shots = []
/** 부품 치수 — 높이 · 안쪽 여백 · 글자 크기 · 모서리(웹 내보내기의 계산된 스타일) */
const PARTS = {
  Btn: '[data-testid="login-admin"]',
  "Btn outline": '[data-testid="sign-out"]',
  Switch: '[data-testid^="power-"]',
  Chip: '[data-testid^="room-"]',
  Card: '[data-testid^="tile-"]',
  Notice: '[data-testid^="connection-"]',
  AlertCard: '[data-testid^="alert-"]',
  Badge: '[data-testid^="severity-"]',
  Empty: '[data-testid="alerts-empty"]',
  Tab: '[data-testid="tab-control"]',
}
const sizes = {}

/** 지금 화면 — 가로 스크롤 · 작은 누르는 대상 · axe */
async function measure(page, AxeBuilder, where, failures) {
  measured += 1
  if (CAPTURE_DIR !== undefined) {
    const file = `${String(measured).padStart(2, "0")}.png`
    await page.screenshot({
      path: join(CAPTURE_DIR, file),
      animations: "disabled",
      caret: "hide",
    })
    shots.push({ file, where })
    for (const [name, sel] of Object.entries(PARTS))
      if (sizes[name] === undefined && (await page.locator(sel).count()) > 0)
        sizes[name] = await page.locator(sel).first().evaluate(partSize)
    if (
      sizes.Sheet === undefined &&
      (await page.getByTestId("sheet").count()) > 0
    )
      sizes.Sheet = await page.getByTestId("sheet").evaluate(sheetParts, {
        handle: '[data-testid="sheet-handle"]',
        close: '[data-testid="sheet-close"]',
        title: '[role="heading"]',
      })
  }
  const geo = await page.evaluate(
    ([min, gut]) => {
      const doc = document.scrollingElement ?? document.documentElement
      let scroll = doc.scrollWidth - doc.clientWidth
      // React Native Web은 세로 ScrollView가 문서 대신 스크롤한다 — 세로 스크롤 칸이 가로로 넘치면 그 칸도 셈
      for (const el of document.querySelectorAll("*")) {
        const s = getComputedStyle(el)
        if (s.overflowY !== "auto" && s.overflowY !== "scroll") continue
        if (s.overflowX === "auto" || s.overflowX === "scroll") {
          if (s.overflowY === s.overflowX && el.scrollHeight <= el.clientHeight)
            continue
        }
        scroll = Math.max(scroll, el.scrollWidth - el.clientWidth)
      }
      // 가로로 미는 줄 — 칸은 놓인 면의 왼쪽 끝(화면이면 0 · 아래 시트 안이면 시트 왼쪽 끝 — 태블릿은 시트가 가운데 · D-103)에서,
      // 첫 항목은 글 여백에서(스크롤 처음 자리)
      const rows = []
      for (const el of document.querySelectorAll("*")) {
        const s = getComputedStyle(el)
        if (s.overflowX !== "auto" && s.overflowX !== "scroll") continue
        if (s.overflowY === "auto" || s.overflowY === "scroll") continue
        const r = el.getBoundingClientRect()
        const first = el.firstElementChild?.firstElementChild
        if (r.width === 0 || first === null || first === undefined) continue
        const edge = Math.round(
          el.closest('[data-testid="sheet"]')?.getBoundingClientRect().left ?? 0
        )
        const left = Math.round(r.left) - edge
        const item = Math.round(
          first.getBoundingClientRect().left - r.left + el.scrollLeft
        )
        if (left !== 0 || item !== gut)
          rows.push(
            `${el.getAttribute("aria-label") ?? "?"} 칸 ${left} · 첫 항목 ${item}`
          )
      }
      const small = []
      for (const el of document.querySelectorAll(
        '[role="button"],button,[role="tab"],[role="radio"],[role="switch"],a[href]'
      )) {
        const r = el.getBoundingClientRect()
        if (r.width === 0 && r.height === 0) continue
        if (r.width < min || r.height < min)
          small.push(
            `${el.getAttribute("aria-label") ?? el.textContent?.slice(0, 20)} ${Math.round(r.width)}×${Math.round(r.height)}`
          )
      }
      // 값 자리가 라이브 영역 안이면 1초마다 낭독이 쏟아진다(MB-29)
      const LIVE =
        '[aria-live]:not([aria-live="off"]),[role="status"],[role="alert"],[role="log"]'
      const live = []
      for (const v of document.querySelectorAll(
        '[data-testid^="reported-"],[data-testid^="connection-"]'
      ))
        if (v.closest(LIVE) !== null) live.push(v.getAttribute("data-testid"))
      // 두 열 타일 폭 — 혼자 남은 마지막 타일도 같은 폭(카드에 바로 flex 1이면 안쪽 여백만큼 넓어짐 · 사용자 「튀어나오고」)
      const widths = [
        ...new Set(
          [...document.querySelectorAll('[data-testid^="tile-"]')].map((el) =>
            Math.round(el.getBoundingClientRect().width)
          )
        ),
      ]
      // 얼럿 아이콘 — 가운데가 제목 첫 줄 가운데와 1px 안(사용자 「아이콘과 텍스트의 세로 정렬」)
      const icons = []
      for (const icon of document.querySelectorAll(
        '[data-testid="notice-icon"]'
      )) {
        const title = icon.nextElementSibling?.firstElementChild
        if (!title) continue
        const ir = icon.getBoundingClientRect()
        const tr = title.getBoundingClientRect()
        // 감춘 탭(display none) 안의 얼럿은 크기 0 — 재지 않음
        if (ir.height === 0 || tr.height === 0) continue
        const line = parseFloat(getComputedStyle(title).lineHeight)
        const off = ir.top + ir.height / 2 - (tr.top + line / 2)
        if (Math.abs(off) > 1)
          icons.push(`${title.textContent?.slice(0, 20)} ${off.toFixed(1)}px`)
      }
      // 낱말 단위 줄바꿈(MB-81) — 글을 바로 품은 보이는 칸마다(감춘 탭 · 크기 0은 뺌)
      const breaks = []
      for (const el of document.querySelectorAll("body *")) {
        if (el.closest("svg") !== null) continue
        const own = [...el.childNodes].some(
          (n) => n.nodeType === 3 && n.textContent.trim() !== ""
        )
        if (!own) continue
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        const s = getComputedStyle(el)
        if (s.wordBreak !== "keep-all" || s.overflowWrap !== "anywhere")
          breaks.push(
            `「${el.textContent.trim().slice(0, 20)}」 ${s.wordBreak} · ${s.overflowWrap}`
          )
      }
      // 페이지 언어(WCAG 3.1.1) — Expo 웹 내보내기는 앱 설정 web.lang이 없으면 en이었다(판정 표 16 길 1)
      return {
        scroll,
        small,
        rows,
        live,
        widths,
        icons,
        breaks,
        lang: document.documentElement.lang,
      }
    },
    [MIN_TARGET_PX, GUTTER_PX]
  )
  const axe = await new AxeBuilder({ page }).analyze()
  if (geo.scroll > 0) failures.push(`${where}: 가로 스크롤 ${geo.scroll}px`)
  if (geo.lang !== "ko")
    failures.push(
      `${where}: 페이지 언어 ${geo.lang || "없음"} — ko여야 함(app.config web.lang)`
    )
  for (const r of geo.rows)
    failures.push(
      `${where}: 가로 줄 여백 — ${r}(칸은 놓인 면 왼쪽 끝에서 0 · 첫 항목 ${GUTTER_PX}이어야 함)`
    )
  for (const s of geo.small)
    failures.push(`${where}: 누르는 대상 ${MIN_TARGET_PX}px 미만 — ${s}`)
  if (geo.widths.length > 1)
    failures.push(`${where}: 타일 폭이 다름 — ${geo.widths.join(" · ")}px`)
  for (const i of geo.icons)
    failures.push(`${where}: 얼럿 아이콘이 제목 첫 줄 가운데에서 어긋남 — ${i}`)
  for (const id of geo.live)
    failures.push(`${where}: 값 자리가 라이브 영역 안 — ${id}(MB-29)`)
  if (geo.breaks.length > 0)
    failures.push(
      `${where}: 낱말 단위 줄바꿈이 아닌 글 ${geo.breaks.length}곳(MB-81) — ${geo.breaks.slice(0, 3).join(" / ")}`
    )
  for (const v of axe.violations)
    failures.push(
      `${where}: axe ${v.id} — ${v.nodes.length}곳 · ${v.nodes[0]?.target.join(" ")} · ${v.nodes[0]?.any[0]?.message ?? ""}`
    )
  log("screen", {
    where,
    scroll: Math.max(0, geo.scroll),
    small: geo.small.length,
    rows: geo.rows.length,
    axe: axe.violations.length,
    live: geo.live.length,
    breaks: geo.breaks.length,
  })
}

/** 아래 탭이 선택됨으로 읽히는지(MB-9 — 라이브러리가 단 aria-selected). 누른 뒤 바로 한 번 읽지 않고 그렇게 될 때까지 기다린다 */
async function tabSelected(p, tab, where, failures) {
  await p
    .locator(`[data-testid="tab-${tab}"][aria-selected="true"]`)
    .waitFor({ timeout: STEP_MS })
    .catch(() =>
      failures.push(
        `${where}: 탭 ${tab}이 선택됨(aria-selected)으로 읽히지 않음(MB-9)`
      )
    )
}

/** 보이는 것만 — 아래 탭은 다녀간 화면을 숨긴 채 남겨 같은 testID가 여럿일 수 있다 */
const shown = (p, id) => p.getByTestId(id).filter({ visible: true })

/** 서버가 준 전체 상태를 고쳐 돌려준다(가짜 서버 응답 — MB-57) */
const editState = (edit) => async (route) => {
  const res = await route.fetch()
  const body = await res.json()
  await route.fulfill({ response: res, json: edit(body) })
}

/** 시트를 닫고 다 닫힐 때까지 */
async function closeSheet(p) {
  await p.getByTestId("sheet-close").click()
  await p.locator('[role="dialog"][aria-modal="true"]').waitFor({
    state: "detached",
    timeout: STEP_MS,
  })
}

/** 시트가 다 열림 — RN 웹 Modal은 여는 움직임이 끝난 뒤 role="dialog"를 단다(그전에 재면 aria-modal만 남은 칸을 잰다) */
const dialogOpen = (p) =>
  p.locator('[role="dialog"][aria-modal="true"]').waitFor({ timeout: STEP_MS })

/** 둘러보기 줄(D-081) — 앱 코드와 따로 적은 기대값: 탭 · 짚을 곳 · 제목 */
const TOUR = [
  ["control", "connection", "서버 연결"],
  ["control", "room-chips", "방 고르기"],
  ["control", "power", "전원 켜고 끄기"],
  ["control", "tile-open", "기기 자세히"],
  ["alerts", "alert-filters", "이상 알림"],
  ["alerts", "notify", "휴대폰 알림"],
  ["rooms", "book-open", "회의실 예약"],
  ["rooms", "mine", "내 예약과 입장권"],
]

/** 두 칸이 겹친 넓이 */
const overlapArea = (a, b) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))

/** inner가 outer 안(반올림 차이 1.5) */
const insideBox = (inner, outer) =>
  inner.x >= outer.x - 1.5 &&
  inner.y >= outer.y - 1.5 &&
  inner.x + inner.width <= outer.x + outer.width + 1.5 &&
  inner.y + inner.height <= outer.y + outer.height + 1.5

/** 둘러보기의 지금 칸들 — 보이는 것(넓이가 있는 것)만 · 숨긴 탭의 같은 표지는 넓이 0 */
const tourRects = (p, id) =>
  p.evaluate((id) => {
    const rect = (sel) => {
      for (const e of document.querySelectorAll(sel)) {
        const b = e.getBoundingClientRect()
        if (b.width > 0 && b.height > 0)
          return { x: b.x, y: b.y, width: b.width, height: b.height }
      }
      return null
    }
    const card = document.querySelector('[data-testid="tour-card"]')
    return {
      hole: rect('[data-testid="tour-hole"]'),
      card: rect('[data-testid="tour-card"]'),
      shown: card !== null && getComputedStyle(card).opacity === "1",
      target: rect(`[data-testid="tour-target-${id}"]`),
      tabs: rect('[data-testid="tab-control"]'),
      // 「이상 알림」이 함께 밝혀야 하는 것 — 칩 하나와 첫 알림 줄(없으면 빈 상태 · D-099)
      chip: rect('[data-testid^="filter-"]'),
      firstLine: rect(
        '[data-testid^="alert-"], [data-testid="alerts-empty"], [data-testid="alerts-filtered-empty"]'
      ),
      missing: document.querySelector('[data-testid="tour-missing"]') !== null,
      // 막의 칠한 색 투명도 — 0이면 막이 보이지 않음(react-native-web이 읽지 못한 색은 배경을 버림 · D-081)
      shadeAlpha: (() => {
        const e = document.querySelector('[data-testid="tour-shade"]')
        if (e === null) return null
        const c = getComputedStyle(e).backgroundColor
        const m = /rgba?\(([^)]*)\)/.exec(c)
        if (m === null) return 0
        const parts = m[1].split(/[\s,/]+/).filter(Boolean)
        return parts.length >= 4 ? Number(parts[3]) : 1
      })(),
      title:
        document.querySelector('[data-testid="tour-title"]')?.textContent ?? "",
    }
  }, id)

/**
 * 둘러보기 한 줄이 자리를 잡음(MB-69 · D-099): 제목 · 막 · 짚을 곳 중 내용 영역 안 몫이 고리 안 ·
 * 고리와 카드가 겹치지 않음 · 카드와 고리가 아래 탭 막대 위 · 「이상 알림」은 칩과 첫 알림 줄(빈 상태)을 함께 밝힘
 */
function tourPlaced(id, title, r) {
  if (!r.shown || r.missing || r.title !== title) return false
  if (r.hole === null || r.target === null || r.card === null) return false
  const floor = r.tabs === null ? HEIGHT : r.tabs.y
  const top = Math.max(r.target.y, 0)
  const bottom = Math.min(r.target.y + r.target.height, floor)
  let seen = { ...r.target, y: top, height: bottom - top }
  // 카드가 덮은 몫은 밝히지 않음 — 짚을 곳이 화면보다 크면 카드 위 · 아래 가운데 큰 쪽이 밝혀짐
  const cardTop = r.card.y
  const cardBottom = r.card.y + r.card.height
  if (cardTop < seen.y + seen.height && cardBottom > seen.y) {
    const above = cardTop - seen.y
    const below = seen.y + seen.height - cardBottom
    seen =
      above >= below
        ? { ...seen, height: above - 4 }
        : { ...seen, y: cardBottom + 4, height: below - 4 }
  }
  if (id === "alert-filters") {
    if (r.chip === null || r.firstLine === null) return false
    const line = {
      ...r.firstLine,
      height:
        Math.min(r.firstLine.y + r.firstLine.height, floor) - r.firstLine.y,
    }
    if (!insideBox(r.chip, r.hole) || line.height <= 0) return false
    if (!insideBox(line, r.hole)) return false
  }
  return (
    seen.height > 0 &&
    insideBox(seen, r.hole) &&
    overlapArea(r.card, r.hole) === 0 &&
    r.card.y >= 0 &&
    r.card.y + r.card.height <= floor + 1 &&
    r.hole.y + r.hole.height <= floor + 1
  )
}

/** 조건이 설 때까지 다시 읽음(고정 시간 뒤 한 번 읽지 않음) — 끝까지 서지 않으면 마지막 값 */
async function until(read, ok, ms = STEP_MS) {
  const end = Date.now() + ms
  for (;;) {
    const v = await read()
    if (ok(v) || Date.now() > end) return v
    await new Promise((r) => setTimeout(r, 100))
  }
}

/** 초점이 testID 칸 자체(단추) 또는 그 칸을 바로 감싼 칸(제목 감싸개)에 있음 — 품은 조상(body 등)은 받지 않음 */
const focusIn = (p, id) =>
  p
    .waitForFunction(
      (id) => {
        const a = document.activeElement
        if (a === null || a === document.body) return false
        return [...document.querySelectorAll(`[data-testid="${id}"]`)].some(
          (el) => a === el || a === el.parentElement
        )
      },
      id,
      { timeout: 5_000 }
    )
    .then(
      () => true,
      () => false
    )

async function main() {
  if (CAPTURE_DIR !== undefined) mkdirSync(CAPTURE_DIR, { recursive: true })
  const chromium = await load("playwright", "chromium")
  const AxeBuilder = pick(await load("@axe-core/playwright"), "AxeBuilder")
  const failures = []
  const opened = []
  const browser = await chromium.launch()
  // autoTour = 로그인 뒤 첫 안내가 저절로 뜨게 둠. 기본은 「오늘 하루 보지 않기」를 미리 적어 둔다 — 첫 안내가 계정마다 저절로 뜨고(D-093)
  // 그 막이 다른 화면 검사의 누름을 가려(로그아웃 되풀이가 30초 멈춤) 둘러보기는 따로 본다(D-099)
  const page = async ({
    autoTour = false,
    viewport = { width: WIDTH, height: HEIGHT },
  } = {}) => {
    const context = await browser.newContext({
      viewport,
      colorScheme: "light",
      reducedMotion: "reduce",
      locale: "ko-KR",
    })
    if (!autoTour)
      await context.addInitScript(() => {
        const day = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Asia/Seoul",
        }).format(new Date())
        try {
          localStorage.setItem("vso-mobile-demo-card", `hide:${day}`)
        } catch {
          // 저장소를 못 쓰면 첫 안내가 뜸 — 그 화면 검사가 막을 만나 실패로 드러남
        }
      })
    const p = await context.newPage()
    const errors = []
    const posts = []
    p.on("pageerror", (e) => errors.push(e.message))
    // 콘솔 오류는 모두 실패로 모은다 — CSP 위반(판정 표 16 MS-9)도 RN 웹이 내는 「지원하지 않음」 오류(BackHandler — R-12)도 콘솔로만 온다.
    // 브라우저가 스스로 찍는 자원 받기 실패(「Failed to load resource」 — 상태 화면 시험이 일부러 내는 401 · 끊긴 서버)만 뺀다: 앱이 부른 console.error가 아니다
    p.on("console", (m) => {
      if (m.type() !== "error" || /^Failed to load resource/.test(m.text()))
        return
      const text = m.text().slice(0, 200)
      errors.push(
        /Content Security Policy/.test(text)
          ? `CSP 위반 — ${text}`
          : `콘솔 오류 — ${text}`
      )
    })
    p.on("request", (r) => {
      if (r.method() === "POST") posts.push(new URL(r.url()).pathname)
    })
    return { p, context, errors, posts, close: () => context.close() }
  }
  try {
    // ── 서버 없음(게이트의 dist-web) ──
    const plain = await startStatic(join(MOBILE, "dist-web"), () => DEPLOYED)
    opened.push(plain)
    {
      const { p, errors, close } = await page()
      await p.goto(plain.url, { waitUntil: "domcontentloaded" })
      await p.getByTestId("no-server").waitFor({ timeout: STEP_MS })
      await p.getByTestId("demo-notice").waitFor({ timeout: STEP_MS })
      await measure(p, AxeBuilder, "M-0 서버 없음", failures)
      if (errors.length > 0)
        failures.push(`M-0 서버 없음: 페이지 오류 ${errors[0]}`)
      await close()
    }

    // ── 서버 있음 ──
    let siteConfig = DEPLOYED
    const site = await startStatic(
      join(MOBILE, "dist-web-check"),
      () => siteConfig
    )
    opened.push(site)
    const sim = await startSimulator(0, { ALLOWED_ORIGINS: site.url })
    opened.push(sim)
    siteConfig = await withServer("mobile", DEPLOYED, sim.url)
    const started = Date.now()
    await exportWeb("dist-web-check", sim.url)
    log("export", { ms: Date.now() - started })

    // M-0 오류 · 빈 — 데모 계정 목록 응답을 바꿈(MB-19)
    for (const [where, testId, reply] of [
      ["M-0 오류", "accounts-error", { status: 500, json: {} }],
      ["M-0 빈", "accounts-empty", { status: 200, json: { accounts: [] } }],
    ]) {
      const c = await page()
      await c.p.route("**/api/demo-accounts", (r) => r.fulfill(reply))
      await c.p.goto(site.url, { waitUntil: "domcontentloaded" })
      await c.p.getByTestId(testId).waitFor({ timeout: STEP_MS })
      await measure(c.p, AxeBuilder, where, failures)
      if (c.errors.length > 0)
        failures.push(`${where}: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }

    // M-0 서버가 깨어나는 동안(D-068) — 첫 요청 둘이 끊기면 웹과 같은 안내 글 + 불러오는 중 → 그 뒤 성공하면 역할 단추
    {
      const c = await page()
      let calls = 0
      await c.p.route("**/api/demo-accounts", (r) =>
        ++calls <= 2 ? r.abort("connectionrefused") : r.continue()
      )
      await c.p.goto(site.url, { waitUntil: "domcontentloaded" })
      await c.p
        .getByTestId("accounts-waking")
        .getByText("무료 서버가 깨어나는 데 1분쯤 걸릴 수 있습니다")
        .waitFor({ timeout: STEP_MS })
      await measure(c.p, AxeBuilder, "M-0 깨어나는 중", failures)
      // 다시 묻는 사이(10초씩) 끝에 성공 — 둘째 다시 묻기까지 약 20초
      await c.p.getByTestId("login-user").waitFor({ timeout: 45_000 })
      if (calls !== 3)
        failures.push(`M-0 깨어나는 중: 데모 계정 요청 ${calls}번(3이어야 함)`)
      if (c.errors.length > 0)
        failures.push(`M-0 깨어나는 중: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }

    // M-0 로그아웃을 되풀이해도 역할 단추(D-068 — 로그아웃 뒤 캐시 비움이 막 시작한 데모 계정 질의를 지워 Skeleton에서 멈추던 결함)
    {
      const c = await page()
      await c.p.goto(site.url, { waitUntil: "domcontentloaded" })
      for (let round = 1; round <= 3; round++) {
        await c.p.getByTestId("login-admin").click({ timeout: STEP_MS })
        await shown(c.p, "connection-server").waitFor({ timeout: STEP_MS })
        await c.p.getByTestId("sign-out").click()
        for (const role of ["admin", "operator", "user"])
          await c.p
            .getByTestId(`login-${role}`)
            .waitFor({ timeout: STEP_MS })
            .catch(async () => {
              const box = await c.p
                .locator('[role="main"]')
                .innerText()
                .catch(() => "")
              throw new Error(
                `M-0 로그아웃 ${round}번째 뒤 「${role}」 단추 없음(D-068) — 화면 「${box.replace(/\s+/g, " ").slice(0, 200)}」`
              )
            })
      }
      // 마지막에 실제로 눌러 들어가진다
      await c.p.getByTestId("login-user").click()
      await shown(c.p, "connection-server").waitFor({ timeout: STEP_MS })
      if (c.errors.length > 0)
        failures.push(`M-0 로그아웃 세 번: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }

    // M-0 주소 역할(허브 역할 단추 — 업계 대조 H2 · 화면 정리 H-1 「바뀌는 다른 화면」) — `?demo=operator`면 단추를 누른 것과 같은 길로 바로 들어가고
    // 주소에서 지움 · 로그아웃 뒤 M-0을 다시 그려도 다시 들어가지 않음(다음 요청이 사람이 누른 단추 것) · 받지 않는 값은 평소 M-0(첫 요청이 누른 단추 것)
    for (const [query, want] of [
      ["?demo=operator", ["demo-operator", "demo-user"]],
      ["?demo=kiosk", ["demo-user"]],
    ]) {
      const where = `M-0 주소 역할 ${query}`
      const c = await page()
      const logins = []
      c.p.on("request", (r) => {
        if (r.method() === "POST" && new URL(r.url()).pathname === "/api/login")
          logins.push(r.postDataJSON()?.userId)
      })
      await c.p.goto(`${site.url}/${query}`, { waitUntil: "domcontentloaded" })
      if (query === "?demo=operator") {
        await c.p
          .getByText("운영자로 들어와 있습니다")
          .filter({ visible: true })
          .waitFor({ timeout: STEP_MS })
          .catch(() => {
            throw new Error(
              `${where}: 운영자로 바로 들어가지 않음 — 주소 ${c.p.url()} · 로그인 요청 ${logins.join(" · ") || "없음"}`
            )
          })
        await shown(c.p, "connection-server").waitFor({ timeout: STEP_MS })
        await c.p.getByTestId("sign-out").click()
      }
      await c.p
        .getByTestId("login-user")
        .click({ timeout: STEP_MS })
        .catch(() => {
          throw new Error(
            `${where}: M-0 「일반 사용자」 단추를 누르지 못함 — 주소 ${c.p.url()} · 로그인 요청 ${logins.join(" · ") || "없음"}`
          )
        })
      await shown(c.p, "connection-server").waitFor({ timeout: STEP_MS })
      if (new URL(c.p.url()).search !== "")
        failures.push(`${where}: 주소에 demo가 남음 — ${c.p.url()}`)
      if (logins.join(" ") !== want.join(" "))
        failures.push(
          `${where}: 로그인 요청 ${logins.join(" · ") || "없음"}(기대 ${want.join(" · ")})`
        )
      if (c.errors.length > 0)
        failures.push(`${where}: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }

    const { p, errors, posts, close } = await page()
    await p.goto(site.url, { waitUntil: "domcontentloaded" })
    await p.getByTestId("login-user").waitFor({ timeout: STEP_MS })
    await measure(p, AxeBuilder, "M-0 로그인", failures)

    await p.getByTestId("login-user").click()
    await p.getByTestId("connection-server").waitFor({ timeout: STEP_MS })
    // 첫 보고가 그려지게
    await p
      .locator('[data-testid^="reported-"]')
      .first()
      .waitFor({ timeout: STEP_MS })
    await measure(p, AxeBuilder, "M-1 기기", failures)
    await tabSelected(p, "control", "M-1 기기", failures)

    // 전원 Switch(D-068) — 읽는 이름은 기기 이름 · 상태는 Switch가 켜짐/꺼짐으로(웹 role="switch" · checked)
    const first = p.locator('[data-testid^="power-"]').first()
    const id = (await first.getAttribute("data-testid")).slice("power-".length)
    const sw = await first.evaluate((el) => {
      const input = el.querySelector('input[role="switch"]')
      return {
        name: input?.getAttribute("aria-label") ?? null,
        checked: input?.checked ?? null,
      }
    })
    const tileName = (await p.getByTestId(`open-${id}`).innerText()).split(
      "\n"
    )[0]
    if (sw.name !== tileName.trim() || sw.checked !== false)
      failures.push(
        `M-1 전원 Switch: 이름 「${sw.name}」(기기 이름 「${tileName.trim()}」이어야 함) · 켜짐 ${sw.checked}(보고 꺼짐이면 false)`
      )
    // 진행 글 자리 — 글이 생겨도 타일 높이 그대로(사용자 「스위치 누를때마다 레이아웃이 움직여서」 · 자리를 비워 두고 글만 나타남)
    const tileHeight = () =>
      p
        .getByTestId(`tile-${id}`)
        .evaluate((el) => Math.round(el.getBoundingClientRect().height))
    const before = await tileHeight()
    const sameHeight = async (when) => {
      const now = await tileHeight()
      if (now !== before)
        failures.push(
          `M-1 진행 글 자리: ${when} 타일 높이가 바뀜 — ${before}px → ${now}px`
        )
    }
    // 일반 사용자 — 예약 없는 방의 기기는 서버가 거절(MB-26 · 로컬로 넘어가지 않음) · 까닭이 타일에 보임
    await first.click()
    await p
      .getByTestId(`tile-${id}`)
      .filter({ hasText: "이 기기를 제어할 권한이 없습니다" })
      .waitFor({ timeout: STEP_MS })
    await sameHeight("거절 까닭이 생긴 뒤")

    // 거절 뒤 Switch는 보고한 꺼짐 그대로(명령 결과로 덮지 않음 — MB-23)
    if (
      await p
        .getByTestId(`power-${id}`)
        .locator("input")
        .evaluate((i) => i.checked)
    )
      failures.push("M-1 전원 Switch: 거절된 명령 뒤 켜짐으로 바뀜(MB-23)")
    // 관리자로 바꿔 전원 Switch → 진행 줄이 반영 확인까지 · 보고 상태 「켜짐」(보고 상태와 다른 자리 — MB-23)
    await p.getByTestId("sign-out").click()
    await p.getByTestId("login-admin").click()
    await p.getByTestId("connection-server").waitFor({ timeout: STEP_MS })
    await p.getByTestId(`power-${id}`).click()
    await p
      .getByTestId(`progress-${id}`)
      .filter({ hasText: "반영 확인" })
      .waitFor({ timeout: STEP_MS })
      .catch(async (e) => {
        const tile = await p.getByTestId(`tile-${id}`).innerText()
        throw new Error(
          `M-1 전원 Switch 반영 확인 없음 — 타일 「${tile.replace(/\s+/g, " ")}」 · ${e.message.split("\n")[0]}`
        )
      })
    await p
      .getByTestId(`reported-${id}`)
      .filter({ hasText: "켜짐" })
      .waitFor({ timeout: STEP_MS })
    await p
      .getByTestId(`power-${id}`)
      .locator("input:checked")
      .waitFor({ timeout: STEP_MS })
      .catch(() =>
        failures.push("M-1 전원 Switch: 보고 켜짐 뒤에도 꺼짐으로 보임(D-068)")
      )
    await sameHeight("반영 확인 뒤")

    await p.getByTestId(`open-${id}`).click()
    await p
      .getByRole("button", { name: "닫기" })
      .first()
      .waitFor({ timeout: STEP_MS })
    await dialogOpen(p)
    await measure(p, AxeBuilder, "M-1 기기 시트", failures)
    await closeSheet(p)
    // 시트 안 전원 Switch — 명령이 없던 기기(「보낸 명령이 없습니다」 한 줄)에 얼럿이 생겨도 Switch 자리 그대로
    // (시트는 아래에 붙어 내용만큼 자람 · 가장 큰 얼럿 자리를 비워 둠). 이미 얼럿이 있는 기기는 크기가 같아 움직임을 못 가린다
    const other = p
      .locator('[data-testid^="power-"]')
      .filter({ has: p.locator("input:not([disabled])") })
      .nth(1)
    const id2 = (await other.getAttribute("data-testid")).slice("power-".length)
    await p.getByTestId(`open-${id2}`).click()
    await dialogOpen(p)
    const sheetSwitch = p.getByTestId("sheet").getByTestId(`power-${id2}`)
    const switchTop = () =>
      sheetSwitch.evaluate((el) => Math.round(el.getBoundingClientRect().top))
    const topBefore = await switchTop()
    await sheetSwitch.click()
    await p
      .getByTestId("detail-progress")
      .filter({ hasText: "반영 확인" })
      .waitFor({ timeout: STEP_MS })
      .catch(() =>
        failures.push("M-1 기기 시트: 전원 명령이 반영 확인까지 가지 않음")
      )
    const topAfter = await switchTop()
    if (topAfter !== topBefore)
      failures.push(
        `M-1 기기 시트: 진행 얼럿이 생긴 뒤 전원 Switch가 움직임 — ${topBefore}px → ${topAfter}px`
      )
    await closeSheet(p)

    await p.getByTestId("tab-alerts").click()
    await p.getByTestId("filter-all").waitFor({ timeout: STEP_MS })
    await tabSelected(p, "alerts", "M-2 알림", failures)
    await p
      .getByTestId("alerts-background")
      .waitFor({ timeout: STEP_MS })
      .catch(() =>
        failures.push("M-2 알림: 「뒤에 있는 동안」 한 줄이 없음(MB-35)")
      )
    // M-4 — 웹 내보내기는 알림을 내지 않고 그 사실을 M-2 위에(판정 표 20 NT-17) · 「알림 켜기」는 없음
    await p
      .getByTestId("notify-web")
      .getByText("웹에서는 알림을 보내지 않습니다")
      .waitFor({ timeout: STEP_MS })
      .catch(() =>
        failures.push(
          "M-2 알림: 웹 안내 「웹에서는 알림을 보내지 않습니다」가 없음(NT-17)"
        )
      )
    if ((await p.getByTestId("notify-enable").count()) !== 0)
      failures.push("M-2 알림: 웹에 「알림 켜기」가 보임(NT-17)")
    await measure(p, AxeBuilder, "M-2 알림 · 빈", failures)
    // 시험 약속으로 방 C 온도 · 미세먼지를 기준(core 28 · 50) 밖으로 → 앱이 받은 값으로 알림을 만듦(D-029 · MB-30) · 카드형 목록 · 배지
    await simApi(sim.url).setValues("room-c-env", {
      temperature: 29.4,
      pm25: 80,
    })
    await p
      .locator('[data-testid^="alert-"]')
      .first()
      .waitFor({ timeout: STEP_MS })
    await p
      .locator('[data-testid^="note-"]')
      .first()
      .waitFor({ timeout: STEP_MS })
      .catch(() =>
        failures.push("M-2 알림: 미세먼지 알림에 기준 도움말이 없음(MB-34)")
      )
    await measure(p, AxeBuilder, "M-2 알림 · 목록", failures)
    // 거르기 — 고른 종류가 0건(연결 끊김)
    await p.getByTestId("filter-stale").click()
    await p.getByTestId("alerts-filtered-empty").waitFor({ timeout: STEP_MS })
    await measure(p, AxeBuilder, "M-2 알림 · 거르기 빈", failures)
    await p.getByTestId("filter-all").click()
    // 알림을 누르면(MB-32) — 센서 알림은 그 방의 M-1(센서는 M-1 타일이 없음) · 제어 기기 알림은 그 기기 시트
    await p.getByTestId("filter-temperature").click()
    await p.locator('[data-testid^="alert-"]').first().click()
    await tabSelected(p, "control", "M-2 센서 알림 → M-1", failures)
    await p
      .locator('[data-testid="room-room-c"][aria-checked="true"]')
      .waitFor({ timeout: STEP_MS })
      .catch(() =>
        failures.push("M-2 센서 알림 → M-1: 방 C가 골라지지 않음(MB-32)")
      )
    // 시연용 기기(방 A 조명 1 — 장애 주입은 시연용만 · 서버 409 NOT_DEMO)를 10초 끊음 → 5초 넘게 보고가 없어 「연결 끊김」 알림 → 누르면 그 기기 시트
    const admin = await simApi(sim.url).login("demo-admin")
    await simApi(sim.url).fault(
      admin.token,
      "room-a-light-1",
      "drop-and-return"
    )
    await p.getByTestId("tab-alerts").click()
    await p.getByTestId("filter-stale").click()
    const stale = p.locator('[data-testid^="alert-"]').first()
    await stale.waitFor({ timeout: STEP_MS })
    const staleText = await stale.innerText()
    await stale.click()
    await dialogOpen(p)
    await tabSelected(p, "control", "M-2 끊김 알림 → M-1", failures)
    const heading = await p
      .getByTestId("sheet")
      .locator('[role="heading"]')
      .first()
      .innerText()
    if (!staleText.includes(heading.trim()))
      failures.push(
        `M-2 끊김 알림 → M-1: 시트 제목 「${heading}」이 누른 알림 「${staleText.replace(/\s+/g, " ")}」의 기기가 아님(MB-32)`
      )
    await closeSheet(p)
    await p.getByTestId("tab-alerts").click()
    await p.getByTestId("filter-all").click()

    await p.getByTestId("tab-rooms").click()
    await p.getByTestId("book-open").waitFor({ timeout: STEP_MS })
    await measure(p, AxeBuilder, "M-3 예약", failures)
    await p.getByTestId("book-open").click()
    await p.getByTestId("book-confirm").waitFor({ timeout: STEP_MS })
    await dialogOpen(p)
    await measure(p, AxeBuilder, "M-3 예약 시트", failures)
    // 시드 예약(방 C는 뜬 뒤 120-180분)과 겹치지 않게 오늘 가장 이른 칸 · 방 C
    await p.getByTestId("book-room-room-c").click()
    const today = (await p.getByTestId("book-start").innerText()).startsWith(
      "오늘"
    )
    // 빨리 두 번 눌러도 예약 하나(MB-44 — 요청 수로 셈)
    const postsBefore = posts.length
    await p.getByTestId("book-confirm").dblclick()
    await p
      .getByTestId("room-result")
      .or(p.getByTestId("book-error"))
      .waitFor({ timeout: STEP_MS })
      .catch(async (e) => {
        const sheet = await p
          .locator('[role="dialog"]')
          .innerText()
          .catch(() => "")
        throw new Error(
          `M-3 예약 결과 없음 — 시트 「${sheet.replace(/\s+/g, " ").slice(0, 300)}」 · ${e.message.split("\n")[0]}`
        )
      })
    if (await p.getByTestId("book-error").isVisible())
      throw new Error(
        `M-3 예약 거절 — ${await p.getByTestId("book-error").innerText()}`
      )
    const creates = posts
      .slice(postsBefore)
      .filter((u) => u === "/api/reservations").length
    if (creates !== 1)
      failures.push(
        `M-3 예약 두 번 누름: 예약 요청 ${creates}번(MB-44 — 1이어야 함)`
      )
    const result = await p.getByTestId("room-result").innerText()
    if (!result.includes("예약했습니다"))
      failures.push(`M-3 예약: 결과 「${result}」`)
    else {
      await p
        .locator('[data-testid^="mine-"]')
        .first()
        .waitFor({ timeout: STEP_MS })
      // 가장 이른 칸이 자정을 넘으면(23:45 뒤) 예약은 내일 — 「오늘」 카드가 없는 것이 맞다(내 예약 줄만 봄)
      if (today) {
        await p.getByTestId("ticket-qr").waitFor({ timeout: STEP_MS })
        await measure(p, AxeBuilder, "M-3 입장권", failures)
      } else log("skip", { where: "M-3 입장권", why: "가장 이른 칸이 내일" })
      // 연장 두 번 눌러도 요청 하나(MB-44)
      const extendBefore = posts.length
      await p.locator('[data-testid^="extend-"]').first().dblclick()
      await p
        .getByTestId("room-result")
        .filter({ hasNotText: "예약했습니다" })
        .waitFor({ timeout: STEP_MS })
        .catch(() => undefined)
      const extends_ = posts
        .slice(extendBefore)
        .filter((u) => u.endsWith("/extend")).length
      if (extends_ !== 1)
        failures.push(
          `M-3 연장 두 번 누름: 연장 요청 ${extends_}번(MB-44 — 1이어야 함)`
        )
      // 같은 칸을 다시 — 서버가 겹침으로 거절(MB-42) · 시트 안 거절 글
      await p.getByTestId("book-open").click()
      await dialogOpen(p)
      await p.getByTestId("book-room-room-c").click()
      await p.getByTestId("book-confirm").click()
      await p.getByTestId("book-error").waitFor({ timeout: STEP_MS })
      await measure(p, AxeBuilder, "M-3 예약 거절", failures)
      await closeSheet(p)
    }

    // 서버가 처음 상태로(세대 바뀜) — 토큰이 무효라 로그인 화면으로 · 까닭 한 줄(MB-21 · MB-51 · 로컬로 넘어가지 않음)
    await simApi(sim.url).reset()
    await p
      .getByTestId("signed-out-restarted")
      .or(p.getByTestId("signed-out-expired"))
      .waitFor({ timeout: STEP_MS })
    await measure(p, AxeBuilder, "M-0 처음 상태로 뒤", failures)
    // 다시 들어오면 로그인 응답의 세대가 앞서 본 세대와 달라 「서버가 재시작되어 데모가 초기화되었습니다」(MB-51 — 토큰 거절 때는 새 세대를 볼 수 없음 · 검증기록 15 §7 P-8)
    await p.getByTestId("login-admin").click()
    await p.getByTestId("signed-in-restarted").waitFor({ timeout: STEP_MS })
    await measure(p, AxeBuilder, "M-1 다시 들어옴 — 재시작됨", failures)
    if (errors.length > 0) failures.push(`서버 있음: 페이지 오류 ${errors[0]}`)
    await close()

    const signIn = async (c, role = "admin") => {
      await c.p.goto(site.url, { waitUntil: "domcontentloaded" })
      await c.p.getByTestId(`login-${role}`).click()
    }

    // ── M-3 체크인 · 자동 해제 · 풀리기 전 알림 · 지금 끝내기(MB-73 - MB-78) ──
    // 시험 시계를 옮긴다 — 로그인 토큰도 서버 시계로 끝나므로(TOKEN_TTL) 묶음마다 새로 들어가 토큰 수명 안에서 본다.
    // 회의실 C 인원 0(재실 「있음」 보고가 자동 체크인하지 않게 — 웹 W3-74 꼴) · 시드 C(뜬 때 +120분)와 겹치지 않는 가장 이른 15분 칸
    const rsvApi = simApi(sim.url)
    await rsvApi.reset()
    await rsvApi.setPeople("room-c", 0)
    // 일반 사용자의 시드 예약(회의실 A — 뜬 때 +20분)을 취소한다 — 「오늘」 카드 · 풀리기 전 알림이 이 묶음의 예약 하나만 가리키게
    {
      const { token } = await rsvApi.login("demo-user")
      for (const x of (await rsvApi.reservations(token)).reservations)
        if (x.createdBy?.id === "demo-user" && !x.cancelled)
          await rsvApi.cancel(token, x.id)
    }
    const MIN = 60_000
    const serverNow = async () => Date.parse((await rsvApi.clock()).now)
    const nextSlot = (ms) => Math.ceil(ms / (15 * MIN)) * (15 * MIN)
    const shiftTo = async (ms) => rsvApi.shift(ms - (await serverNow()))
    const reserveC = async (start) =>
      (
        await rsvApi.reserve((await rsvApi.login("demo-user")).token, {
          roomId: "room-c",
          title: "모바일 체크인",
          startAt: toSeoulIso(start),
          endAt: toSeoulIso(start + 30 * MIN),
        })
      ).reservation
    const signInUser = async (c) => {
      await c.p.goto(site.url, { waitUntil: "domcontentloaded" })
      await c.p.getByTestId("login-user").click()
      await shown(c.p, "connection-server").waitFor({ timeout: STEP_MS })
      await c.p.getByTestId("tab-rooms").click()
    }
    const textOf = (c, id) => shown(c.p, id).innerText()

    // (가) 체크인 전 → 자동 해제(MB-73 · MB-74) — 시작 + 1분에 들어가 「체크인 전 — n분 뒤 자동 해제」 → 시작 + 10분에 서버가 풀면
    //     그 실시간 사건에서 목록을 다시 받아 「자동 해제」(오늘 카드 · 단추 없음 — 주기 요청 없이)
    {
      const S = nextSlot((await serverNow()) + MIN)
      const r = await reserveC(S)
      await shiftTo(S + MIN)
      const c = await page()
      await signInUser(c)
      // 첫 보고(서버 시각)가 오기 전에는 휴대폰 시계라 「예약됨」일 수 있다 — 「체크인 전」이 될 때까지
      await shown(c.p, "today-status")
        .filter({ hasText: "체크인 전" })
        .waitFor({ timeout: STEP_MS })
        .catch(() => undefined)
      const before = await textOf(c, "today-status")
      if (!/^체크인 전 — (8|9)분 뒤 자동 해제$/.test(before))
        failures.push(`M-3 체크인 전: 상태 「${before}」(MB-74 — 8-9분)`)
      if ((await textOf(c, `status-${r.id}`)) !== before)
        failures.push("M-3 체크인 전: 목록 상태가 오늘 카드와 다름(MB-74)")
      for (const id of ["today-checkin", "today-finish", "today-extend"])
        if ((await shown(c.p, id).count()) !== 1)
          failures.push(`M-3 체크인 전: 「${id}」 단추 없음(MB-75 · MB-76)`)
      await measure(c.p, AxeBuilder, "M-3 체크인 전", failures)
      const gets = []
      c.p.on("request", (q) => {
        if (q.method() === "GET" && q.url().endsWith("/api/reservations"))
          gets.push(Date.now())
      })
      await shiftTo(S + 10 * MIN + 2_000)
      await shown(c.p, `status-${r.id}`)
        .filter({ hasText: "자동 해제" })
        .filter({ hasNotText: "체크인 전" })
        .waitFor({ timeout: STEP_MS })
        .catch(async () =>
          failures.push(
            `M-3 자동 해제: 상태 「${await textOf(c, `status-${r.id}`).catch(() => "없음")}」(MB-74 — 실시간 사건으로 다시 받아 「자동 해제」)`
          )
        )
      if (gets.length === 0)
        failures.push("M-3 자동 해제: 목록을 다시 받지 않음(MB-74)")
      if ((await shown(c.p, "today-card").count()) !== 0)
        failures.push("M-3 자동 해제: 「오늘」 카드(입장권)가 남음(MB-74)")
      for (const a of ["checkin", "finish", "extend", "cancel"])
        if ((await shown(c.p, `${a}-${r.id}`).count()) !== 0)
          failures.push(`M-3 자동 해제: 「${a}」 단추가 남음(MB-75)`)
      await measure(c.p, AxeBuilder, "M-3 자동 해제", failures)
      if (c.errors.length > 0)
        failures.push(`M-3 자동 해제: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }

    // (나) 풀리기 전 알림 → 알림에서 체크인 → 지금 끝내기(MB-75 - MB-77)
    {
      const S = nextSlot((await serverNow()) + MIN)
      const r = await reserveC(S)
      await shiftTo(S + 4 * MIN)
      const c = await page()
      await signInUser(c)
      await shown(c.p, "today-status")
        .filter({ hasText: "체크인 전" })
        .waitFor({ timeout: STEP_MS })
      if ((await shown(c.p, "release-soon").count()) !== 0)
        failures.push("M-3 풀리기 전 알림: 5분 전보다 일찍 뜸(MB-77)")
      // 풀릴 시각 5분 전(시작 + 5분)을 지남 → 위 줄 알림 한 번
      await shiftTo(S + 5 * MIN + 5_000)
      await shown(c.p, "release-soon").waitFor({ timeout: STEP_MS })
      const soon = await textOf(c, "release-soon")
      if (!soon.includes("5분 뒤 자동 해제됩니다. 체크인을 눌러 주십시오"))
        failures.push(`M-3 풀리기 전 알림: 글 「${soon}」(MB-77)`)
      await measure(c.p, AxeBuilder, "M-3 풀리기 전 알림", failures)
      // 다른 탭 위 줄에도(웹 W-1 · W-2에서도 뜨는 토스트와 같게)
      await c.p.getByTestId("tab-control").click()
      await shown(c.p, "release-soon")
        .waitFor({ timeout: STEP_MS })
        .catch(() =>
          failures.push("M-3 풀리기 전 알림: M-1 위 줄에 없음(MB-77)")
        )
      // 알림의 「체크인」 — 빨리 두 번 눌러도 요청 하나
      const before = c.posts.length
      await shown(c.p, "release-check-in").dblclick()
      await shown(c.p, "release-result").waitFor({ timeout: STEP_MS })
      const done = await textOf(c, "release-result")
      if (!done.includes("체크인했습니다"))
        failures.push(`M-3 알림 체크인: 결과 「${done}」(MB-77)`)
      const ins = c.posts
        .slice(before)
        .filter((u) => u.endsWith("/check-in")).length
      if (ins !== 1)
        failures.push(`M-3 알림 체크인 두 번 누름: 요청 ${ins}번(1이어야 함)`)
      await c.p.getByTestId("tab-rooms").click()
      await shown(c.p, "today-status")
        .filter({ hasText: "사용 중" })
        .waitFor({ timeout: STEP_MS })
        .catch(async () =>
          failures.push(
            `M-3 체크인 뒤: 상태 「${await textOf(c, "today-status")}」(MB-75 — 사용 중)`
          )
        )
      if ((await shown(c.p, "today-checkin").count()) !== 0)
        failures.push("M-3 체크인 뒤: 「체크인」 단추가 남음(MB-75)")
      await measure(c.p, AxeBuilder, "M-3 체크인 뒤", failures)
      // 지금 끝내기 — 확인 시트 → 빨리 두 번 눌러도 요청 하나 → 끝 = 서버 지금 · 오늘 카드가 사라짐(MB-76)
      await shown(c.p, "today-finish").click()
      await dialogOpen(c.p)
      await measure(c.p, AxeBuilder, "M-3 지금 끝내기 확인", failures)
      const fBefore = c.posts.length
      await c.p.getByTestId("finish-confirm").dblclick()
      await shown(c.p, "room-result")
        .filter({ hasText: "끝냈습니다" })
        .waitFor({ timeout: STEP_MS })
        .catch(async () =>
          failures.push(
            `M-3 지금 끝내기: 결과 「${await textOf(c, "room-result").catch(() => "없음")}」(MB-76)`
          )
        )
      const fins = c.posts
        .slice(fBefore)
        .filter((u) => u.endsWith("/finish")).length
      if (fins !== 1)
        failures.push(`M-3 지금 끝내기 두 번 누름: 요청 ${fins}번(1이어야 함)`)
      const ended = (
        await rsvApi.reservations((await rsvApi.login("demo-user")).token)
      ).reservations.find((x) => x.id === r.id)
      if (ended === undefined || Date.parse(ended.endAt) >= S + 30 * MIN)
        failures.push(
          `M-3 지금 끝내기: 서버 끝 시각 ${ended?.endAt ?? "없음"}(MB-76 — 지금으로 당겨져야 함)`
        )
      await shown(c.p, "today-card")
        .waitFor({ state: "detached", timeout: STEP_MS })
        .catch(() =>
          failures.push("M-3 지금 끝내기: 「오늘」 카드가 남음(MB-76)")
        )
      await measure(c.p, AxeBuilder, "M-3 지금 끝낸 뒤", failures)
      if (c.errors.length > 0)
        failures.push(`M-3 알림 · 지금 끝내기: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }

    // (라) 화면을 연 뒤 생긴 예약(MB-74 · MB-77 · D-091) — 로그인한 다음 다른 기기(API)가 예약을 만든다. 실시간 사건은 공개용 꼴(만든 사람 · 풀릴 시각 없음)이라
    //     목록에 없는 새 예약 사건으로 REST 목록을 다시 받아 「내 예약」에 생기고 → 시작 + 5분 풀리기 전 알림 → 시작 + 10분 「자동 해제」(앞선 판은 알림이 뜨지 않았음 — 아이패드에서 찾음)
    {
      // 토큰 수명(15분 · 서버 시계) 안에서 보려고 칸 30초 앞에서 들어간다 — 들어간 뒤 시작 + 10분까지 약 10분 30초
      const S = nextSlot((await serverNow()) + MIN)
      await shiftTo(S - 30_000)
      const c = await page()
      await signInUser(c)
      await shown(c.p, "today-card")
        .waitFor({ state: "detached", timeout: STEP_MS })
        .catch(() => undefined)
      await c.p.getByTestId("tab-control").click()
      const roomChip = () =>
        c.p.locator('[data-testid="room-room-c"]:visible').count()
      if ((await roomChip()) !== 0)
        failures.push(
          "M-3 연 뒤 만든 예약: 시험 전제 — 예약 전에 회의실 C 칩이 보임"
        )
      const r = await reserveC(S)
      // 보이는 방이 늘어남(D-014 「예약한 방」 — 연결할 때 받은 기기만 알던 결함 · D-091)
      await c.p
        .locator('[data-testid="room-room-c"]:visible')
        .waitFor({ timeout: STEP_MS })
        .catch(() =>
          failures.push(
            "M-3 연 뒤 만든 예약: 기기 탭에 회의실 C가 생기지 않음(D-014 — 예약한 방의 기기)"
          )
        )
      await c.p.getByTestId("tab-rooms").click()
      await shown(c.p, `status-${r.id}`)
        .waitFor({ timeout: STEP_MS })
        .catch(() =>
          failures.push("M-3 연 뒤 만든 예약: 「내 예약」에 생기지 않음(MB-74)")
        )
      await shiftTo(S + 5 * MIN + 5_000)
      await shown(c.p, "release-soon")
        .waitFor({ timeout: STEP_MS })
        .catch(() =>
          failures.push(
            "M-3 연 뒤 만든 예약: 풀리기 전 알림이 뜨지 않음(MB-77 — 후보는 REST 목록에서)"
          )
        )
      await shiftTo(S + 10 * MIN + 2_000)
      await shown(c.p, `status-${r.id}`)
        .filter({ hasText: "자동 해제" })
        .filter({ hasNotText: "체크인 전" })
        .waitFor({ timeout: STEP_MS })
        .catch(async () =>
          failures.push(
            `M-3 연 뒤 만든 예약: 상태 「${await textOf(c, `status-${r.id}`).catch(() => "없음")}」(MB-74 — 자동 해제 사건에서 다시 받아야 함) · 화면 「${(await c.p.locator("body").innerText()).replace(/\s+/g, " ").slice(0, 300)}」`
          )
        )
      if (c.errors.length > 0)
        failures.push(`M-3 연 뒤 만든 예약: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }

    // (다) 재실 체크인(MB-74 · S-53 · D-091) — 「체크인 전」인 동안 방에 사람이 들어오면 서버가 재실 「있음」 보고로 체크인한다(수정 순번 그대로).
    //     앱은 누르지 않아도 그 실시간 사건에서 목록을 다시 받아 「사용 중」 · 「체크인」 단추 없음(체크인된 예약은 풀리기 전 알림 후보가 아님 — 단위 MB-77 · 공개 서버는 밤에도 방에 사람이 있어 이 길이 흔하다 — 아이패드에서 찾음)
    {
      const S = nextSlot((await serverNow()) + MIN)
      const r = await reserveC(S)
      await shiftTo(S + MIN)
      const c = await page()
      await signInUser(c)
      await shown(c.p, "today-status")
        .filter({ hasText: "체크인 전" })
        .waitFor({ timeout: STEP_MS })
      const before = c.posts.length
      await rsvApi.setPeople("room-c", 2)
      await shown(c.p, `status-${r.id}`)
        .filter({ hasText: "사용 중" })
        .waitFor({ timeout: STEP_MS })
        .catch(async () =>
          failures.push(
            `M-3 재실 체크인: 상태 「${await textOf(c, `status-${r.id}`).catch(() => "없음")}」(MB-74 — 서버가 재실로 체크인한 사건에서 다시 받아 「사용 중」)`
          )
        )
      const served = (
        await rsvApi.reservations((await rsvApi.login("demo-user")).token)
      ).reservations.find((x) => x.id === r.id)
      if (served?.checkIn?.by !== "occupancy")
        failures.push(
          `M-3 재실 체크인: 서버 체크인 ${JSON.stringify(served?.checkIn ?? null)}(재실 보고로 체크인되어야 함 — 시험 전제)`
        )
      if (c.posts.slice(before).some((u) => u.endsWith("/check-in")))
        failures.push("M-3 재실 체크인: 앱이 체크인 요청을 보냄(누르지 않았음)")
      if ((await shown(c.p, "today-checkin").count()) !== 0)
        failures.push("M-3 재실 체크인: 「체크인」 단추가 남음(MB-75)")
      await measure(c.p, AxeBuilder, "M-3 재실 체크인", failures)
      if (c.errors.length > 0)
        failures.push(`M-3 재실 체크인: 페이지 오류 ${c.errors[0]}`)
      await c.close()
      await rsvApi.setPeople("room-c", 0)
    }
    await rsvApi.setPeople("room-c", null)

    // ── M-1 방 단위 「모두 끄기」(MB-79 · MB-80 — 웹 W2-54 꼴) ──
    // 방 A의 제어 기기마다 명령 하나(빨리 두 번 눌러도) · /api/state appliedSeq 기기마다 +1 · 다 끝나면 요약 한 줄 · 타일마다 꺼짐
    {
      const admin = await rsvApi.login("demo-admin")
      const c = await page()
      await signIn(c)
      await shown(c.p, "connection-server").waitFor({ timeout: STEP_MS })
      await c.p.getByTestId("room-room-a").click()
      await c.p
        .locator('[data-testid^="reported-"]')
        .first()
        .waitFor({ timeout: STEP_MS })
      const ids = await c.p
        .locator('[data-testid^="tile-"]')
        .filter({ visible: true })
        .evaluateAll((els) =>
          els.map((e) => e.getAttribute("data-testid").slice("tile-".length))
        )
      const seqs = async () => {
        const st = await rsvApi.state(admin.token)
        return ids.map(
          (id) => st.devices.find((d) => d.id === id)?.state?.appliedSeq
        )
      }
      const s0 = await seqs()
      await shown(c.p, "room-off").dblclick()
      await shown(c.p, "room-summary").waitFor({ timeout: STEP_MS })
      const sum = await textOf(c, "room-summary")
      if (sum !== `반영 확인 ${ids.length} · 실패 0 · 시간 초과 0`)
        failures.push(
          `M-1 방 모두 끄기: 요약 「${sum}」(MB-79 — 기기 ${ids.length}대)`
        )
      const s1 = await seqs()
      if (ids.length === 0 || s1.some((v, i) => v !== s0[i] + 1))
        failures.push(
          `M-1 방 모두 끄기: appliedSeq 기기마다 +1이 아님 — ${JSON.stringify(s0)} → ${JSON.stringify(s1)}(MB-79 · MB-80 두 번 누름)`
        )
      for (const id of ids)
        if ((await textOf(c, `reported-${id}`)) !== "꺼짐")
          failures.push(`M-1 방 모두 끄기: ${id} 보고가 꺼짐이 아님(MB-79)`)
      await measure(c.p, AxeBuilder, "M-1 방 모두 끄기", failures)
      if (c.errors.length > 0)
        failures.push(`M-1 방 모두 끄기: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }

    // M-1 빈 — 볼 수 있는 기기가 없음(가짜 서버 응답)
    {
      const c = await page()
      await c.p.route(
        "**/api/state",
        editState((b) => ({ ...b, devices: [] }))
      )
      await signIn(c)
      await c.p.getByTestId("control-empty").waitFor({ timeout: STEP_MS })
      await measure(c.p, AxeBuilder, "M-1 빈", failures)
      if (c.errors.length > 0)
        failures.push(`M-1 빈: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }

    // 끊김 → 로컬 시뮬레이션 — 붙어 맞춘 뒤 MQTT WebSocket을 끊고 다시 붙지 못하게(MB-53 · MB-43 · MB-42 · admin e2e 11 꼴)
    {
      const c = await page()
      let blocked = false
      const sockets = new Set()
      await c.context.routeWebSocket(/\/mqtt$/, (ws) => {
        if (blocked) {
          ws.close()
          return
        }
        sockets.add(ws)
        ws.onClose(() => sockets.delete(ws))
        ws.connectToServer()
      })
      await signIn(c)
      await shown(c.p, "connection-server").waitFor({ timeout: STEP_MS })
      blocked = true
      for (const ws of [...sockets]) await ws.close()
      await shown(c.p, "connection-lost").waitFor({ timeout: STEP_MS })
      await measure(c.p, AxeBuilder, "M-1 끊김", failures)
      // 방 단위 단추도 잠김(MB-80 — 웹 W2-55 다 「연결이 끊겨 제어할 수 없습니다」와 같은 잠금)
      for (const id of ["room-on", "room-off"])
        if ((await shown(c.p, id).getAttribute("aria-disabled")) !== "true")
          failures.push(`M-1 끊김: 「${id}」가 열림(MB-80 — 잠겨야 함)`)
      await c.p.getByTestId("tab-rooms").click()
      await c.p.getByTestId("book-open").waitFor({ timeout: STEP_MS })
      // 끊긴 채 그린 M-3에서 단추 상태를 읽는다(같은 그림의 값 — 로컬로 넘어가기 10초 전)
      await shown(c.p, "connection-lost").waitFor({ timeout: STEP_MS })
      if (
        (await c.p.getByTestId("book-open").getAttribute("aria-disabled")) ===
        "true"
      )
        failures.push("M-3 끊김: 「예약하기」가 잠김(MB-43 — 열려 있어야 함)")
      await shown(c.p, "connection-local").waitFor({ timeout: STEP_MS })
      await c.p.getByTestId("rooms-local").waitFor({ timeout: STEP_MS })
      if (
        (await c.p.getByTestId("book-open").getAttribute("aria-disabled")) !==
        "true"
      )
        failures.push("M-3 로컬: 「예약하기」가 열림(MB-42 — 잠겨야 함)")
      await measure(c.p, AxeBuilder, "M-3 로컬", failures)
      await c.p.getByTestId("tab-control").click()
      await shown(c.p, "connection-local").waitFor({ timeout: STEP_MS })
      await measure(c.p, AxeBuilder, "M-1 로컬", failures)
      if (c.errors.length > 0)
        failures.push(`끊김 · 로컬: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }

    // 긴 방 이름 + 알림 여러 건(MB-37 — 360에서 가로 스크롤 0 · 줄이 끊기지 않음)
    {
      const LONG = "아주 긴 이름을 가진 회의실 — 이름이 한 줄을 넘어갑니다"
      const sensors = [
        ...["a", "b", "c", "d"].map((r) => `room-${r}-env`),
        ...[1, 2, 3, 4].map((i) => `lounge-env-${i}`),
      ]
      for (const id of sensors)
        await simApi(sim.url).setValues(id, { temperature: 29.4, pm25: 80 })
      const c = await page()
      await c.p.route(
        "**/api/state",
        editState((b) => ({
          ...b,
          rooms: b.rooms.map((r) => ({ ...r, name: `${LONG} ${r.id}` })),
        }))
      )
      await signIn(c)
      await shown(c.p, "connection-server").waitFor({ timeout: STEP_MS })
      await measure(c.p, AxeBuilder, "M-1 긴 이름", failures)
      await c.p.getByTestId("tab-alerts").click()
      await c.p
        .locator('[data-testid^="alert-"]')
        .nth(sensors.length - 1)
        .waitFor({ timeout: STEP_MS })
      await measure(c.p, AxeBuilder, "M-2 긴 이름 · 여러 건", failures)
      await c.p.getByTestId("tab-rooms").click()
      await c.p.getByTestId("book-open").click()
      await dialogOpen(c.p)
      await measure(c.p, AxeBuilder, "M-3 예약 시트 긴 이름", failures)
      if (c.errors.length > 0)
        failures.push(`긴 이름: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }

    // 데모 안내 둘러보기(D-081 · 판정 표 15 MB-68 - MB-72) — 첫 안내 · 줄 여덟을 탭을 옮겨 가며 · 고리가 짚을 곳을 감쌈 · 카드는 고리와 겹치지 않고 탭 막대 위 ·
    //   단계마다 제목에 초점 · 막은 바깥 누름을 막고 비운 곳은 누름이 닿음 · 이전 · 마치기 · 나중에 · Esc · 닫으면 초점이 「데모 안내」로
    // 첫 안내는 로그인한 첫 화면에서 저절로 뜬다(D-093) — 미리 적어 둔 「오늘 하루 보지 않기」 없이
    {
      const c = await page({ autoTour: true })
      await signIn(c)
      const auto = await c.p
        .getByTestId("tour-start")
        .waitFor({ timeout: STEP_MS })
        .then(
          () => true,
          () => false
        )
      if (!auto)
        failures.push(
          "둘러보기: 로그인한 첫 화면에서 첫 안내가 저절로 뜨지 않음(D-093)"
        )
      await c.close()
    }
    // 태블릿 폭(iPad 세로 834×1194) — 안내 카드는 최대 400(웹 둘러보기 카드 `--kui-panel-w`) · 아래 시트는 최대 640(`--kui-sheet-wide`) · 둘 다 가운데
    // (D-103 — 사용자 「아이패드에서 모달 너비가 너무 길어.」 · 앞 판은 둘 다 화면 폭을 꽉 채움)
    {
      const tablet = { width: 834, height: 1194 }
      const c = await page({ autoTour: true, viewport: tablet })
      await signIn(c)
      await c.p.getByTestId("tour-start").waitFor({ timeout: STEP_MS })
      const across = (id) =>
        c.p.getByTestId(id).evaluate((el) => {
          const r = el.getBoundingClientRect()
          return { left: r.left, right: r.right, width: r.width }
        })
      const centred = (r) => Math.abs(r.left - (tablet.width - r.right)) <= 1
      const card = await until(
        () => across("tour-card"),
        (r) => r.width > 0
      )
      if (card.width > 400 + 0.5 || !centred(card))
        failures.push(
          `태블릿 834: 안내 카드 폭 ${Math.round(card.width)}(400 이하 · 가운데여야 함 — 왼쪽 ${Math.round(card.left)} · 오른쪽 ${Math.round(tablet.width - card.right)} · D-103)`
        )
      await c.p.getByTestId("tour-later").click()
      const ok = c.p.getByTestId("tour-pointer-ok")
      await ok
        .waitFor({ timeout: STEP_MS })
        .then(() => ok.click())
        .catch(() => {})
      await c.p.getByTestId("tab-rooms").click()
      await c.p.getByTestId("book-open").click()
      await dialogOpen(c.p)
      const sheet = await across("sheet")
      if (sheet.width > 640 + 0.5 || !centred(sheet))
        failures.push(
          `태블릿 834: 아래 시트 폭 ${Math.round(sheet.width)}(640 이하 · 가운데여야 함 — 왼쪽 ${Math.round(sheet.left)} · D-103)`
        )
      await measure(c.p, AxeBuilder, "태블릿 834 M-3 예약 시트", failures)
      if (c.errors.length > 0)
        failures.push(`태블릿 834: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }
    // 관리자 내 예약을 화면보다 길게(시드 예약을 취소하고 내일 여섯 건 — 오늘 입장권 없음) — 「내 예약과 입장권」 칸이 내용 영역보다 커서
    // 탭 막대 위로 자르고 카드와 겹친 몫을 잘라 내는지 본다(D-099 — 휴대폰에서 칸이 탭 막대 · 카드까지 덮던 결함)
    {
      const { token } = await rsvApi.login("demo-admin")
      for (const x of (await rsvApi.reservations(token)).reservations)
        if (x.createdBy?.id === "demo-admin" && !x.cancelled)
          await rsvApi.cancel(token, x.id)
      const from = nextSlot((await serverNow()) + 24 * 60 * MIN)
      for (let k = 0; k < 6; k++)
        await rsvApi.reserve(token, {
          roomId: "room-b",
          title: `긴 목록 ${k + 1}`,
          startAt: toSeoulIso(from + k * 30 * MIN),
          endAt: toSeoulIso(from + k * 30 * MIN + 15 * MIN),
        })
    }
    {
      const c = await page()
      await signIn(c)
      await shown(c.p, "connection-server").waitFor({ timeout: STEP_MS })
      const gone = () =>
        c.p
          .getByTestId("tour")
          .waitFor({ state: "detached", timeout: STEP_MS })
          .then(
            () => true,
            () => false
          )
      const cardShown = () =>
        until(
          () => tourRects(c.p, "connection"),
          (r) => r.shown
        ).then((r) => r.shown)
      // 첫 안내 → 나중에
      await c.p.getByTestId("tour-open").click()
      await c.p.getByTestId("tour-start").waitFor({ timeout: STEP_MS })
      if (!(await cardShown()))
        failures.push("둘러보기 첫 안내: 카드가 보이지 않음(MB-68)")
      const intro = await tourRects(c.p, "connection")
      if (!(intro.shadeAlpha > 0))
        failures.push(
          `둘러보기 첫 안내: 막이 보이지 않음(MB-69) — 막 색 투명도 ${intro.shadeAlpha}`
        )
      await measure(c.p, AxeBuilder, "둘러보기 첫 안내", failures)
      await c.p.getByTestId("tour-later").click()
      // 처음 닫으면 「데모 안내」 단추 자리를 짚는 한 장(D-094) → 확인
      const pointed = await c.p
        .getByTestId("tour-pointer-ok")
        .waitFor({ timeout: STEP_MS })
        .then(
          () => true,
          () => false
        )
      if (!pointed)
        failures.push(
          "둘러보기 첫 안내: 처음 닫은 뒤 「데모 안내」 단추 짚기가 뜨지 않음(D-094)"
        )
      else await c.p.getByTestId("tour-pointer-ok").click()
      if (!(await gone()))
        failures.push("둘러보기 첫 안내: 「나중에」로 닫히지 않음(MB-71)")
      if (!(await focusIn(c.p, "tour-open")))
        failures.push(
          "둘러보기 나중에: 초점이 「데모 안내」 단추로 돌아오지 않음(MB-71)"
        )
      // 시작 → 줄 여덟
      await c.p.getByTestId("tour-open").click()
      await c.p.getByTestId("tour-start").click()
      for (const [i, [tab, id, title]] of TOUR.entries()) {
        const where = `둘러보기 ${i + 1} ${title}`
        await tabSelected(c.p, tab, where, failures)
        const r = await until(
          () => tourRects(c.p, id),
          (r) => tourPlaced(id, title, r)
        )
        const pass = tourPlaced(id, title, r)
        if (!pass) {
          failures.push(
            `${where}: 고리 · 카드가 자리를 잡지 못함(MB-69 · D-099 — 탭 막대 위 · 카드와 겹치지 않음 · 이상 알림은 칩 + 첫 줄) — ${JSON.stringify(r)}`
          )
          break
        }
        if (!(r.shadeAlpha > 0))
          failures.push(
            `${where}: 막이 보이지 않음(MB-69) — 막 색 투명도 ${r.shadeAlpha}`
          )
        if (!(await focusIn(c.p, "tour-title")))
          failures.push(`${where}: 제목에 초점이 없음(MB-70)`)
        await measure(c.p, AxeBuilder, where, failures)
        if (id === "room-chips") {
          // 이전 → 1줄 · 다시 다음
          await c.p.getByTestId("tour-prev").click()
          const back = await until(
            () => tourRects(c.p, "connection"),
            (x) => x.shown && x.title === TOUR[0][2]
          )
          if (back.title !== TOUR[0][2])
            failures.push(`${where}: 「이전」이 1줄로 가지 않음(MB-71)`)
          await c.p.getByTestId("tour-next").click()
          await until(
            () => tourRects(c.p, id),
            (x) => x.shown && x.title === title
          )
        }
        if (id === "power") {
          // 막은 바깥 누름을 막음 — 아래 탭 「알림」 자리를 눌러도 기기 탭 그대로
          const other = await shown(c.p, "tab-alerts").boundingBox()
          if (other !== null)
            await c.p.mouse.click(
              other.x + other.width / 2,
              other.y + other.height / 2
            )
          const moved = await c.p
            .locator('[data-testid="tab-alerts"][aria-selected="true"]')
            .waitFor({ timeout: 1_000 })
            .then(
              () => true,
              () => false
            )
          if (moved)
            failures.push(
              `${where}: 막 바깥(아래 탭)을 눌렀더니 탭이 옮겨짐(MB-69)`
            )
          // 비운 곳은 누름이 닿음 — 그 자리를 마우스로 눌러 스위치 → 진행 글
          const sw = await shown(c.p, "tour-target-power")
            .locator('[data-testid^="power-"]')
            .first()
            .boundingBox()
          if (sw === null) failures.push(`${where}: 스위치를 찾지 못함`)
          else {
            await c.p.mouse.click(sw.x + sw.width / 2, sw.y + sw.height / 2)
            const said = await until(
              () =>
                shown(c.p, "tour-target-power")
                  .locator('[data-testid^="progress-slot-"]')
                  .innerText()
                  .catch(() => ""),
              (t) => t.trim() !== ""
            )
            if (said.trim() === "")
              failures.push(
                `${where}: 비운 곳의 스위치를 눌러도 명령이 나가지 않음(MB-69)`
              )
          }
        }
        if (id === "tile-open") {
          // 비운 곳을 눌러 시트 → 닫으면 둘러보기 그대로. 그 자리를 마우스로 누른다
          // (locator.click은 가로챈 칸을 만나면 30초 기다린 뒤 던져 뒤 검사까지 멈춘다)
          const tile = await shown(c.p, "tour-target-tile-open").boundingBox()
          if (tile === null) failures.push(`${where}: 기기 칸을 찾지 못함`)
          else {
            await c.p.mouse.click(
              tile.x + tile.width / 2,
              tile.y + tile.height / 2
            )
            const opened = await dialogOpen(c.p).then(
              () => true,
              () => false
            )
            if (!opened)
              failures.push(
                `${where}: 비운 곳의 기기 칸을 눌러도 시트가 열리지 않음(MB-69)`
              )
            else {
              await closeSheet(c.p)
              const still = await until(
                () => tourRects(c.p, id),
                (x) => x.shown && x.title === title
              )
              if (still.title !== title)
                failures.push(
                  `${where}: 시트를 닫은 뒤 둘러보기가 이어지지 않음(MB-69)`
                )
            }
          }
        }
        const next = c.p.getByTestId("tour-next")
        if (i === TOUR.length - 1) {
          const label = (await next.innerText()).trim()
          if (label !== "마치기")
            failures.push(
              `${where}: 마지막 단추가 「${label}」(「마치기」여야 함)`
            )
        }
        await next.click()
      }
      if (!(await gone()))
        failures.push("둘러보기 마치기: 막이 닫히지 않음(MB-71)")
      else if (!(await focusIn(c.p, "tour-open")))
        failures.push(
          "둘러보기 마치기: 초점이 「데모 안내」 단추로 돌아오지 않음(MB-71)"
        )
      // Esc로 닫음(웹 키보드 — 네이티브는 Android 뒤로)
      await shown(c.p, "tour-open").click()
      await c.p.getByTestId("tour-start").click()
      await until(
        () => tourRects(c.p, "connection"),
        (x) => x.shown && x.title === TOUR[0][2]
      )
      await c.p.keyboard.press("Escape")
      if (!(await gone())) failures.push("둘러보기 Esc: 닫히지 않음(MB-71)")
      if (c.errors.length > 0)
        failures.push(`둘러보기: 페이지 오류 ${c.errors[0]}`)
      await c.close()
    }
  } catch (e) {
    failures.push(e instanceof Error ? e.message.split("\n")[0] : String(e))
  } finally {
    await browser.close()
    for (const s of opened.reverse()) await s.stop()
    log("closed")
  }
  if (CAPTURE_DIR !== undefined)
    writeFileSync(
      join(CAPTURE_DIR, "shots.json"),
      `${JSON.stringify({ width: WIDTH, shots, sizes }, null, 2)}\n`
    )
  if (failures.length > 0) {
    for (const f of failures) console.error(`✗ ${f}`)
    process.exit(1)
  }
  console.log(
    `check:mobile-web: 화면 ${measured} — 가로 스크롤 0 · 누르는 대상 ${MIN_TARGET_PX}px 이상 · 가로 줄 여백 ${GUTTER_PX} · axe 0`
  )
}

if (import.meta.main) await main()
