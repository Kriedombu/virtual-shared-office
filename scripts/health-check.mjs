// 공개 모의 기기 서버 헬스체크 — 14분마다 불러 무료 서버(Render)가 잠들지 않게 한다(D-073 · 판정 표 13 DR-7 바뀜)
// Render 무료는 들어오는 요청이 15분 없으면 잠들고, 깨어나는 동안 첫 화면이 1분 안팎 기다린다 → 사용자 지시(2026-12-23)로 깨워 둔다
// 부르는 곳: `.github/workflows/health-check.yml`(예약 실행 `*/14 * * * *` · 손으로 `workflow_dispatch`) — 잠든 서버를 깨우는 몫.
// 깨어 있는 동안의 14분은 서버 스스로(`apps/simulator/src/self-health.ts` · D-078 — GitHub 예약이 몇 시간씩 빠져 더함). 그 밖의 주기 요청은 `check:wake`가 막는다
// 부르는 주소: 로그인 없이 부를 수 있는 `GET /api/demo-accounts`(계약 operationId listDemoAccounts — 계약을 바꾸지 않음)
// 무료 시간: 워크스페이스마다 달마다 750시간(달 1일에 다시 채움 · 남은 시간 이월 없음) — 서비스 하나를 한 달 깨워 두면 720-744시간(README)
// 결과: 200이면 0 · 아니면 1(깨어나는 중이면 90초까지 기다리고 두 번 더 부름). 서버 주소는 targets.mjs 한 곳에서
import { SERVER_URL } from "./deploy/targets.mjs"

const URL_ = `${SERVER_URL}/api/demo-accounts`
const TRIES = 3

for (let i = 1; i <= TRIES; i++) {
  const started = Date.now()
  try {
    const res = await fetch(URL_, { signal: AbortSignal.timeout(90_000) })
    const ms = Date.now() - started
    console.log(`health-check ${i}/${TRIES}: HTTP ${res.status} · ${ms}ms`)
    if (res.ok) process.exit(0)
  } catch (error) {
    console.log(
      `health-check ${i}/${TRIES}: ${error.name} · ${Date.now() - started}ms`
    )
  }
}
console.error(`health-check: ${URL_}가 ${TRIES}번 모두 200이 아님`)
process.exit(1)
