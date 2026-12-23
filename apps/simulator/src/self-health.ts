// 공개 서버 스스로 헬스체크(D-078) — Render 무료 웹 서비스는 들어오는 요청이 15분 없으면 잠든다.
// GitHub 예약 실행(D-073 · `.github/workflows/health-check.yml`)이 몇 시간씩 한 번도 돌지 않아(협업 요청 C-82 — 예약 차례 일곱 번에 0번)
// 서버가 자기 공개 주소로 14분마다 로그인 없는 `GET /api/demo-accounts`를 부른다(사용자 「14분마다 호출하는 api를 만들면 되잖아」 · 2026-12-23).
// - 공개 주소는 Render가 웹 서비스에 넣어 주는 RENDER_EXTERNAL_URL — 앞단(Render 프록시)을 거쳐 들어오는 요청이라 「들어오는 요청」으로 센다.
//   localhost로 부르면 앞단을 거치지 않아 잠들기 시계를 되돌리지 못한다
// - 켜는 조건: SELF_HEALTH=1 이고 RENDER_EXTERNAL_URL이 있을 때만(render.yaml). 로컬 · 시험 · 검토 모드에서는 돌지 않는다
// - 서버가 다시 뜨면(Render가 언제든 다시 띄울 수 있음) 시작과 함께 다시 돈다. 잠든 서버를 깨우지는 못한다 — 깨우는 몫은 Cloudflare Worker 예약(D-080)
// - 결과는 한 줄 JSON(`self-health` — 상태 · 걸린 시간). 실패해도 던지지 않는다(서버를 멈추지 않음)
// 주기 요청은 이 파일과 Cloudflare Worker 헬스체크(scripts/deploy/health-worker/) 둘뿐 — `scripts/checks/check-wake.mjs`가 막는다
export const SELF_HEALTH_MS = 14 * 60 * 1000
/** 한 번 부를 때 기다리는 끝(다음 차례보다 훨씬 짧게) */
export const SELF_HEALTH_TIMEOUT_MS = 30_000
export const SELF_HEALTH_PATH = "/api/demo-accounts"

type Env = Readonly<Record<string, string | undefined>>
type Log = (event: string, fields: Record<string, unknown>) => void
type Timers = {
  readonly setInterval: (fn: () => void, ms: number) => unknown
  readonly clearInterval: (handle: unknown) => void
}

/** 부를 주소 — 켜지 않았으면 undefined. SELF_HEALTH가 0 · 1이 아니면 시작에서 멈춘다(config.ts와 같은 규칙) */
export function selfHealthTarget(env: Env): string | undefined {
  const flag = env.SELF_HEALTH
  if (flag !== undefined && flag !== "" && flag !== "0" && flag !== "1")
    throw new Error(`SELF_HEALTH는 0 또는 1이어야 합니다: ${flag}`)
  const base = env.RENDER_EXTERNAL_URL
  if (flag !== "1" || base === undefined || base === "") return undefined
  return new URL(SELF_HEALTH_PATH, base).toString()
}

/** 켜져 있으면 14분마다 부르기 시작 — 멈추는 함수를 돌려준다(꺼져 있으면 아무것도 하지 않는 함수) */
export function startSelfHealth({
  env,
  log,
  fetchFn = fetch,
  timers = { setInterval, clearInterval } as Timers,
}: {
  readonly env: Env
  readonly log: Log
  readonly fetchFn?: typeof fetch
  readonly timers?: Timers
}): () => void {
  const target = selfHealthTarget(env)
  if (target === undefined) return () => {}
  const once = async () => {
    const started = Date.now()
    try {
      const res = await fetchFn(target, {
        signal: AbortSignal.timeout(SELF_HEALTH_TIMEOUT_MS),
      })
      log("self-health", { status: res.status, ms: Date.now() - started })
    } catch (error) {
      log("self-health", {
        error: error instanceof Error ? error.name : "unknown",
        ms: Date.now() - started,
      })
    }
  }
  log("self-health-start", { everyMs: SELF_HEALTH_MS })
  const handle = timers.setInterval(() => void once(), SELF_HEALTH_MS)
  return () => timers.clearInterval(handle)
}
