// 실행 진입점 — `pnpm --filter @vso/simulator start`
// 환경 변수: PORT(기본 8787) · HOST(기본 0.0.0.0) · TRUST_PROXY=1(앞단 프록시의 X-Forwarded-For를 믿음)
//   DEMO_MODE=1 — 공개 데모 배포는 이것을 켠다(데모 계정 · 체험 단말을 바꾸는 명령 403 DEMO_LOCKED — src/demo.ts · 판정 표 B-1)
//   REVIEW_MODE=1 — 검토 모드(시험 약속 /api/review/* · 시험 시계 · MOCK_SLOW_MS 늦춤 — 기본 600). 배포에서는 켜지 않는다(데모 모드와 함께 켜면 멈춤)
//   REVIEW_CLOCK_OFFSET_MS — 검토 모드에서만 · 시험 시계를 그만큼 옮겨 시작(멈췄다 다시 띄울 때 옮긴 시계를 넘김 · 일반 실행은 무시)
//   읽는 곳은 src/config.ts 하나 — 값이 0 · 1이 아니면 시작에서 멈춘다
// 로그는 한 줄 JSON. 토큰 · 비밀번호 · 인증 머리글 · 등록 코드는 찍지 않는다(넘기지도 않는다)
import { startServer } from "./server.ts"

const server = await startServer({
  port: Number(process.env.PORT ?? 8787),
  host: process.env.HOST ?? "0.0.0.0",
  trustProxy: process.env.TRUST_PROXY === "1",
  log: (event, fields) =>
    console.log(
      JSON.stringify({ at: new Date().toISOString(), event, ...fields })
    ),
})
console.log(JSON.stringify({ event: "listening", port: server.port }))

const stop = () => {
  void server.close().then(() => process.exit(0))
}
process.once("SIGINT", stop)
process.once("SIGTERM", stop)
