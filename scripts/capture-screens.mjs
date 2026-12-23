// README 대표 화면 넉 장(판정 표 13 DR-30 · 사람이 정할 것 10번 — D-029 권고대로)
// 관제(web) · 도면 제어(web) · 서버 상태(admin) · 문 앞 현황판(kiosk) — 1280×800 · 라이트 · 시드 상태(방금 띄운 서버) · `docs/screenshots/`
// 공개 배포 꼴(admin `--mode demo` · 데모 모드 서버 · vercel.json 머리글)을 이 기계에서 띄워 찍는다(scripts/lib/local-public.mjs — 끝에 모두 닫음)
// 화면마다 「서버 연결」이 보인 뒤 글꼴이 다 오고 움직임을 멈춘 채 찍는다. 값은 1초마다 바뀌므로 다시 찍으면 숫자가 다를 수 있다(그림 바이트를 견주지 않음)
// 실행: `pnpm capture:screens` · 올리기 전에 사람이 그림 속 글자(주소 · 개인 경로 · 회사 이름)를 본다(DR-30 · DR-53)
import { mkdirSync, statSync } from "node:fs"
import { join } from "node:path"

import { ROOT } from "./deploy/vercel-config.mjs"
import { load } from "./lib/flow-env.mjs"
import { startLocalPublic } from "./lib/local-public.mjs"

const OUT = join(ROOT, "docs/screenshots")
const STEP_MS = 30_000

const enter = (label) => async (page) =>
  page.getByRole("button", { name: label }).click({ timeout: STEP_MS })
const go = (path) => async (page) =>
  page.goto(new URL(path, page.url()).href, { waitUntil: "domcontentloaded" })

/** 찍을 것 — 파일 이름 · 앱 · 거쳐 갈 걸음 */
export const SHOTS = [
  ["web-dashboard.png", "web", [enter("관리자로 들어가기")]],
  ["web-control.png", "web", [enter("관리자로 들어가기"), go("/control")]],
  ["admin-status.png", "admin", [enter("관리자로 들어가기")]],
  ["kiosk-door.png", "kiosk", [enter("문 앞 현황판으로 시작")]],
]

async function main() {
  mkdirSync(OUT, { recursive: true })
  const log = (event, fields = {}) =>
    console.log(JSON.stringify({ event, ...fields }))
  const env = await startLocalPublic({ outDir: "dist-shots", log })
  const chromium = await load("playwright", "chromium")
  const browser = await chromium.launch()
  const failures = []
  try {
    for (const [file, app, steps] of SHOTS) {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 800 },
        colorScheme: "light",
        reducedMotion: "reduce",
      })
      const page = await context.newPage()
      const errors = []
      page.on("pageerror", (e) => errors.push(e.message))
      try {
        await page.goto(env.urls[app], { waitUntil: "domcontentloaded" })
        // 걸음마다 「서버 연결」까지 — 로그인이 끝나기 전에 다른 주소로 가면 세션이 남지 않는다(연기 시험 browse와 같은 꼴)
        for (const step of steps) {
          await step(page)
          await page
            .getByText("서버 연결", { exact: true })
            .first()
            .waitFor({ timeout: STEP_MS })
        }
        // 처음 들어오면 뜨는 「데모 안내」 첫 안내 카드(W1-11 · D-077)는 닫고 찍는다 — 화면 본문이 대표 화면이다
        const guide = page.getByRole("dialog", { name: "데모 안내" })
        if (await guide.isVisible()) {
          await page.keyboard.press("Escape")
          await guide.waitFor({ state: "hidden", timeout: STEP_MS })
          // 안내 카드가 돌려준 초점의 고리(키보드로 닫아 보임)를 그림에 남기지 않음 — 상단 바의 빈 자리를 한 번 눌러
          // 입력 방식을 포인터로 바꾼다(React Aria는 키보드로 옮긴 초점에만 고리를 그림 · blur만으로는 늦게 돌아온 초점에 고리가 남았다)
          await page.waitForTimeout(300)
          await page.mouse.click(760, 30)
        }
        await page.evaluate(() => document.fonts.ready.then(() => undefined))
        // 첫 보고가 그려지게 보고 주기(1초) 두 번
        await page.waitForTimeout(2_000)
        const path = join(OUT, file)
        await page.screenshot({ path, animations: "disabled", caret: "hide" })
        if (errors.length > 0)
          failures.push(`${file}: 페이지 오류 ${errors[0]}`)
        log("shot", { file, bytes: statSync(path).size })
      } catch (e) {
        failures.push(
          `${file}: ${e instanceof Error ? e.message.split("\n")[0] : e}`
        )
      } finally {
        await context.close()
      }
    }
  } finally {
    await browser.close()
    await env.stop()
    log("closed")
  }
  if (failures.length > 0) {
    for (const f of failures) console.error(`✗ ${f}`)
    process.exit(1)
  }
  console.log(`capture-screens: ${SHOTS.length}장 — docs/screenshots/`)
}

if (import.meta.main) await main()
