// 판정 표 11 KI-1 · KI-5 · KI-7(K-1에 로그인 칸 없음) · KI-23(체험 단말 저장소) · KI-25(글) · KI-28 · KI-30 · KI-33 · KI-36 6 — K-1 시작 · 체험 단말 꼴 둘(엔진 셋 +고정)
// KI-33 K-1 기본 배치 · 누른 단추 안 처리 중(/api/terminal/trial을 붙잡음) · KI-36 6 두 번 눌러도 요청 하나
// KI-28 문 앞 → K-2 「체험 단말로 시작했습니다. 회의실 B만 예약할 수 있습니다」 · 층 입구 → K-4(본문 kind) · 관리자 연산을 부르지 않음
// KI-1 셸(메뉴 없음 · 라이트 · roomy · 청록 · 모드 단추 없음 · 맨 위 · 맨 아래 줄 · 데모 안내 서랍 · K-2 · K-4에 제목 없음) · KI-5 모드 표시 · KI-30 데모용 글
import { readFileSync } from "node:fs"

export const name = "KI-1 · KI-28 · KI-33 K-1 시작 · 체험 단말 꼴 둘 · 셸"

const LIGHT_ACCENT = /--accent:\s*(#[0-9a-fA-F]{6})/
  .exec(
    readFileSync(
      new URL("../../../packages/config/theme.css", import.meta.url),
      "utf8"
    )
  )[1]
  .toLowerCase()

/** K-2 · K-4 공통 셸(KI-1 · KI-5 · KI-30) */
async function shellOf(page) {
  return page.evaluate(() => {
    const h = document.documentElement
    const t = (s) =>
      (document.querySelector(s)?.textContent ?? "").replace(/\s+/g, " ").trim()
    const box = (s) =>
      document.querySelector(s)?.getBoundingClientRect() ?? null
    const buttons = [...document.querySelectorAll("button")].map((b) =>
      (b.getAttribute("aria-label") ?? b.innerText ?? "").trim()
    )
    return {
      theme: h.getAttribute("data-theme"),
      density: h.getAttribute("data-density"),
      radius: h.getAttribute("data-radius"),
      accent: getComputedStyle(h)
        .getPropertyValue("--accent")
        .trim()
        .toLowerCase(),
      navs: document.querySelectorAll("nav, [data-slot='side-nav']").length,
      // 제목은 숨은 h1 하나뿐(보이는 화면 제목 없음 — 1px 이하 · 잘라 감춤)
      h1: [...document.querySelectorAll("h1")].map((h) => {
        const r = h.getBoundingClientRect()
        return {
          text: h.textContent?.trim(),
          shown: r.width > 1 && r.height > 1,
        }
      }),
      lead: t('[data-part="lead"]'),
      mode: t('[data-part="connection"]'),
      modeKind: document
        .querySelector('[data-part="connection"]')
        ?.getAttribute("data-mode"),
      clock: t('[data-part="clock"]'),
      lb: box('[data-part="lead"]'),
      mb: box('[data-part="connection"]'),
      cb: box('[data-part="clock"]'),
      top: box('[data-part="top-line"]'),
      bottom: box('[data-part="bottom-line"]'),
      strip: t('[data-part="shared-demo-strip"], [data-slot="banner"]'),
      trialNote: t('[data-part="trial-note"]'),
      body: (document.body.textContent ?? "").replace(/\s+/g, " "),
      buttons,
    }
  })
}

function checkShell(ctx, s, where) {
  ctx.check(s.theme === "light", `${where} KI-1 라이트 아님 — ${s.theme}`)
  ctx.check(
    s.density === "roomy",
    `${where} KI-1 밀도 ${s.density}(기대 roomy)`
  )
  ctx.check(s.radius === "base", `${where} KI-1 모서리 ${s.radius}`)
  ctx.check(
    s.accent === LIGHT_ACCENT,
    `${where} KI-1 강조색 ${s.accent} · 기대 ${LIGHT_ACCENT}(청록 theme.css)`
  )
  ctx.check(s.navs === 0, `${where} KI-1 메뉴가 있음(${s.navs})`)
  ctx.check(
    !s.buttons.some((b) => /화면 모드|다크|라이트/.test(b)),
    `${where} KI-1 모드 단추가 있음 — ${s.buttons.join(" · ")}`
  )
  ctx.check(
    s.h1.length === 1 && !s.h1[0].shown,
    `${where} KI-1 보이는 화면 제목이 있거나 숨은 h1이 하나가 아님 — ${JSON.stringify(s.h1)}`
  )
  ctx.check(s.lead.length > 0, `${where} KI-1 맨 위 줄 왼쪽 비어 있음`)
  ctx.check(
    s.modeKind === "server" && s.mode === "서버 연결",
    `${where} KI-5 모드 표시 「${s.mode}」(${s.modeKind})`
  )
  ctx.check(/^\d{2}:\d{2}$/.test(s.clock), `${where} KI-37 시각 「${s.clock}」`)
  ctx.check(
    s.lb && s.mb && s.cb && s.lb.right <= s.mb.left && s.mb.right <= s.cb.left,
    `${where} KI-5 맨 위 줄 차례(왼쪽 글 · 가운데 모드 · 오른쪽 시각) 아님`
  )
  ctx.check(
    s.body.includes("이 데모는 방문자가 함께 쓰는 한 공간입니다"),
    `${where} KI-1 맨 아래 함께 쓰는 데모 띠 없음`
  )
  ctx.check(
    s.top && s.bottom && s.top.bottom <= s.bottom.top,
    `${where} KI-1 맨 위 · 맨 아래 줄 차례`
  )
  ctx.check(
    s.trialNote === "체험 단말은 데모용 입구입니다",
    `${where} KI-30 맨 아래 체험 단말 글 「${s.trialNote}」`
  )
}

/**
 * 데모 안내 첫 안내(D2 — 둘러보기 D-077) — 시나리오 넷(지금 상태 · 현장 예약 · 입주자 웹 반영 · 더 보기 — apps/kiosk/src/frame/guide.ts · D-095) ·
 * 개발 기록 없음(D-065 — 판정 표 링크 · 판정 ID · 「확인할 것」) · 닫기. auto면 등록 · 체험 시작 직후 저절로 뜬 것(D-093)을 본다
 */
async function demoGuide(ctx, page, where, { auto = false } = {}) {
  const drawer = page.locator('[data-part="tour-card"]')
  if (auto)
    await ctx.waitFor(
      `${where} KI-1 체험 시작 뒤 데모 안내가 저절로 열림(D-093)`,
      async () => (await drawer.count()) > 0
    )
  else await page.locator('[data-part="demo-guide-open"]').click()
  await drawer.waitFor()
  const scenarios = await drawer
    .locator('[data-part="tour-scenarios"] [data-scenario]')
    .count()
  ctx.check(
    scenarios === 4,
    `${where} KI-1 데모 안내 시나리오 ${scenarios}(기대 4)`
  )
  const text = await drawer.innerText()
  const hrefs = await drawer
    .locator("a")
    .evaluateAll((els) => els.map((a) => a.getAttribute("href") ?? ""))
  ctx.check(
    !/판정 표|확인할 것|\b[A-Z]{1,2}\d?-\d+\b/.test(text) &&
      !hrefs.some((h) => /docs\/judgement|github\.com/.test(h)),
    `${where} KI-1 D-065 데모 안내에 개발 기록이 남음`
  )
  await ctx.closeDemoGuide(page)
}

export async function run(ctx) {
  // ── K-1(문 앞 크기) ──
  const { page } = await ctx.kioskOpen(ctx, "door")
  const trials = []
  const admin = []
  page.on("request", (r) => {
    const p = new URL(r.url()).pathname
    if (p === "/api/terminal/trial") trials.push(r.postData())
    if (p.startsWith("/api/admin")) admin.push(p)
  })
  await page.goto(`${ctx.base}/`)
  await ctx.waitStart(page)
  const k1 = await page.evaluate(() => {
    const root = document.querySelector('[data-part="start"]')
    const order = [
      ...root.querySelectorAll(
        'h1, [data-part="trial-door"], [data-part="trial-floor"], [data-part="start-divider"], [data-part="register-code"], [data-part="register-submit"], [data-part="start-notes"]'
      ),
    ].map((e) => e.getAttribute("data-part") ?? e.tagName.toLowerCase())
    return {
      h1: root.querySelector("h1")?.textContent?.trim(),
      text: (root.textContent ?? "").replace(/\s+/g, " "),
      order,
      inputs: [...root.querySelectorAll("input")].map((i) => i.type),
      // 보이는 글(단추 안 처리 중 글은 너비를 잡으려고 숨겨 둔 채 들어 있다)
      buttons: [...root.querySelectorAll("button")].map((b) =>
        b.innerText.trim()
      ),
      notes: [...root.querySelectorAll('[data-part="start-notes"] p')].map(
        (p) => p.textContent?.trim()
      ),
      // 안내 글 둘은 패널 밖 아래(FocusPage bottom — 장부 K-14)
      notesBelow:
        root.querySelector(
          '[data-slot="focus-bottom"] > [data-part="start-notes"], [data-slot="focus-bottom"] [data-part="start-notes"]'
        ) !== null,
      storage: sessionStorage.length + localStorage.length,
    }
  })
  ctx.check(k1.h1 === "키오스크 시작", `KI-33 제목 「${k1.h1}」`)
  ctx.check(
    k1.text.includes("이 기기를 키오스크로 등록합니다"),
    "KI-33 제목 아래 설명 한 줄(D3) 없음"
  )
  ctx.check(
    k1.order.join(" ") ===
      "h1 trial-door trial-floor start-divider register-code register-submit start-notes",
    `KI-33 차례 — ${k1.order.join(" ")}`
  )
  ctx.check(
    k1.notesBelow,
    "KI-30 안내 글이 패널 밖 아래(FocusPage bottom)가 아님"
  )
  ctx.check(
    k1.buttons.join(" · ") ===
      "문 앞 현황판으로 시작 · 층 입구 안내로 시작 · 등록",
    `KI-7 · KI-33 단추(데모 계정 단추 없음) — ${k1.buttons.join(" · ")}`
  )
  ctx.check(
    k1.inputs.length === 1 && k1.inputs[0] === "text",
    `KI-7 입력 칸은 등록 코드 하나(로그인 칸 없음) — ${k1.inputs.join(" · ")}`
  )
  ctx.check(
    k1.notes.join(" | ") ===
      "탭을 닫으면 다시 등록해야 합니다 | 체험 단말은 데모용 입구입니다. 실제 단말은 관리자 웹에서 발급한 등록 코드로 등록합니다",
    `KI-25 · KI-30 K-1 안내 글 — ${k1.notes.join(" | ")}`
  )
  await ctx.fixedSize(ctx, page, "KI-33 K-1", "door")

  // ── KI-33 처리 중 · KI-36 6 두 번 눌러도 요청 하나 ──
  const hold = await ctx.holdRoute(page, "**/api/terminal/trial")
  const door = page.locator('[data-part="trial-door"]')
  await door.dblclick()
  await ctx.waitFor("KI-33 누른 단추 안 처리 중 글", async () =>
    (await door.innerText()).includes("단말을 등록하는 중입니다")
  )
  ctx.check(
    await ctx.isLocked(page.locator('[data-part="trial-floor"]')),
    "KI-33 처리 중 다른 단추가 잠기지 않음"
  )
  await ctx.fixedSize(ctx, page, "KI-33 K-1 처리 중", "door")
  await hold.release()
  await ctx.waitKiosk(page)
  ctx.check(
    trials.length === 1,
    `KI-36 6 「문 앞 현황판으로 시작」 두 번 — 요청 ${trials.length}번(기대 1)`
  )
  ctx.check(
    JSON.parse(trials[0] ?? "{}").kind === "door",
    `KI-28 문 앞 본문 ${trials[0]}`
  )

  // ── KI-28 문 앞 → K-2 성공 + 경고 ──
  const started = await page.locator('[data-part="trial-started"]').innerText()
  ctx.check(
    started.includes(
      `체험 단말로 시작했습니다. ${ctx.TRIAL_ROOM.name}만 예약할 수 있습니다`
    ),
    `KI-28 성공 + 경고 — ${started}`
  )
  const dv = await ctx.doorView(page)
  ctx.check(dv.room === ctx.TRIAL_ROOM.name, `KI-28 K-2 방 「${dv.room}」`)
  const s2 = await shellOf(page)
  checkShell(ctx, s2, "K-2")
  ctx.check(
    s2.lead === "지원자 개인 데모",
    `KI-1 K-2 맨 위 줄 왼쪽 「${s2.lead}」`
  )
  await demoGuide(ctx, page, "K-2", { auto: true })
  const st2 = await ctx.kioskStorage(page)
  ctx.check(
    Object.keys(st2.local).length === 0 &&
      Object.keys(st2.session).length === 0 &&
      st2.cookies.length === 0 &&
      st2.dbs.length === 0,
    `KI-23 체험 단말 저장소가 비어 있지 않음 — ${JSON.stringify(st2)}`
  )
  await ctx.fixedSize(ctx, page, "KI-37 K-2(체험 시작)", "door", {
    oneScreen: true,
  })

  // ── KI-28 층 입구 → K-4 ──
  const f = await ctx.kioskOpen(ctx, "floor")
  const fTrials = []
  f.page.on("request", (r) => {
    const p = new URL(r.url()).pathname
    if (p === "/api/terminal/trial") fTrials.push(r.postData())
    if (p.startsWith("/api/admin")) admin.push(p)
  })
  await ctx.startTrial(f.page, ctx.base, "floor")
  ctx.check(
    fTrials.length === 1 && JSON.parse(fTrials[0]).kind === "floor",
    `KI-28 층 입구 본문 ${fTrials.join(" · ")}`
  )
  const fv = await ctx.floorView(f.page)
  ctx.check(fv.rows.length === 4, `KI-28 K-4 방 ${fv.rows.length}(기대 4)`)
  ctx.check(
    (await f.page.locator('[data-part="trial-started"]').count()) === 0,
    "KI-28 층 입구에 예약 안내(문 앞 글)가 보임"
  )
  const s4 = await shellOf(f.page)
  checkShell(ctx, s4, "K-4")
  ctx.check(/^3층 · /.test(s4.lead), `KI-62 K-4 맨 위 줄 왼쪽 「${s4.lead}」`)
  await demoGuide(ctx, f.page, "K-4")
  const st4 = await ctx.kioskStorage(f.page)
  ctx.check(
    Object.keys(st4.session).length === 0 &&
      Object.keys(st4.local).length === 0,
    `KI-23 체험 층 입구 저장소 — ${JSON.stringify(st4)}`
  )
  ctx.check(
    admin.length === 0,
    `KI-28 관리자 연산을 부름 — ${admin.join(" · ")}`
  )
  ctx.note(
    `KI-28 체험 시작 요청 문 앞 ${trials.length} · 층 입구 ${fTrials.length} · 관리자 연산 0`
  )
}
