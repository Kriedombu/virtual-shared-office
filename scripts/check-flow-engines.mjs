// 화면 흐름 E2E(판정 표 07 「E2E 공통 꼴」) — apps/web/e2e/*.mjs 흐름 모듈을 chromium · firefox · webkit으로 그대로 돌린다
// APP=admin이면 apps/admin/e2e/*.mjs(판정 표 10 — admin 빌드 둘 · 다른 문맥용 web 빌드를 같은 simulator에 붙인 쌍)
// APP=kiosk이면 apps/kiosk/e2e/*.mjs(판정 표 11 — kiosk 빌드 · 단말 내주기 · 다른 화면 확인용 web · admin 빌드를 같은 simulator에 붙인 쌍 ·
//   ctx에 scripts/lib/flow-kiosk.mjs를 더 얹음). 정적 검사는 APP과 관계없이 세 폴더 모두 본다
// 꼴의 출처: B2B web `scripts/check-flow-engines.mjs`(모듈 모양 run(ctx) · 모듈마다 앞에서 시험 약속 리셋 · ENGINES · ONLY · PART · 실패를 모아 끝에 한 번)
// - 실제 simulator(REVIEW_MODE=1 · 빈 포트)와 web 빌드 결과(vite preview — /api · /mqtt 프록시) 한 쌍을 이 스크립트 안에서 띄우고 끝에 닫는다(백그라운드 없음)
// - 엔진과 무관한 서버 판정이 중심인 모듈은 `export const only = "chromium"`(B2B 머리 「크롬만」) — 다른 엔진에서는 건너뛰고 끝 줄에 적는다
// - 시험 기록: 모듈이 ctx.note()로 시드 · 시나리오 · 걸린 조건(늦춤 · 끊은 때 · 잰 값)을 남긴다(플랜 182행 · W1-49) — 끝에 모아 찍는다
// - 실행 설정이 다른 모듈(`export const simEnv = { MOCK_SLOW_MS: "2000" }`)은 그 쌍의 simulator를 같은 포트로 다시 띄운다(판정 표 08)
// - 부하(새 시험 10번): REPEAT=n(모듈마다 n번) · WORKERS=n(한 쌍씩 n개를 함께 — 쌍마다 simulator 포트가 달라 서로 겹치지 않음 · 사람이 정할 것 11번)
// - 데모 모드 모듈(`simEnv`에 `DEMO_MODE: "1"` · `REVIEW_MODE: "0"` — 판정 표 10 AD-34 · AD-48)은 시험 약속이 없으므로 리셋 대신 simulator를 다시 띄워 처음 상태로 시작한다
// 사용: pnpm build 뒤 `node scripts/check-flow-engines.mjs` · APP=admin|kiosk · ENGINES=chromium · ONLY=01-login.mjs,… · PART=1/3
//   브라우저가 없으면 `pnpm --filter @vso/web exec playwright install chromium firefox webkit`
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { pathToFileURL } from "node:url"

import { fileURLToPath } from "node:url"
import * as helpers from "./lib/flow-helpers.mjs"
import * as adminHelpers from "./lib/flow-admin.mjs"
import { ADMIN, KIOSK, load, startPair, WEB } from "./lib/flow-env.mjs"
import { fence, settlesWithin } from "./lib/flow-fence.mjs"
import * as kioskHelpers from "./lib/flow-kiosk.mjs"
import { readKernelLog, webkitCrashDuring } from "./lib/kernel-log.mjs"

const APP = process.env.APP ?? "web"
const APP_ROOTS = { web: WEB, admin: ADMIN, kiosk: KIOSK }
if (!APP_ROOTS[APP]) {
  console.error(`APP은 web · admin · kiosk 중에서 — 받은 값 ${APP}`)
  process.exit(2)
}
const MODULES = join(APP_ROOTS[APP], "e2e")
// 정적 검사는 세 앱의 흐름 모듈 모두(한쪽만 돌릴 때도 다른 쪽에 막을 꼴이 새로 들어오지 않게)
const MODULE_DIRS = [
  join(WEB, "e2e"),
  join(ADMIN, "e2e"),
  join(KIOSK, "e2e"),
].filter((d) => existsSync(d))
/** 정적 검사 대상 — [보일 이름, 경로] */
const moduleFiles = (except = new Set()) =>
  MODULE_DIRS.flatMap((dir) =>
    readdirSync(dir)
      .filter((f) => f.endsWith(".mjs") && !except.has(f))
      .map((f) => [
        `${dir === MODULES ? "" : `${dir.split("/").slice(-2).join("/")}/`}${f}`,
        join(dir, f),
      ])
  )
const ENGINES = (process.env.ENGINES ?? "chromium,firefox,webkit")
  .split(",")
  .map((e) => e.trim())
  .filter(Boolean)
const REPEAT = Number(process.env.REPEAT ?? 1)
const WORKERS = Number(process.env.WORKERS ?? 1)
const MODULE_TIMEOUT_MS = Number(process.env.MODULE_TIMEOUT_MS ?? 240_000)
/** 늦춤 주입 — 페이지 주 스레드를 바쁘게 하는 ms(0이면 끔 · 게이트 · CI는 끔) */
const BUSY_MS = Number(process.env.FLOW_BUSY_MS ?? 0)
// 시간 초과 뒤 모듈이 정말 끝나기를 기다리는 시간 — 넘기면 그 쌍을 더 쓰지 않는다(flow-fence.mjs)
const FENCE_GRACE_MS = Number(process.env.FENCE_GRACE_MS ?? 30_000)

const unknown = ENGINES.filter(
  (e) => !["chromium", "firefox", "webkit"].includes(e)
)
if (!ENGINES.length || unknown.length) {
  console.error(
    `ENGINES는 chromium · firefox · webkit 중에서 — 받은 값 ${process.env.ENGINES}`
  )
  process.exit(2)
}
if (!existsSync(join(WEB, "dist/index.html"))) {
  console.error(
    "apps/web/dist가 없습니다 — pnpm --filter @vso/web build 뒤에 돕니다"
  )
  process.exit(2)
}
if (
  APP === "admin" &&
  !["dist", "dist-demo"].every((d) => existsSync(join(ADMIN, d, "index.html")))
) {
  console.error(
    "apps/admin/dist · dist-demo가 없습니다 — pnpm --filter @vso/admin build 뒤에 돕니다"
  )
  process.exit(2)
}
// kiosk 흐름은 kiosk 빌드 + 앱을 잇는 흐름용 admin 빌드(KI-68)
if (
  APP === "kiosk" &&
  ![join(KIOSK, "dist"), join(ADMIN, "dist")].every((d) =>
    existsSync(join(d, "index.html"))
  )
) {
  console.error(
    "apps/kiosk/dist · apps/admin/dist가 없습니다 — pnpm --filter @vso/kiosk --filter @vso/admin build 뒤에 돕니다"
  )
  process.exit(2)
}

// 그림 기록(window.__w2)은 ctx.watched()로만 읽는다 — 곧바로 읽으면 기록이 화면보다 한 그림 늦어 돌릴 때마다 결과가 바뀐다(판정 표 08 검증기록)
const rawReads = moduleFiles()
  .filter(([, path]) => readFileSync(path, "utf8").includes("__w2"))
  .map(([f]) => f)
if (rawReads.length) {
  console.error(
    `그림 기록을 곧바로 읽는 모듈 — ctx.watched()로 바꿉니다: ${rawReads.join(" · ")}`
  )
  process.exit(2)
}

// 자리 화면은 ctx.waitScreen(주소)로만 기다린다 — 자리가 실제 화면으로 바뀌면 표 한 줄만 고치게(판정 표 08 검증기록)
const placeholderWaits = moduleFiles()
  .filter(([, path]) =>
    /pending-screen"\]'\)\s*\.waitFor/.test(readFileSync(path, "utf8"))
  )
  .map(([f]) => f)
if (placeholderWaits.length) {
  console.error(
    `자리 화면을 곧바로 기다리는 모듈 — ctx.waitScreen(page, 주소)로 바꿉니다: ${placeholderWaits.join(" · ")}`
  )
  process.exit(2)
}

// 관제 타일과 서버 기대값(ctx.expectBoard)은 기다림 안에서만 견준다 — 한 번 읽어 견주면 시계를 옮긴 뒤 보고가 차례로 들어오는 동안의
// 중간 값을 읽었다(09 — 화면 2/60 · 서버 58 · 검증기록 13 §11-13). 같은 때로 견주는 공용 꼴은 ctx.boardSameAsState
const openWaitAt = (text, at) => {
  const start = text.lastIndexOf("ctx.waitFor(", at)
  if (start < 0) return false
  let depth = 0
  for (let i = start + "ctx.waitFor".length; i < at; i++) {
    if (text[i] === "(") depth++
    else if (text[i] === ")") depth--
  }
  return depth > 0
}
const oneShotBoards = moduleFiles()
  .filter(([, path]) => {
    const text = readFileSync(path, "utf8")
    return [...text.matchAll(/ctx\.expectBoard\(/g)].some(
      (m) => !openWaitAt(text, m.index)
    )
  })
  .map(([f]) => f)
if (oneShotBoards.length) {
  console.error(
    `관제 타일을 서버 기대값과 한 번 읽어 견주는 모듈 — ctx.boardSameAsState(ctx, page, 무엇, 멈춘 채 볼 것)로 바꿉니다: ${oneShotBoards.join(" · ")}`
  )
  process.exit(2)
}

// 응답 본문 바꾸기는 ctx.rewriteJson(route, 바꾸기)로만 — 손잡이마다 route.fetch() 뒤 본문을 펼쳐 route.fulfill({ response, json })으로 넘기던 꼴은
// 실패 응답(시계 옮김으로 토큰이 끝난 401 등)에도 성공 꼴을 펼쳐 던졌다(38 · 검증기록 13 §11-12)
const rawRewrites = moduleFiles()
  .filter(([, path]) =>
    /route\.fetch\([^)]*\)[\s\S]{0,600}?route\.fulfill\(\{\s*response:\s*\w+,\s*json:/.test(
      readFileSync(path, "utf8")
    )
  )
  .map(([f]) => f)
if (rawRewrites.length) {
  console.error(
    `응답 본문을 따로 바꾸는 모듈 — ctx.rewriteJson(route, 바꾸기)로 바꿉니다: ${rawRewrites.join(" · ")}`
  )
  process.exit(2)
}

// 없을 수 있는 요소의 글은 ctx.textNow(locator)로 읽는다 — `.innerText().catch(() => "")`는 요소가 생길 때까지 기다려(기본 시간 초과까지)
// 기다림 조건 안의 읽기 한 번이 빨강일 때 수 초씩 막혔다(D-112)
const waitingReads = moduleFiles()
  .filter(([, path]) =>
    /\.innerText\(\s*\)\s*\.catch\(/.test(readFileSync(path, "utf8"))
  )
  .map(([f]) => f)
if (waitingReads.length) {
  console.error(
    `없을 수 있는 요소를 innerText()로 기다리며 읽는 모듈 — ctx.textNow(locator)로 바꿉니다: ${waitingReads.join(" · ")}`
  )
  process.exit(2)
}

// 장애 주입 스위치는 ctx.pressReady(ctx.faultSwitch(page), 무엇)로만 누른다 — 처리 중(data-pending-field)인 Switch는 누름을 오류 없이 버려,
// 「켜짐」이 보이자마자 다시 누른 65 ④ · 33이 느린 CI에서 빨강 또는 장애가 남은 채 초록이었다(D-108)
const rawFaultPresses = moduleFiles()
  .filter(([, path]) =>
    /(fault-switch"\]['"]\)|faultSwitch\([^)]*\))\s*\.(click|dblclick|press|check|tap)\(/.test(
      readFileSync(path, "utf8")
    )
  )
  .map(([f]) => f)
if (rawFaultPresses.length) {
  console.error(
    `장애 주입 스위치를 곧바로 누르는 모듈 — ctx.pressReady(ctx.faultSwitch(page), 무엇)로 바꿉니다: ${rawFaultPresses.join(" · ")}`
  )
  process.exit(2)
}

// 자동화 기록의 때(at)는 서버가 1초마다 평가한 때를 초 버림한 값이다 — 시계 걸음이 닿은 때(… + TEN + 몇 초)를 상한으로 두면
// 평가 주기 · 느린 CI만큼 늦게 찍힌 기록이 빨강(42 W3-18 — 걸음 도착 + 0초 상한). 상한은 기록을 본 뒤 읽은 서버 시각으로 둔다(D-108)
const walkBounds = moduleFiles()
  .filter(([, path]) =>
    /<=\s*[\w.]+\s*\+\s*TEN\b/.test(readFileSync(path, "utf8"))
  )
  .map(([f]) => f)
if (walkBounds.length) {
  console.error(
    `자동화 기록의 때를 걸음 도착 시각으로 막는 모듈 — waitRecords 뒤 ctx.serverNow로 읽은 때를 상한으로 바꿉니다: ${walkBounds.join(" · ")}`
  )
  process.exit(2)
}

// 화면을 연 직후(goto · reload · waitAdmin 뒤 네 줄 안 · 기다림 없이) 「있음」을 count()로 한 번 읽는 단언 — count()는 기다리지 않아
// 응답이 그려지기 전에 읽으면 빨강(관리자 16 AR-31 — CI 크롬). ctx.waitFor로 기다린다(D-108)
const oneShotCounts = moduleFiles()
  .filter(([, path]) => {
    const lines = readFileSync(path, "utf8").split("\n")
    return lines.some((l, i) => {
      if (!/page\.(goto|reload)\(|ctx\.waitAdmin\(/.test(l)) return false
      const win = lines.slice(i + 1, i + 5)
      for (let j = 0; j < win.length; j += 1) {
        if (/waitFor|ctx\.(wait|settle)|expect/.test(win[j])) return false
        if (
          /ctx\.check\(/.test(win[j]) &&
          /\.count\(\)\)\s*(===\s*1|>\s*0|>=\s*1)/.test(
            win.slice(j, j + 3).join(" ")
          )
        )
          return true
      }
      return false
    })
  })
  .map(([f]) => f)
if (oneShotCounts.length) {
  console.error(
    `화면을 연 직후 「있음」을 count()로 한 번 읽는 모듈 — ctx.waitFor로 기다립니다: ${oneShotCounts.join(" · ")}`
  )
  process.exit(2)
}

// 움직임이 끝나기를 기다리는 곳은 공용 술어 animationsDone(flow-helpers) 하나로만 — 끝없이 도는 스피너를 빼지 않은 기다림이 명령 진행 중인
// 카드에서 명령 시간 초과(5초)까지 걸려 짧은 상태를 놓쳤다(판정 표 08 W2-32 · 26). 20-a11y-motion은 도는 움직임을 세는 시험이라 기다림이 아니다
const MOTION_COUNT = new Set(["20-a11y-motion.mjs"])
const motionWaits = moduleFiles(MOTION_COUNT)
  .filter(([, path]) => readFileSync(path, "utf8").includes("getAnimations("))
  .map(([f]) => f)
const helperMotion = readFileSync(
  fileURLToPath(new URL("./lib/flow-helpers.mjs", import.meta.url)),
  "utf8"
).split("getAnimations(").length
if (motionWaits.length || helperMotion !== 2) {
  console.error(
    `움직임을 따로 기다리는 곳 — 도우미 animationsDone으로 바꿉니다: ${[...motionWaits, ...(helperMotion !== 2 ? [`scripts/lib/flow-helpers.mjs(getAnimations ${helperMotion - 1}곳 — 1곳이어야 함)`] : [])].join(" · ")}`
  )
  process.exit(2)
}

// 고르기(Select)의 선택지는 ctx.chooseOption(키보드)으로 고른다 — 마우스로 열고 선택지를 누르면 팝오버가 움직이는 동안 부하 아래에서
// 포인터 누름이 멈췄다(판정 표 08 W2-10 · 28 — 동시 3에서 열에 넷)
// 모듈만이 아니라 공용 도우미(scripts/lib/flow-helpers.mjs)도 본다 — 도우미 bookForm이 방 고르기를 마우스로 눌러 W-3 모듈 모두에 같은 꼴이 남았다(판정 표 09)
const HELPERS = fileURLToPath(
  new URL("./lib/flow-helpers.mjs", import.meta.url)
)
const flowSources = [
  ...moduleFiles(),
  ["scripts/lib/flow-helpers.mjs", HELPERS],
  [
    "scripts/lib/flow-admin.mjs",
    fileURLToPath(new URL("./lib/flow-admin.mjs", import.meta.url)),
  ],
  [
    "scripts/lib/flow-kiosk.mjs",
    fileURLToPath(new URL("./lib/flow-kiosk.mjs", import.meta.url)),
  ],
]
const optionClicks = flowSources
  .filter(([, path]) =>
    /getByRole\(\s*["']option["'][^)]*\)\s*\.click\(|\[role="option"\][^\n]*\.click\(/.test(
      readFileSync(path, "utf8")
    )
  )
  .map(([f]) => f)
if (optionClicks.length) {
  console.error(
    `고르기 선택지를 마우스로 누르는 모듈 — ctx.chooseOption(page, 트리거, 이름)으로 바꿉니다: ${optionClicks.join(" · ")}`
  )
  process.exit(2)
}

// 누름 · 올림은 Locator로만 — 페이지 · 프레임 누름(page.click(선택자) 등)과 ElementHandle은 누르기 전 자리 잡기 감쌈(installSteadyClick)을
// 비켜 가 웹킷이 Playwright 스크롤을 늦게 반영하는 동안 옮기기 전 좌표로 누른다(47 W3-80 · 판정 표 09 검증기록)
// (Locator 동작은 선택지 객체를 받고 선택자 글을 받지 않는다 — 첫 인자가 글이면 페이지 · 프레임 누름)
const bypassClicks = flowSources
  .filter(([, path]) =>
    /\.(click|dblclick|hover|tap|check|uncheck)\(\s*["'`]|\.\$\$?\(|\.elementHandles?\(|\.waitForSelector\(/.test(
      readFileSync(path, "utf8")
    )
  )
  .map(([f]) => f)
if (bypassClicks.length) {
  console.error(
    `Locator를 거치지 않는 누름 — page.locator(…).click()으로 바꿉니다: ${bypassClicks.join(" · ")}`
  )
  process.exit(2)
}

// 키는 page.keyboard로만 — 실행기가 page.keyboard에 늦은 초점 옮김 돌리기(installSteadyKeys)를 깐다. Locator · ElementHandle · 페이지의
// press(선택자, 키) · pressSequentially · type은 그 감쌈을 비켜 가 대화상자 · 목록이 초점을 옮기기 전에 키를 보낸다(48 · 47 · 57 — 검증기록 09 §7-4)
const bypassKeys = flowSources
  .filter(([, path]) =>
    /(?<!keyboard)\.(press|type)\(|\.pressSequentially\(/.test(
      readFileSync(path, "utf8")
    )
  )
  .map(([f]) => f)
if (bypassKeys.length) {
  console.error(
    `page.keyboard를 거치지 않는 키 — locator.focus() 뒤 page.keyboard.press(키)로 바꿉니다: ${bypassKeys.join(" · ")}`
  )
  process.exit(2)
}

// 토스트(3초 뒤 저절로 닫힘)를 읽는 기다림은 토스트만 본다 — 다른 조건(다른 화면의 충돌 경고 등)과 함께 기다리면 그 조건이 늦게 참이 될 때
// 토스트가 이미 없어 끝나지 않았다(37 W3-6 CI 크롬 · 검증기록 09 §7-8). 함께 봐야 하면 일으키기 전에 ctx.watchToast로 지켜보고 seen()으로 읽는다
const toastMixes = flowSources.flatMap(([f, path]) => {
  if (path === HELPERS) return []
  const src = readFileSync(path, "utf8")
  const out = []
  for (const m of src.matchAll(/\bwaitFor\(/g)) {
    let depth = 1
    let i = m.index + m[0].length
    for (; i < src.length && depth > 0; i++) {
      if (src[i] === "(") depth++
      else if (src[i] === ")") depth--
    }
    const body = src.slice(m.index + m[0].length, i - 1)
    if (!/\btoasts\(/.test(body)) continue
    const others = [...body.matchAll(/await\s+([\w.]+)\(/g)]
      .map((x) => x[1])
      .filter((name) => !/(^|\.)toasts$/.test(name))
    if (others.length)
      out.push(
        `${f}:${src.slice(0, m.index).split("\n").length}(토스트와 함께 ${[...new Set(others)].join(", ")})`
      )
  }
  return out
})
if (toastMixes.length) {
  console.error(
    `토스트를 다른 조건과 함께 기다리는 곳 — 일으키기 전에 ctx.watchToast(page, 글)로 지켜보고 seen()으로 읽습니다: ${toastMixes.join(" · ")}`
  )
  process.exit(2)
}

// 칸의 읽어 주기(라이브 영역 [data-field-live] — 글자 수 넘침 「…자를 넘었습니다」 · 「…자 안입니다」)는 4초 뒤 치워진다(kriedombu-ui use-field-live).
// 다른 단계를 거친 뒤 읽으면 느린 기계에서 이미 비어 있다(36 W3-52 — 리눅스 웹킷 0/20 · 검증기록 09 §7-7) → 채운 바로 뒤 ctx.fillAndHear로만.
// ① [data-field-live]를 읽는 곳은 도우미 fillAndHear 하나 ② 모듈의 글자 수 알림 글은 fillAndHear( 인자 안에서만
const LIVE_MARK = /data-field-live/g
const COUNT_SAID = /자를 넘었습니다|자 안입니다/g
const lateHears = flowSources.flatMap(([f, path]) => {
  const src = readFileSync(path, "utf8")
  const out = []
  const marks = (src.match(LIVE_MARK) ?? []).length
  if (marks !== (path === HELPERS ? 1 : 0))
    out.push(
      `${f}(data-field-live 읽기 ${marks}곳 — 도우미 fillAndHear 하나여야 함)`
    )
  if (path === HELPERS) return out
  for (const m of src.matchAll(COUNT_SAID)) {
    const head = src.slice(Math.max(0, m.index - 400), m.index)
    const call = head.lastIndexOf("fillAndHear(")
    if (call < 0 || head.slice(call).includes(")\n"))
      out.push(
        `${f}:${src.slice(0, m.index).split("\n").length}(글자 수 알림을 fillAndHear 밖에서 읽음)`
      )
  }
  return out
})
if (lateHears.length) {
  console.error(
    `칸 읽어 주기를 늦게 읽는 곳 — 채운 바로 뒤 ctx.fillAndHear(칸, 값, 글)로 바꿉니다: ${lateHears.join(" · ")}`
  )
  process.exit(2)
}

// 목록 · 표 · 격자에서 옮기는 키(화살표 · Home · End · PageUp · PageDown)는 도우미 pressToMove 한 곳에서만 누른다 — 누른 뒤 옮겨 간 것을
// 기다리고(다음 키 전에), 그 키가 페이지에 닿지 않았으면(페이지 키 기록 KEY_PROBE 그대로 — 자동화가 잃음) 다시 누르고 알림으로 적는다.
// 닿았는데 옮기지 않으면 키 기록과 함께 실패한다(앱 · 부품 결함은 덮지 않음).
// 까닭: ① React Aria는 고른 칸 표시(data-focused)를 먼저 그리고 실제 초점은 뒤 효과에서 옮긴다 — data-focused만 보고 누른 화살표가 팝오버로 가
// 버려졌다(CI 웹킷 c484b1d 48 · 검증기록 09 §7-5) ② 초점이 선택지에 있는 채 누른 화살표가 5초 동안 옮기지 않았다(CI 웹킷 a5dc64a · d3c94dc 36
// 「시각 고르기 「23:00」 화살표 뒤 초점 옮김」 — 검증기록 09 §7-10).
// 막는 것: ① data-focused를 읽는 곳은 도우미 listCursor(실제 초점과 함께 봄 — 키를 정함)와 KEY_PROBE(키가 닿은 순간 기록만) 둘 ② 옮기는 키 keyboard.press는 도우미 pressToMove 한 곳 —
// 모듈 · 다른 도우미는 ctx.pressToMove(page, 키, 무엇, 옮겨졌나). 옮겨 가지 않아야 하는 키(막힌 칸 등)는 그 줄 끝에 「// 옮김 기다림 아님: 까닭」
const NAV_KEY =
  /keyboard\.press\(([^)]*\b(Arrow(?:Up|Down|Left|Right)|Home|End|PageUp|PageDown)\b[^)]*|key)\)/g
const FOCUS_MARK = /["'`[]data-focused/g
const keyWalks = flowSources.flatMap(([f, path]) => {
  const src = readFileSync(path, "utf8")
  const out = []
  const marks = (src.match(FOCUS_MARK) ?? []).length
  if (marks !== (path === HELPERS ? 2 : 0))
    out.push(
      `${f}(data-focused 읽기 ${marks}곳 — 도우미 listCursor(키를 정함) · KEY_PROBE(기록만) 둘이어야 함)`
    )
  let inHelper = 0
  for (const m of src.matchAll(NAV_KEY)) {
    const rest = src.slice(m.index + m[0].length)
    if (/^[^\n]*\/\/ 옮김 기다림 아님: \S/.test(rest)) continue
    // 도우미 pressToMove 안의 변수 키 누름 하나만 받는다(그 함수 본문 안인지 — 앞의 가장 가까운 함수 머리)
    const head = src
      .slice(0, m.index)
      .match(/\n(?:export )?async function (\w+)\(/g)
      ?.at(-1)
    if (
      path === HELPERS &&
      m[1] === "key" &&
      /pressToMove\(/.test(head ?? "")
    ) {
      inHelper += 1
      continue
    }
    if (m[1] === "key") continue
    out.push(
      `${f}:${src.slice(0, m.index).split("\n").length}(${m[2]} — ctx.pressToMove(page, 키, 무엇, 옮겨졌나)로)`
    )
  }
  if (path === HELPERS && inHelper !== 1)
    out.push(`${f}(pressToMove 안 키 누름 ${inHelper}곳 — 하나여야 함)`)
  return out
})
if (keyWalks.length) {
  console.error(
    `목록 · 표 키 이동 — 옮기는 키는 도우미 한 곳에서(고르기는 ctx.chooseOption · ctx.chooseTime · 다른 곳은 ctx.pressToMove): ${keyWalks.join(" · ")}`
  )
  process.exit(2)
}

// 세대가 바뀌는 길은 모두 시드 「영업 시작 09:00」 규칙을 다시 끈다(D-069) — 모듈 앞 리셋 한 번만 끄면 모듈 안에서 바뀐 새 세대(다시 뜸 · 초기화 ·
// 매일 04:00 되돌림)는 시드대로 켜진 채라, 시계가 09:00(한국 시간)을 지나는지에 따라 방 넷이 켜져 결과가 실제 시각에 따라 갈렸다
// (CI 5994e12 45 W3-39 — 예약 칸이 09:00이면 시작이 「이미 켜져 있어 그대로 둠」). 공용 길: 다시 뜸 = 실행기 pair.afterStart ·
// 시계 옮김 = flow-helpers moveClock · 관리자 초기화 = ctx.api.adminReset. 막는 것:
// ① 시계 옮김(`/review/clock` POST)은 도우미 moveClock 한 곳 · 모듈 · 다른 도우미는 `/review/clock` · `/review/reset`을 곧바로 부르지 않음(ctx.api로)
// ② 페이지 · 다른 클라이언트가 낸 초기화(「초기화하기」 누름 · /api/admin/reset 요청 · client.adminReset) 뒤에는 다음 초기화 전에 ctx.api.openingRuleOff()
//    — 세대가 바뀌지 않는 줄(막아 둔 요청 · 권한 거절)은 그 줄 끝에 「// 세대 그대로: 까닭」 · 규칙을 보는 모듈(`openingRule = true`)은 빼고
const CLOCK_POST = /"POST",\s*"\/review\/clock"/g
const PAGE_RESET =
  /name:\s*"초기화하기"\s*\}\)\s*\.(?:dbl)?click\(|request\.post\([^)]*\/api\/admin\/reset|\bclient\.adminReset\(|adminCall\([^)]*["'`]\/admin\/reset/g
const generationPaths = flowSources.flatMap(([f, path]) => {
  const src = readFileSync(path, "utf8")
  const out = []
  const posts = (src.match(CLOCK_POST) ?? []).length
  if (posts !== (path === HELPERS ? 1 : 0))
    out.push(`${f}(시계 옮김 POST ${posts}곳 — 도우미 moveClock 하나여야 함)`)
  if (path !== HELPERS && /\/review\/(?:clock|reset)\b/.test(src))
    out.push(`${f}(/review/clock · /review/reset을 곧바로 부름 — ctx.api로)`)
  if (/^export const openingRule = true$/m.test(src)) return out
  const hits = [...src.matchAll(PAGE_RESET)]
  hits.forEach((m, i) => {
    const line = src.slice(m.index).split("\n")[0]
    if (/\/\/ 세대 그대로: \S/.test(line)) return
    const end = i + 1 < hits.length ? hits[i + 1].index : src.length
    if (!/\bopeningRuleOff\(/.test(src.slice(m.index, end)))
      out.push(
        `${f}:${src.slice(0, m.index).split("\n").length}(초기화 뒤 ctx.api.openingRuleOff() 없음)`
      )
  })
  return out
})
if (generationPaths.length) {
  console.error(
    `세대가 바뀌는 길 — 새 세대의 시드 영업 시작 규칙을 끄는 공용 길로(D-069): ${generationPaths.join(" · ")}`
  )
  process.exit(2)
}

// 단계 길이는 ctx.stateSpan(앞 줄, 뒤 줄)로만 — 그림 시각(at)끼리 빼면 앞 상태를 그린 때가 늦을수록 짧게 잡혀 타이머 판정이 갈린다
// (CI 웹킷 26 W2-16 「5초 타이머 4718ms」 — 검증기록 13 §11-7). 그림 기록이 아닌 시각(브로커 발행 시각 등)이나 그림 순서만 적는 줄은
// 끝에 「// 단계 길이 아님: 까닭」을 단다
const paintSpans = flowSources
  .filter(([, path]) =>
    readFileSync(path, "utf8")
      .split("\n")
      .some(
        (line) =>
          /\.at\s*-\s*[\w$.[\]]+\.at\b/.test(line) &&
          !/\/\/ 단계 길이 아님: \S/.test(line)
      )
  )
  .map(([f]) => f)
if (paintSpans.length) {
  console.error(
    `그림 시각끼리 뺀 단계 길이 — ctx.stateSpan(앞 줄, 뒤 줄)로 바꿉니다: ${paintSpans.join(" · ")}`
  )
  process.exit(2)
}

// 데모 안내 둘러보기의 저장 키 · 값(ctx.open이 미리 넣음)이 앱과 같은지 — 다르면 모든 모듈이 W-1에서 열린 둘러보기(화면을 덮음)에 막힌다(W1-11 · D-077)
// 값은 「앞머리 + seoulDate」 — 앱이 hideValue를 그 꼴로 만드는지까지 본다(앞 판은 키 · 값 글자만 봐서, 앱이 값을 바꾼 뒤에도 주석에 남은 옛 값으로 통과했다)
const HIDE_VALUE_SHAPE = `\`${helpers.DEMO_GUIDE_CLOSED.prefix}\${seoulDate(`
for (const [dir, app, key] of [
  [WEB, "web", helpers.DEMO_GUIDE_CLOSED.key],
  [ADMIN, "admin", adminHelpers.ADMIN_KEYS.demoGuide],
]) {
  const demoSource = readFileSync(join(dir, "src/shell/Tour.tsx"), "utf8")
  if (
    !demoSource.includes(`"${key}"`) ||
    !demoSource.includes(HIDE_VALUE_SHAPE)
  ) {
    console.error(
      `데모 안내 저장 키 · 값(${key} = ${helpers.DEMO_GUIDE_CLOSED.prefix}<한국 날짜>)이 apps/${app}/src/shell/Tour.tsx와 다릅니다 — scripts/lib/flow-helpers.mjs DEMO_GUIDE_CLOSED · hideDemoGuides를 맞춥니다`
    )
    process.exit(2)
  }
}

// admin 도우미는 flow-helpers 위에 얹으므로 이름이 겹치면 web 도우미를 덮는다 — 겹치지 않게(판정 표 10)
const shadowed = Object.keys(adminHelpers).filter((k) => k in helpers)
if (shadowed.length) {
  console.error(
    `scripts/lib/flow-admin.mjs가 flow-helpers와 같은 이름을 낸다: ${shadowed.join(" · ")}`
  )
  process.exit(2)
}
// kiosk 도우미도 flow-helpers · flow-admin 위에 얹으므로 이름이 겹치지 않게(판정 표 11)
const kioskShadowed = Object.keys(kioskHelpers).filter(
  (k) => k in helpers || k in adminHelpers
)
if (kioskShadowed.length) {
  console.error(
    `scripts/lib/flow-kiosk.mjs가 flow-helpers · flow-admin과 같은 이름을 낸다: ${kioskShadowed.join(" · ")}`
  )
  process.exit(2)
}
// kiosk 갱신 자격 저장 키가 앱과 같은지 — 다르면 KI-23 · KI-25 · KI-36(저장소를 읽는 시험)이 빈 키를 본다
if (
  !readFileSync(join(KIOSK, "src/config.ts"), "utf8").includes(
    `"${kioskHelpers.KIOSK_REFRESH_KEY}"`
  )
) {
  console.error(
    `kiosk 저장 키 ${kioskHelpers.KIOSK_REFRESH_KEY}가 apps/kiosk/src/config.ts에 없습니다 — scripts/lib/flow-kiosk.mjs KIOSK_REFRESH_KEY를 맞춥니다`
  )
  process.exit(2)
}
// admin 저장 키(세션 · 화면 모드)가 앱과 같은지 — 다르면 AD-3 · AD-58 · AD-59(저장소에 넣는 시험)가 아무것도 넣지 않은 채 돈다
// 데모 안내를 닫아 본 표시(D-083)가 다르면 모든 admin 모듈이 A-1에서 저절로 열린 둘러보기(화면을 덮음)에 막힌다
for (const [file, key] of [
  ["src/session.ts", adminHelpers.ADMIN_KEYS.session],
  ["src/config.ts", adminHelpers.ADMIN_KEYS.theme],
  ["src/shell/Tour.tsx", adminHelpers.ADMIN_KEYS.demoGuide],
])
  if (!readFileSync(join(ADMIN, file), "utf8").includes(`"${key}"`)) {
    console.error(
      `admin 저장 키 ${key}가 apps/admin/${file}에 없습니다 — scripts/lib/flow-admin.mjs ADMIN_KEYS를 맞춥니다`
    )
    process.exit(2)
  }
// 층 입구 단말의 「맡은 방」 칸 글(계약 1.8.0)이 앱 문구와 같은지 — 다르면 A-3 줄 견줌(10-terminals rowsMatch)이 엉뚱한 글을 기다린다
if (
  !readFileSync(join(ADMIN, "src/messages.ts"), "utf8").includes(
    `"${adminHelpers.FLOOR_WIDE}"`
  )
) {
  console.error(
    `층 입구 「맡은 방」 글 ${adminHelpers.FLOOR_WIDE}가 apps/admin/src/messages.ts에 없습니다 — scripts/lib/flow-admin.mjs FLOOR_WIDE를 맞춥니다`
  )
  process.exit(2)
}

// 토스트는 ctx.holdToast(page, 곳, 글)로만 붙잡는다 — 모듈이 토스트에 곧바로 초점을 주면 뜬 뒤 다른 단계를 거친 다음이 되기 쉬워
// 닫히는 3초 시계가 부하 아래에서 먼저 끝났다(47 W3-50 — 주입: 초점 앞 2.9초 늦춤 → 같은 실패 · holdToast 뒤 같은 늦춤 → 통과)
const toastFocus = moduleFiles()
  .filter(([, path]) =>
    /data-slot="toast"[^\n]*\)\s*\.focus\(/.test(readFileSync(path, "utf8"))
  )
  .map(([f]) => f)
if (toastFocus.length) {
  console.error(
    `토스트에 곧바로 초점을 주는 모듈 — 뜬 직후 ctx.holdToast(page, 곳, 글)로 바꿉니다: ${toastFocus.join(" · ")}`
  )
  process.exit(2)
}

// ONLY="" (빈 값 — flow-repeat.yml 입력을 비운 때)은 「모두」 — 빈 이름 하나로 읽으면 없는 모듈로 멈췄다
const onlyNames = (process.env.ONLY ?? "")
  .split(",")
  .map((f) => f.trim())
  .filter((f) => f !== "")
const only = onlyNames.length ? onlyNames : undefined
// SKIP=… — 다른 작업이 맡아 돌리는 모듈(CI: 34-control-measure는 측정할 수 있는 macOS 작업이 따로 — .github/workflows/gate.yml).
// 끝 줄에 「뺌」으로 적는다
const skip =
  process.env.SKIP?.split(",")
    .map((f) => f.trim())
    .filter((f) => f !== "") ?? []
const present = readdirSync(MODULES).filter((f) => /^\d.*\.mjs$/.test(f))
const allFiles = present
  .filter((f) => (!only || only.includes(f)) && !skip.includes(f))
  .sort()
// ONLY · SKIP에 없는 이름이 있으면 멈춘다 — 이름을 틀리면 모듈 0개로 종료 0이 나 「통과」로 읽혔다(SKIP은 틀리면 빼지 못한 채 돈다)
const missing = [...(only ?? []), ...skip].filter((f) => !present.includes(f))
if (missing.length) {
  console.error(`ONLY · SKIP에 없는 모듈: ${missing.join(" · ")}`)
  process.exit(2)
}
// PART=k/n — 이름 차례로 n 토막 가운데 k번째(한 명령이 10분을 넘지 않게)
const part = process.env.PART?.match(/^(\d+)\/(\d+)$/)
if (process.env.PART && (!part || +part[1] < 1 || +part[1] > +part[2])) {
  console.error(`PART는 k/n 꼴(1 ≤ k ≤ n) — 받은 값 ${process.env.PART}`)
  process.exit(2)
}
const files = part
  ? allFiles.filter(
      (_, i) => Math.floor((i * +part[2]) / allFiles.length) === +part[1] - 1
    )
  : allFiles

const playwright = {
  chromium: await load("playwright", "chromium"),
  firefox: await load("playwright", "firefox"),
  webkit: await load("playwright", "webkit"),
}
const AxeBuilder = await load("@axe-core/playwright", "AxeBuilder")
const checkRender = await load("kriedombu-ui/testing", "checkRender")

const mods = []
for (const file of files) {
  const mod = await import(pathToFileURL(join(MODULES, file)).href)
  if (typeof mod.run !== "function") {
    console.error(`${file}: export async function run(ctx)이 없다`)
    process.exit(2)
  }
  mods.push({ file, mod })
}

/**
 * 실패 글 한 줄 — 첫 줄 + Playwright 시간 초과면 기다린 대상(「waiting for …」 줄)과 Call log의 마지막 상태 줄 셋(찾음 · 보이지 않음 ·
 * 눌리지 않음 · 다른 요소가 가림 — 같은 줄은 한 번)을 덧붙여 어느 단언이 왜 멈췄는지 보이게(CI admin firefox 08 AD-36 「저장」 30초 —
 * 첫 줄만으로는 찾지 못함인지 눌리지 않음인지 가를 수 없었다 · 검증기록 10)
 */
function brief(e) {
  if (!(e instanceof Error)) return String(e)
  const [first, ...rest] = e.message.split("\n")
  const lines = rest.map((l) => l.trim().replace(/^- /, ""))
  const waiting = lines.find((l) => /^waiting for /.test(l))
  const states = [
    ...new Set(
      lines.filter(
        (l) =>
          l !== "" &&
          l !== waiting &&
          // 기다린 대상 줄만 뺀다 — 「waiting for element to be visible, enabled and stable」처럼 누름이 멈춘 단계는 남긴다(CI web firefox 50
          // W1-58 「attempting click action」 30초 — 멈춘 단계가 빠져 까닭을 가를 수 없었다 · 검증기록 13 §11-8)
          !/^(\d+ × )?waiting for (locator|getBy|selector)|^=+|^Call log:?$|^retrying |^waiting \d+ms$/.test(
            l
          )
      )
    ),
  ]
    .slice(-3)
    .map((l) => l.slice(0, 160))
  return [first, waiting, states.length > 0 ? `[${states.join(" | ")}]` : ""]
    .filter(Boolean)
    .join(" ")
}

/**
 * 닫기 전에 route 손잡이를 떼고, 떼는 사이 돌던 손잡이의 오류는 버린다(Playwright `unrouteAll({ behavior: "ignoreErrors" })`).
 * 몇 초마다 다시 받는 주소(/api/anomalies · /api/reservations)를 async 손잡이(route.fetch → res.json)로 붙잡은 채 문맥을 닫으면,
 * 그 사이 돌던 손잡이가 「Response has been disposed」로 기다리지 않은 실패가 된다 — 시험이 본 화면과 무관한 닫는 때의 경합.
 * 모듈이 부르는 context.close() · page.close()와 실행기 끝 닫기가 모두 여기를 지난다.
 */
/** 모듈 · 실행기가 닫은 페이지 표시(그 밖의 닫힘은 엔진이 닫은 것 — ctx.open이 적음) */
const CLOSED_BY_US = Symbol("closedByUs")

function quietClose(context) {
  const unroute = (target) =>
    target.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {})
  const wrapPage = (page) => {
    const close = page.close.bind(page)
    page.close = async (options) => {
      page[CLOSED_BY_US] = true
      await unroute(page)
      return close(options)
    }
  }
  context.on("page", wrapPage)
  const close = context.close.bind(context)
  context.close = async (options) => {
    for (const page of context.pages()) page[CLOSED_BY_US] = true
    for (const page of context.pages()) await unroute(page)
    await unroute(context)
    return close(options)
  }
}

/**
 * 모듈이 실패한 때 열린 페이지마다의 초점 상태 — 초점을 기다린 단언(키를 누른 뒤 초점이 안 옮겨 감 · 닫은 뒤 초점이 안 돌아옴)이
 * 「마지막: false」만 남겨 까닭(키가 다른 곳으로 감 · 창 초점 없음 · 목록 스크롤)을 가를 수 없었다(CI 웹킷 48 · 36 · 57 —
 * 로컬 재현 안 됨 · 검증기록 13 §11-10). 죽거나 닫힌 페이지는 건너뛰고, 멈춘 페이지는 한도 안에서 놓는다.
 * 페이지를 동시에 읽고 페이지마다 걸린 ms를 적는다 — 차례로 2초씩 읽던 판은 CI firefox 50에서 앞 페이지 셋만 「멈춤」으로 찍어
 * 한 페이지의 멈춤인지 브라우저 · 실행기 전체의 멈춤인지 가를 수 없었다(§11-11). 페이지 타이머 기록(아래 TIMER_PROBE)도 함께 읽는다
 */
const SNAPSHOT_MS = 10_000
/** 무거운 실시간 화면의 기준 — 최근 5초 실시간 메시지 수(초당 10개 넘음). 기기 흐름 전체를 받는 화면은 초당 약 64개 */
const HEAVY_PER_5S = 50
/** 한 모듈이 함께 살려 둘 수 있는 무거운 실시간 화면 수 — 넷이면 CI 2코어 firefox에서 주 스레드가 포화(50 · §11-11). 다 쓴 문맥은 닫는다 */
const HEAVY_MAX = 3
/** UTC 시:분:초 — 작업 기록의 브라우저 출력(DEBUG=pw:browser 줄의 시각)과 맞대려고 모듈 시작 · 죽음에 붙인다(§11-10) */
const utc = (ms = Date.now()) => new Date(ms).toISOString().slice(11, 19)
async function focusSnapshot(contexts) {
  const pages = contexts.flatMap((c) => c.pages()).filter((p) => !p.isClosed())
  const rows = await Promise.all(
    pages.map(async (p) => {
      const t = Date.now()
      const state = await Promise.race([
        p
          .evaluate(() => {
            const name = (el) =>
              el
                ? [
                    el.tagName.toLowerCase(),
                    el.getAttribute("role"),
                    el.getAttribute("data-part"),
                    el.getAttribute("aria-label") ??
                      el.textContent?.trim().slice(0, 24),
                  ]
                    .filter(Boolean)
                    .join(" ")
                : "없음"
            const a = document.activeElement
            const parts = [
              `초점 ${name(a)}`,
              `창 초점 ${document.hasFocus() ? "있음" : "없음"}`,
              document.visibilityState,
            ]
            // 페이지 타이머 기록(TIMER_PROBE) — 1초 주기가 가장 길게 늦은 틈 · 그 틈이 끝난 UTC 시각 · 3초 넘은 횟수 · 마지막 틱 뒤 지난 시간
            const g = globalThis.__vsoTimerGaps
            if (g) {
              const hms = (ms) => new Date(ms).toISOString().slice(11, 19)
              parts.push(
                `타이머 최대 틈 ${(g.max / 1000).toFixed(1)}초${g.max > 3_000 ? `(${hms(g.at)} UTC 끝)` : ""} · 3초 넘음 ${g.over3}번 · 마지막 틱 ${((Date.now() - g.last) / 1000).toFixed(1)}초 전`
              )
            }
            // 페이지 키 기록(flow-helpers KEY_PROBE) — 마지막 키가 페이지에 닿았는지 · 누가 처리했는지(검증기록 09 §7-10)
            const k = globalThis.__vsoKeys
            if (k)
              parts.push(
                `키 기록 ${k.n}번 · 마지막 ${k.key || "없음"} → ${k.target || "없음"} · ${((Date.now() - k.at) / 1000).toFixed(1)}초 전 · 처리(막음) ${k.prevented === null ? "거품 단계에 닿지 않음" : k.prevented ? "예" : "아니오"}`
              )
            for (const l of document.querySelectorAll('[role="listbox"]')) {
              const opts = [...l.querySelectorAll('[role="option"]')]
              // 목록을 스크롤하는 것은 목록 자신이 아니라 감싼 상자일 수 있다 — 넘치는 가장 가까운 조상
              let sc = l
              while (sc.parentElement && sc.scrollHeight <= sc.clientHeight + 1)
                sc = sc.parentElement
              parts.push(
                `목록 ${opts.length}칸 · 초점 칸 ${opts.findIndex((o) => o.getAttribute("data-focused") === "true")} · 활성 칸 ${opts.indexOf(a)} · 스크롤 ${Math.round(sc.scrollTop)}/${sc.scrollHeight - sc.clientHeight}`
              )
            }
            const dialogs = document.querySelectorAll('[role="dialog"]')
            if (dialogs.length) {
              // 맨 위 대화상자의 글 · 오류 칸 — 「누른 뒤 아무 일 없음」과 「폼 오류로 막힘」을 가른다(36 W3-52 CI 웹킷 · 검증기록 13 §11-13)
              const top = dialogs[dialogs.length - 1]
              const invalid = [...top.querySelectorAll("[data-invalid]")]
                .map(
                  (el) =>
                    el.getAttribute("data-part") ?? el.tagName.toLowerCase()
                )
                .join(",")
              const alerts = [...top.querySelectorAll('[role="alert"]')]
                .map((el) => el.innerText.replace(/\s+/g, " ").trim())
                .filter(Boolean)
                .join(" / ")
              parts.push(
                `대화상자 ${dialogs.length}(맨 위 「${top.innerText.replace(/\s+/g, " ").trim().slice(0, 160)}」${invalid ? ` · 오류 칸 ${invalid}` : ""}${alerts ? ` · 경고 「${alerts.slice(0, 160)}」` : ""})`
              )
            }
            return parts.join(" · ")
          })
          .catch(
            (e) => `읽지 못함(${String(e.message).split("\n")[0].slice(0, 60)})`
          ),
        new Promise((r) =>
          setTimeout(
            () => r(`읽지 못함(${SNAPSHOT_MS / 1000}초 넘음)`),
            SNAPSHOT_MS
          )
        ),
      ])
      return `${new URL(p.url(), "http://x").pathname} ${Date.now() - t}ms — ${state}`
    })
  )
  return rows.join(" / ")
}

/**
 * 페이지 타이머 기록 — 1초 주기가 늦게 깬 가장 긴 틈 · 그 끝 시각 · 3초 넘은 횟수 · 마지막 틱(문맥마다 addInitScript).
 * firefox가 보이는 페이지의 타이머를 수십 초 돌리지 못한 적이 있다(로컬 — 검증기록 13 §11-5 · §11-8). CI firefox 50에서
 * 페이지가 답하지 않았던 때(§11-11) 그것이 이 꼴인지 가르는 증거. §11-8에서 웹킷 죽음과 때가 겹쳐 걷었으나 걷은 뒤에도
 * 죽음이 다시 나 그 관계는 아님으로 판명(§11-10) → 되살림
 */
const TIMER_PROBE = () => {
  const rec = { max: 0, at: 0, over3: 0, last: Date.now() }
  globalThis.__vsoTimerGaps = rec
  setInterval(() => {
    const now = Date.now()
    const gap = now - rec.last
    rec.last = now
    if (gap > rec.max) {
      rec.max = gap
      rec.at = now
    }
    if (gap > 3_000) rec.over3 += 1
  }, 1_000)
}

/**
 * 실행기 Node 이벤트 루프 지연 — vite preview(/api · /mqtt 프록시)와 Playwright 클라이언트가 이 프로세스에서 돈다. 이 루프가
 * 멈추면 모든 페이지의 요청 · 연결이 함께 멈추고, 차례로 읽는 기록은 앞 페이지만 「멈춤」으로 찍는다(§11-11). 250ms 주기가
 * 늦게 깬 가장 긴 틈 · 그 끝 시각 · 1초 넘은 횟수
 */
function watchLoop() {
  const rec = { max: 0, at: 0, over1: 0 }
  let last = Date.now()
  const id = setInterval(() => {
    const now = Date.now()
    const gap = now - last - 250
    last = now
    if (gap > rec.max) {
      rec.max = gap
      rec.at = now
    }
    if (gap > 1_000) rec.over1 += 1
  }, 250)
  return {
    stop: () => clearInterval(id),
    text: () =>
      `실행기 루프 최대 지연 ${rec.max}ms${rec.max > 1_000 ? `(${utc(rec.at)} UTC 끝)` : ""} · 1초 넘음 ${rec.over1}번`,
  }
}

/** ResizeObserver 알림 남음 — 웹킷 한 번은 받고, 한 페이지에서 RESIZE_LOOP_MAX번을 넘으면 고리로 실패(ctx.open) */
const RESIZE_LOOP =
  /^ResizeObserver loop completed with undelivered notifications/
const RESIZE_LOOP_MAX = 20

const failures = []
// 흐름 모듈이 기다리지 않은 약속(route 손잡이 등)의 실패는 실행기를 멈추지 않고 실패로 모은다 — 끝에 가른다(아래 crashWindows)
const unhandled = []
process.on("unhandledRejection", (e) =>
  unhandled.push({ at: Date.now(), text: `기다리지 않은 실패: ${brief(e)}` })
)
/**
 * 브라우저 segfault로 버리고 다시 돈 첫 회의 시간 창 — 그 창 안에서 죽은 페이지가 남긴 「Page crashed」 류 기다리지 않은 실패는 첫 회 실패의
 * 한 조각이라 실패로 세지 않고 그 모듈의 다시 돈 기록(retried) 줄에 붙인다(첫 회 실패 글과 같은 대우 · 검증기록 13 §11-14 · CI a03bacf kiosk 14 — 다시 돌아
 * 통과했는데 첫 회 waitForResponse의 「Page crashed」가 실패 1건으로 셈). 그 밖의 기다리지 않은 실패는 그대로 실패
 */
const crashWindows = []
const PAGE_CRASH = /Page crashed|Target crashed/
/** 시간 창 끝 여유 — 죽은 페이지의 기다림이 버린 브라우저를 닫는 동안 늦게 실패한다 */
const CRASH_GRACE_MS = 2_000
const lines = []
const notes = []
/** 브라우저 segfault로 한 번 다시 돈 모듈(통과해도 끝에 적는다) */
const retried = []
const started = Date.now()

/** 한 모듈 한 번 — 쌍 하나 · 브라우저 하나 */
async function runOne(pair, browser, engine, { file, mod }, round) {
  const where = `[${engine}${REPEAT > 1 ? ` #${round}` : ""}] ${mod.name ?? file}(${file})`
  // 모듈마다 실행 설정(`export const simEnv` — 뜰 때만 읽는 MOCK_SLOW_MS 등). 없으면 기본({})으로 되돌린다
  const contexts = []
  // 시계 옮김 뒤 토큰이 끝난 열린 페이지가 새 토큰으로 다시 붙을 때까지 기다림(flow-helpers settlingShift — 검증기록 13 §11-12)
  // 시드 영업 시작 규칙은 세대가 바뀔 때마다 끈다 — 규칙을 보는 모듈만 `export const openingRule = true`(flow-helpers simApi · D-059 · D-069)
  const api = helpers.settlingShift(
    helpers.simApi(pair.simUrl, { openingRule: mod.openingRule === true }),
    () => contexts.flatMap((c) => c.pages())
  )
  // 다시 뜰 때마다(모듈 앞 실행 설정 · 데모 모드 처음 상태 · 모듈 안 멈춤 → 다시 띄움) 새 세대의 규칙도 — 모듈 앞 리셋만 끄면
  // 모듈 안에서 다시 뜬 세대는 시드대로 켜진 채 09:00(한국 시간)을 지나 방 넷이 켜졌다(45 W3-39 · CI 5994e12 · D-069)
  pair.afterStart = () => api.openingRuleOff()
  if (await pair.useEnv(mod.simEnv ?? {}))
    notes.push(
      `${where} — simulator 실행 설정 ${JSON.stringify(pair.env)}로 다시 띄움`
    )
  if (!pair.running) await pair.startSim()
  // 데모 모드(시험 약속 없음)는 다시 띄워 처음 상태로 — 앞 모듈 · 앞 회차가 바꾼 것이 남지 않게
  const demoMode = pair.env.DEMO_MODE === "1"
  if (demoMode) await pair.restartSim()
  const r0 = demoMode ? { movedPastDailyReset: false } : await api.reset()
  if (r0.movedPastDailyReset)
    notes.push(
      `${where} — 실제 시각이 ${r0.why}이라 시험 시계를 다음 04:00:30(한국 시간)으로 옮기고 시작`
    )
  const errors = []
  /** 무거운 실시간 화면(페이지 → 최근 5초 프레임 시각) · 함께 있던 최대 */
  const heavy = new Map()
  const heavyMax = { n: 0 }
  // 시간 초과 때 끊는 신호 — 끊긴 뒤 모듈의 ctx 도우미 · ctx.api 부름은 곧바로 던진다(flow-fence.mjs)
  const stopper = new AbortController()
  const raw = {
    ...helpers,
    ...(APP === "admin" || APP === "kiosk" ? adminHelpers : {}),
    ...(APP === "kiosk" ? kioskHelpers : {}),
    engine,
    browser,
    base: pair.base,
    bases: pair.bases,
    sim: pair,
    api,
    AxeBuilder,
    checkRender,
    note: (text) => notes.push(`${where} — ${text}`),
    /**
     * 새 문맥 · 페이지(모듈 끝에서 닫힘) — 콘솔 오류 · 페이지 오류를 모은다.
     * demoGuide: 기본은 데모 안내를 닫아 본 브라우저(W-1 · A-1 첫 방문에 저절로 뜨는 첫 안내 카드를 건너뜀) · "first"면 첫 방문 그대로(04 · 52 — W1-11 · admin 22 — AD-76)
     */
    async open({ demoGuide = "closed", ...options } = {}) {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
        locale: "ko-KR",
        ...options,
      })
      contexts.push(context)
      quietClose(context)
      // 사용자 웹 · 관리자 웹의 키 둘을 함께(출처마다 자기 키만 읽음 · 관리자 웹은 A-1 첫 방문에 열림 — D-083)
      if (demoGuide !== "first")
        await context.addInitScript(helpers.hideDemoGuides, {
          keys: [
            helpers.DEMO_GUIDE_CLOSED.key,
            adminHelpers.ADMIN_KEYS.demoGuide,
          ],
          prefix: helpers.DEMO_GUIDE_CLOSED.prefix,
        })
      // 그림마다 크기를 바꾸는 ResizeObserver 고리 — 두 엔진 모두 알림이 남을 때마다 window 오류 사건을 내지만 Playwright 페이지 오류로는
      // 크로뮴은 0번 · 웹킷은 한 번만 온다(잼: 2초 고리 — 크로뮴 사건 120 · pageerror 0 / 웹킷 pageerror 1). 페이지 안에서 세어 RESIZE_LOOP_MAX를 넘으면 한 번 알린다
      // (주입: 그림마다 크기를 바꾸는 고리 → 크로뮴 · 웹킷 모두 1 · 한 번만 바꿈 → 모두 0)
      // 문맥에 붙여 모듈이 같은 문맥에서 연 다른 페이지(다른 탭 시험)도 센다
      await context.exposeBinding("__vsoResizeLoop", () =>
        errors.push(
          `페이지 오류 ResizeObserver 알림이 한 페이지에서 ${RESIZE_LOOP_MAX}번을 넘음 — 그림마다 크기를 바꾸는 고리`
        )
      )
      await context.addInitScript((max) => {
        let n = 0
        globalThis.addEventListener("error", (e) => {
          if (!/^ResizeObserver loop/.test(String(e.message))) return
          n += 1
          if (n === max + 1) globalThis.__vsoResizeLoop()
        })
      }, RESIZE_LOOP_MAX)
      await context.addInitScript(TIMER_PROBE)
      // 페이지 키 기록(flow-helpers KEY_PROBE) — 누른 키가 페이지에 닿았는지 · 누가 처리했는지(옮기는 키 pressToMove · 그때 페이지 글)
      await context.addInitScript(helpers.KEY_PROBE)
      // 늦춤 주입(FLOW_BUSY_MS — 페이지 주 스레드를 그 ms씩 바쁘게 · 15ms 쉼): CI 2코어 웹킷의 늦은 렌더를 맥에서 재현(검증기록 13 §11-18)
      if (BUSY_MS > 0)
        await context.addInitScript((busy) => {
          setInterval(() => {
            const t = performance.now()
            while (performance.now() - t < busy);
          }, busy + 15)
        }, BUSY_MS)
      const page = await context.newPage()
      // 자동화가 잃은 키를 다시 누른 일은 모듈 알림으로(flow-helpers pressToMove — 통과해도 끝에 적음)
      const keyDrop = (text) => notes.push(`${where} — ${text}`)
      page[helpers.KEY_DROP] = keyDrop
      // 누르기 전 자리 잡기(flow-helpers installSteadyClick — 웹킷이 Playwright의 스크롤을 늦게 반영해 옮기기 전 좌표로 누름 · 47 W3-80)
      helpers.installSteadyClick(page)
      // 키 누르기 전 늦은 초점 옮김 돌리기(flow-helpers installSteadyKeys — 대화상자 · 목록이 뜬 뒤 · 빠진 뒤 rAF · setTimeout 0에 초점이 옮겨 감 · 48 · 47)
      helpers.installSteadyKeys(page)
      // 마지막 route를 걷을 때의 경합(flow-helpers keepInterception — 모든 엔진) — 같은 문맥에서 모듈이 연 다른 페이지도
      await helpers.keepInterception(page)
      context.on("page", (p) => {
        p[helpers.KEY_DROP] = keyDrop
        helpers.installSteadyKeys(p)
        void helpers.keepInterception(p).catch(() => {})
      })
      // 페이지 오류 — 첫 줄 + 스택 첫 자리(어느 코드가 던졌는지 · 검증기록 W2)
      page.on("pageerror", (e) => {
        // 웹킷은 ResizeObserver 알림이 남으면 페이지 오류를 한 번 낸다 — 번들 안 react-aria 패널 위치 잡기(Select 96칸 목록)가
        // 이것을 낸다(WebKit 257118 INVALID · kriedombu-ui 시험도 이것만 거름 · D-036). 한 번은 받고 적는다 · 고리는 위 횟수가 잡는다
        if (engine === "webkit" && RESIZE_LOOP.test(String(e.message))) {
          notes.push(
            `${where} — 웹킷 ResizeObserver 알림 한 번(받음 · 고리는 횟수로 잼)`
          )
          return
        }
        // 웹킷이 문서를 내리는 동안 시작된 같은 출처 fetch를 막으며 남기는 콘솔 오류 — 예외가 아님(flow-helpers isWebkitUnloadFetch · 52 W1-52)
        if (engine === "webkit" && helpers.isWebkitUnloadFetch(e, page.url())) {
          notes.push(
            `${where} — 웹킷: 문서를 내리는 동안 시작된 같은 출처 fetch 막힘(받음 · 쪽이 거절을 잡음)`
          )
          return
        }
        errors.push(
          `페이지 오류 ${String(e).slice(0, 200)}${e.stack ? ` @ ${e.stack.split("\n").slice(0, 3).join(" ← ").slice(0, 300)}` : ""}`
        )
      })
      // 엔진이 죽이거나 닫은 페이지 — 그 뒤 부름의 오류(「Target crashed」 · 「… has been closed」)만으로는 어디서 왜인지 모른다
      // (admin 05 CI 웹킷 「has been closed」 — 모듈 · 실행기는 닫지 않았다 · 재현 안 됨). 사건 자리에서 따로 적는다
      const watchEnd = (p) => {
        // 무거운 실시간 화면 수 — 최근 5초에 실시간 메시지(/mqtt WebSocket 프레임)를 HEAVY_PER_5S개 넘게 받는 페이지.
        // 기기 흐름 전체를 받는 화면(관제 · 제어 — 초당 약 64개) 하나가 빠른 코어의 약 18%를 꾸준히 쓰고, 2코어 CI에서 그런 화면이
        // 넷이면 firefox 주 스레드가 포화해 타이머 · 작업이 수십 초 밀렸다(§11-11). 방 하나만 받는 키오스크 문 앞 · 로그인 화면은 세지 않음
        const seen = []
        p.on("websocket", (ws) => {
          if (!/\/mqtt(\?|$)/.test(new URL(ws.url()).pathname)) return
          ws.on("framereceived", () => {
            const now = Date.now()
            seen.push(now)
            while (seen.length && now - seen[0] > 5_000) seen.shift()
            if (seen.length > HEAVY_PER_5S) heavy.set(p, seen)
            // 다른 무거운 화면도 지금 시각으로 다시 봄 — 조용해진 화면은 뺀다
            for (const [q, w] of heavy) {
              while (w.length && now - w[0] > 5_000) w.shift()
              if (w.length <= HEAVY_PER_5S) heavy.delete(q)
            }
            heavyMax.n = Math.max(heavyMax.n, heavy.size)
          })
          ws.on("close", () => heavy.delete(p))
        })
        p.on("close", () => heavy.delete(p))
        p.on("crash", () =>
          errors.push(
            `페이지가 죽음(crash · ${((Date.now() - t0) / 1000).toFixed(1)}초 · ${utc()} UTC) — ${p.url().slice(0, 120)}`
          )
        )
        p.on("close", () => {
          if (!p[CLOSED_BY_US])
            errors.push(
              `페이지가 저절로 닫힘(모듈 · 실행기가 닫지 않음 · ${((Date.now() - t0) / 1000).toFixed(1)}초) — ${p.url().slice(0, 120)}`
            )
        })
      }
      watchEnd(page)
      context.on("page", watchEnd)
      return { context, page }
    },
  }
  const ctx = fence(raw, stopper.signal, where)
  const t0 = Date.now()
  const loop = watchLoop()
  let timer
  let running
  try {
    running = mod.run(ctx)
    await Promise.race([
      running,
      new Promise((_, fail) => {
        timer = setTimeout(() => {
          stopper.abort()
          fail(new Error(`시간 초과 ${MODULE_TIMEOUT_MS}ms`))
        }, MODULE_TIMEOUT_MS)
      }),
    ])
    if (heavyMax.n > HEAVY_MAX)
      errors.push(
        `무거운 실시간 화면을 ${heavyMax.n}개 함께 살려 둠 — 한도 ${HEAVY_MAX}(CI 2코어에서 firefox 주 스레드 포화 · 다 쓴 문맥은 닫는다 · 검증기록 13 §11-11)`
      )
    if (errors.length) throw new Error(errors.join(" · "))
    return {
      ok: true,
      secs: (Date.now() - t0) / 1000,
      at: utc(t0),
      heavy: heavyMax.n,
    }
  } catch (e) {
    // 모듈이 던졌어도 페이지 사건 기록(죽음 · 저절로 닫힘 · 페이지 오류)을 함께 — 던진 까닭이 그 사건일 때가 많다
    // (고치기 전: 기록이 모듈이 통과할 때만 나와 CI 웹킷 47 「has been closed」에서 까닭이 빠짐 · 검증기록 13 §11-4)
    const seen = errors.join(" · ")
    const own = e instanceof Error && e.message === seen
    const focus = await focusSnapshot(contexts)
    // 던진 자리(모듈 파일의 줄) — 같은 꼴의 기다림이 여럿인 모듈에서 어느 것이 멈췄는지 가른다
    const frame = (e instanceof Error ? (e.stack ?? "") : "")
      .split("\n")
      .flatMap((l) => l.match(/\/e2e\/([^/]+\.mjs:\d+)/)?.[1] ?? [])
      .slice(0, 3)
      .join(" ← ")
    // 실패 글은 부르는 쪽이 쌓는다 — 커널 기록에 웹킷 segfault가 있으면 한 번 다시 돌리고 두 글을 함께 남긴다(kernel-log.mjs)
    return {
      ok: false,
      failure: `${where}: ${brief(e)}${frame ? ` · 던진 자리 ${frame}` : ""}${!own && seen !== "" ? ` · 페이지 사건: ${seen}` : ""}${focus ? ` · 그때 페이지: ${focus}` : ""} · ${loop.text()}`,
      where,
      from: t0,
      to: Date.now(),
      secs: (Date.now() - t0) / 1000,
      at: utc(t0),
      heavy: heavyMax.n,
    }
  } finally {
    clearTimeout(timer)
    loop.stop()
    for (const c of contexts) await c.close().catch(() => {})
    // 시간 초과로 끝났으면 모듈 함수가 정말 끝날 때까지 기다린다 — 끝나지 않으면 이 쌍(simulator)을 더 쓰지 않는다
    // (돌던 모듈이 다음 모듈의 서버를 바꿀 수 있음 — Playwright Test가 실패 뒤 워커를 새로 띄우는 것과 같은 뜻)
    if (
      stopper.signal.aborted &&
      running !== undefined &&
      !(await settlesWithin(running, FENCE_GRACE_MS))
    ) {
      pair.tainted = true
      failures.push(
        `${where}: 시간 초과 뒤 ${FENCE_GRACE_MS / 1000}초 안에 멈추지 않음 — 이 쌍의 남은 모듈은 돌리지 않음`
      )
    }
  }
}

const pairs = []
try {
  for (let i = 0; i < WORKERS; i++) pairs.push(await startPair({ app: APP }))
  for (const engine of ENGINES) {
    const start = Date.now()
    // 쌍(워커)마다 브라우저 하나 — Playwright Test의 워커 꼴(워커 프로세스마다 자기 브라우저). 한 브라우저를 함께 쓰면
    // 무거운 페이지(1,000대 axe)가 브라우저 프로세스를 붙잡아 다른 쌍의 시간 창 시험까지 늦췄다(검증기록 7)
    const browsers = await Promise.all(
      pairs.map(() => playwright[engine].launch())
    )
    const version = browsers[0].version()
    const skipped = []
    let passed = 0
    let total = 0
    const jobs = []
    for (const m of mods) {
      if (m.mod.only && m.mod.only !== engine) {
        skipped.push(m.file)
        continue
      }
      for (let round = 1; round <= REPEAT; round++) jobs.push([m, round])
    }
    let next = 0
    try {
      await Promise.all(
        pairs.map(async (pair, i) => {
          while (next < jobs.length && !pair.tainted) {
            const [m, round] = jobs[next++]
            total++
            const label = `  ${engine} ${m.file}${REPEAT > 1 ? ` #${round}` : ""}`
            const row = (r) =>
              `${r.ok ? "통과" : "실패"} ${r.secs.toFixed(1)}초(${r.at} UTC 시작 · 무거운 화면 최대 ${r.heavy})`
            let r = await runOne(pair, browsers[i], engine, m, round)
            // 브라우저 segfault(커널 기록)가 그 모듈이 돈 시간 안에 있을 때만 한 번 다시 — 앱 · 시험 실패는 다시 돌려 덮지 않는다
            // (검증기록 13 §11-14 · Playwright 신호가 없는 멈춤도 가름). 죽은 브라우저를 버리고 새로 띄운다
            const crashes =
              r.ok || pair.tainted
                ? []
                : webkitCrashDuring(engine, r.from, r.to, readKernelLog())
            if (crashes.length) {
              const first = r
              const evidence = crashes
                .map((c) => `${utc(c.at)} UTC ${c.text.slice(0, 110)}`)
                .join(" · ")
              // 이 모듈의 기록 줄 번호 — 다른 쌍이 기다리는 동안 더할 수 있어 push한 자리에서 잡는다
              const slot =
                retried.push(
                  `${first.where} — 브라우저 segfault(커널 기록: ${evidence}) — 첫 회 실패 글: ${first.failure}`
                ) - 1
              if (process.env.GITHUB_ACTIONS)
                console.log(
                  `::warning title=브라우저 segfault로 다시 돎::${first.where} — ${evidence}`
                )
              await browsers[i].close().catch(() => {})
              crashWindows.push({
                from: first.from,
                to: Date.now() + CRASH_GRACE_MS,
                slot,
              })
              browsers[i] = await playwright[engine].launch()
              r = await runOne(pair, browsers[i], engine, m, round)
              lines.push(
                `${label} 실패 ${first.secs.toFixed(1)}초(${first.at} UTC 시작 · 브라우저 segfault) → 다시 돎 ${row(r)}`
              )
              if (!r.ok)
                failures.push(
                  `${first.failure} · 브라우저 segfault(커널 기록: ${evidence}) 뒤 다시 돌려도 실패 — 둘째 회: ${r.failure}`
                )
            } else lines.push(`${label} ${row(r)}`)
            if (r.ok) passed++
            else if (!crashes.length) failures.push(r.failure)
          }
        })
      )
    } finally {
      for (const b of browsers) await b.close().catch(() => {})
    }
    // 모든 쌍을 더 쓸 수 없어 남은 모듈 — 통과로 세지 않고 실패로 적는다
    if (next < jobs.length) {
      const left = jobs.slice(next).map(([m]) => m.file)
      total += left.length
      failures.push(
        `[${engine}] 돌리지 않음 ${left.length}개(앞 모듈이 시간 초과 뒤 멈추지 않음): ${left.join(" · ")}`
      )
    }
    lines.push(
      `${engine} ${version} — ${passed}/${total} · ${Math.round((Date.now() - start) / 1000)}초${skipped.length ? `(크롬만 — 건너뜀 ${skipped.join(" · ")})` : ""}`
    )
  }
} catch (e) {
  failures.push(`실행 오류: ${brief(e)}`)
} finally {
  for (const p of pairs) await p.close().catch(() => {})
}

for (const u of unhandled) {
  const win = PAGE_CRASH.test(u.text)
    ? crashWindows.find((w) => u.at >= w.from && u.at <= w.to)
    : undefined
  // 다시 돈 기록 줄에 붙인다 — 새 줄로 더하면 머리 줄 「다시 돎 N」이 모듈 수와 어긋난다
  if (win) retried[win.slot] += ` · 첫 회가 남긴 ${u.text}(세지 않음)`
  else failures.push(u.text)
}

const secs = Math.round((Date.now() - started) / 1000)
const head = `흐름 엔진 셋 — apps/${APP}/e2e ${files.length}개 · 반복 ${REPEAT} · 동시 쌍 ${WORKERS} · ${secs}초${retried.length ? ` · 브라우저 segfault로 다시 돎 ${retried.length}` : ""}${skip.length ? `(뺌 — 다른 작업 몫: ${skip.join(" · ")})` : ""}`
if (notes.length) console.log(`시험 기록\n- ${notes.join("\n- ")}`)
if (retried.length)
  console.log(
    `브라우저 segfault로 다시 돈 모듈 ${retried.length}개(통과여도 숨기지 않음 · 검증기록 13 §11-14)\n- ${retried.join("\n- ")}`
  )
// 끝 코드는 exitCode로 — process.exit()는 파이프로 넘기는 중인 출력을 버린다(Node 문서 process.exit · 부하 10번 기록 끝이 잘린 적 있음)
if (failures.length) {
  console.error(
    `${head} 실패 ${failures.length}건\n${lines.join("\n")}\n- ${failures.join("\n- ")}`
  )
  process.exitCode = 1
} else console.log(`${head} 통과\n${lines.join("\n")}`)
