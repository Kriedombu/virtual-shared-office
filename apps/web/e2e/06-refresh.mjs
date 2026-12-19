// 판정 표 07 W1-22 — 1초마다 갱신(크롬 · 측정)
// 재는 법(0-나 5-14): 보조 줄 「마지막 갱신 hh:mm:ss」 글이 바뀐 뒤 requestAnimationFrame 안 requestAnimationFrame에서 performance.now()를 적는다 —
// 연속 30번 그려진 간격의 중앙값이 core REFRESH_MEDIAN_MIN_MS-REFRESH_MEDIAN_MAX_MS(사람이 정할 것 5번) 안 · 그동안 기기 표 「마지막 수신」도 바뀜
// 자리: 갱신 글은 제목 줄 meta(kriedombu-ui PageHead — 「p.kui-page-sub[data-num]」)에 있고 설명 한 줄(W1-53 — 같은 class · data-num 없음)에는 없다(D-034)
import {
  REFRESH_MEDIAN_MAX_MS,
  REFRESH_MEDIAN_MIN_MS,
} from "../../../packages/core/src/index.ts"

export const name = "W1-22 1초마다 갱신(측정)"
export const only = "chromium"

const INTERVALS = 30

export async function run(ctx) {
  const { page } = await ctx.open()
  await ctx.signIn(page, ctx.base, "operator")
  const firstRow = async () => (await ctx.deviceRows(page))[0]?.last
  const before = await firstRow()
  // ── 자리 — 헤더 meta에 갱신 글 · 설명 줄에는 없음 ──
  const head = await page.evaluate(() => {
    const h = document.querySelector("h1")?.closest("header, div")
    const subs = [
      ...(h?.parentElement ?? document).querySelectorAll("p.kui-page-sub"),
    ]
    return {
      meta: subs
        .filter((p) => p.hasAttribute("data-num"))
        .map((p) => p.textContent),
      desc: subs
        .filter((p) => !p.hasAttribute("data-num"))
        .map((p) => p.textContent),
    }
  })
  ctx.check(
    head.meta.length === 1 &&
      /^1초마다 갱신 · 마지막 갱신 \d{2}:\d{2}:\d{2}$/.test(head.meta[0]),
    `W1-22 갱신 글이 헤더 meta 자리에 없다 — meta ${JSON.stringify(head.meta)}`
  )
  ctx.check(
    head.desc.length === 1 && !head.desc[0].includes("마지막 갱신"),
    `W1-22 갱신 글이 설명 자리에 있다 — 설명 ${JSON.stringify(head.desc)}`
  )
  const marks = await page.evaluate(
    (n) =>
      new Promise((done, fail) => {
        const out = []
        const line = () =>
          /마지막 갱신 (\d{2}:\d{2}:\d{2})/.exec(
            document.body.textContent ?? ""
          )?.[1]
        let last = line()
        const timer = setTimeout(
          () => fail(new Error(`45초 안에 ${out.length}번만 그려짐`)),
          45_000
        )
        const obs = new MutationObserver(() => {
          const now = line()
          if (now === last) return
          last = now
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              out.push(performance.now())
              if (out.length === n + 1) {
                obs.disconnect()
                clearTimeout(timer)
                done(out)
              }
            })
          )
        })
        obs.observe(document.body, {
          subtree: true,
          childList: true,
          characterData: true,
        })
      }),
    INTERVALS
  )
  const gaps = marks
    .slice(1)
    .map((t, i) => t - marks[i])
    .sort((a, b) => a - b)
  const median = (gaps[INTERVALS / 2 - 1] + gaps[INTERVALS / 2]) / 2
  ctx.note(
    `W1-22 그려진 간격 ${INTERVALS}번 중앙값 ${median.toFixed(0)}ms · 최소 ${gaps[0].toFixed(0)} · 최대 ${gaps.at(-1).toFixed(0)} (허용 ${REFRESH_MEDIAN_MIN_MS}-${REFRESH_MEDIAN_MAX_MS})`
  )
  ctx.check(
    median >= REFRESH_MEDIAN_MIN_MS && median <= REFRESH_MEDIAN_MAX_MS,
    `W1-22 중앙값 ${median.toFixed(0)}ms가 ${REFRESH_MEDIAN_MIN_MS}-${REFRESH_MEDIAN_MAX_MS} 밖`
  )
  ctx.check(
    (await firstRow()) !== before,
    `W1-22 기기 표 마지막 수신이 그대로 ${before}`
  )
}
