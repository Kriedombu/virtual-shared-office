// 헬스체크 한 차례(D-080 Worker가 부름) — Cloudflare Workers 예약 실행(Cron Triggers `*/14 * * * *`)이 14분마다
// 로그인 없는 `GET <SERVER_URL>/api/demo-accounts`를 부른다. Render 무료 서버는 들어오는 요청이 15분 없으면 잠든다.
// GitHub 예약 실행(D-073)을 대신한다 — 사용자 「github 크레딧 없으니까 14분마다 도는 서버를 만들라고」(2026-12-23)
// - 잠든 서버도 깨운다(깨어나는 동안 1분 안팎 — 90초까지 기다림 · 두 번까지). 서버 스스로 헬스체크(D-078)는 깨어 있는 동안 몫
// - 주소는 wrangler.jsonc `vars.SERVER_URL`(scripts/deploy/targets.mjs와 같아야 함 — health-worker.test.mjs가 견줌)
// - 바깥에서 부를 주소는 두지 않는다(workers_dev · preview_urls 끔 — fetch는 404)
// - 결과는 Workers 로그에 한 줄 JSON(`health` — 차례 · 상태 · ms). 200이 아니면 예외로 끝내 Cloudflare 대시보드에 실패로 남김
export const PATH = "/api/demo-accounts"
export const TRIES = 2
export const WAIT_MS = 90_000

/** 한 차례 — 200이면 그 응답 상태, 끝까지 아니면 던짐 */
export async function ping(env, { fetchFn = fetch, log = console.log } = {}) {
  const url = new URL(PATH, env.SERVER_URL).toString()
  for (let i = 1; i <= TRIES; i++) {
    const started = Date.now()
    try {
      const res = await fetchFn(url, {
        signal: AbortSignal.timeout(WAIT_MS),
        headers: { "user-agent": "vso-health-worker" },
      })
      log(
        JSON.stringify({
          event: "health",
          try: i,
          status: res.status,
          ms: Date.now() - started,
        })
      )
      if (res.ok) return res.status
    } catch (error) {
      log(
        JSON.stringify({
          event: "health",
          try: i,
          error: error instanceof Error ? error.name : "unknown",
          ms: Date.now() - started,
        })
      )
    }
  }
  throw new Error(`health: ${url}가 ${TRIES}번 모두 200이 아님`)
}
