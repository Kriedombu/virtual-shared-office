// 키오스크가 쓰는 승인 값 — 근거는 docs/decisions.md D-010 5번 · 판정 표 11 「사람이 정할 것」(D-029 권고대로).
// 값을 바꾸려면 결정 기록부터 고친다. 서버 판정(길이 · 연장 횟수 · 만료)은 simulator가 따로 하고, 여기 값은 화면의 사전 표시에만 쓴다(KI 머리 「서버 판정이 기준」)

const SECOND = 1000
const MINUTE = 60 * SECOND

/** 즉시 예약 길이 둘(분) — D-010 5번 */
export const BOOK_MINUTES = [30, 60] as const
export type BookMinutes = (typeof BOOK_MINUTES)[number]
/** 연장 한 번(분) · 한 예약에 몇 번까지 — D-010 5번 */
export const EXTEND_MINUTES = 30
export const EXTEND_LIMIT = 2
/** 예약 제목 최대 글자 · 기본 제목은 messages(현장 예약) — 계약 KioskReservationInput */
export const TITLE_MAX = 40
/** 단말 토큰 수명 — D-010 5번(서버 시각을 어림하는 데만 씀: 받은 때 서버 시각 = 만료 − 이 값) */
export const TOKEN_TTL_MS = 15 * MINUTE
/** 만료 이만큼 전에 갱신 — D-010 5번 */
export const RENEW_BEFORE_MS = 2 * MINUTE
/** 손대지 않으면 처음 화면 · 입력 지움 — D-010 5번 */
export const IDLE_MS = 60 * SECOND
/** 예약 목록 다시 받기(체크인 · 상태 · 이 단말이 만든 것) — web W-3과 같은 2초(판정 표 09) */
export const POLL_MS = 2 * SECOND
/** 연장 「성공 + 경고」 — 연장 뒤 끝에서 다음 예약까지 이 안이면(사람이 정할 것 8번 권고 — D-010 4번 15분을 다시 씀) */
export const EXTEND_WARN_MS = 15 * MINUTE
/** 오늘 일정 칸에 한 번에 보이는 줄 — 1280×800 한 장에 40자 제목 줄이 드는 수(KI-47 넘침 · 정한 값 없음 — 협업 요청 후보). 넘치면 「그 뒤 n건」 한 줄 */
export const SCHEDULE_ROWS = 4
/** 띠 「곧 시작」 — 다음 예약이 이 안에 시작하면(정한 값 없음 — D-010 4번 15분을 다시 씀 · 협업 요청 후보) */
export const SOON_MS = 15 * MINUTE
