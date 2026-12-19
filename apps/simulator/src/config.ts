// 실행 설정 — 환경 변수에서 읽는다. 값이 틀리면 시작할 때 멈춘다(backend `src/config.ts` 꼴 — 잘못된 설정으로 돌다가 요청 중에 터지지 않게)
// - DEMO_MODE=1 — 공개 데모 배포. 시드 데모 계정 · 체험 단말을 바꾸는 동작을 403 DEMO_LOCKED로 막는다(src/demo.ts · 판정 표 B-1 · B-2)
// - REVIEW_MODE=1 — 검토 모드. 시험 약속(/api/review/* — 처음 상태로 · 시계)을 연다. 꺼져 있으면 그 주소는 없는 주소처럼 404(B-6 · B-7)
// - MOCK_SLOW_MS — 검토 모드에서만 읽는다(기본 600). 명령 응답을 그만큼 늦춘다(web `lib/mock/http.ts:77-83` · B-14)
// - REVIEW_CLOCK_OFFSET_MS — 검토 모드에서만 읽는다(기본 0). 시험 시계를 실제 시각에서 그만큼 옮겨 시작한다 — 실행기가 멈췄다 다시 띄울 때 옮긴 시계를 넘김(판정 표 09 「사람이 정할 것」 11번 [추가]). 일반 실행에서는 무시(정수가 아니면 검토 모드에서 시작을 멈춤)
// 데모 모드와 검토 모드는 함께 켜지 않는다 — 시험 약속(처음 상태로 · 시계)이 공개 주소에 열린다(backend `src/config.ts:241-245`)

export type Config = {
  readonly demoMode: boolean
  readonly reviewMode: boolean
  /** 명령 응답 늦춤(밀리초) — 검토 모드가 아니면 0 */
  readonly slowMs: number
  /** 시험 시계의 시작 옮김(밀리초) — 검토 모드가 아니면 0 */
  readonly reviewClockOffsetMs: number
}

/** 늦춤 기본값 — 처리 중 상태가 눈에 보이도록(web `lib/mock/http.ts:79`) */
export const SLOW_MS_DEFAULT = 600

/** 빈 글은 없는 것으로 */
const value = (v: string | undefined) =>
  v === undefined || v.trim() === "" ? undefined : v.trim()

function flag(env: NodeJS.ProcessEnv, name: string): boolean {
  const v = value(env[name]) ?? "0"
  if (v !== "0" && v !== "1")
    throw new Error(`${name}는 0 또는 1이어야 합니다: ${env[name]}`)
  return v === "1"
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const demoMode = flag(env, "DEMO_MODE")
  const reviewMode = flag(env, "REVIEW_MODE")
  if (demoMode && reviewMode)
    throw new Error(
      "DEMO_MODE=1과 REVIEW_MODE=1을 함께 켰습니다 — 검토 모드는 시험 약속(처음 상태로 · 시계)을 엽니다. 데모는 REVIEW_MODE를 끕니다"
    )
  // 원문처럼 숫자가 아니거나 음수면 기본값(web `lib/mock/http.ts:80-83`)
  const raw = Number(value(env.MOCK_SLOW_MS) ?? String(SLOW_MS_DEFAULT))
  const slowMs = !reviewMode
    ? 0
    : Number.isFinite(raw) && raw >= 0
      ? raw
      : SLOW_MS_DEFAULT
  const offsetText = value(env.REVIEW_CLOCK_OFFSET_MS) ?? "0"
  const offset = Number(offsetText)
  if (reviewMode && !Number.isSafeInteger(offset))
    throw new Error(
      `REVIEW_CLOCK_OFFSET_MS는 밀리초 정수여야 합니다: ${env.REVIEW_CLOCK_OFFSET_MS}`
    )
  const reviewClockOffsetMs = reviewMode ? offset : 0
  return { demoMode, reviewMode, slowMs, reviewClockOffsetMs }
}
