// packages/ui 부품 쪽 검사(판정 표 06 U-3 · U-12 · U-13 · U-15 · U-16) — 견본 쪽(packages/ui/sample)을 빌드해 vite preview로 띄우고
// Playwright(chromium)로 360 · 768 · 1280 × 라이트 · 다크를 잰 뒤 서버 · 브라우저를 닫는다. 그림 비교는 하지 않는다(5-2 12번)
// 꼴의 출처: scripts/checks/render.mjs(빌드 결과를 띄워 검사 · 끝나면 닫음)
//   - 가로 스크롤 0 · 넘침 0(U-13 · U-16) · axe 위반 0(@axe-core/playwright — U-16) · kriedombu-ui 렌더 검사 0(잘린 글 · 크기 0인 칸 — U-13)
//   - 키보드만으로: Tab으로 모든 조작 대상에 닿고 초점 고리가 보임 · Enter · Space로 기기 표시를 누름 · 초점에 툴팁(이름 · 상태 — U-3 · U-16)
//   - 기기 표시(U-3 바뀐 줄 — D-034 6번): 덧표시 있음 · 없음의 표시 폭이 같음 · 칸 높이 상한 견본은 상한 안 · 칸 안에서 세로 스크롤 · 배율 1 아래로 줄지 않음
//   - 간격 대조(U-15): 직접 만든 부품과 kriedombu-ui 짝의 getComputedStyle 값이 같은가 — --table <파일>이면 표를 쓴다
//   - 번들 한 벌(U-12): 견본 번들의 React · react-dom · kriedombu-ui가 한 벌(check-single.mjs) · ui 소스가 번들에 있음
// 사용: node scripts/checks/check-ui.mjs [--table docs/judgement/06-ui-간격.md]
//   UI_REPEAT=n(같은 검사를 n번 — 부하 시험) · UI_WORKERS=n(동시에 여는 페이지 수 · 기본 3)
import { spawnSync } from "node:child_process"
import { writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"

const ROOT = resolve(import.meta.dirname, "../..")
const UI = join(ROOT, "packages/ui")
const SAMPLE = join(UI, "sample")
const DIST = join(SAMPLE, "dist")
const WIDTHS = [360, 768, 1280]
const THEMES = ["light", "dark"]
const HEIGHT = 900
const WAIT_MS = 15_000
const REPEAT = Number(process.env.UI_REPEAT ?? 1)
const WORKERS = Number(process.env.UI_WORKERS ?? 3)
const tableArg = process.argv.indexOf("--table")
const TABLE = tableArg > 0 ? process.argv[tableArg + 1] : undefined

// 도구는 packages/ui의 것을 쓴다(루트에는 vite · playwright가 없다)
const req = createRequire(join(UI, "package.json"))
const load = async (name) => import(pathToFileURL(req.resolve(name)).href)
/** 이름 하나 꺼내기 — CommonJS 패키지는 동적 import에서 default 아래에 온다 */
const pick = (mod, name) => mod[name] ?? mod.default?.[name] ?? mod.default
const vite = await load("vite")
const build = pick(vite, "build")
const preview = pick(vite, "preview")
const chromium = pick(await load("playwright"), "chromium")
const AxeBuilder = pick(await load("@axe-core/playwright"), "AxeBuilder")
const checkRender = pick(await load("kriedombu-ui/testing"), "checkRender")

const started = Date.now()
const problems = []
const fail = (where, what) => problems.push(`${where}: ${what}`)

// ── 1. 빌드 · 번들 한 벌(U-12) ──────────────────────────────────────
await build({ root: SAMPLE, logLevel: "warn" })
const single = spawnSync(
  process.execPath,
  [join(ROOT, "scripts/checks/check-single.mjs"), DIST],
  { cwd: ROOT, encoding: "utf8" }
)
process.stdout.write(single.stdout)
if (single.status !== 0) fail("번들", "한 벌 검사 실패(check-single)")
const { bundleSources } = await import(
  pathToFileURL(join(ROOT, "scripts/checks/sourcemaps.mjs")).href
)
// 소스 맵의 sources는 맵 파일(Vite 기본 dist/assets) 기준 상대 경로다
if (
  !bundleSources(DIST)?.sources.some((s) =>
    resolve(DIST, "assets", s).startsWith(join(UI, "src"))
  )
)
  fail("번들", "packages/ui 소스가 견본 번들에 없음 — 검사 대상 없음")

// ── 2. 페이지 안에서 재는 함수(브라우저에서 돈다) ───────────────────
/** 가로 스크롤 · 화면 밖으로 넘친 글 */
function measureOverflow() {
  const doc = document.documentElement
  const scroll = doc.scrollWidth - doc.clientWidth
  const clipsX = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX
      if (o !== "visible" && o !== "clip") return true
    }
    return false
  }
  const out = []
  for (const el of document.querySelectorAll("[data-overflow] *")) {
    if (!el.childNodes.length || clipsX(el)) continue
    const r = el.getBoundingClientRect()
    if (r.width && (r.right > innerWidth + 1 || r.left < -1))
      out.push(
        `${el.tagName.toLowerCase()} ${Math.round(r.left)}-${Math.round(r.right)}`
      )
  }
  return { scroll, out }
}

/** 조작 대상(Tab으로 닿아야 할 것) — 보이고 꺼지지 않은 것. 차례를 data-kb로 적는다 */
function markFocusables() {
  const all = document.querySelectorAll(
    'button:not([disabled]), a[href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'
  )
  let n = 0
  for (const el of all) {
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height || getComputedStyle(el).visibility === "hidden")
      continue
    el.setAttribute("data-kb", String(n++))
  }
  return n
}

/** 지금 초점 — data-kb와 초점 고리(outline 2 이상 또는 box-shadow) */
function focusState() {
  const el = document.activeElement
  if (!el || el === document.body) return null
  const s = getComputedStyle(el)
  const ring =
    (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2) ||
    s.boxShadow !== "none"
  return {
    kb: el.getAttribute("data-kb"),
    name: el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "",
    ring,
    ringText: `${s.outlineStyle} ${s.outlineWidth} ${s.outlineOffset}`,
  }
}

/** 간격 대조(U-15) — 짝마다 같은 이름의 값 */
function measurePairs() {
  const style = (el, keys) => {
    const s = getComputedStyle(el)
    const r = el.getBoundingClientRect()
    const o = { 높이: `${Math.round(r.height * 100) / 100}px` }
    for (const k of keys) o[k] = s.getPropertyValue(k)
    return o
  }
  const BUTTON = [
    "min-height",
    "padding-top",
    "padding-bottom",
    "padding-left",
    "padding-right",
    "column-gap",
    "font-size",
    "line-height",
    "font-weight",
    "border-top-width",
    "border-top-left-radius",
    // 모양(variant)도 짝과 같아야 한다 — 테두리 색 · 바탕 · 글 색(테마 역할 값)
    "border-top-color",
    "background-color",
    "color",
  ]
  const TILE = [
    "padding-top",
    "padding-bottom",
    "padding-left",
    "padding-right",
    "row-gap",
    "border-top-left-radius",
  ]
  const TEXT = ["font-size", "line-height", "font-weight"]
  const q = (sel) => document.querySelector(sel)
  const marker = q(
    '[data-pair="tap"] [data-pair-side="ui"] [data-part="device-marker"]'
  )
  const icon = q('[data-pair="tap"] [data-pair-side="kui"] button')
  // 상태 점(U-3 — 표시 안의 글 배지를 점으로 바꿈)의 크기 ↔ StatusBadge 안 상태 그림
  const mDot = q(
    '[data-pair="tap"] [data-pair-side="ui"] [data-part="marker-dot"]'
  )
  const kBadgeIcon = q('[data-pair="tap"] [data-pair-side="badge"] svg')
  const DOT = ["width", "height"]
  const uiTile = q('[data-pair="stat"] [data-pair-side="ui"] li > *')
  const kTile = q('[data-pair="stat"] [data-pair-side="kui"] li > *')
  const part = (tile, i) => tile?.querySelectorAll(":scope > span")[i]
  return {
    "누르는 대상 — DeviceMarker ↔ IconButton": [
      style(marker, BUTTON),
      style(icon, BUTTON),
    ],
    "상태 점 크기 — DeviceMarker 안 점 ↔ StatusBadge 안 그림": [
      style(mDot, DOT),
      style(kBadgeIcon, DOT),
    ],
    "수치 타일 — LiveStatTiles ↔ StatTiles": [
      style(uiTile, TILE),
      style(kTile, TILE),
    ],
    "타일 이름 글": [style(part(uiTile, 0), TEXT), style(part(kTile, 0), TEXT)],
    "타일 값 글": [
      style(uiTile.querySelector("[class*=value]") ?? part(uiTile, 1), TEXT),
      style(kTile.querySelector("[class*=value]") ?? part(kTile, 1), TEXT),
    ],
  }
}

function tooltipStyle() {
  const t = document.querySelector('[role="tooltip"]')
  if (!t) return null
  const s = getComputedStyle(t)
  const o = {}
  for (const k of [
    "padding-top",
    "padding-left",
    "font-size",
    "line-height",
    "border-top-left-radius",
  ])
    o[k] = s.getPropertyValue(k)
  return o
}

// ── 3. 한 조합(폭 × 테마) ───────────────────────────────────────────
async function oneView(browser, base, width, theme, round) {
  const where = `#${round} ${theme} ${width}`
  const context = await browser.newContext({
    viewport: { width, height: HEIGHT },
    reducedMotion: "reduce",
  })
  const page = await context.newPage()
  const errors = []
  page.on("pageerror", (e) => errors.push(String(e)))
  page.on("console", (msg) => msg.type() === "error" && errors.push(msg.text()))
  try {
    await page.goto(`${base}?theme=${theme}`)
    await page.locator("[data-picked]").waitFor({ timeout: WAIT_MS })
    await page.evaluate(() => document.fonts.ready)

    const theme0 = await page.evaluate(
      () => document.documentElement.dataset.theme
    )
    if (theme0 !== theme) fail(where, `테마가 ${theme0}`)

    const { scroll, out } = await page.evaluate(measureOverflow)
    if (scroll > 0) fail(where, `가로 스크롤 ${scroll}px`)
    if (out.length)
      fail(
        where,
        `화면 밖으로 넘침 ${out.length} — ${out.slice(0, 3).join(" · ")}`
      )

    const axe = await new AxeBuilder({ page }).analyze()
    for (const v of axe.violations)
      fail(
        where,
        `axe ${v.id} — ${v.nodes.length}곳 · ${v.nodes[0]?.target.join(" ")}`
      )
    // axe는 대비 1:1(글 색 = 바탕)을 위반이 아니라 「검토 필요」(incomplete)로 둔다 — 숨긴 글일 수 있어서(Deque color-contrast 규칙 문서).
    // 이 견본에 숨긴 글은 없으므로 1:1은 위반으로 센다. 나머지 검토 필요(기호만 든 글 등)는 세어 알리기만 한다
    const equalRatio = axe.incomplete
      .filter((v) => v.id === "color-contrast")
      .flatMap((v) => v.nodes)
      .filter((n) =>
        n.any.some(
          (a) =>
            a.data?.messageKey === "equalRatio" || a.data?.contrastRatio === 1
        )
      )
    for (const n of equalRatio)
      fail(where, `axe color-contrast 1:1 — ${n.target.join(" ")}`)
    const review =
      axe.incomplete.reduce((sum, v) => sum + v.nodes.length, 0) -
      equalRatio.length

    const { violations } = await checkRender(page)
    for (const v of violations) fail(where, `렌더 검사 — ${v}`)

    // 키보드만으로: Tab으로 모든 대상 · 초점 고리
    const total = await page.evaluate(markFocusables)
    const reached = new Set()
    let noRing = 0
    for (let i = 0; i < total + 3; i++) {
      await page.keyboard.press("Tab")
      const f = await page.evaluate(focusState)
      if (f?.kb != null) {
        reached.add(f.kb)
        if (!f.ring) {
          noRing++
          fail(where, `초점 고리 없음 — ${f.name}(${f.ringText})`)
        }
      }
    }
    if (reached.size !== total)
      fail(where, `Tab으로 닿은 대상 ${reached.size}/${total}`)

    // 기기 표시: Tab으로 가서 툴팁 · Enter · Space(U-3)
    const markers = page.locator(
      '[data-part="floor-plan"] [data-part="device-marker"]'
    )
    // 같은 이름의 표시(간격 대조 짝)가 있어 이름이 아니라 요소(data-kb)로 가린다
    const targets = await markers.evaluateAll((els) =>
      els.map((e) => [e.getAttribute("data-kb"), e.getAttribute("aria-label")])
    )
    const names = targets.map(([, n]) => n)
    for (const [i, key] of [
      [0, "Enter"],
      [1, " "],
    ]) {
      let at = null
      for (let t = 0; t < total + 3; t++) {
        await page.keyboard.press("Tab")
        at = await page.evaluate(() =>
          document.activeElement?.getAttribute("data-kb")
        )
        if (at === targets[i][0]) break
      }
      if (at !== targets[i][0]) {
        fail(where, `Tab으로 기기 표시에 닿지 못함 — ${names[i]}`)
        continue
      }
      const tip = page.locator('[role="tooltip"]')
      await tip.waitFor({ timeout: WAIT_MS })
      const tipText = await tip.textContent()
      // 툴팁 글 = 읽는 이름(「이름 보고 상태 [덧표시 글]」) · 이름 칸 · 상태 칸이 따로 있음
      const name0 = await tip
        .locator('[data-part="marker-name"]')
        .textContent()
        .catch(() => "")
      const state0 = await tip
        .locator('[data-part="marker-state-text"]')
        .textContent()
        .catch(() => "")
      if (!name0 || tipText?.replace(/\s+/g, " ").trim() !== names[i])
        fail(where, `초점 툴팁이 읽는 이름과 다름 — ${tipText} ≠ ${names[i]}`)
      if (!state0 || !names[i]?.startsWith(`${name0} ${state0}`))
        fail(where, `초점 툴팁에 이름 · 보고 상태 없음 — ${tipText}`)
      await page.keyboard.press(key)
      const picked = await page.locator("[data-picked]").textContent()
      if (!picked?.includes(name0 ?? ""))
        fail(where, `${key === " " ? "Space" : key}로 누르지 못함 — ${picked}`)
    }

    // 누르는 크기(WCAG 2.5.8 — 24 이상) · 짝 IconButton과 같은 높이(U-3)
    const sizes = await page.evaluate(() => {
      const h = (sel) =>
        document.querySelector(sel)?.getBoundingClientRect().height ?? 0
      const marks = [
        ...document.querySelectorAll('[data-part="device-marker"]'),
      ].map((e) => e.getBoundingClientRect())
      return {
        minMarker: Math.min(...marks.map((r) => Math.min(r.width, r.height))),
        marker: h('[data-pair="tap"] [data-part="device-marker"]'),
        icon: h('[data-pair="tap"] [data-pair-side="kui"] button'),
      }
    })
    if (sizes.minMarker < 24)
      fail(where, `기기 표시 누르는 크기 ${sizes.minMarker}px(24 미만)`)
    if (sizes.marker !== sizes.icon)
      fail(where, `기기 표시 높이 ${sizes.marker} ≠ IconButton ${sizes.icon}`)

    // 덧표시 있음 · 없음의 표시 폭(U-3) · 칸 높이 상한(U-3 · 판정 표 08 「사람이 정할 것」 12번)
    const marks = await page.evaluate(() => {
      const box = (sel) => document.querySelector(sel)?.getBoundingClientRect()
      const plain = box(
        '[data-pair="extra"] [data-pair-side="plain"] [data-part="device-marker"]'
      )
      const extra = box(
        '[data-pair="extra"] [data-pair-side="extra"] [data-part="device-marker"]'
      )
      const hasExtra = !!document.querySelector(
        '[data-pair="extra"] [data-pair-side="extra"] [data-part="device-marker"][data-extra] [data-part="marker-extra"] svg'
      )
      const plan = document.querySelector('[data-cap] [data-part="floor-plan"]')
      const canvas = plan?.querySelector('[data-part="floor-plan-canvas"]')
      const cap = plan ? parseFloat(getComputedStyle(plan).maxHeight) : NaN
      return {
        plain: plain?.width ?? 0,
        extra: extra?.width ?? 0,
        hasExtra,
        cap,
        client: plan?.clientHeight ?? 0,
        scroll: plan?.scrollHeight ?? 0,
        planWidth: plan?.clientWidth ?? 0,
        canvasWidth: canvas?.getBoundingClientRect().width ?? 0,
      }
    })
    if (!marks.hasExtra) fail(where, "덧표시 견본이 없음(아이콘 칸)")
    if (!marks.plain || marks.plain !== marks.extra)
      fail(
        where,
        `덧표시 있음 · 없음의 표시 폭이 다름 — 없음 ${marks.plain}px · 있음 ${marks.extra}px`
      )
    if (!Number.isFinite(marks.cap))
      fail(where, "칸 높이 상한 견본에 상한이 없음")
    else if (marks.client > marks.cap + 0.5)
      fail(where, `도면 칸 높이 ${marks.client}px > 상한 ${marks.cap}px`)
    if (marks.scroll <= marks.client)
      fail(where, "칸 높이 상한 견본이 칸 안에서 세로로 스크롤되지 않음")
    if (marks.canvasWidth < marks.planWidth - 0.5)
      fail(
        where,
        `상한 때문에 배율이 1 아래로 줄었음 — 도면 ${marks.canvasWidth}px < 칸 ${marks.planWidth}px`
      )

    let pairs
    if (width === 1280) {
      pairs = await page.evaluate(measurePairs)
      for (const [name, [a, b]] of Object.entries(pairs))
        for (const k of Object.keys(b))
          if (k !== "높이" || !name.startsWith("수치 타일")) {
            // 수치 타일 높이는 hint 줄 수에 따라 다를 수 있어 값만 견준다 · 누르는 대상의 가로 여백은 글이 있는 버튼(마커)과 그림만 버튼이 다르다
            const skip =
              name.startsWith("누르는 대상") &&
              (k === "padding-left" || k === "padding-right")
            if (!skip && a[k] !== b[k])
              fail(where, `간격 대조 ${name} · ${k}: ${a[k]} ≠ ${b[k]}`)
          }
      // 툴팁 — 기기 표시 ↔ IconButton(초점으로 엶)
      const tips = []
      for (const sel of [
        '[data-pair="tap"] [data-pair-side="ui"] [data-part="device-marker"]',
        '[data-pair="tap"] [data-pair-side="kui"] button',
      ]) {
        await page.locator(sel).evaluate((el) => el.focus())
        await page.keyboard.press("Shift+Tab")
        await page.keyboard.press("Tab")
        await page.locator('[role="tooltip"]').waitFor({ timeout: WAIT_MS })
        tips.push(await page.evaluate(tooltipStyle))
      }
      pairs["툴팁 — DeviceMarker ↔ IconButton"] = tips
      for (const k of Object.keys(tips[1] ?? {}))
        if (tips[0]?.[k] !== tips[1]?.[k])
          fail(
            where,
            `간격 대조 툴팁 · ${k}: ${tips[0]?.[k]} ≠ ${tips[1]?.[k]}`
          )
    }

    for (const e of errors) fail(where, `콘솔 오류 — ${e}`)
    console.log(
      `${where}: 가로 스크롤 ${Math.max(0, scroll)} · 넘침 ${out.length} · axe ${axe.violations.length}(검토 필요 ${review}) · 렌더 ${violations.length} · 키보드 ${reached.size}/${total} 초점 고리 없음 ${noRing} · 기기 표시 ${sizes.marker}px = IconButton ${sizes.icon}px · 덧표시 폭 ${marks.plain}=${marks.extra}px · 칸 높이 ${marks.client}/${marks.cap}px(스크롤 ${marks.scroll})`
    )
    return pairs
  } catch (e) {
    fail(
      where,
      `재지 못함 — ${e instanceof Error ? e.message.split("\n")[0] : e}`
    )
    return undefined
  } finally {
    await context.close()
  }
}

// ── 4. 띄우고 · 돌리고 · 닫기 ────────────────────────────────────────
const server = await preview({
  root: SAMPLE,
  logLevel: "warn",
  preview: { port: 0, host: "127.0.0.1" },
})
let browser
let pairs
try {
  browser = await chromium.launch()
  const base = server.resolvedUrls.local[0]
  const jobs = []
  for (let round = 1; round <= REPEAT; round++)
    for (const theme of THEMES)
      for (const width of WIDTHS) jobs.push([width, theme, round])
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(WORKERS, jobs.length) }, async () => {
      while (next < jobs.length) {
        const [width, theme, round] = jobs[next++]
        const p = await oneView(browser, base, width, theme, round)
        if (p && theme === "light" && !pairs) pairs = p
      }
    })
  )
} finally {
  await browser?.close()
  await server.close()
}

if (TABLE && pairs) {
  const lines = [
    "# 판정 표 06 U-15 — 직접 만든 부품의 간격 대조표",
    "",
    "> 만든 법: `node scripts/checks/check-ui.mjs --table docs/judgement/06-ui-간격.md`(견본 쪽 `packages/ui/sample` · chromium · 1280 · 라이트 · 밀도 compact · radius base · 앱 테마 — 시드 청록 · 옅은 청록 기운 바탕 위 흰 내용 칸(D-040 바꿈 — 앞은 흰 본문 D-038 · 회색 위 흰 카드 D-033 · 그 앞은 radius up · 시드 파랑)).",
    "> 값은 `getComputedStyle`과 `getBoundingClientRect` 높이. 그림 비교가 아니라 잰 값의 표다(5-2 12번). 게이트(`pnpm check:ui`)는 짝의 값이 같은지 본다 — 누르는 대상의 가로 여백만 뺀다(그림 + 상태 점이 든 버튼과 그림만 버튼).",
    "> 기기 표시(U-3 — D-034 6번)는 종류 아이콘 + 상태 점 + 덧표시 칸이고 글은 읽는 이름 · 툴팁에만 있다 — 표시 안 글 배지 짝은 상태 점 크기 ↔ StatusBadge 안 그림 크기로 바뀌었다. 덧표시 있음 · 없음의 폭이 같은지 · 칸 높이 상한은 게이트가 따로 본다(표에는 없음).",
    "",
  ]
  for (const [name, [a, b]] of Object.entries(pairs)) {
    lines.push(
      `## ${name}`,
      "",
      "| 값 | 직접 만든 쪽 | kriedombu-ui 짝 | 같음 |",
      "| --- | --- | --- | --- |"
    )
    for (const k of Object.keys(b ?? {}))
      lines.push(
        `| ${k} | ${a?.[k]} | ${b?.[k]} | ${a?.[k] === b?.[k] ? "같음" : "다름"} |`
      )
    lines.push("")
  }
  // 레포 서식(prettier)으로 맞춰 씀 — 맞추지 않은 표를 쓰면 다시 만들 때마다 format:check가 빨강이었다
  const prettier = await import("prettier")
  const file = resolve(ROOT, TABLE)
  const style = (await prettier.resolveConfig(file)) ?? {}
  writeFileSync(
    file,
    await prettier.format(lines.join("\n"), { ...style, filepath: file })
  )
  console.log(`간격 대조표를 썼습니다 — ${TABLE}`)
}

const secs = ((Date.now() - started) / 1000).toFixed(1)
if (problems.length) {
  console.error(`부품 쪽 검사 실패 ${problems.length}건(${secs}초)`)
  for (const p of problems) console.error(`- ${p}`)
  process.exit(1)
}
console.log(
  `부품 쪽 검사 통과 — ${REPEAT}회 × 폭 셋 × 테마 둘 · 동시 ${WORKERS} · ${secs}초`
)
