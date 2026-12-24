// 누르기 전 자리 잡기(flow-helpers installSteadyClick)가 여러 번 옮겨 앉는 과녁을 끝 자리에서 누르는가 — 앱 밖 최소 재현.
// 27 W2-22 파이어폭스: 폭 셋을 돈 뒤 팝오버 카드가 두세 번 옮겨 앉고(옮김 사이 최대 85ms 멈춤) 「두 그림 연달아 같음」이 그 사이 멈춤을
// 끝으로 봐 Switch를 빗나감(CI 51478305485 · 맥 181번 중 1번 · 검증기록 08). 이 시험은 같은 꼴(85ms 간격으로 네 번 옮김)을 만들어
// 누름(pointerdown)이 마지막 자리 뒤 STEADY_STILL_MS가 지난 뒤 · 끝 자리에서 일어나는지 본다 — 옛 꼴(두 그림)은 옮김 도중에 누른다
import assert from "node:assert/strict"
import { test } from "node:test"

import { load } from "./flow-env.mjs"
import { installSteadyClick, STEADY_STILL_MS } from "./flow-helpers.mjs"

const MOVES = [
  [40, 284],
  [125, 330],
  [210, 300],
  [295, 340],
]

const PAGE = `<!doctype html><body style="margin:0;height:900px">
<button id="box" style="position:absolute;left:20px;top:300px;width:200px;height:24px">과녁</button>
<script>
window.log = { hits: 0, misses: 0, down: null, last: 0 }
box.addEventListener("click", () => log.hits++)
document.addEventListener("click", (e) => { if (e.target !== box) log.misses++ })
document.addEventListener("pointerdown", () => {
  log.down = { top: box.style.top, after: Math.round(performance.now() - log.last) }
}, { capture: true })
window.go = (moves) => {
  log.last = performance.now()
  for (const [at, top] of moves)
    setTimeout(() => { box.style.top = top + "px"; log.last = performance.now() }, at)
}
</script>`

test("여러 번 옮겨 앉는 과녁 — 마지막 자리에서 STEADY_STILL_MS 뒤에 누름", async () => {
  const chromium = await load("playwright", "chromium")
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({
      viewport: { width: 400, height: 900 },
    })
    installSteadyClick(page)
    await page.setContent(PAGE)
    await page.evaluate((m) => globalThis.go(m), MOVES)
    await page.locator("#box").click()
    const log = await page.evaluate(() => globalThis.log)
    assert.equal(
      log.down?.top,
      `${MOVES.at(-1)[1]}px`,
      `옮김 도중에 누름 — ${JSON.stringify(log)}`
    )
    assert.ok(
      log.down.after >= STEADY_STILL_MS,
      `마지막 옮김 뒤 ${log.down.after}ms에 누름(${STEADY_STILL_MS}ms 이상이어야)`
    )
    assert.deepEqual([log.hits, log.misses], [1, 0])
  } finally {
    await browser.close()
  }
})
