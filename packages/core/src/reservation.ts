// 예약 시간 규칙 — 플랜 3장 3번 「시간 규칙」. 서버와 화면이 함께 쓴다
// - 시간대는 Asia/Seoul 고정. 운영체제의 기본 시간대에 기대지 않는다(계산은 모두 epoch ms와 고정 오프셋)
// - API의 날짜 · 시간은 시간대가 적힌 ISO 8601
// - 예약은 [startAt, endAt) — 앞 예약의 종료와 뒤 예약의 시작이 같으면 겹치지 않는다
// - 종료는 시작보다 늦어야 한다 · 변경과 연장에도 같은 규칙
// - 사람 계정 예약 규칙 R1-R4(`checkBookingRules`) · 체크인이 없으면 풀림 R5(`releaseAtOf`) · 예약 상태(`reservationStatus`) — 판정 표 02 C-12(D-034 2번 · D-035)
import {
  BOOKING_DAYS_AHEAD,
  BOOKING_MAX_LENGTH_MS,
  BOOKING_STEP_MS,
  NO_SHOW_RELEASE_MS,
} from "./values.ts"

/** Asia/Seoul은 1988년 뒤로 일광 절약 시간이 없다 — +09:00 고정 오프셋과 같다 */
const SEOUL_OFFSET_MS = 9 * 60 * 60 * 1000

const ISO_WITH_ZONE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/

/** 시간대가 적힌 ISO 8601만 받는다. 시간대가 없거나 날짜가 틀리면 undefined */
export function parseInstant(text: string): number | undefined {
  const m = ISO_WITH_ZONE.exec(text)
  if (m === null) return undefined
  const [, y, mo, d, h, mi, s = "0", ms = "0", zone = "Z"] = m
  const year = Number(y)
  const month = Number(mo)
  const day = Number(d)
  const hour = Number(h)
  const minute = Number(mi)
  const second = Number(s)
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59)
    return undefined
  const local = Date.UTC(
    year,
    month - 1,
    day,
    hour,
    minute,
    second,
    Number(ms.padEnd(3, "0"))
  )
  // 31일 없는 달의 31일 같은 날짜를 거절(Date.UTC는 넘겨 버린다)
  const check = new Date(local)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  )
    return undefined
  let offset = 0
  if (zone !== "Z") {
    const sign = zone.startsWith("-") ? -1 : 1
    const oh = Number(zone.slice(1, 3))
    const om = Number(zone.slice(4, 6))
    if (oh > 23 || om > 59) return undefined
    offset = sign * (oh * 60 + om) * 60 * 1000
  }
  return local - offset
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0")
}

/**
 * 초 아래를 버린 시각 — API는 시각을 초까지만 보인다(`toSeoulIso`).
 * 서버가 예약 시각을 저장할 때 이것을 거쳐, 저장 값과 응답 값이 같게 한다.
 * 어긋나면 응답 끝으로 계산한 연장이 서버에서는 다음 예약과 겹친다(판정 표 11 KI-53)
 */
export function toWholeSecond(ms: number): number {
  return Math.floor(ms / 1000) * 1000
}

/** epoch ms → Asia/Seoul 시각의 ISO 8601(예: 2026-12-17T10:00:00+09:00) */
export function toSeoulIso(ms: number): string {
  const t = new Date(ms + SEOUL_OFFSET_MS)
  return (
    `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}` +
    `T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}+09:00`
  )
}

/** Asia/Seoul 기준 날짜(YYYY-MM-DD) */
export function seoulDate(ms: number): string {
  return toSeoulIso(ms).slice(0, 10)
}

/** Asia/Seoul의 날짜와 시각으로 epoch ms를 만든다(시드 · 시험용) */
export function seoulInstant(date: string, time: string): number {
  const ms = parseInstant(`${date}T${time}+09:00`)
  if (ms === undefined) throw new Error("날짜 · 시각 꼴이 틀렸다")
  return ms
}

export type TimeRange = { readonly startAt: number; readonly endAt: number }

export type RangeVerdict =
  | { readonly ok: true; readonly range: TimeRange }
  | { readonly ok: false; readonly reason: "format" | "order" }

/** API로 온 시작 · 종료를 읽고 검사한다 */
export function readRange(startAt: string, endAt: string): RangeVerdict {
  const s = parseInstant(startAt)
  const e = parseInstant(endAt)
  if (s === undefined || e === undefined) return { ok: false, reason: "format" }
  return checkRange({ startAt: s, endAt: e })
}

export function checkRange(range: TimeRange): RangeVerdict {
  if (!(range.endAt > range.startAt)) return { ok: false, reason: "order" }
  return { ok: true, range }
}

/** [a.start, a.end)와 [b.start, b.end)가 겹치는지 */
export function overlaps(a: TimeRange, b: TimeRange): boolean {
  return a.startAt < b.endAt && b.startAt < a.endAt
}

/** 체크인 — 누가(사람 계정 단추 · 키오스크 단추 · 재실 「있음」 보고) 언제 */
export type CheckIn = {
  readonly at: number
  readonly by: "user" | "terminal" | "occupancy"
}

export type Reservation = TimeRange & {
  readonly id: string
  readonly roomId: string
  /** 수정 순번 — 시간 변경 · 연장 · 취소 · 풀림 · 지금 끝내기마다 오른다(체크인은 올리지 않는다) */
  readonly revision: number
  readonly cancelled: boolean
  /** 체크인이 없어 풀림(R5) — 없으면 풀리지 않음 */
  readonly released?: boolean
  /** 체크인 — 없거나 null이면 체크인 전 */
  readonly checkIn?: CheckIn | null
}

/** 같은 방의 살아 있는 예약 가운데 겹치는 것(자기 자신은 뺀다 — 변경 · 연장 · 취소 · 풀린 예약은 보지 않는다) */
export function findConflict(
  existing: Iterable<Reservation>,
  candidate: TimeRange & { readonly roomId: string; readonly id?: string }
): Reservation | undefined {
  for (const r of existing) {
    if (r.cancelled || r.released === true || r.roomId !== candidate.roomId)
      continue
    if (candidate.id !== undefined && r.id === candidate.id) continue
    if (overlaps(r, candidate)) return r
  }
  return undefined
}

/** 예약 자동화 작업 — 걸 때의 예약 ID · 수정 순번 · 서버 세대를 함께 넣는다 */
export type AutomationJob = {
  readonly reservationId: string
  readonly revision: number
  readonly generation: string
  readonly kind: "start" | "end" | "release"
}

/**
 * 실행 직전에 다시 읽은 예약으로 이 작업이 아직 뜻이 있는지 — 취소 · 풀림 · 수정 순번 다름 · 세대 다름이면 아무것도 하지 않는다.
 * 풀림 작업은 체크인한 예약이면 아무것도 하지 않는다(체크인은 수정 순번을 올리지 않으므로 따로 본다 — S-54)
 */
export function isJobCurrent(
  job: AutomationJob,
  reservation: Reservation | undefined,
  generation: string
): boolean {
  if (reservation === undefined || reservation.cancelled) return false
  if (reservation.released === true) return false
  if (job.generation !== generation) return false
  if (job.kind === "release" && isCheckedIn(reservation)) return false
  return (
    reservation.id === job.reservationId &&
    reservation.revision === job.revision
  )
}

// ── 예약 규칙 R1-R5 · 예약 상태(판정 표 02 C-12) ──

const DAY_MS = 24 * 60 * 60 * 1000

/** 체크인했는지 */
export function isCheckedIn(r: Pick<Reservation, "checkIn">): boolean {
  return r.checkIn !== undefined && r.checkIn !== null
}

/** R5 — 풀릴 시각(시작 + `NO_SHOW_RELEASE_MS`) */
export function releaseAtOf(startAt: number): number {
  return startAt + NO_SHOW_RELEASE_MS
}

/** R1-R4 거절 코드 — 계약 `BadRequestCode`의 순서(우선순위) 그대로(`BAD_ORDER` 다음 · `BAD_MINUTES` 앞) */
export const BOOKING_RULE_CODES = [
  "BAD_STEP",
  "BAD_PAST",
  "BAD_RANGE",
  "BAD_LENGTH",
] as const
export type BookingRuleCode = (typeof BOOKING_RULE_CODES)[number]

export type BookingRuleViolation = {
  readonly code: BookingRuleCode
  /** 걸린 칸(본문의 속성 이름) */
  readonly field: "startAt" | "endAt" | "minutes"
}

export type BookingRuleInput = {
  /** 만들거나 바꾼 뒤의 시각(순서 검사 `checkRange`는 먼저 통과한 값) */
  readonly range: TimeRange
  /** 서버 지금 */
  readonly now: number
  /** 바꾸기 · 연장 — 바꾸기 전 시각. 있으면 R2(칸) · R4(지난 시각) · R3(7일)은 바뀐 값에만 */
  readonly previous?: TimeRange
  /** 연장 — 늘린 분. 있으면 R2는 종료 칸 대신 분이 15의 배수인지(사람 계정) */
  readonly extendMinutes?: number
}

/** Asia/Seoul 날짜의 일련번호(고정 오프셋 — 실행 시간대와 상관없음) */
function seoulDay(ms: number): number {
  return Math.floor((ms + SEOUL_OFFSET_MS) / DAY_MS)
}

/** 15분 칸인지 — Asia/Seoul 오프셋(+9시간)이 15분의 배수라 epoch ms로 보아도 같다(초 · 밀리초 0 포함) */
function onStep(ms: number): boolean {
  return (
    (((ms + SEOUL_OFFSET_MS) % BOOKING_STEP_MS) + BOOKING_STEP_MS) %
      BOOKING_STEP_MS ===
    0
  )
}

/**
 * 사람 계정의 만들기 · 바꾸기 · 연장 규칙 R1-R4 — 걸린 것을 계약 enum 순서(우선순위)대로 모두 돌려준다(없으면 빈 목록).
 * 첫째의 코드가 응답 코드다. 서버 · 웹 폼 · 모바일이 같은 함수를 쓴다(판정 표 09 「사람이 정할 것」 13번).
 * 키오스크 즉시 예약 · 키오스크 연장은 이 규칙을 쓰지 않는다
 * - BAD_STEP(R2): 시작 · 종료가 15분 칸 · 연장은 분이 15의 배수
 * - BAD_PAST(R4): 시작이 서버 지금보다 앞이 아님(바꾸기에서 시작을 그대로 두면 받음)
 * - BAD_RANGE(R3): 시작 날짜(Asia/Seoul)가 오늘부터 7일 안(오늘 + 6일까지)
 * - BAD_LENGTH(R1): 길이 4시간 이하(연장 뒤 길이 포함)
 */
export function checkBookingRules(
  input: BookingRuleInput
): readonly BookingRuleViolation[] {
  const { range, now, previous, extendMinutes } = input
  const startChanged =
    previous === undefined || previous.startAt !== range.startAt
  const endChanged = previous === undefined || previous.endAt !== range.endAt
  const out: BookingRuleViolation[] = []
  if (extendMinutes !== undefined) {
    if (extendMinutes % (BOOKING_STEP_MS / 60_000) !== 0)
      out.push({ code: "BAD_STEP", field: "minutes" })
  } else {
    if (startChanged && !onStep(range.startAt))
      out.push({ code: "BAD_STEP", field: "startAt" })
    if (endChanged && !onStep(range.endAt))
      out.push({ code: "BAD_STEP", field: "endAt" })
  }
  if (startChanged && range.startAt < now)
    out.push({ code: "BAD_PAST", field: "startAt" })
  if (startChanged) {
    const ahead = seoulDay(range.startAt) - seoulDay(now)
    if (ahead >= BOOKING_DAYS_AHEAD)
      out.push({ code: "BAD_RANGE", field: "startAt" })
  }
  if (range.endAt - range.startAt > BOOKING_MAX_LENGTH_MS)
    out.push({
      code: "BAD_LENGTH",
      field: extendMinutes === undefined ? "endAt" : "minutes",
    })
  return out.sort(
    (a, b) =>
      BOOKING_RULE_CODES.indexOf(a.code) - BOOKING_RULE_CODES.indexOf(b.code)
  )
}

/** 예약 상태 — 계약 `ReservationStatus`의 값(판정 표 03 S-58) */
export const RESERVATION_STATUSES = [
  "scheduled",
  "awaitingCheckIn",
  "inUse",
  "ended",
  "released",
  "cancelled",
] as const
export type ReservationStatus = (typeof RESERVATION_STATUSES)[number]

/**
 * 지금(서버 시계) 이 예약의 상태 — 응답마다 계산한다(만들 때 값으로 굳히지 않는다).
 * cancelled · released는 그대로 · 끝 이후 ended · 시작 전 scheduled · 체크인했으면 inUse · 아니면 awaitingCheckIn.
 * `awakeSince`(서버가 뜬 때)보다 풀릴 시각이 앞인데 체크인이 없는 예약(뜬 때 이미 진행 중이던 시드 예약)은 풀지 않으므로(다시 뜬 뒤 안 나 — S-59) inUse로 본다
 */
export function reservationStatus(
  r: Pick<
    Reservation,
    "startAt" | "endAt" | "cancelled" | "released" | "checkIn"
  >,
  now: number,
  awakeSince?: number
): ReservationStatus {
  if (r.cancelled) return "cancelled"
  if (r.released === true) return "released"
  if (now >= r.endAt) return "ended"
  if (now < r.startAt) return "scheduled"
  if (isCheckedIn(r)) return "inUse"
  if (awakeSince !== undefined && releaseAtOf(r.startAt) <= awakeSince)
    return "inUse"
  return "awaitingCheckIn"
}
