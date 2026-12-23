// 실행 진입점 — `pnpm --filter @vso/simulator start`
// 환경 변수: PORT(기본 8787) · HOST(기본 0.0.0.0) · TRUST_PROXY=1(앞단 프록시의 X-Forwarded-For를 믿음)
//   DEMO_MODE=1 — 공개 데모 배포는 이것을 켠다(데모 계정 · 체험 단말을 바꾸는 명령 403 DEMO_LOCKED — src/demo.ts · 판정 표 B-1)
//   REVIEW_MODE=1 — 검토 모드(시험 약속 /api/review/* · 시험 시계 · MOCK_SLOW_MS 늦춤 — 기본 600). 배포에서는 켜지 않는다(데모 모드와 함께 켜면 멈춤)
//   REVIEW_CLOCK_OFFSET_MS — 검토 모드에서만 · 시험 시계를 그만큼 옮겨 시작(멈췄다 다시 띄울 때 옮긴 시계를 넘김 · 일반 실행은 무시)
//   ALLOWED_ORIGINS — REST 허용 출처(쉼표 목록 · 와일드카드 없이). 없으면 CORS `*`(D-017) · 공개 배포는 Vercel 세 주소(render.yaml · 판정 표 13 DR-5)
//   읽는 곳은 src/config.ts 하나 — 값이 0 · 1이 아니면 시작에서 멈춘다
//   SELF_HEALTH=1 — 공개 배포(render.yaml)만: Render가 넣는 RENDER_EXTERNAL_URL로 14분마다 스스로 헬스체크(src/self-health.ts · D-078)
// 로그는 한 줄 JSON. 토큰 · 비밀번호 · 인증 머리글 · 등록 코드는 찍지 않는다(넘기지도 않는다)
import { loadConfig } from "./config.ts"
import { startSelfHealth } from "./self-health.ts"
import { startServer } from "./server.ts"

const log = (event: string, fields?: Record<string, unknown>) =>
  console.log(
    JSON.stringify({ at: new Date().toISOString(), event, ...fields })
  )
const server = await startServer({
  port: Number(process.env.PORT ?? 8787),
  host: process.env.HOST ?? "0.0.0.0",
  trustProxy: process.env.TRUST_PROXY === "1",
  log,
})
console.log(JSON.stringify({ event: "listening", port: server.port }))
// 실행 환경 한 줄(판정 표 13 DR-19 · DR-5 · 사람이 정할 것 7번) — 서버의 기본 시간대 · TZ 환경 변수가 있는지(값은 찍지 않음) · Node 판 · REST 허용 출처.
// 예약 시각 · 매일 04:00 되돌림은 이 시간대와 상관없이 Asia/Seoul로 센다(core 시간 규칙) — 배포 판에서 그것을 견줄 재료
console.log(
  JSON.stringify({
    event: "runtime",
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    tzEnv: process.env.TZ !== undefined,
    node: process.version,
    allowedOrigins: loadConfig().allowedOrigins ?? "*",
  })
)

// 서버가 뜬 뒤에 시작(자기 주소를 부르므로) — 켜지 않았으면 아무것도 하지 않음
const stopSelfHealth = startSelfHealth({ env: process.env, log })

const stop = () => {
  stopSelfHealth()
  void server.close().then(() => process.exit(0))
}
process.once("SIGINT", stop)
process.once("SIGTERM", stop)
