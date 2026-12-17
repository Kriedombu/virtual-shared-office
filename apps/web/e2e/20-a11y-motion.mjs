// 판정 표 07 W1-10 12 · W1-47 12 · 13 — 320 폭 · 확대 200% · 글자만 크게 · 움직임 줄이기(엔진 셋)
// 12 320 폭 · 확대 200%(창 1280의 200% = CSS 폭 640) · 글자만 크게(뿌리 글자 200%)에서 가로 스크롤 없음 — S-1 · W-1
// 13 움직임 줄이기(reducedMotion)에서 1초 갱신 때 시간으로 도는 애니메이션 · 전환이 1ms 이상인 것이 없음(깜박이지 않음)
//   움직임 줄이기는 전환을 0.01ms로 줄이는 꼴이라(업계 관례) 그것은 셈하지 않는다 · 스크롤로만 움직이는 것(ScrollTimeline — 스크롤 그림자)도 셈하지 않는다
// 다크 · 고대비 · 아이폰 사파리는 사람(판정 표 증거 칸)
export const name = "W1-10 · W1-47 320 폭 · 200% · 움직임 줄이기"

async function sizes(ctx, page, where) {
  await ctx.layout3(page, `${where} 320 폭 · 확대 200%`, [320, 640])
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"))
  try {
    await ctx.layout3(page, `${where} 글자만 200%`, [360, 768, 1280])
  } finally {
    await page.evaluate(() => (document.documentElement.style.fontSize = ""))
  }
}

export async function run(ctx) {
  const { page } = await ctx.open({ reducedMotion: "reduce" })
  await page.goto(`${ctx.base}/`)
  await page.getByRole("button", { name: "관리자로 들어가기" }).waitFor()
  await sizes(ctx, page, "W1-10 12 S-1")
  await ctx.signIn(page, ctx.base, "admin")
  await sizes(ctx, page, "W1-47 12 W-1")

  // ── 13 움직임 줄이기 — 갱신 10번 동안 도는 애니메이션 수 ──
  const running = await page.evaluate(
    () =>
      new Promise((done) => {
        let seen = 0
        let max = 0
        const names = new Set()
        const obs = new MutationObserver(() => {
          const live = document
            .getAnimations()
            .filter(
              (a) =>
                a.playState === "running" &&
                a.timeline instanceof DocumentTimeline &&
                Number(a.effect?.getComputedTiming().duration) >= 1
            )
          for (const a of live)
            names.add(
              `${a.animationName ?? a.transitionProperty} ${a.effect?.getComputedTiming().duration}ms`
            )
          max = Math.max(max, live.length)
          if (++seen >= 10) {
            obs.disconnect()
            done({ max, names: [...names] })
          }
        })
        obs.observe(document.querySelector("main") ?? document.body, {
          subtree: true,
          characterData: true,
          childList: true,
        })
      })
  )
  ctx.check(
    running.max === 0,
    `W1-47 13 움직임 줄이기인데 애니메이션 ${running.max}개 — ${running.names.join(" · ")}`
  )
}
