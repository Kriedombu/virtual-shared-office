// 상태 → tone 대응(D-025 — ui toneMap에 core 형을 적는다. 값이 빠지면 형 오류 · 판정 표 06 U-1)
// tone은 kriedombu-ui 역할 이름뿐 — 색 값을 내지 않는다(5-2 1번)
import { toneMap } from "@vso/ui"
import type { ReservationStatus } from "@vso/api"
import type { CommandStatus, OccupancyView } from "./types.ts"

/** 기기 연결 — 마지막 보고가 다른 기기보다 DEVICE_STALE_MS 넘게 늦으면 끊김(판정 표 07 「사람이 정할 것」 4번) */
export type Link = "connected" | "stale"

/**
 * 재실 셋 — 「알 수 없음」은 ui OccupancyStatus가 neutral로 고정해 그린다(U-8).
 * 「재실 없음」은 「알 수 없음」과 다른 tone이어야 한다(W1-21) — 빈 방은 쓸 수 있는 방(success) · 있음은 쓰는 중(info)
 */
export const occupancyTone = toneMap<OccupancyView>({
  present: "info",
  absent: "success",
  unknown: "neutral",
})

/** 기기 연결 — 끊김은 LiveStatTiles의 끊김 배지와 같은 neutral */
export const linkTone = toneMap<Link>({
  connected: "success",
  stale: "neutral",
})

/**
 * 명령 진행 일곱(판정 표 08 W2-2 · 화면 정리 W-2 「명령 상태 일곱의 글과 색」): 보냄 · 접수됨은 처리 중(도는 표시 + neutral) ·
 * 응답 성공 info · 반영 확인 success · 실패 danger · 시간 초과 warning · 알 수 없음 neutral.
 * 「응답 성공」은 기기 표시의 「켜짐」(success)과 다른 tone이다 — 응답 성공을 켜짐처럼 그리지 않는다(플랜 3장 8번)
 */
export const commandTone = toneMap<CommandStatus>({
  sent: "neutral",
  accepted: "neutral",
  responded: "info",
  applied: "success",
  failed: "danger",
  timedOut: "warning",
  unknown: "neutral",
})

/** 기기가 보고한 전원 — 켜짐 success · 꺼짐 neutral(보고 없음도 neutral — 글로 가름) */
export type PowerView = "on" | "off" | "none"
export const powerTone = toneMap<PowerView>({
  on: "success",
  off: "neutral",
  none: "neutral",
})

/**
 * 방의 자동 제어 상태(W-3 방 표 · 판정 표 09 사람이 정할 것 1번): 손 조작이 앞섬 warning(자동 제어를 멈춤) ·
 * 자동화가 돌지 않음 warning(다시 뜬 뒤 — 안 나) · 예약 자동 제어 중 info · 진행 중 예약 없음 neutral
 */
export type AutoStateView = "manual" | "missed" | "active" | "idle"
export const autoStateTone = toneMap<AutoStateView>({
  manual: "warning",
  missed: "warning",
  active: "info",
  idle: "neutral",
})

/**
 * 자동화 실행 기록 한 줄(서버가 남긴 것만 — W3-34): 켬 success · 끔 · 0명 10분 끔 neutral(꺼짐과 같은 tone) ·
 * 이미 그 상태라 그대로 둠 warning(성공 + 경고 — W3-14) · 다음 예약이 이어져 둠 info
 */
export type AutomationLineView =
  "on" | "off" | "kept" | "keptForNext" | "empty" | "release"
export const automationTone = toneMap<AutomationLineView>({
  on: "success",
  off: "neutral",
  kept: "warning",
  keptForNext: "info",
  empty: "neutral",
  release: "warning",
})

/**
 * 예약 상태(서버 status) + 빈 시간 — 격자 막대 · 방 카드 조각 · 도면 칠 · 내 예약(판정 표 09 W3-62 · D-034 2번 B6).
 * 체크인 전 warning(노랑 — 곧 풀림) · 사용 중 info · 예약됨 neutral · 끝남 · 풀림 · 취소됨 neutral · 빈 시간 success(쓸 수 있음 —
 * 재실 「없음」과 같은 결). 색만으로 가르지 않는다 — 같은 글이 막대 안이나 이름표에 늘 있다
 */
export type SlotStatusView = ReservationStatus | "free"
export const slotTone = toneMap<SlotStatusView>({
  scheduled: "neutral",
  awaitingCheckIn: "warning",
  inUse: "info",
  ended: "neutral",
  released: "neutral",
  cancelled: "neutral",
  free: "success",
})

/**
 * 이상 목록 줄(판정 표 07 W1-56 · W1-57): 넘어 있음 warning(넘은 값의 배지와 같은 tone) · 기준 안 · 해소 확인 중 info ·
 * 오늘 해소됨 success — 글(「기준 넘음」 · 「기준 안 · 해소 확인 중」 · 「해소됨」)로 함께 가른다
 */
export type AnomalyStateView = "over" | "waiting" | "resolved"
export const anomalyTone = toneMap<AnomalyStateView>({
  over: "warning",
  waiting: "info",
  resolved: "success",
})
