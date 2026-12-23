// 공개 모의 기기 서버 헬스체크 Worker(D-080) — Cloudflare Workers 예약 실행(Cron Triggers `*/14 * * * *`)이 14분마다 부른다(설명은 ping.mjs)
// 이 시작 모듈은 기본 export 하나만 둔다 — Workers 실행 환경은 시작 모듈의 이름 붙은 export를 모두 진입점으로 읽어
// 상수 · 함수를 내보내면 시작하지 못한다(로컬 workerd에서 「Incorrect type for map entry 'PATH'」 — 2026-12-23)
import { ping } from "./ping.mjs"

export default {
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(ping(env))
  },
  async fetch() {
    return new Response("Not Found", { status: 404 })
  },
}
