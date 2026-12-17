// 데모 모드(DEMO_MODE=1) — 공개 데모에서 막을 동작(backend `src/demo.ts` 꼴 · 판정 표 B-1-B-3)
// 데모 계정 · 체험 단말은 여러 방문자가 함께 쓴다 — 다음 방문자를 막을 수 있는 동작만 403 DEMO_LOCKED(공통 코드),
// 나머지(예약을 먼 미래까지 잡기 등)는 매일 04:00 · 「처음 상태로」 되돌림에 맡긴다(B-3)
// 데모가 아니면(DEMO_MODE 없음 · 0) 아무것도 막지 않는다
import { loadConfig } from "./config.ts"
import { ACCOUNTS, TERMINALS } from "./seed.ts"
import type { Terminal } from "./store.ts"

/** 시드 데모 계정 셋 — 역할 · 구역을 바꾸면 다음 방문자의 데모가 달라진다 */
export const DEMO_ACCOUNT_IDS: ReadonlySet<string> = new Set(
  ACCOUNTS.map((a) => a.userId)
)
/** 시드 체험 단말 — 해지 · 다시 내주기를 하면 다음 방문자가 체험 단말로 시작하지 못한다 */
export const DEMO_TERMINAL_IDS: ReadonlySet<string> = new Set(
  TERMINALS.filter((t) => t.trial).map((t) => t.terminalId)
)

const { demoMode } = loadConfig()

/** 데모 모드인가(프로세스 설정 — 불러올 때 한 번 읽는다). 서버 옵션 `demo`의 기본값 */
export const isDemo = () => demoMode

/** 이 계정이 데모 모드에서 잠긴 시드 데모 계정인가 — demo가 거짓이면 언제나 false */
export const isDemoAccount = (demo: boolean, userId: string) =>
  demo && DEMO_ACCOUNT_IDS.has(userId)

/** 이 단말이 데모 모드에서 잠긴 체험 단말인가 — demo가 거짓이면 언제나 false */
export const isDemoTerminal = (demo: boolean, t: Terminal | undefined) =>
  demo && t !== undefined && t.trial && DEMO_TERMINAL_IDS.has(t.terminalId)
