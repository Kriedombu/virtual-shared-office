// 모바일 간격 대조의 짝 쪽(판정 표 15 MB-16) — kriedombu-ui 짝 부품 쪽(apps/web/src/design/pairs · 개발 전용)을 360 폭 · compact · 라이트로 찍고
// 모바일 웹 내보내기와 같은 값(높이 · 안쪽 여백 · 모서리 · 글자 크기)을 잰다. 모바일 쪽은 `CAPTURE_DIR=<폴더> pnpm check:mobile-web`(shots.json의 sizes)
// 실행: `CAPTURE_DIR=<폴더> pnpm capture:mobile-pairs` → pairs.png · pairs-sheet.png · pairs.json · 그 폴더에 shots.json이 있으면 두 값을 견준 줄도 찍는다
// vite 개발 서버는 이 스크립트 안에서 띄우고 끝에 닫는다(백그라운드 실행 없음)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { WEB, load } from "./lib/flow-env.mjs"
import { partSize, sheetParts } from "./lib/part-size.mjs"

const OUT = process.env.CAPTURE_DIR
if (OUT === undefined) {
  console.error("CAPTURE_DIR=<폴더>가 필요합니다")
  process.exit(2)
}
const WIDTH = 360
const HEIGHT = 780
const STEP_MS = 30_000
const PAGE = "/src/design/pairs/index.html"

/** 짝마다 잴 칸 — 부품 안에서 모양(높이 · 여백 · 모서리)을 가진 요소 */
const TARGETS = {
  Btn: '[data-pair="Btn"] button',
  "Btn outline": '[data-pair="Btn outline"] button',
  Chip: '[data-pair="Chip"] .kui-chip',
  Card: '[data-pair="Card"] > *',
  Notice: '[data-pair="Notice"] > *',
  AlertCard: '[data-pair="AlertCard"] .kui-rows-row',
  Badge: '[data-pair="AlertCard"] .kui-badge',
  Empty: '[data-pair="Empty"] .kui-empty',
  // 아래 탭 ↔ BottomNav 지금 항목 링크(SiteFrame bottomNav 칸 — 짝 칸 밖 · 모바일은 탭 단추 하나 · K-19 · D-072)
  Tab: '.kui-bottom-nav-link[aria-current="page"]',
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  const createServer = await load("vite", "createServer")
  const chromium = await load("playwright", "chromium")
  const server = await createServer({
    root: WEB,
    configFile: join(WEB, "vite.config.ts"),
    server: { port: 0, host: "127.0.0.1", strictPort: false },
    logLevel: "error",
  })
  await server.listen()
  const base = server.resolvedUrls?.local[0]
  if (base === undefined) throw new Error("vite 주소 없음")
  const browser = await chromium.launch()
  const sizes = {}
  try {
    const context = await browser.newContext({
      viewport: { width: WIDTH, height: HEIGHT },
      reducedMotion: "reduce",
    })
    const page = await context.newPage()
    const errors = []
    page.on("pageerror", (e) => errors.push(e.message))
    await page.goto(new URL(PAGE, base).href)
    await page.locator('[data-pair="Notice"]').waitFor({ timeout: STEP_MS })
    await page.evaluate(() => document.fonts.ready)
    for (const [name, sel] of Object.entries(TARGETS))
      sizes[name] = await page
        .locator(sel)
        .first()
        .evaluate(partSize)
        .catch((e) => ({ error: String(e).split("\n")[0] }))
    await page.screenshot({ path: join(OUT, "pairs.png"), caret: "hide" })
    await page.goto(new URL(`${PAGE}?sheet`, base).href)
    const dialog = page.locator('[role="dialog"]').first()
    await dialog.waitFor({ timeout: STEP_MS })
    await page.evaluate(() => document.fonts.ready)
    sizes.Sheet = await page.locator(".kui-sheet").evaluate(sheetParts, {
      handle: ".kui-sheet-handle > div",
      close: ".kui-dialog-x",
      title: ".kui-dialog-title",
    })
    await page.screenshot({
      path: join(OUT, "pairs-sheet.png"),
      caret: "hide",
      animations: "disabled",
    })
    if (errors.length > 0) throw new Error(`페이지 오류: ${errors.join(" | ")}`)
    await context.close()
  } finally {
    await browser.close()
    await server.close()
  }
  writeFileSync(
    join(OUT, "pairs.json"),
    `${JSON.stringify({ width: WIDTH, sizes }, null, 2)}\n`
  )
  console.log(JSON.stringify({ event: "pairs", sizes }))
  const shots = join(OUT, "shots.json")
  if (existsSync(shots)) {
    const mobile = JSON.parse(readFileSync(shots, "utf8")).sizes ?? {}
    for (const [name, m] of Object.entries(mobile))
      console.log(
        JSON.stringify({ event: "compare", name, mobile: m, kui: sizes[name] })
      )
  }
}

await main()
