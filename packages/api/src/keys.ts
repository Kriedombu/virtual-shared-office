// 조회 키 — TanStack Query 캐시의 이름(판정 표 05 A-12). 같은 입력이면 같은 키 · 다른 입력이면 다른 키
// 맨 앞은 「vso」 · 둘째는 주체 범위(사람 계정 · 단말 — 주체가 바뀌면 캐시가 섞이지 않게) · 인증이 없는 조회는 「public」
// React 없음 — 모바일도 이 키로 자기 훅을 만든다(플랜 2장 3번)

const ROOT = "vso"

export const queryKeys = {
  /** 그 주체의 조회 모두(처음 상태로 뒤 무효) */
  all: (scope: string) => [ROOT, scope] as const,
  /** 데모 계정(인증 없음) */
  demoAccounts: () => [ROOT, "public", "demoAccounts"] as const,
  /** 전체 상태 */
  state: (scope: string) => [ROOT, scope, "state"] as const,
  /** 예약 목록 */
  reservations: (scope: string) => [ROOT, scope, "reservations"] as const,
  /** 관리자 — 계정 */
  adminAccounts: (scope: string) => [ROOT, scope, "admin", "accounts"] as const,
  /** 관리자 — 단말 */
  adminTerminals: (scope: string) =>
    [ROOT, scope, "admin", "terminals"] as const,
  /** 관리자 — 서버 상태(열린 연결 — 계약 1.7.0) */
  adminStatus: (scope: string) => [ROOT, scope, "admin", "status"] as const,
  /** 장애 주입 화면 */
  faults: (scope: string) => [ROOT, scope, "faults"] as const,
  /** 이상 기록(계약 1.6.0 — 판정 표 05 A-25) */
  anomalies: (scope: string) => [ROOT, scope, "anomalies"] as const,
  /** 자동화 규칙(계약 1.9.0 — 판정 표 18) */
  rules: (scope: string) => [ROOT, scope, "rules"] as const,
  /** 승인형 제안(계약 1.10.0 — 판정 표 19) */
  suggestions: (scope: string) => [ROOT, scope, "suggestions"] as const,
  /** 오늘 회의실 사용(계약 1.11.0 — 판정 표 05 A-27) */
  todayUsage: (scope: string) => [ROOT, scope, "usage", "today"] as const,
  /** 관리자 — 제어 기록(계약 1.11.0 — 판정 표 05 A-27) */
  controlLog: (scope: string) => [ROOT, scope, "admin", "controlLog"] as const,
}

export type QueryKeyName = keyof typeof queryKeys
