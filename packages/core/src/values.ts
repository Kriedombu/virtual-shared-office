// 승인된 값 — 근거와 승인은 docs/decisions.md D-010. 값을 바꾸려면 결정 기록부터 고친다

const SECOND = 1000
const MINUTE = 60 * SECOND

/** 명령 접수를 기다리는 시간(보냄 → 접수됨) */
export const ACCEPT_TIMEOUT_MS = 3 * SECOND
/** 기기 응답을 기다리는 시간(접수됨 → 응답 성공) */
export const DEVICE_RESPONSE_TIMEOUT_MS = 5 * SECOND
/** 반영 확인을 기다리는 시간(응답 성공 → 반영 확인) */
export const APPLY_TIMEOUT_MS = 5 * SECOND

/** 명령 중복 기록(서버 접수 기록 · 기기 처리 기록)을 지우기까지 */
export const DEDUP_TTL_MS = 10 * MINUTE
/** 자동 재전송: 같은 세대로 다시 붙었을 때 · 1번 · 처음 발행에서 30초 안 */
export const RESEND_MAX = 1
export const RESEND_WINDOW_MS = 30 * SECOND

/** 재실 센서 데이터가 유효한 시간 — 지나면 「알 수 없음」 */
export const OCCUPANCY_VALID_MS = 30 * SECOND
/** 늦은 보고의 한도 — 받은 때 − 만든 때가 이것을 넘은 「0명」은 끄기 판단에 쓰지 않는다 */
export const LATE_REPORT_LIMIT_MS = 30 * SECOND
/** 재실 0명이 이어지면 끄기까지 */
export const EMPTY_OFF_AFTER_MS = 10 * MINUTE
/** 예약 종료 때 다음 예약이 이 안에 이어지면 사람이 켠 방을 둔다 */
export const NEXT_RESERVATION_KEEP_MS = 15 * MINUTE

// ── 예약 규칙(R1-R5) — D-034 2번 · D-035(판정 표 02 C-12 · 03 S-54 · S-57 · 09 「사람이 정할 것」) ──

/** R5 — 시작 뒤 이만큼 체크인이 없으면 예약을 푼다(풀릴 시각 = 시작 + 이 값) */
export const NO_SHOW_RELEASE_MS = 10 * MINUTE
/** R2 — 사람 계정 예약의 시작 · 종료 칸(00 · 15 · 30 · 45분 · 초 · 밀리초 0) · 연장 분의 단위 */
export const BOOKING_STEP_MS = 15 * MINUTE
/** R1 — 한 번에 예약할 수 있는 길이(연장 뒤 길이 포함) */
export const BOOKING_MAX_LENGTH_MS = 4 * 60 * MINUTE
/** R3 — 시작 날짜(Asia/Seoul)가 오늘부터 이 날수 안(오늘이 첫날 — 오늘 + 6일까지) */
export const BOOKING_DAYS_AHEAD = 7

/** 시간대 — 서버 운영체제의 기본 시간대에 기대지 않는다 */
export const TIME_ZONE = "Asia/Seoul"

// ── 화면 연결(realtime) — D-010 2번 ──

/** MQTT Keep Alive — 화면이 보내는 값(초). 0 금지(0이면 클라이언트가 서버 값을 무시해 끊긴다) */
export const KEEPALIVE_S = 10
/** 다시 붙기를 시도하는 간격 — 1 · 2 · 4 · 8 · 16 · 30초, 그 뒤 30초마다 */
export const RECONNECT_STEPS_MS: readonly number[] = [
  1 * SECOND,
  2 * SECOND,
  4 * SECOND,
  8 * SECOND,
  16 * SECOND,
  30 * SECOND,
]
/** 다시 붙기 간격의 흔들기 — ±20% */
export const RECONNECT_JITTER = 0.2
/** 숨긴 탭이 연결을 놓기까지 */
export const HIDDEN_TAB_RELEASE_MS = 2 * MINUTE
/** 뒤로 간 앱이 연결을 놓기까지 */
export const BACKGROUND_APP_RELEASE_MS = 30 * SECOND
/**
 * 화면 알림 사이 최소 간격 — 실시간 메시지(기기 60대 × 1초 보고)가 몰려도 화면에 알리는 것은 이 간격에 한 번(그림 차례에 맞춤).
 * 조용할 때는 다음 그림 차례에 곧바로. 권고안(검증기록 13 §11-4 · 협업 요청) — 화면 사이 반영 기준 p95 2초(W2-43) 안
 */
export const PAINT_MIN_GAP_MS = 100
/**
 * 실시간 이벤트 묶음 창(판정 표 17 PF-23 갱신 묶음 처리) — 실시간 단계에서 받은 이벤트를 곧바로 하나씩 적용하지 않고 모았다가
 * 이 시간 뒤 한 번에 적용한다(기기 표 복사 · 스냅숏 · 화면 알림이 묶음마다 한 번). 0 = 다음 타이머 차례 — 이미 와서 줄 선 메시지(1초 보고가 한꺼번에 옴)를
 * 모두 받은 뒤. 창을 길게 잡으면 받음 → 그려짐이 그만큼 늦는다(D-056 기준 p95 150ms)
 */
export const LIVE_BATCH_MS = 0
/**
 * 묶음이 기다릴 수 있는 가장 긴 때 — 바쁜 브라우저는 메시지는 돌리면서 타이머를 수십 초 돌리지 않는다(기아 상태 — D-049 · 검증기록 13 §11-5).
 * 그래서 묶음 창 타이머에만 맡기지 않고, 받을 때마다 가장 먼저 모인 이벤트가 이만큼 기다렸으면 그 자리에서 적용한다(화면 알림 최소 간격과 같게)
 */
export const LIVE_BATCH_MAX_WAIT_MS = PAINT_MIN_GAP_MS

// ── 관제 대시보드(apps/web W-1) — 판정 표 07 「사람이 정할 것」 4 · 5번(D-026 「권고대로」) ──

/** 기기 「끊김」 — 마지막 정상 보고에서 이만큼 지나면(보고 주기 1초의 5배 · `drop-and-return` 10초 안에서 끊김과 돌아옴이 둘 다 보임) */
export const DEVICE_STALE_MS = 5 * SECOND
/** 1초 갱신의 허용 폭 — 연속 30번 그려진 간격의 중앙값이 이 안(E2E 측정 W1-22) */
export const REFRESH_MEDIAN_MIN_MS = 800
export const REFRESH_MEDIAN_MAX_MS = 1200
