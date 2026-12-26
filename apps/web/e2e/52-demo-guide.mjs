// 판정 표 07 W1-52 · W1-62 — 데모 안내 둘러보기(스포트라이트 투어 · D-077 — 사용자 「오버레이가 뜨고 봐야하는 곳은 오버레이가 비어있고 옆에 설명이 뜨면」)
// 첫 안내(함께 쓰는 공간 · 시나리오 셋 · 되돌리는 법) → 시나리오 줄마다: 그 화면으로 앱 안 이동(페이지를 새로 부르지 않음) · 볼 곳만 밝히고 나머지는 어둡게 덮음 ·
//   밝힌 곳은 눌러 볼 수 있고 어두운 곳은 누름을 막음 · 설명 카드는 밝힌 곳 옆(가리지 않음 · 360은 아래에 붙임) · 단계가 바뀌면 카드로 초점(D-094) ·
//   「n / 10」 · 이전 · 다음 · 마치기 · 닫기 · Esc · 관리자 웹 · 키오스크 단계는 새 탭 링크(밝힐 곳 없음) · 일반 사용자에게 관리자 줄 안내 ·
//   볼 곳이 화면에 없으면 「그 화면으로 가기」 · 개발 기록 없음(D-065)
// W1-62(D-071): 「회의실 예약」 단계에만 「예시 보기」 → 예시 대화상자(GIF · 멈춤 ↔ 재생 · 움직임 줄이기면 멈춘 채 · Esc로 닫으면 둘러보기로 돌아옴)
export const name = "W1-52 · W1-62 데모 안내 둘러보기"

// 카드 이름은 단계 제목이라 단계마다 바뀜 — 표지로 찾음(관리자 22와 같음)
const card = (page) => page.locator('[data-part="tour-card"]')
const stepOf = (page) =>
  page.locator('[data-part="tour"]').getAttribute("data-tour-step")

const example = (page) =>
  page.getByRole("dialog", { name: "예시: 회의실 예약" })

/** 단계마다 가는 곳(주소) — 관리자 웹 · 키오스크는 이동하지 않음 */
const STEPS = [
  ["live-refresh", "/dashboard"],
  ["live-anomaly", "/dashboard"],
  ["live-ack", "/dashboard"],
  ["command-on", "/control?device=room-a-light-1"],
  ["command-timeout", "/control?device=room-a-light-1"],
  ["command-retry", "/control?device=room-a-light-1"],
  // 끊김은 도면 제어에서 걸고 곧바로 대시보드에서 봄(D-092) · 관리자 흐름은 관리자 웹으로 이어 봄(키오스크 줄은 운영자 · 일반 사용자 — D-095)
  ["live-drop", "/control?device=room-a-light-1"],
  ["live-drop-see", "/dashboard"],
  ["flow-book", "/rooms"],
  ["flow-admin", undefined],
]
/** 일반 사용자 차례 — 예약해야 그 방의 기기가 보임(apps/web/src/shell/guide.ts USER_SCENARIOS) */
const USER_STEPS = [
  ["flow-book", "/rooms"],
  ["live-refresh", "/dashboard"],
  ["live-anomaly", "/dashboard"],
  ["user-control", "/control"],
  ["flow-kiosk", undefined],
].map(([id]) => id)

/** 둘러보기 그림 — 밝힌 칸 · 짚은 요소 · 카드 · 초점 · 누름이 닿는 곳 */
function geometry(page) {
  return page.evaluate(() => {
    const tour = document.querySelector('[data-part="tour"]')
    const id = tour?.getAttribute("data-tour-step") ?? null
    const box = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { top: r.top, left: r.left, right: r.right, bottom: r.bottom }
    }
    const targets = [
      ...document.querySelectorAll(`[data-tour~="${id}"]`),
    ].filter((e) => {
      const r = e.getBoundingClientRect()
      return r.width > 0 && r.height > 0
    })
    const holeEl = document.querySelector('[data-part="tour-hole"]')
    const cardEl = document.querySelector('[data-part="tour-card"]')
    const hole = box(holeEl)
    const cardBox = box(cardEl)
    const target = box(targets[0])
    const inside = (p, b) =>
      b !== null &&
      p.x >= b.left &&
      p.x <= b.right &&
      p.y >= b.top &&
      p.y <= b.bottom
    // 짚은 요소마다 밝힌 칸 안 몫의 가운데를 누르면 그 요소에 닿음(관리자 22와 같은 판정 — 짚은 곳이 둘 이상이면 칸 한가운데는 둘 사이 빈 곳일 수 있음 · D-094)
    // · 밝힌 칸 밖(카드도 아닌 곳)을 누르면 어둡게 덮은 조각
    let reach = null
    if (hole !== null && targets.length > 0)
      reach = targets.every((t) => {
        const r = t.getBoundingClientRect()
        const l = Math.max(r.left, hole.left)
        const rt = Math.min(r.right, hole.right, innerWidth)
        const tp = Math.max(r.top, hole.top)
        const bt = Math.min(r.bottom, hole.bottom, innerHeight)
        if (rt <= l || bt <= tp) return false
        const el = document.elementFromPoint((l + rt) / 2, (tp + bt) / 2)
        return el !== null && t.contains(el)
      })
    const corners = [
      { x: 2, y: 2 },
      { x: innerWidth - 2, y: 2 },
      { x: 2, y: innerHeight - 2 },
      { x: innerWidth - 2, y: innerHeight - 2 },
    ].filter((p) => !inside(p, hole) && !inside(p, cardBox))
    const blocked = corners.every(
      (p) =>
        document.elementFromPoint(p.x, p.y)?.getAttribute("data-part") ===
        "tour-shade"
    )
    const active = document.activeElement
    // 볼 곳이 기기 카드(비모달 팝오버) 안 — 초점은 그 카드에(밖으로 옮기면 카드가 닫힘)
    const popover = targets[0]?.closest('[role="dialog"]') ?? null
    return {
      inPopover: popover !== null,
      focusInPopover: popover !== null && popover.contains(active),
      id,
      side: tour?.getAttribute("data-side") ?? null,
      hole,
      target,
      card: cardBox,
      measured: cardEl?.getAttribute("data-measured") === "true",
      reach,
      blocked: corners.length > 0 && blocked,
      // 초점은 카드(role=dialog · tabIndex -1) — 제목에 두면 누를 수 없는 제목에 초점 고리가 보였다(D-094 · 관리자 22와 같은 판정)
      focus: active !== null && cardEl !== null && active === cardEl,
      view: { width: innerWidth, height: innerHeight },
      path: location.pathname + location.search,
    }
  })
}

/** 밝힌 칸이 짚은 요소(화면 안으로 자른 크기)를 감싸는지 */
// 짚은 곳이 화면보다 길어 카드가 그 위에 놓이면 칸은 카드 위(32)에서 끊김(D-094 · 관리자 22와 같은 판정)
const covers = (outer, inner, view, card = null) => {
  if (outer === null || inner === null) return false
  const below =
    card !== null && card.top > inner.top && card.top < inner.bottom
      ? card.top - 32
      : Infinity
  return (
    outer.top <= Math.max(0, inner.top) + 1 &&
    outer.left <= Math.max(0, inner.left) + 1 &&
    outer.bottom >= Math.min(view.height, inner.bottom, below) - 1 &&
    outer.right >= Math.min(view.width, inner.right) - 1
  )
}
const overlaps = (a, b) =>
  a !== null &&
  b !== null &&
  a.left < b.right - 1 &&
  b.left < a.right - 1 &&
  a.top < b.bottom - 1 &&
  b.top < a.bottom - 1

/**
 * 카드가 밝힌 칸을 가렸을 때의 증거(CI 웹킷에서만 남 · 검증기록 13 §11-15) — 카드 자리는 placeCard(칸 · 카드 크기 · 간격)로 그린다.
 * 그린 값(인라인 style) · 실제 상자 · offset 크기 · 간격 토큰 · 움직임 · 화면 갱신(requestAnimationFrame)이 도는지를 한 줄로
 */
function placeEvidence(page) {
  return page.evaluate(async () => {
    const card = document.querySelector('[data-part="tour-card"]')
    const ring = document.querySelector('[data-part="tour-hole"]')
    const tour = document.querySelector('[data-part="tour"]')
    if (!card || !ring) return "카드 · 칸 없음"
    const cs = getComputedStyle(card)
    const r = card.getBoundingClientRect()
    let frames = 0
    const t0 = performance.now()
    await new Promise((done) => {
      const tick = () => {
        frames += 1
        if (performance.now() - t0 < 300) requestAnimationFrame(tick)
        else done()
      }
      requestAnimationFrame(tick)
      setTimeout(done, 600)
    })
    return JSON.stringify({
      side: tour?.getAttribute("data-side"),
      styleLeft: card.style.left,
      styleTop: card.style.top,
      rectLeft: r.left,
      rectWidth: r.width,
      offsetWidth: card.offsetWidth,
      offsetHeight: card.offsetHeight,
      ringStyle: `${ring.style.left} ${ring.style.top} ${ring.style.width} ${ring.style.height}`,
      gap: cs.getPropertyValue("--kui-k").trim(),
      position: cs.position,
      transform: cs.transform,
      transition: cs.transitionProperty + " " + cs.transitionDuration,
      animation: `${cs.animationName} ${cs.animationPlayState}`,
      framesIn300ms: frames,
      view: `${innerWidth}x${innerHeight}`,
    })
  })
}

/** 밝힌 칸이 짚은 요소를 감싸고 카드가 제자리를 잡을 때까지(스크롤 · 팝오버가 열리는 움직임 뒤) */
async function settled(ctx, page, id, what) {
  // 둘러보기가 볼 곳이 멈췄다고 판정할 때까지(Tour data-still) — 그 전에는 앞 단계 칸 · 카드 자리에 머물러, 앞 칸이 짚은 곳을 우연히 감싸도 자리 잡음이 아니다
  await page
    .locator('[data-part="tour"][data-still="true"]')
    .waitFor({ state: "attached" })
  await ctx.waitFor(`W1-52 ${what} ${id} 볼 곳 밝힘`, async () => {
    const g = await geometry(page)
    return g.id === id && g.measured && covers(g.hole, g.target, g.view, g.card)
  })
  // 카드 · 밝힌 칸 · 어두운 막의 옮김(app.css transition 0.2초)이 끝날 때까지 — 옮기는 도중 잠깐 멈춘 그림을 끝으로 보지 않게
  await ctx.motionDone(
    page,
    '[data-part="tour"]',
    `W1-52 ${what} ${id} 옮김 끝`
  )
  // 같은 그림이 두 번 이어지면 멈춘 것(부드러운 스크롤 · 위치 옮김 끝)
  let prev = ""
  await ctx.waitFor(`W1-52 ${what} ${id} 자리 멈춤`, async () => {
    const g = JSON.stringify(await geometry(page))
    const same = g === prev
    prev = g
    return same
  })
  return geometry(page)
}

/** 짚은 곳 안의 펼친 단추(aria-expanded · aria-controls)와 그 단추가 연 것 — 밝힌 칸이 짚은 곳보다 클 때의 증거 */
function expandedIn(page, id) {
  return page.evaluate((sel) => {
    const out = []
    for (const t of document.querySelectorAll(sel))
      for (const b of t.querySelectorAll(
        '[aria-expanded="true"][aria-controls]'
      )) {
        const c = document.getElementById(b.getAttribute("aria-controls"))
        const r = c?.getBoundingClientRect()
        out.push(
          `${b.tagName}[${b.getAttribute("data-part") ?? b.getAttribute("data-slot") ?? ""} haspopup=${b.getAttribute("aria-haspopup")}] 「${(b.textContent ?? "").trim().slice(0, 15)}」 → ${c?.getAttribute("data-slot") ?? c?.getAttribute("role") ?? c?.tagName} ${r ? `${Math.round(r.top)}-${Math.round(r.bottom)}` : ""} 안=${t.contains(c)}`
        )
      }
    return JSON.stringify(out)
  }, `[data-tour~="${id}"]`)
}

/** 다음 그림 둘 — 누름 · 휠이 화면에 닿은 뒤(팝오버가 닫혔다면 그 사이 그려짐) */
const twoFrames = (page) =>
  page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done))
      )
  )

/** 다음을 눌러 그 단계까지 */
async function stepTo(ctx, page, id, order = STEPS.map(([x]) => x)) {
  for (let i = 0; i < order.length + 1; i += 1) {
    const now = await stepOf(page)
    if (now === id) return
    // 옮겨 가는 도중의 카드를 누르면 포인터를 뗀 곳이 단추 밖이 되어 누름이 취소된다(Tour.tsx 주석 · 위 settled와 같은 까닭)
    await page
      .locator('[data-part="tour"][data-still="true"]')
      .waitFor({ state: "attached" })
    await ctx.motionDone(
      page,
      '[data-part="tour"]',
      `W1-52 ${now} 다음 누르기 전 옮김 끝`
    )
    await card(page)
      .locator('[data-part="tour-next"],[data-part="tour-start"]')
      .click()
    await ctx.waitFor(
      `W1-52 ${now} 다음 단계로`,
      async () => (await stepOf(page)) !== now
    )
  }
  throw new Error(`W1-52 ${id} 단계에 닿지 못함`)
}

/** 예시 대화상자 — 연 때 재생(움직임 줄이기면 멈춘 채) · 그림을 받음 · 멈춤 ↔ 재생 · Esc로 닫으면 둘러보기로 돌아옴 */
async function checkExample(ctx, page, { reduced }) {
  await card(page).locator('[data-part="guide-example-open"]').click()
  await example(page).waitFor()
  const img = example(page).locator("img")
  const media = async () =>
    img.evaluate((el) => ({
      src: new URL(el.currentSrc || el.src).pathname,
      alt: el.alt,
      loaded: el.complete && el.naturalWidth > 0,
    }))
  const toggle = example(page).locator('[data-part="guide-example-toggle"]')
  const want = (playing) => ({
    file: playing ? "/guide/flow-book.gif" : "/guide/flow-book.png",
    label: playing ? "멈춤" : "재생",
  })
  const expectState = async (playing, what) => {
    const w = want(playing)
    await ctx.waitFor(`W1-62 ${what} — ${w.file} 받음`, async () => {
      const m = await media()
      return m.src === w.file && m.loaded
    })
    const m = await media()
    ctx.check(m.alt.length > 0, `W1-62 ${what} 그림 대체 글이 비어 있음`)
    ctx.check(
      (await toggle.innerText()).trim() === w.label,
      `W1-62 ${what} 단추 글 「${(await toggle.innerText()).trim()}」(기대 「${w.label}」)`
    )
  }
  await expectState(
    !reduced,
    reduced ? "움직임 줄이기 — 멈춘 채 엶" : "연 때 재생"
  )
  if (!reduced) await ctx.wide(ctx, page, "W1-62 예시 대화상자")
  await toggle.click()
  await expectState(reduced, reduced ? "재생을 누름" : "멈춤을 누름")
  await toggle.click()
  await expectState(!reduced, "한 번 더 누름")
  await page.keyboard.press("Escape")
  await ctx.waitFor(
    "W1-62 Esc로 예시 대화상자 닫힘 · 둘러보기로 돌아옴",
    async () =>
      (await example(page).count()) === 0 &&
      (await card(page).count()) === 1 &&
      (await stepOf(page)) === "flow-book"
  )
}

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "admin")
  await page.evaluate(() => {
    window.__vsoNoReload = true
  })
  await ctx.recordTourMotion(page)
  await ctx.openDemoGuide(page)

  // ── 첫 안내 — 함께 쓰는 공간 · 시나리오 셋 · 되돌리는 법 · 화면 전체를 덮음 · 초점은 카드(D-094) · 개발 기록 없음(D-065) ──
  const intro = await geometry(page)
  ctx.check(
    intro.id === "intro" && intro.side === "center" && intro.hole === null,
    `W1-52 첫 안내 — 단계 ${intro.id} · 자리 ${intro.side} · 밝힌 칸 ${JSON.stringify(intro.hole)}`
  )
  ctx.check(intro.focus, "W1-52 첫 안내 — 초점이 카드에 없음")
  ctx.check(
    intro.blocked,
    `W1-52 첫 안내 — 어두운 곳이 누름을 막지 않음${intro.blocked ? "" : ` · 증거 ${await ctx.shadeEvidence(page)}`}`
  )
  await ctx.motionDone(page, '[data-part="tour"]', "W1-52 첫 안내 나타남 끝")
  {
    const bad = await ctx.tourMotionProblems(page, "intro")
    ctx.check(bad.length === 0, `W1-52 ${bad.join(" · ")}`)
  }
  const introText = await card(page).innerText()
  for (const want of [
    "① 실시간 관제",
    "② 명령 · 끊김과 실제 상태",
    "③ 입주자 웹 → 관리자 웹 → 키오스크 반영",
    "되돌리는 법",
  ])
    ctx.check(introText.includes(want), `W1-52 첫 안내에 「${want}」 없음`)
  await ctx.wide(ctx, page, "W1-52 첫 안내")

  // ── 시나리오 줄 열 — 다음을 눌러 끝까지 ──
  const seen = []
  const texts = []
  for (const [i, [id, path]] of STEPS.entries()) {
    await stepTo(ctx, page, id)
    if (path !== undefined)
      await ctx.waitFor(
        `W1-52 ${id} ${path}로 앱 안 이동`,
        async () =>
          (await page.evaluate(() => location.pathname + location.search)) ===
          path
      )
    const text = await card(page).innerText()
    texts.push(text)
    ctx.check(
      text.includes(`${i + 1} / ${STEPS.length}`),
      `W1-52 ${id} 카드에 「${i + 1} / ${STEPS.length}」 없음`
    )
    ctx.check(
      !text.includes("관리자로 들어가면"),
      `W1-52 관리자에게 ${id} 줄 안내가 보인다`
    )
    // 「다 봄」 체크 상자 · 판정 표 파일 링크를 두지 않는다(D-065) — 카드 글을 읽은 같은 단계에서 셈
    const marks = await card(page).evaluate((c) => ({
      boxes: c.querySelectorAll('input[type="checkbox"], [role="checkbox"]')
        .length,
      docs: [...c.querySelectorAll("a[href]")]
        .map((a) => a.getAttribute("href"))
        .filter((h) => /judgement|\.md([#?]|$)/.test(h)),
    }))
    ctx.check(
      marks.boxes === 0 && marks.docs.length === 0,
      `W1-52 ${id} 카드에 체크 상자 ${marks.boxes}개 · 판정 표 링크 ${marks.docs.join(" · ") || "0"}`
    )
    if (path === undefined) {
      // 앞 단계 자리에서 가운데로 옮겨 감 — 끝 자리(밝힌 칸 없음 · 가운데)가 될 때까지
      await ctx.waitFor(`W1-52 ${id} 가운데 카드로 옮김`, async () => {
        const x = await geometry(page)
        return x.hole === null && x.side === "center"
      })
      await ctx.motionDone(page, '[data-part="tour"]', `W1-52 ${id} 옮김 끝`)
      const g = await geometry(page)
      ctx.check(
        g.hole === null && g.side === "center" && g.blocked,
        `W1-52 ${id} — 밝힌 칸 ${JSON.stringify(g.hole)} · 자리 ${g.side}(웹 밖 단계는 가운데 카드)`
      )
      const a = card(page).locator('[data-part="tour-external"]')
      ctx.check(
        (await a.getAttribute("target")) === "_blank",
        `W1-52 ${id} 링크가 새 탭이 아님`
      )
      seen.push(`${id} 새 탭`)
      {
        const bad = await ctx.tourMotionProblems(page, id)
        ctx.check(bad.length === 0, `W1-52 ${bad.join(" · ")}`)
      }
    } else {
      const g = await settled(ctx, page, id, "1280")
      ctx.check(
        g.reach,
        `W1-52 ${id} 짚은 요소 가운데를 누르면 그 요소에 닿지 않음`
      )
      ctx.check(
        g.blocked,
        `W1-52 ${id} 어두운 곳이 누름을 막지 않음${g.blocked ? "" : ` · 증거 ${await ctx.shadeEvidence(page)}`}`
      )
      ctx.check(
        !overlaps(g.card, g.hole),
        `W1-52 ${id} 카드(${g.side})가 밝힌 곳을 가림 — 카드 ${JSON.stringify(g.card)} · 칸 ${JSON.stringify(g.hole)}${overlaps(g.card, g.hole) ? ` · 증거 ${await placeEvidence(page)}` : ""}`
      )
      // 초점은 카드(D-094) — 볼 곳이 기기 카드(비모달 팝오버) 안이면 그 카드에 남아도 됨(팝오버는 초점이 밖으로 나가면 닫혀 앱이 빼앗지 않음)
      ctx.check(
        g.focus || (g.inPopover && g.focusInPopover),
        `W1-52 ${id} 초점이 카드에도 볼 곳이 든 기기 카드에도 없음`
      )
      seen.push(`${id} ${g.side}`)
      {
        const bad = await ctx.tourMotionProblems(page, id)
        ctx.check(bad.length === 0, `W1-52 ${bad.join(" · ")}`)
      }
    }
    if (id === "live-refresh") await ctx.wide(ctx, page, "W1-52 볼 곳 밝힘")
    // W1-62 — 「회의실 예약」 단계에만 「예시 보기」
    const opens = await card(page)
      .locator('[data-part="guide-example-open"]')
      .count()
    ctx.check(
      opens === (id === "flow-book" ? 1 : 0),
      `W1-62 ${id} 「예시 보기」 ${opens}개`
    )
    if (id === "flow-book") await checkExample(ctx, page, { reduced: false })
  }
  const all = [introText, ...texts].join("\n")
  for (const [what, re] of [
    ["판정 표", /판정 표/],
    ["판정 ID", /\b[A-Z]{1,2}\d?-\d+\b/],
    ["확인할 것", /확인할 것/],
    ["다 봄", /다 봄/],
  ])
    ctx.check(!re.test(all), `W1-52 둘러보기에 개발 기록 「${what}」`)

  // 마지막 단계 — 「마치기」로 닫음 · 페이지를 새로 부르지 않았음
  const finish = card(page).locator('[data-part="tour-next"]')
  ctx.check(
    (await finish.innerText()).trim() === "마치기",
    `W1-52 마지막 단계 단추 「${(await finish.innerText()).trim()}」`
  )
  await ctx.motionDone(
    page,
    '[data-part="tour"]',
    "W1-52 마치기 누르기 전 옮김 끝"
  )
  await finish.click()
  // 이 탭에서 처음 닫으면 「데모 안내」 단추 자리를 짚는 한 장(D-094) → 확인
  await ctx.waitFor(
    "W1-52 마치기 뒤 단추 자리 안내",
    async () => (await stepOf(page).catch(() => null)) === "pointer"
  )
  await page.locator('[data-part="tour-pointer-ok"]').click()
  await card(page).waitFor({ state: "detached" })
  ctx.check(
    (await page.evaluate(() => window.__vsoNoReload === true)) === true,
    "W1-52 둘러보는 동안 페이지를 새로 불렀다"
  )
  // 「마치기」는 이 탭에서 닫을 뿐 — 오늘 하루 보지 않기 · 새 탭에서 다시 뜸은 04가 봄(D-092)

  // ── 이전 · 볼 곳이 없을 때 「그 화면으로 가기」 · Esc ──
  await page
    .getByRole("link", { name: "관제 대시보드", exact: true })
    .first()
    .click()
  await ctx.waitLive(page)
  await ctx.openDemoGuide(page)
  await stepTo(ctx, page, "live-anomaly")
  await card(page).locator('[data-part="tour-prev"]').click()
  await ctx.waitFor(
    "W1-52 이전 — 앞 단계로",
    async () => (await stepOf(page)) === "live-refresh"
  )
  await settled(ctx, page, "live-refresh", "이전")
  // 앱 안 이동으로 볼 곳이 없는 화면에 감 → 찾지 못함 안내 · 「그 화면으로 가기」로 돌아와 다시 밝힘
  await page.evaluate(() => {
    history.pushState(null, "", "/rooms")
    dispatchEvent(new Event("vso:navigate"))
  })
  const retry = card(page).locator('[data-part="tour-retry"]')
  await retry.waitFor()
  ctx.check(
    (await card(page).locator('[data-part="tour-missing"]').count()) === 1,
    "W1-52 볼 곳이 없는데 찾지 못함 안내가 없다"
  )
  await retry.click()
  await settled(ctx, page, "live-refresh", "그 화면으로 가기")
  ctx.check(
    (await card(page).locator('[data-part="tour-missing"]').count()) === 0,
    "W1-52 다시 밝혔는데 찾지 못함 안내가 남음"
  )
  await page.keyboard.press("Escape")
  await card(page).waitFor({ state: "detached" })

  // ── 기기 카드 단계 — 어두운 막을 누르거나 휠을 굴려도 기기 카드가 닫히지 않고 화면이 밀리지 않음 · 카드 안에서 연 목록까지 밝힘 · 창 크기를 바꾸면 따라감 ──
  {
    await ctx.openDemoGuide(page)
    await stepTo(ctx, page, "live-drop")
    const g = await settled(ctx, page, "live-drop", "기기 카드")
    const fold = page.locator('[data-part="fault-fold"]')
    const inside = (p, b) =>
      b !== null &&
      p.x >= b.left &&
      p.x <= b.right &&
      p.y >= b.top &&
      p.y <= b.bottom
    const spot = [
      { x: 5, y: g.view.height / 2 },
      { x: 5, y: 5 },
      { x: g.view.width - 5, y: g.view.height - 5 },
    ].find((p) => !inside(p, g.hole) && !inside(p, g.card))
    const scrollBefore = await page.evaluate(() => scrollY)
    await page.mouse.click(spot.x, spot.y)
    await page.mouse.move(spot.x, spot.y)
    await page.mouse.wheel(0, 600)
    await twoFrames(page)
    ctx.check(
      (await fold.count()) === 1 && (await stepOf(page)) === "live-drop",
      `W1-52 기기 카드 단계 — 어두운 막(${spot.x}, ${spot.y})을 누르자 기기 카드 ${await fold.count()}개 · 단계 ${await stepOf(page)}`
    )
    ctx.check(
      (await page.evaluate(() => scrollY)) === scrollBefore,
      "W1-52 기기 카드 단계 — 어두운 막 위 휠에 화면이 밀림"
    )
    // 카드 안 「장애 주입」을 펼치고 목록(Select)을 엶 — 목록은 본문 끝에 따로 그려져도 밝힌 칸 안
    await fold.locator("button").first().click()
    const trigger = fold.locator('button[aria-haspopup="listbox"]').first()
    await trigger.click()
    const list = page.locator('[data-slot="select-popover"]')
    await list.waitFor()
    await ctx.waitFor("W1-52 기기 카드 안에서 연 목록까지 밝힘", async () => {
      const [hole, box] = await Promise.all([
        geometry(page).then((x) => x.hole),
        list.evaluate((el) => {
          const r = el.getBoundingClientRect()
          return { top: r.top, left: r.left, right: r.right, bottom: r.bottom }
        }),
      ])
      return covers(hole, box, g.view)
    })
    await page.keyboard.press("Escape")
    await list.waitFor({ state: "detached" })
    // 창 크기를 바꾸면 밝힌 칸이 옮긴 짚은 곳을 따라감
    const { height: tall } = page.viewportSize()
    await page.setViewportSize({ width: 1000, height: 700 })
    const r = await settled(ctx, page, "live-drop", "창 크기 1000×700")
    ctx.check(
      covers(r.hole, r.target, r.view, r.card) && r.reach,
      `W1-52 창 크기를 바꾼 뒤 밝힌 칸 ${JSON.stringify(r.hole)} · 짚은 곳 ${JSON.stringify(r.target)}`
    )
    await page.setViewportSize({ width: 1280, height: tall })
    await ctx.closeDemoGuide(page)
  }

  // ── 360 — 카드는 위나 아래에 붙고 화면 안 · 밝힌 곳을 가리지 않음 ──
  const { height } = page.viewportSize()
  await page.setViewportSize({ width: 360, height })
  await ctx.openDemoGuide(page)
  for (const id of ["live-refresh", "command-on", "flow-book"]) {
    await stepTo(ctx, page, id)
    const g = await settled(ctx, page, id, "360")
    ctx.check(
      g.side === "dock" &&
        g.card.left >= 0 &&
        g.card.right <= g.view.width &&
        g.card.bottom <= g.view.height,
      `W1-52 360 ${id} 카드 ${g.side} ${JSON.stringify(g.card)}(위나 아래에 붙어 화면 안이어야 함)`
    )
    ctx.check(
      !overlaps(g.card, g.hole),
      `W1-52 360 ${id} 카드가 밝힌 곳을 가림 — 칸 ${JSON.stringify(g.hole)} · 카드 ${JSON.stringify(g.card)}${overlaps(g.card, g.hole) ? ` · 증거 ${await placeEvidence(page)}` : ""}`
    )
    ctx.check(
      g.reach,
      `W1-52 360 ${id} 밝힌 칸 가운데가 짚은 요소에 닿지 않음${
        g.reach
          ? ""
          : ` — 칸 ${JSON.stringify(g.hole)} · 짚은 곳 ${JSON.stringify(g.target)} · 카드 ${JSON.stringify(g.card)} · 가운데 ${await page.evaluate(
              ([h]) => {
                const el = document.elementFromPoint(
                  (h.left + h.right) / 2,
                  (h.top + h.bottom) / 2
                )
                return el === null
                  ? "없음"
                  : `${el.tagName}[${el.getAttribute("data-part") ?? el.getAttribute("data-slot") ?? el.className}] 「${(el.textContent ?? "").trim().slice(0, 20)}」`
              },
              [g.hole]
            )} · scrollY ${await page.evaluate(() => scrollY)} · 펼친 단추 ${await expandedIn(page, id)}`
      }`
    )
    // 둘러보는 동안 페이지 스크롤 잠금 — 360은 페이지가 스크롤되는 폭. 어두운 막 위 휠 · 키 스크롤에 화면이 밀리지 않음
    const free = [
      { x: 4, y: 4 },
      { x: g.view.width - 4, y: 4 },
      { x: 4, y: g.view.height - 4 },
    ].find(
      (p) =>
        !(
          g.hole !== null &&
          p.x >= g.hole.left &&
          p.x <= g.hole.right &&
          p.y >= g.hole.top &&
          p.y <= g.hole.bottom
        ) &&
        !(
          p.x >= g.card.left &&
          p.x <= g.card.right &&
          p.y >= g.card.top &&
          p.y <= g.card.bottom
        )
    )
    const room = await page.evaluate(
      () => document.documentElement.scrollHeight - innerHeight
    )
    if (free !== undefined && room > 0) {
      const y0 = await page.evaluate(() => scrollY)
      await page.mouse.move(free.x, free.y)
      await page.mouse.wheel(0, 500)
      await twoFrames(page)
      const y1 = await page.evaluate(() => scrollY)
      ctx.check(
        y1 === y0,
        `W1-52 360 ${id} 둘러보는 동안 어두운 막 위 휠에 화면이 밀림(${y0} → ${y1} · 남은 스크롤 ${room})`
      )
      seen.push(`360 ${id} 스크롤 잠금`)
    }
  }
  await ctx.closeDemoGuide(page)
  await page.setViewportSize({ width: 1280, height })

  // ── 일반 사용자 — 예약부터 자기 줄만(관리자 줄은 보이지 않음 — D-092 · D-095) ──
  const { page: user } = await ctx.open()
  await ctx.signIn(user, ctx.base, "user")
  await ctx.openDemoGuide(user)
  for (const [i, id] of USER_STEPS.entries()) {
    await stepTo(ctx, user, id, USER_STEPS)
    const text = await card(user).innerText()
    ctx.check(
      text.includes(`${i + 1} / ${USER_STEPS.length}`),
      `W1-52 일반 사용자 ${id} 카드에 「${i + 1} / ${USER_STEPS.length}」 없음`
    )
  }
  ctx.check(
    (await card(user).locator('[data-part="tour-next"]').innerText()).trim() ===
      "마치기",
    "W1-52 일반 사용자 — 키오스크 반영이 마지막 단계가 아님"
  )
  await ctx.wide(ctx, user, "W1-52 일반 사용자 안내")
  await user.context().close()

  // ── W1-62 움직임 줄이기 — 예시를 멈춘 채로 엶 ──
  const { page: calm } = await ctx.open({ reducedMotion: "reduce" })
  await ctx.signIn(calm, ctx.base, "user")
  await ctx.openDemoGuide(calm)
  await stepTo(ctx, calm, "flow-book")
  await checkExample(ctx, calm, { reduced: true })
  await calm.context().close()

  ctx.note(
    `W1-52 둘러보기 ${STEPS.length}단계 — ${seen.join(" · ")} · 처음 제자리 · 앞 자리에서 한 번에 옮김 · 막 누름 · 휠에 기기 카드 남음 · 연 목록까지 밝힘 · 창 크기 따라감 · 360 아래 붙임 · 이전 · 찾지 못함 → 그 화면으로 · Esc · 예시 GIF(멈춤 · 재생 · 움직임 줄이기)`
  )
}
