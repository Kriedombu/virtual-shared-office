// 실행 진입점 — `pnpm --filter @vso/simulator start`
// 환경 변수: PORT(기본 8787) · HOST(기본 0.0.0.0) · TRUST_PROXY=1(앞단 프록시의 X-Forwarded-For를 믿음)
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
