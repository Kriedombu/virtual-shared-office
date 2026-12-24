// 오늘 회의실 사용 · 제어 기록 — 화면 없는 계산(업계 대조 B12 · I7 · D-030 · 계약 1.11.0 CR-12 · 판정 표 02 C-14 · C-15)
// - 「오늘」은 Asia/Seoul 날짜 · 서버 세대 안(뜬 때부터 — 다시 뜨면 처음으로). 구간은 [since, until) — since = max(오늘 00:00, 뜬 때) · until = 지금
// - 예약 시간 = 지금까지 지난 예약 분(취소한 예약은 빼고 · 풀린 예약은 풀린 때까지) · 재실 있음 시간 = 재실 표시가 「있음」이던 분 · 풀린 예약 수 = 풀린 때가 구간 안인 예약
// - 재실 표시는 바뀐 때마다 한 점(PresenceMark)을 시각 차례로 쌓는다 — 한 점의 값은 다음 점(없으면 구간 끝)까지 이어진다
// - 분은 방마다 내림(초 단위 나머지는 버림) — 화면의 합은 방마다의 분을 더한 것
import { stepCommand, timeoutFor, type CommandRecord } from "./command.ts"
import type { Principal } from "./permission.ts"
import { releaseAtOf, seoulDate, seoulInstant } from "./reservation.ts"

const MINUTE = 60_000
const DAY_MS = 24 * 60 * MINUTE

/** 오늘 회의실 사용을 보는 주체 — 관리자 · 운영자(화면 정리 A-7에 거절 상태 없음 · A-4 · A-6 운영 화면과 같은 꼴 — D-083) */
export function canViewRoomUsage(p: Principal): boolean {
  return p.role === "admin" || p.role === "operator"
}

/** 제어 기록을 보는 주체 — 관리자만(화면 정리 626행 「거절(관리자만)」 · 업계 대조 I7) */
export function canViewControlLog(p: Principal): boolean {
  return p.role === "admin"
}

/** 오늘(Asia/Seoul)의 구간 — date `YYYY-MM-DD` · 하루 시작 · 끝 · 셈 구간 [since, until) */
export type DayWindow = {
  readonly date: string
  readonly dayStart: number
  readonly dayEnd: number
  readonly since: number
  readonly until: number
}

/** 지금(now)이 든 Asia/Seoul 하루와 세대 안 셈 구간 — 뜬 때(startedAt)가 오늘보다 앞이면 오늘 00:00부터 */
export function dayWindow(now: number, startedAt: number): DayWindow {
  const date = seoulDate(now)
  const dayStart = seoulInstant(date, "00:00")
  return {
    date,
    dayStart,
    dayEnd: dayStart + DAY_MS,
    since: Math.min(now, Math.max(dayStart, startedAt)),
    until: now,
  }
}

/** [a0, a1)과 [b0, b1)이 겹친 길이(ms) */
export function overlapMs(a0: number, a1: number, b0: number, b1: number) {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0))
}

/** 재실 표시가 바뀐 한 점 — at부터 다음 점까지 present */
export type PresenceMark = { readonly at: number; readonly present: boolean }

/** 점들(시각 차례)에서 [since, until) 안의 「있음」 길이(ms) */
export function presentMs(
  marks: readonly PresenceMark[],
  since: number,
  until: number
): number {
  let total = 0
  for (let i = 0; i < marks.length; i += 1) {
    const m = marks[i]!
    if (!m.present) continue
    const end = marks[i + 1]?.at ?? until
    total += overlapMs(m.at, end, since, until)
  }
  return total
}

/** 사용 셈에 쓰는 예약의 칸 */
export type UsageReservation = {
  readonly roomId: string
  readonly startAt: number
  readonly endAt: number
  readonly cancelled: boolean
  readonly released: boolean
}

export type RoomUsageNumbers = {
  /** 오늘 예약 수 — 취소 빼고 · 구간 시작부터 오늘 끝까지 걸친 것(남은 예약 포함) */
  readonly reservations: number
  /** 지금까지 지난 예약 분 */
  readonly reservedMinutes: number
  /** 재실 「있음」 분 */
  readonly presentMinutes: number
  /** 풀린 때가 구간 안인 예약 수 */
  readonly releasedCount: number
}

/** 방 하나의 오늘 사용 — 그 방의 예약 · 재실 점 · 구간 */
export function roomUsage(
  reservations: Iterable<UsageReservation>,
  marks: readonly PresenceMark[],
  w: Pick<DayWindow, "since" | "until" | "dayEnd">
): RoomUsageNumbers {
  let count = 0
  let reserved = 0
  let releasedCount = 0
  for (const r of reservations) {
    if (r.cancelled) continue
    if (overlapMs(r.startAt, r.endAt, w.since, w.dayEnd) > 0) count += 1
    const releaseAt = releaseAtOf(r.startAt)
    const end = r.released ? Math.min(r.endAt, releaseAt) : r.endAt
    reserved += overlapMs(r.startAt, end, w.since, w.until)
    if (r.released && releaseAt >= w.since && releaseAt <= w.until)
      releasedCount += 1
  }
  return {
    reservations: count,
    reservedMinutes: Math.floor(reserved / MINUTE),
    presentMinutes: Math.floor(presentMs(marks, w.since, w.until) / MINUTE),
    releasedCount,
  }
}

/**
 * 재실 점 쌓기 — 값이 같으면 그대로(같은 표시가 이어짐) · 다르면 끝에 더함.
 * 오늘 앞의 점은 오늘 첫 상태를 정하는 마지막 하나만 남긴다(점 수가 오늘 바뀐 횟수 + 1을 넘지 않음)
 */
export function addPresence(
  marks: readonly PresenceMark[],
  mark: PresenceMark
): readonly PresenceMark[] {
  const last = marks[marks.length - 1]
  const next =
    last !== undefined && last.present === mark.present
      ? marks
      : [...marks, mark]
  const dayStart = seoulInstant(seoulDate(mark.at), "00:00")
  let drop = 0
  while (drop + 1 < next.length && next[drop + 1]!.at <= dayStart) drop += 1
  return drop === 0 ? next : next.slice(drop)
}

// ── 제어 기록(I7) ──

/** 제어 기록에 남기는 줄 수 — 넘으면 가장 오래된 줄부터 버림(업계 대조 I7 「최근 100건」) */
export const CONTROL_LOG_LIMIT = 100

/** 제어 기록 한 줄의 결과 — 서버 쪽 명령 기록(core 제어 상태 모델)에서 · rejected는 서버가 접수 앞에서 거절(권한 없음) */
export type ControlResult =
  "accepted" | "responded" | "applied" | "failed" | "timedOut" | "rejected"

/**
 * 지금(now)의 결과 — 끝나지 않은 명령은 단계마다 기다리는 시간(core timeoutFor)이 지났으면 시간 초과(화면의 명령 진행과 같은 규칙).
 * 결과가 된 때(at)는 시간 초과면 기다림이 끝난 때
 */
export function controlResultOf(
  record: CommandRecord,
  now: number
): {
  readonly result: ControlResult
  readonly at: number
  readonly reason: string | null
} {
  const r = stepCommand(record, { type: "tick", at: now })
  const result: ControlResult =
    r.status === "sent" || r.status === "unknown" ? "accepted" : r.status
  const at =
    r.status === "timedOut" && record.status !== "timedOut"
      ? timedOutAt(record)
      : r.statusAt
  return { result, at, reason: r.reason ?? null }
}

function timedOutAt(record: CommandRecord): number {
  return record.statusAt + (timeoutFor(record.status) ?? 0)
}
