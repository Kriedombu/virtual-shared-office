// W-3 회의실 예약 · 재실의 계산 — 화면 없는 함수(같은 입력이면 같은 결과 · 단위 시험 model.test.ts)
// - 시각은 모두 Asia/Seoul(core 예약 시간 규칙 — 브라우저 시간대와 무관 · W3-5)
// - 「지금」은 서버 시각: 기기 보고 시각 가운데 가장 늦은 것(검토 모드 시계를 옮겨도 화면이 서버와 같은 「지금」을 씀 — [추가])
// - 실행 기록 칸은 서버가 남긴 `automation[]`만 그린다 — 예약 시각에서 미루어 「켜졌습니다」를 말하지 않는다(W3-34)
// - 다시 뜬 뒤(뜬 때 = `startedAt`)보다 앞에 시작한 예약은 시작 자동화가 돌지 않았다(안 나 — D-010 4번 · W3-35 · W3-49)
// - 예약 상태(체크인 전 · 사용 중 · 예약됨 · 끝남 · 풀림 · 취소됨)는 서버가 준 `status`만 쓴다(W3-34 · W3-62)
// - 시간표 격자: 고른 날 0-24시(Asia/Seoul) · 15분 칸 96개(D-034 4번 · W3-60) · 막대는 예약의 실제 분대로(W3-61)
// - 폼 규칙 R1-R4는 core `checkBookingRules` 한 곳(판정 표 09 사람이 정할 것 13번 · W3-78)
import type {
  AutomationRecord,
  Reservation,
  ReservationStatus,
  ReservationView,
} from "@vso/api"
import {
  BOOKING_DAYS_AHEAD,
  BOOKING_MAX_LENGTH_MS,
  BOOKING_STEP_MS,
  checkBookingRules,
  parseInstant,
  seoulDate,
  seoulInstant,
  toSeoulIso,
  type BookingRuleCode,
} from "@vso/core"
import { dateText as kuiDateText } from "kriedombu-ui"
import { clockText, deviceName } from "../dashboard/model.ts"
import { messages } from "../messages.ts"
import type { OccupancyView, OfficeData } from "../types.ts"

const t = messages.rooms

const DAY_MS = 24 * 60 * 60 * 1000

/** 예약 제목 한도 — 계약 `ReservationInput.title` 40자(넘으면 서버가 자름 · 화면은 막음 — W3-52) */
export const TITLE_MAX = 40

/** 연장 고르기(분) — 사람 계정은 1-1440분(계약 ExtendInput) 가운데 화면이 내미는 값 [추가] */
export const EXTEND_CHOICES = [30, 60] as const

/** 화면이 그리는 예약 — 서버 응답(사람 계정의 전체 꼴) 또는 로컬 시뮬레이션에서 만든 것(서버로 가지 않음 — W3-50) */
export type RoomReservation = Reservation & { readonly local?: true }

/** 사람 계정의 예약(키오스크 꼴이 아님) */
/**
 * 실시간 예약 사건 지문(ID:수정 순번:같은 순번 사건 수) — 바뀌면 REST 목록을 한 번 다시 받는다.
 * 사건은 공개용 꼴이라 만든 사람 · 상태 · 체크인 · 풀릴 시각이 없다 → 그 칸은 REST 목록에서만 읽는다. 체크인은 순번을 올리지 않고 사건만 내므로(D-035)
 * 실시간 클라이언트가 센 같은 순번 사건 수(`notices`)를 넣는다(D-091)
 */
export function reservationSignature(
  reservations: Iterable<{
    readonly id: string
    readonly revision: number
    readonly notices?: number
  }>
): string {
  return [...reservations]
    .map((r) => `${r.id}:${r.revision}:${r.notices ?? 0}`)
    .sort()
    .join(",")
}

export const isFull = (r: ReservationView): r is Reservation =>
  "automation" in r && "createdBy" in r

const ms = (iso: string): number => parseInstant(iso) ?? Number.NaN

/** 「HH:MM」(Asia/Seoul) */
export const hhmm = (at: number): string => toSeoulIso(at).slice(11, 16)

/** 「HH:MM:SS」(Asia/Seoul) */
export const hhmmss = (at: number): string => toSeoulIso(at).slice(11, 19)

// ── 서버 시각 ───────────────────────────────────────────────────

/** 가장 늦은 기기 보고 시각(epoch ms) — 받은 것이 없으면 undefined */
export function latestReport(data: OfficeData | undefined): number | undefined {
  if (data === undefined) return undefined
  let latest: number | undefined
  for (const d of data.devices.values()) {
    const at = d.state === null ? Number.NaN : Date.parse(d.state.lastReportAt)
    if (!Number.isNaN(at) && (latest === undefined || at > latest)) latest = at
  }
  return latest
}

/** 서버 시각과 브라우저 시각의 차이(서버 − 브라우저). 보고가 없으면 0 */
export function clockOffset(
  data: OfficeData | undefined,
  browserNow: number
): number {
  const latest = latestReport(data)
  return latest === undefined ? 0 : latest - browserNow
}

// ── 글 ──────────────────────────────────────────────────────────

/** 「14:00-15:00」 · 자정을 넘으면 「23:00-다음 날 01:00」(한 예약으로 — W3-4) */
export function rangeText(startAt: string, endAt: string): string {
  const s = ms(startAt)
  const e = ms(endAt)
  return seoulDate(s) === seoulDate(e)
    ? t.range(hhmm(s), hhmm(e))
    : t.rangeNextDay(hhmm(s), hhmm(e))
}

/** 「12월 19일」(kriedombu-ui 날짜 글 · 다른 해이면 연도) */
export function dateText(date: string, today: string): string {
  return kuiDateText(date, { style: "monthDay", today })
}

/** 날짜를 n일 옮김(‹ · › — W3-66) */
export function shiftDate(date: string, n: number): string {
  return seoulDate(seoulInstant(date, "12:00") + n * DAY_MS)
}

/** 날짜 단추 글 「12월 18일(목)」(W3-66 — kriedombu-ui 날짜 글 · 요일) */
export function dateButtonText(date: string, today: string): string {
  return kuiDateText(date, { style: "monthDay", today, weekday: true })
}

/** 오늘이면 「오늘」 · 아니면 「12월 19일」 */
export function dayText(date: string, today: string): string {
  return date === today ? t.today : dateText(date, today)
}

/** 날짜 칸 꼴(YYYY-MM-DD)이고 있는 날짜인지 */
export function isDate(text: string | null | undefined): text is string {
  if (typeof text !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(text))
    return false
  return parseInstant(`${text}T00:00:00+09:00`) !== undefined
}

// ── 방 표 ───────────────────────────────────────────────────────

/** 자동 제어 상태(방 표 「자동 제어 상태」 칸 — 화면 정리 W-3) */
export type AutoState = "manual" | "missed" | "active" | "idle"

export type Slot = {
  readonly id: string
  readonly title: string
  readonly range: string
  /** 오늘이 아니면 그 날짜 글 */
  readonly day: string | undefined
}

export type RoomRow = {
  readonly id: string
  readonly name: string
  readonly occupancy: {
    readonly view: OccupancyView
    readonly count: number | null
    readonly lastOk: string | null
  }
  readonly current: Slot | undefined
  readonly next: Slot | undefined
  readonly auto: AutoState
}

const slotOf = (r: RoomReservation, today: string): Slot => {
  const day = seoulDate(ms(r.startAt))
  return {
    id: r.id,
    title: r.title,
    range: rangeText(r.startAt, r.endAt),
    day: day === today ? undefined : dateText(day, today),
  }
}

const byStart = (a: RoomReservation, b: RoomReservation) =>
  ms(a.startAt) - ms(b.startAt) || a.id.localeCompare(b.id)

/** 격자 · 지금 예약에서 빼는 예약 — 취소됨 · 체크인이 없어 풀림(그 시간은 다시 예약할 수 있음 — W3-61 · W3-74) */
export const isGone = (r: RoomReservation): boolean =>
  r.cancelled || r.status === "released" || r.status === "cancelled"

/** 지금 진행 중인 예약([시작, 끝) · 취소 · 풀림 아님) */
export function currentOf(
  list: readonly RoomReservation[],
  roomId: string,
  now: number
): RoomReservation | undefined {
  return list
    .filter(
      (r) =>
        r.roomId === roomId &&
        !isGone(r) &&
        ms(r.startAt) <= now &&
        now < ms(r.endAt)
    )
    .sort(byStart)[0]
}

/** 다음 예약(지금 뒤에 시작 · 취소 · 풀림 아님 — 다른 날이어도) */
export function nextOf(
  list: readonly RoomReservation[],
  roomId: string,
  now: number
): RoomReservation | undefined {
  return list
    .filter((r) => r.roomId === roomId && !isGone(r) && ms(r.startAt) > now)
    .sort(byStart)[0]
}

/** 다시 뜬 때(startedAt)보다 앞에 시작해 시작 자동화가 돌지 않은 예약(안 나 — D-010 4번) */
export function missedStart(r: RoomReservation, startedAt: number): boolean {
  return (
    !r.cancelled &&
    r.local !== true &&
    ms(r.startAt) <= startedAt &&
    !r.automation.some((a) => a.kind === "start")
  )
}

export function autoState(
  current: RoomReservation | undefined,
  startedAt: number
): AutoState {
  if (current === undefined) return "idle"
  if (current.manualOverride) return "manual"
  if (missedStart(current, startedAt)) return "missed"
  return "active"
}

export function roomRows(
  data: OfficeData,
  list: readonly RoomReservation[],
  now: number
): RoomRow[] {
  const today = seoulDate(now)
  const startedAt = ms(data.startedAt)
  return [...data.rooms.values()].map((room) => {
    const current = currentOf(list, room.id, now)
    const next = nextOf(list, room.id, now)
    return {
      id: room.id,
      name: room.name,
      occupancy: {
        view: room.occupancy.view,
        count: room.occupancy.count,
        lastOk: clockText(room.occupancy.lastOkAt),
      },
      current: current === undefined ? undefined : slotOf(current, today),
      next: next === undefined ? undefined : slotOf(next, today),
      auto: autoState(current, startedAt),
    }
  })
}

// ── 고른 방의 하루 ───────────────────────────────────────────────

/** 그날(Asia/Seoul 0시-다음 날 0시)에 걸친 예약 — 자정을 넘는 예약은 두 날 모두에 한 예약으로(W3-4) · 시작 차례 */
export function dayReservations(
  list: readonly RoomReservation[],
  roomId: string,
  date: string
): RoomReservation[] {
  const from = seoulInstant(date, "00:00")
  const to = from + DAY_MS
  return list
    .filter(
      (r) => r.roomId === roomId && ms(r.startAt) < to && from < ms(r.endAt)
    )
    .sort(byStart)
}

/** 실행 기록 한 줄의 종류(화면 tone — status.ts) */
export type AutomationLineKind =
  "on" | "off" | "kept" | "keptForNext" | "empty" | "release"

export type AutomationLine = {
  readonly key: string
  readonly kind: AutomationLineKind
  /** 「자동으로 켰습니다 10:20:00」 — 시각은 서버 기록의 `at` */
  readonly title: string
  /** 명령을 낸 기기 */
  readonly devices: string | undefined
  /** 이미 그 상태라 그대로 둔 기기(성공 + 경고 — W3-14) */
  readonly kept: string | undefined
}

/** 기기 ID → 이름(보이지 않는 기기는 ID 그대로) */
export function namesOf(
  ids: readonly string[],
  data: OfficeData | undefined
): string | undefined {
  if (ids.length === 0) return undefined
  return ids
    .map((id) => {
      const d = data?.devices.get(id)
      return d === undefined || data === undefined ? id : deviceName(d, data)
    })
    .join(t.joiner)
}

export function automationLines(
  records: readonly AutomationRecord[],
  data: OfficeData | undefined
): AutomationLine[] {
  return records.map((a, i) => {
    const at = clockText(a.at) ?? ""
    const devices = namesOf(
      a.commands.map((c) => c.deviceId),
      data
    )
    const kept = namesOf(a.kept, data)
    const key = `${a.kind}-${a.at}-${i}`
    if (a.kind === "emptyOff")
      return { key, kind: "empty", title: t.auto.emptyOff(at), devices, kept }
    // 체크인이 없어 풂(R5) — 기기는 종료와 같은 규칙(④ · 「알 수 없음」이면 끄지 않음 — 사람이 정할 것 9번)
    if (a.kind === "release")
      return {
        key,
        kind: "release",
        title: t.auto.release(at),
        devices,
        kept:
          a.keptForNext === true
            ? t.auto.releaseKeptForNext
            : kept === undefined
              ? undefined
              : t.auto.keptOff(kept),
      }
    if (a.kind === "start")
      return a.commands.length > 0
        ? {
            key,
            kind: "on",
            title: t.auto.on(at),
            devices,
            kept: kept === undefined ? undefined : t.auto.keptOn(kept),
          }
        : {
            key,
            kind: "kept",
            title: t.auto.allKeptOn(at),
            devices: kept,
            kept: undefined,
          }
    if (a.keptForNext === true)
      return {
        key,
        kind: "keptForNext",
        title: t.auto.keptForNext(at),
        devices: undefined,
        kept: undefined,
      }
    return a.commands.length > 0
      ? {
          key,
          kind: "off",
          title: t.auto.off(at),
          devices,
          kept: kept === undefined ? undefined : t.auto.keptOff(kept),
        }
      : {
          key,
          kind: "kept",
          title: t.auto.allKeptOff(at),
          devices: kept,
          kept: undefined,
        }
  })
}

// ── 권한 ────────────────────────────────────────────────────────

/** 이 예약을 바꿀 수 있는지 — 일반 사용자는 자기 예약만 · 운영자 · 관리자는 모두(simulator `canEdit`과 같은 규칙 — D-017) */
export function canEdit(
  r: RoomReservation,
  account: { readonly role: string; readonly userId: string }
): boolean {
  if (r.local === true) return false
  if (account.role === "admin" || account.role === "operator") return true
  return r.createdBy.kind === "user" && r.createdBy.id === account.userId
}

/** 지금 바꿀 수 있는 예약인지 — 서버 상태가 예약됨 · 체크인 전 · 사용 중(끝난 · 취소된 · 풀린 예약은 서버가 409 — 단추를 두지 않음 [추가]) */
export function isOpen(r: RoomReservation): boolean {
  return (
    !r.cancelled &&
    (r.status === "scheduled" ||
      r.status === "awaitingCheckIn" ||
      r.status === "inUse")
  )
}

// ── 입력 ────────────────────────────────────────────────────────

export type TimesInput = {
  readonly startDate: string
  readonly startTime: string
  readonly endDate: string
  readonly endTime: string
}

export type FormInput = TimesInput & {
  readonly roomId: string
  readonly title: string
}

export type FormField = keyof FormInput | "minutes"
export type FormErrors = Partial<Record<FormField, string>>

export type TimesValue = { readonly startAt: string; readonly endAt: string }

const TIME = /^\d{2}:\d{2}$/

/** R1-R4 코드 → 폼 칸 글(서버 거절 글과 같은 글 — W3-78 · W3-79) */
export const RULE_TEXT: Readonly<Record<BookingRuleCode, string>> = {
  BAD_STEP: t.form.step,
  BAD_PAST: t.form.past,
  BAD_RANGE: t.form.range,
  BAD_LENGTH: t.form.length,
}

/** R1-R4 코드 + 서버 칸 이름 → 폼 칸(시작 · 끝 시각 · 시작 날짜 · 늘릴 시간) */
export function ruleField(
  code: BookingRuleCode,
  field: string | undefined
): FormField {
  if (field === "minutes") return "minutes"
  if (code === "BAD_RANGE") return "startDate"
  if (code === "BAD_LENGTH") return "endTime"
  if (code === "BAD_PAST") return "startTime"
  return field === "endAt" ? "endTime" : "startTime"
}

/** 규칙을 볼 때의 앞 시각(바꾸기 — 바뀐 값에만 R1-R3) · 서버 지금 */
export type RuleContext = {
  readonly now: number
  readonly previous?: { readonly startAt: string; readonly endAt: string }
}

/**
 * 시작 · 끝 입력 → `+09:00` ISO 8601(서버에 가는 값 — W3-5) · 끝이 시작보다 늦지 않으면 끝 시각 칸 오류(W3-4) ·
 * 규칙(R1-R4 — core `checkBookingRules`)에 걸리면 그 칸 오류(W3-78). rules가 없으면 꼴 · 순서만
 */
export function readTimes(
  input: TimesInput,
  rules?: RuleContext
):
  | { readonly ok: true; readonly value: TimesValue }
  | { readonly ok: false; readonly errors: FormErrors } {
  const errors: FormErrors = {}
  if (!isDate(input.startDate)) errors.startDate = t.form.dateMissing
  if (!TIME.test(input.startTime)) errors.startTime = t.form.timeMissing
  if (!isDate(input.endDate)) errors.endDate = t.form.dateMissing
  if (!TIME.test(input.endTime)) errors.endTime = t.form.timeMissing
  if (Object.keys(errors).length > 0) return { ok: false, errors }
  const s = seoulInstant(input.startDate, input.startTime)
  const e = seoulInstant(input.endDate, input.endTime)
  if (!(e > s)) return { ok: false, errors: { endTime: t.form.order } }
  if (rules !== undefined) {
    const prev = rules.previous
    const broken = checkBookingRules({
      range: { startAt: s, endAt: e },
      now: rules.now,
      ...(prev === undefined
        ? {}
        : { previous: { startAt: ms(prev.startAt), endAt: ms(prev.endAt) } }),
    })
    if (broken.length > 0) {
      const out: FormErrors = {}
      for (const b of broken) {
        const f = ruleField(b.code, b.field)
        out[f] ??= RULE_TEXT[b.code]
      }
      return { ok: false, errors: out }
    }
  }
  return { ok: true, value: { startAt: toSeoulIso(s), endAt: toSeoulIso(e) } }
}

export function readForm(
  input: FormInput,
  rules?: RuleContext
):
  | {
      readonly ok: true
      readonly value: TimesValue & {
        readonly roomId: string
        readonly title: string
      }
    }
  | { readonly ok: false; readonly errors: FormErrors } {
  const times = readTimes(input, rules)
  const errors: FormErrors = times.ok ? {} : { ...times.errors }
  if (input.title.length > TITLE_MAX) errors.title = t.form.titleTooLong
  if (input.roomId === "") errors.roomId = t.form.roomMissing
  if (!times.ok || Object.keys(errors).length > 0) return { ok: false, errors }
  return {
    ok: true,
    value: {
      ...times.value,
      roomId: input.roomId,
      title: input.title.trim(),
    },
  }
}

/** 예약 하나의 시각을 입력 칸 값으로(바꾸기 대화상자의 처음 값) */
export function timesOf(r: {
  readonly startAt: string
  readonly endAt: string
}): TimesInput {
  const s = ms(r.startAt)
  const e = ms(r.endAt)
  return {
    startDate: seoulDate(s),
    startTime: hhmm(s),
    endDate: seoulDate(e),
    endTime: hhmm(e),
  }
}

const HALF_HOUR_MS = 2 * BOOKING_STEP_MS

/** 시각 ms → 입력 칸 값 */
const timesAt = (start: number, end: number): TimesInput => ({
  startDate: seoulDate(start),
  startTime: hhmm(start),
  endDate: seoulDate(end),
  endTime: hhmm(end),
})

/**
 * 새 예약 대화상자의 처음 값 — 다음 30분 칸부터 30분(R2 · W3-78). 고른 날이 오늘 뒤면 그날 09:00부터 30분 [추가] ·
 * 오늘 앞(지난 날)이면 오늘 다음 30분 칸
 */
export function defaultTimes(date: string, now: number): TimesInput {
  const today = seoulDate(now)
  const start =
    date > today
      ? seoulInstant(date, "09:00")
      : Math.ceil((now + 1) / HALF_HOUR_MS) * HALF_HOUR_MS
  return timesAt(start, start + HALF_HOUR_MS)
}

/**
 * 빈 칸에서 연 대화상자의 처음 값 — 방 · 시작 = 그 칸 · 끝 = 고른 마지막 칸 끝(한 칸이면 30분 뒤 — W3-63).
 * 한 칸이면 끝을 `limit`(그 방 다음 칸이 차 있으면 그 칸 시작)에서 자른다 — 다음 예약과 겹쳐 거절되지 않게(D-094 후속 N-2)
 */
export function cellTimes(
  start: number,
  end: number,
  limit = Number.POSITIVE_INFINITY
): TimesInput {
  return timesAt(
    start,
    end - start <= BOOKING_STEP_MS
      ? Math.max(end, Math.min(start + HALF_HOUR_MS, limit))
      : end
  )
}

/** 시각 고르기의 선택지 — 15분 칸 96개(「00:00」-「23:45」 · 근무 시간 제한 없음 — W3-78) · 칸이 아닌 지금 값(시드 예약 바꾸기)은 덧붙임 */
export function timeOptions(current?: string): readonly string[] {
  const out: string[] = []
  for (let i = 0; i < SLOTS; i++) {
    const m = (i * BOOKING_STEP_MS) / 60_000
    out.push(
      `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`
    )
  }
  if (current !== undefined && TIME.test(current) && !out.includes(current))
    return [...out, current].sort()
  return out
}

/**
 * 그 날 그 시각이 이미 지났는가 — 시각 고르기에서 지난 칸을 막는다(W3-78 「지난 시각은 고를 수 없음」 · R1).
 * 끝 시각은 그 시각이 지금과 같거나 앞이면 지난 것(end) · 시작은 지금보다 앞이면(지금 칸은 이미 시작됨)
 */
export function pastTime(
  date: string,
  time: string,
  now: number,
  end = false
): boolean {
  if (!isDate(date) || !TIME.test(time)) return false
  const at = seoulInstant(date, time)
  return end ? at <= now : at < now
}

/** 날짜 고르기의 범위 — 오늘부터 7일 안(오늘 + 6일 · R3) */
export function bookableDates(now: number): {
  readonly min: string
  readonly max: string
} {
  return {
    min: seoulDate(now),
    max: seoulDate(now + (BOOKING_DAYS_AHEAD - 1) * DAY_MS),
  }
}

/** 연장 고르기 — 30 · 60분 가운데 연장 뒤 4시간을 넘지 않는 것(R4 · W3-78) */
export function extendChoices(r: {
  readonly startAt: string
  readonly endAt: string
}): readonly number[] {
  const length = ms(r.endAt) - ms(r.startAt)
  return EXTEND_CHOICES.filter(
    (n) => length + n * 60_000 <= BOOKING_MAX_LENGTH_MS
  )
}

/** 로컬 시뮬레이션에서 만든 예약 — 이 브라우저에만 · 서버로 가지 않음(W3-50) · 상태는 「예약됨」으로 둔다(서버 상태가 없음) */
export function localReservation(
  seq: number,
  value: TimesValue & { readonly roomId: string; readonly title: string },
  account: { readonly userId: string; readonly name: string }
): RoomReservation {
  return {
    id: `local-${seq}`,
    roomId: value.roomId,
    startAt: value.startAt,
    endAt: value.endAt,
    title: value.title === "" ? t.form.defaultTitle : value.title,
    revision: 1,
    cancelled: false,
    organizer: { name: account.name },
    createdBy: { kind: "user", id: account.userId },
    kioskExtensions: 0,
    automation: [],
    manualOverride: false,
    status: "scheduled",
    checkIn: null,
    local: true,
  }
}

// ── 시간표 격자(W3-60-W3-63) ────────────────────────────────────

/** 하루의 15분 칸 수(0-24시 — D-034 4번) */
export const SLOTS = DAY_MS / BOOKING_STEP_MS

/** 그날 0시(Asia/Seoul) epoch ms */
export const dayStart = (date: string): number => seoulInstant(date, "00:00")

/** 칸 i의 시작 ms */
export const slotAt = (date: string, i: number): number =>
  dayStart(date) + i * BOOKING_STEP_MS

/** 정시 머리 글 「00:00」-「23:00」 */
export const HOURS: readonly string[] = Array.from(
  { length: 24 },
  (_, h) => `${String(h).padStart(2, "0")}:00`
)

/** 처음 가로 스크롤 칸 — 오늘이면 서버 지금 시각 칸 · 다른 날이면 08:00(D-034 4번) */
export function initialSlot(date: string, today: string, now: number): number {
  if (date !== today) return (8 * 60 * 60_000) / BOOKING_STEP_MS
  return Math.min(
    SLOTS - 1,
    Math.max(0, Math.floor((now - dayStart(date)) / BOOKING_STEP_MS))
  )
}

/** 지금 시각 세로선의 자리(그날의 %) — 오늘이 아니면 undefined · 분 단위로 내림(1분마다 옮김) */
export function nowLine(
  date: string,
  today: string,
  now: number
): { readonly pct: number; readonly time: string } | undefined {
  if (date !== today) return undefined
  const minute = Math.floor(now / 60_000) * 60_000
  return {
    pct: ((minute - dayStart(date)) / DAY_MS) * 100,
    time: hhmm(minute),
  }
}

/** 격자 위 예약 막대 — 실제 분대로(%) · 그날 밖은 잘라 그림(자정을 넘는 예약은 두 날 모두 — W3-61) */
export type Bar = {
  readonly r: RoomReservation
  /** 그날 안 시작 · 너비(%) */
  readonly left: number
  readonly width: number
  /** 덮는 칸 [from, to) */
  readonly from: number
  readonly to: number
}

/** 칸 묶음 — 빈 칸 하나 또는 막대가 덮는 칸들(겹치는 칸을 함께 덮는 막대는 한 묶음) */
export type Segment =
  | { readonly kind: "free"; readonly slot: number }
  | {
      readonly kind: "busy"
      readonly from: number
      readonly to: number
      readonly bars: readonly Bar[]
    }

/** 그 방 그날 격자에 그릴 예약(취소 · 풀림은 빼고 — 그 시간은 빈 칸 · W3-61) · 시작 차례 */
export function dayBars(
  list: readonly RoomReservation[],
  roomId: string,
  date: string
): Bar[] {
  const from = dayStart(date)
  const to = from + DAY_MS
  return dayReservations(list, roomId, date)
    .filter((r) => !isGone(r))
    .map((r) => {
      const s = Math.max(from, ms(r.startAt))
      const e = Math.min(to, ms(r.endAt))
      return {
        r,
        left: ((s - from) / DAY_MS) * 100,
        width: ((e - s) / DAY_MS) * 100,
        from: Math.floor((s - from) / BOOKING_STEP_MS),
        to: Math.ceil((e - from) / BOOKING_STEP_MS),
      }
    })
}

/** 한 줄의 칸 묶음 차례 — 빈 칸은 칸마다 · 막대가 덮는 칸은 겹치는 막대끼리 한 묶음 */
export function rowSegments(bars: readonly Bar[]): Segment[] {
  const groups: { from: number; to: number; bars: Bar[] }[] = []
  for (const b of [...bars].sort((x, y) => x.from - y.from || x.to - y.to)) {
    const last = groups.at(-1)
    if (last !== undefined && b.from < last.to) {
      last.to = Math.max(last.to, b.to)
      last.bars.push(b)
    } else groups.push({ from: b.from, to: b.to, bars: [b] })
  }
  const out: Segment[] = []
  let i = 0
  for (const g of groups) {
    for (; i < g.from; i++) out.push({ kind: "free", slot: i })
    out.push({ kind: "busy", from: g.from, to: g.to, bars: g.bars })
    i = g.to
  }
  for (; i < SLOTS; i++) out.push({ kind: "free", slot: i })
  return out
}

/** 빈 칸을 고를 수 없는 까닭 — 지난 시각(칸 시작이 서버 지금 앞 · R4) · 오늘부터 7일 밖(R3) */
export type Blocked = "past" | "range"

const SEOUL_MS = 9 * 60 * 60_000

export function slotBlocked(at: number, now: number): Blocked | undefined {
  if (at < now) return "past"
  const ahead =
    Math.floor((at + SEOUL_MS) / DAY_MS) - Math.floor((now + SEOUL_MS) / DAY_MS)
  if (ahead >= BOOKING_DAYS_AHEAD) return "range"
  return undefined
}

/** 끌기 · Shift+화살표로 고른 칸을 늘림 — 같은 줄 빈 칸만 · 4시간(16칸)에서 멈춤(R4 · W3-63) */
export function stretch(
  segments: readonly Segment[],
  anchor: number,
  target: number,
  free: (slot: number) => boolean
): { readonly from: number; readonly to: number } {
  const max = BOOKING_MAX_LENGTH_MS / BOOKING_STEP_MS
  const isFree = (i: number) =>
    segments.some((s) => s.kind === "free" && s.slot === i) && free(i)
  const step = target >= anchor ? 1 : -1
  let end = anchor
  while (end !== target) {
    const next = end + step
    if (!isFree(next) || Math.abs(next - anchor) + 1 > max) break
    end = next
  }
  return step > 0
    ? { from: anchor, to: end + 1 }
    : { from: end, to: anchor + 1 }
}

// ── 상태 글(W3-62 · W3-75) ──────────────────────────────────────

/** 격자 · 카드 · 도면이 보이는 상태 — 서버 `status` + 빈 시간 */
export type SlotView = ReservationStatus | "free"

/** 체크인 전 — 풀릴 때까지 남은 분(서버 releaseAt − 서버 지금 · 분 올림 · 0 아래로 내려가지 않음 — W3-75) */
export function releaseMinutes(r: RoomReservation, now: number): number {
  const at = r.releaseAt === undefined ? Number.NaN : ms(r.releaseAt)
  if (Number.isNaN(at)) return 0
  return Math.max(0, Math.ceil((at - now) / 60_000))
}

/** 상태 글 — 「체크인 전 — n분 뒤 자동 해제」 · 「사용 중」 · 「예약됨」 · 「끝남」 · 「풀림」 · 「취소됨」(서버 상태만 — W3-34) */
export function statusText(r: RoomReservation, now: number): string {
  const s = r.cancelled ? "cancelled" : r.status
  return s === "awaitingCheckIn"
    ? t.status.awaitingCheckIn(releaseMinutes(r, now))
    : t.status[s]
}

// ── 방 상세 · 내 예약 · 구역(W3-65 · W3-67 · W3-70) ───────────────

/** 다음 예약 글 — 그날이면 「10:00-11:00 주간 회의」 · 다른 날이면 「12월 19일 10:00-11:00 주간 회의」(D-034 1번) */
export function nextText(r: RoomReservation, today: string): string {
  const day = seoulDate(ms(r.startAt))
  const range = rangeText(r.startAt, r.endAt)
  return day === today
    ? t.table.slot(range, r.title)
    : t.table.slotOnDay(dateText(day, today), range, r.title)
}

/** 내가 만든 예약인지(사람 계정 — 키오스크 예약 · 로컬 예약은 아님) */
export const isMine = (r: RoomReservation, userId: string): boolean =>
  r.local !== true && r.createdBy.kind === "user" && r.createdBy.id === userId

/** 오늘 내 예약 — 오늘에 걸친 내가 만든 예약 · 끝난 · 취소된 · 풀린 것 뺌 · 시작 차례(W3-70) */
export function myToday(
  list: readonly RoomReservation[],
  userId: string,
  now: number
): RoomReservation[] {
  const from = dayStart(seoulDate(now))
  const to = from + DAY_MS
  return list
    .filter(
      (r) =>
        isMine(r, userId) &&
        !isGone(r) &&
        r.status !== "ended" &&
        ms(r.startAt) < to &&
        from < ms(r.endAt)
    )
    .sort(byStart)
}

/** 예약 하나에 낼 수 있는 단추 — 상태마다 고를 수 있는 것만(W3-64 · W3-70 · W3-72 · W3-77) */
export type ActionKind = "checkIn" | "finish" | "retime" | "extend" | "cancel"

export function actionsOf(
  r: RoomReservation,
  account: { readonly role: string; readonly userId: string }
): ActionKind[] {
  if (!canEdit(r, account) || !isOpen(r)) return []
  const out: ActionKind[] = []
  if (r.status === "awaitingCheckIn") out.push("checkIn")
  if (r.status === "awaitingCheckIn" || r.status === "inUse") out.push("finish")
  out.push("retime")
  if (extendChoices(r).length > 0) out.push("extend")
  out.push("cancel")
  return out
}

export type Zone = { readonly id: string; readonly name: string }

/**
 * 구역 고르기 목록 — 전체 상태의 구역 가운데 계정이 볼 수 있는 방이 있는 구역만(W3-67 · `canViewRoom`).
 * `canView`는 방 ID마다 볼 수 있는지(앱이 core 권한 함수로 넘김)
 */
export function zoneChoices(
  data: Pick<OfficeData, "zones" | "rooms">,
  canView: (roomId: string) => boolean
): Zone[] {
  const raw = Array.isArray(data.zones) ? (data.zones as unknown[]) : []
  const zones: Zone[] = []
  for (const z of raw) {
    if (typeof z !== "object" || z === null) continue
    const { id, name } = z as { id?: unknown; name?: unknown }
    if (typeof id !== "string" || typeof name !== "string") continue
    if ([...data.rooms.values()].some((r) => r.zoneId === id && canView(r.id)))
      zones.push({ id, name })
  }
  return zones
}
