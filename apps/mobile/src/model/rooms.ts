// M-3 회의실 예약과 QR 입장권의 계산 — 화면 없는 함수(판정 표 15 MB-38-MB-44 · MB-73-MB-78)
// 예약 규칙 · 겹침은 서버가 판정한다(앱이 다시 판정하지 않음 — MB-38). 앱은 15분 칸으로 고르게 하고 서버 거절을 글로 바꾼다
// 상태(예약됨 · 체크인 전 · 사용 중 · 자동 해제)는 서버 응답 + 서버 시각(MB-73) — 자동 해제 · 체크인은 서버만 정하고, 앱은 시작 · 끝 시각이
// 지난 것만 서버 시각으로 옮긴다(목록을 주기로 다시 받지 않음 — DR-7 · DR-14 · 내 예약의 실시간 사건에서 다시 받음 `mineSignature`)
import { isApiError, type Reservation, type ReservationView } from "@vso/api"
import {
  BOOKING_DAYS_AHEAD,
  BOOKING_MAX_LENGTH_MS,
  BOOKING_STEP_MS,
  BOOKING_RULE_CODES,
  parseInstant,
  releaseAtOf,
  seoulDate,
  seoulInstant,
  toSeoulIso,
} from "@vso/core"
import { messages } from "../messages.ts"
import { msHourMinute } from "./format.ts"

const t = messages.rooms

/** 사람 계정 예약(키오스크 꼴이 아님)만 */
const isFull = (r: ReservationView): r is Reservation => "createdBy" in r

/** 서버 시각 — 가장 늦은 기기 보고 시각 + 그 뒤 흐른 휴대폰 시간(보고가 없으면 휴대폰 시계). 웹 W-3 `useServerNow`와 같은 꼴 */
export function serverNowOf(
  phoneNow: number,
  serverNow: number | null,
  receivedAt: number
): number {
  return serverNow === null
    ? phoneNow
    : serverNow + Math.max(0, phoneNow - receivedAt)
}

/** 내 예약 목록에 보이는 상태(B4 · B6 — 끝남 · 취소는 목록에서 뺌) */
export type MyStatus = "scheduled" | "awaitingCheckIn" | "inUse" | "released"

/**
 * 지금(서버 시각) 상태 — 서버가 정한 것(취소 · 자동 해제 · 체크인 · 뜬 때 진행 중이던 예약의 사용 중)은 그대로,
 * 시각만으로 바뀌는 것(시작 · 끝)은 서버 시각으로 옮긴다. 끝났거나 취소면 undefined
 */
export function statusOf(r: Reservation, now: number): MyStatus | undefined {
  if (r.cancelled || r.status === "cancelled" || r.status === "ended")
    return undefined
  const start = parseInstant(r.startAt) ?? 0
  const end = parseInstant(r.endAt) ?? 0
  if (now >= end) return undefined
  if (r.status === "released") return "released"
  if (now < start) return "scheduled"
  if (r.checkIn !== null || r.status === "inUse") return "inUse"
  return "awaitingCheckIn"
}

/** 내가 만든 · 끝나지 않은 예약(자동 해제된 것은 그 시간이 끝날 때까지 「자동 해제」로 남김) — 시작 차례(MB-41 — 단추는 내 예약에만) */
export function myReservations(
  list: readonly ReservationView[],
  userId: string,
  now: number
): Reservation[] {
  return list
    .filter(isFull)
    .filter(
      (r) =>
        r.createdBy.kind === "user" &&
        r.createdBy.id === userId &&
        statusOf(r, now) !== undefined
    )
    .sort(
      (a, b) =>
        (parseInstant(a.startAt) ?? 0) - (parseInstant(b.startAt) ?? 0) ||
        (a.id < b.id ? -1 : 1)
    )
}

export type MyLine = {
  readonly id: string
  readonly roomId: string
  readonly room: string
  readonly day: string
  readonly time: string
  readonly start: number
  readonly end: number
  readonly status: MyStatus
  /** 풀릴 시각(시작 + 10분 — 서버 값이 있으면 그것) */
  readonly releaseAt: number
}

export function lineOf(
  r: Reservation,
  roomName: (id: string) => string,
  now: number
): MyLine {
  const start = parseInstant(r.startAt) ?? 0
  const end = parseInstant(r.endAt) ?? 0
  const served =
    r.releaseAt === undefined ? undefined : parseInstant(r.releaseAt)
  return {
    id: r.id,
    roomId: r.roomId,
    room: roomName(r.roomId),
    day: seoulDate(start),
    time: t.time(msHourMinute(start), msHourMinute(end)),
    start,
    end,
    status: statusOf(r, now) ?? "released",
    releaseAt: served ?? releaseAtOf(start),
  }
}

/** 「오늘」 카드 — 지금(서버 시각)보다 늦게 끝나는 내 예약 가운데 가장 가까운 것(오늘 날짜 · 자동 해제 뺌) */
export function todayCard(
  lines: readonly MyLine[],
  now: number
): MyLine | undefined {
  const today = seoulDate(now)
  return lines.find(
    (l) => l.end > now && l.day === today && l.status !== "released"
  )
}

/** 체크인 전 — 풀릴 때까지 남은 분(풀릴 시각 − 서버 지금 · 분 올림 · 0 아래로 내려가지 않음 — 웹 W3-75와 같은 셈) */
export const releaseMinutes = (releaseAt: number, now: number): number =>
  Math.max(0, Math.ceil((releaseAt - now) / 60_000))

export type StatusView = {
  readonly text: string
  readonly tone: "neutral" | "info" | "warning"
}

/** 상태 글 · 색(웹 `slotTone`과 같게 — 체크인 전 warning · 사용 중 info · 예약됨 · 자동 해제 neutral · 색만으로 가르지 않음) */
export function statusView(line: MyLine, now: number): StatusView {
  switch (line.status) {
    case "awaitingCheckIn":
      return {
        text: t.status.awaitingCheckIn(releaseMinutes(line.releaseAt, now)),
        tone: "warning",
      }
    case "inUse":
      return { text: t.status.inUse, tone: "info" }
    case "scheduled":
      return { text: t.status.scheduled, tone: "neutral" }
    case "released":
      return { text: t.status.released, tone: "neutral" }
  }
}

/** 예약 하나에 낼 수 있는 단추 — 체크인은 체크인 전에만 · 지금 끝내기는 시작 뒤에만(시작 전에는 취소 — W3-77) · 자동 해제면 없음 */
export type RoomAction = "checkIn" | "finish" | "extend" | "cancel"

export function actionsOf(line: Pick<MyLine, "status">): RoomAction[] {
  switch (line.status) {
    case "awaitingCheckIn":
      return ["checkIn", "finish", "extend", "cancel"]
    case "inUse":
      return ["finish", "extend", "cancel"]
    case "scheduled":
      return ["extend", "cancel"]
    case "released":
      return []
  }
}

/** REST 목록(전체 꼴)에서 내가 만든 예약 ID — 실시간 사건은 공개용 꼴이라 만든 사람이 없어 「내 것」은 여기서 고른다(D-091) */
export function myIds(
  list: readonly ReservationView[],
  userId: string
): ReadonlySet<string> {
  return new Set(
    list
      .filter(isFull)
      .filter((r) => r.createdBy.kind === "user" && r.createdBy.id === userId)
      .map((r) => r.id)
  )
}

/**
 * 일반 사용자가 볼 수 있는 방(서버 「예약한 방」 — 끝나지 않은 · 취소 · 자동 해제 아닌 내 예약의 방 · store `permissionContext` · D-014)을 REST 목록에서.
 * 이 모음이 바뀌면 실시간 연결을 새로 붙여 전체 상태(보이는 기기)를 다시 받는다 — 연결할 때 받은 기기만 알아 예약한 방이 기기 탭에 없던 결함(아이패드 · D-091)
 */
export function viewScope(
  list: readonly ReservationView[],
  userId: string,
  now: number
): string {
  const rooms = new Set<string>()
  for (const r of list.filter(isFull)) {
    if (r.createdBy.kind !== "user" || r.createdBy.id !== userId) continue
    if (r.cancelled || r.status === "cancelled" || r.status === "released")
      continue
    if ((parseInstant(r.endAt) ?? 0) <= now) continue
    rooms.add(r.roomId)
  }
  return [...rooms].sort().join(",")
}

/**
 * 예약 목록을 다시 받을 지문 — 바뀌면 그 사건에서 REST 목록을 한 번 다시 받는다(DR-14 — 주기 · 타이머가 아니라 사건으로).
 * 실시간 예약 사건은 공개용 꼴이라 만든 사람 · 상태 · 체크인 · 풀릴 시각이 없다 → 그 칸은 REST 목록에서만 읽고, 실시간 데이터는 「다시 받을 때」로만 쓴다(D-091).
 * 넣는 것: 내 예약(REST 목록의 ID)의 수정 순번 · 같은 순번 사건 수(`notices` — 체크인은 순번을 올리지 않고 사건만 냄 · D-035) +
 * REST 목록에 아직 없는 예약(다른 기기 · 화면에서 새로 만듦 — 내 것인지 사건으로는 알 수 없음). 목록에 있는 남의 예약은 넣지 않는다
 */
export function syncSignature(
  realtime: Iterable<unknown>,
  list: readonly ReservationView[],
  userId: string
): string {
  const known = new Set(list.map((r) => r.id))
  const mine = myIds(list, userId)
  const out: string[] = []
  for (const x of realtime) {
    if (typeof x !== "object" || x === null) continue
    const r = x as Record<string, unknown>
    if (typeof r.id !== "string") continue
    if (known.has(r.id) && !mine.has(r.id)) continue
    out.push(`${r.id}:${String(r.revision)}:${String(r.notices ?? 0)}`)
  }
  return out.sort().join(",")
}

// ── 풀리기 전 앱 안 알림(B13 — 웹 W3-76 토스트와 같은 규칙) ──

/** 풀리기 몇 ms 앞에 알리는지(판정 표 09 사람이 정할 것 10번 — 5분) */
export const RELEASE_NOTICE_MS = 5 * 60_000

export type ReleaseCandidate = {
  readonly id: string
  readonly roomId: string
  readonly startAt: number
  readonly releaseAt: number
}

const msOf = (iso: unknown): number =>
  typeof iso === "string" ? (parseInstant(iso) ?? Number.NaN) : Number.NaN

/**
 * 알릴 수 있는 예약 — 실시간 스냅숏의 예약(꼴을 모르는 값)에서 내가 만든 · 취소 아님 · 체크인 없음 · 끝 · 자동 해제 아님.
 * 풀릴 시각은 서버 값이 있으면 그것, 없으면 시작 + 10분(core `releaseAtOf`)
 */
export function releaseCandidates(
  reservations: Iterable<unknown>,
  userId: string
): ReleaseCandidate[] {
  const out: ReleaseCandidate[] = []
  for (const x of reservations) {
    if (typeof x !== "object" || x === null) continue
    const r = x as Record<string, unknown>
    const by = r.createdBy as { kind?: unknown; id?: unknown } | undefined
    if (by?.kind !== "user" || by.id !== userId) continue
    if (r.cancelled === true) continue
    if (r.checkIn !== null && r.checkIn !== undefined) continue
    if (
      r.status === "ended" ||
      r.status === "released" ||
      r.status === "cancelled" ||
      r.status === "inUse"
    )
      continue
    const startAt = msOf(r.startAt)
    if (Number.isNaN(startAt) || typeof r.id !== "string") continue
    const served = msOf(r.releaseAt)
    out.push({
      id: r.id,
      roomId: typeof r.roomId === "string" ? r.roomId : "",
      startAt,
      releaseAt: Number.isNaN(served) ? releaseAtOf(startAt) : served,
    })
  }
  return out
}

/** 지금 알릴 때인지 — 풀릴 시각 − 5분 ≤ 서버 지금 < 풀릴 시각 */
export const inNoticeWindow = (c: ReleaseCandidate, now: number): boolean =>
  now >= c.releaseAt - RELEASE_NOTICE_MS && now < c.releaseAt

/** 한 번만 — 세대 + 예약 ID(다시 뜬 서버의 같은 ID 예약은 다른 예약) */
export const releaseNoticeKey = (generation: string, id: string): string =>
  `${generation}:${id}`

/** 날짜 묶음(내 예약 목록) */
export function byDay(
  lines: readonly MyLine[]
): { readonly day: string; readonly lines: MyLine[] }[] {
  const out: { day: string; lines: MyLine[] }[] = []
  for (const l of lines) {
    const last = out.at(-1)
    if (last !== undefined && last.day === l.day) last.lines.push(l)
    else out.push({ day: l.day, lines: [l] })
  }
  return out
}

/** 입장권 QR에 담는 것 — 예약 ID와 만료 시각만(표시용 · 비밀 값 아님 — MB-40 · 정할 것 14) */
export function ticketPayload(line: Pick<MyLine, "id" | "end">): string {
  return JSON.stringify({
    reservation: line.id,
    expiresAt: toSeoulIso(line.end),
  })
}

/**
 * 예약하기 — 고를 수 있는 날짜(오늘 + 6일 — core BOOKING_DAYS_AHEAD). 오늘 남은 15분 칸이 없으면(23:45 뒤) 오늘은 뺀다 —
 * 「오늘 00:00 시작」으로 다음 날을 보이거나 지난 칸으로 옮길 수 있던 결함(아이패드 23:52 · D-091)
 */
export function dayChoices(now: number): string[] {
  const today = seoulDate(now)
  const base = seoulInstant(today, "12:00")
  const days = Array.from({ length: BOOKING_DAYS_AHEAD }, (_, i) =>
    seoulDate(base + i * 24 * 60 * 60 * 1000)
  )
  return hasSlotLeft(today, now) ? days : days.slice(1)
}

/** 그날 지금 뒤로 고를 수 있는 15분 칸이 남았는가 */
const hasSlotLeft = (day: string, now: number): boolean =>
  earliestStart(day, now) <=
  seoulInstant(day, "00:00") + 24 * 60 * 60 * 1000 - BOOKING_STEP_MS

/** 그날 고를 수 있는 가장 이른 시작(15분 칸 · 오늘이면 지금 뒤 첫 칸) */
export function earliestStart(day: string, now: number): number {
  const midnight = seoulInstant(day, "00:00")
  if (seoulDate(now) !== day) return midnight
  return (
    midnight + Math.ceil((now - midnight) / BOOKING_STEP_MS) * BOOKING_STEP_MS
  )
}

/** 시작을 15분 칸만큼 옮김 — 그날 안 · 가장 이른 시작 뒤로만 */
export function shiftStart(
  start: number,
  steps: number,
  day: string,
  now: number
): number {
  const lo = earliestStart(day, now)
  const hi = seoulInstant(day, "00:00") + 24 * 60 * 60 * 1000 - BOOKING_STEP_MS
  return Math.min(hi, Math.max(lo, start + steps * BOOKING_STEP_MS))
}

/** 길이 고르기 — 15분 배수 · 4시간까지(core 값에서) */
export const LENGTHS_MIN: readonly number[] = Array.from(
  { length: BOOKING_MAX_LENGTH_MS / BOOKING_STEP_MS },
  (_, i) => ((i + 1) * BOOKING_STEP_MS) / 60_000
).filter((m) => m % 30 === 0 || m === 15)

/** 연장 한 번의 길이(분) — 15분 칸 하나 */
export const EXTEND_MIN = BOOKING_STEP_MS / 60_000

/** 날짜 칩 글 — 「오늘」 · 「12-21」 */
export const dayLabel = (day: string, now: number): string =>
  day === seoulDate(now) ? t.todayLabel : day.slice(5)

export type RoomError = keyof typeof t.errors

/** REST 실패 → 거절 · 오류 글(MB-41 · MB-42 · MB-75). op: 체크인 · 지금 끝내기는 시작 전 · 자동 해제 거절 글이 다르다(웹 W3-80) */
export function roomErrorOf(e: unknown, op?: "checkIn" | "finish"): RoomError {
  if (!isApiError(e)) return "other"
  const f = e.failure
  if (f.kind === "auth") return "auth"
  if (f.kind === "forbidden") return "forbidden"
  if (f.kind === "network" || f.kind === "timeout") return "network"
  const code = e.code
  if (code === "CONFLICT") return "overlap"
  if (code === "NOT_STARTED")
    return op === "finish" ? "notStartedFinish" : "notStarted"
  if (code === "RELEASED") return "released"
  if (code === "CANCELLED" || code === "ENDED") return "gone"
  if (code === "BAD_ORDER") return "order"
  if (
    code !== undefined &&
    (BOOKING_RULE_CODES as readonly string[]).includes(code)
  )
    return "rule"
  return "other"
}

/** 입장권이 쓸 수 있는가 — 세대가 바뀌어 그 예약이 목록에서 사라지면 쓸 수 없음(MB-42 · MB-51) */
export function ticketGone(
  held: { readonly id: string; readonly generation: string } | undefined,
  list:
    | {
        readonly generation: string
        readonly reservations: readonly ReservationView[]
      }
    | undefined
): boolean {
  if (held === undefined || list === undefined) return false
  return (
    held.generation !== list.generation &&
    !list.reservations.some((r) => r.id === held.id)
  )
}

/**
 * 「예약하기」를 열 수 있나 — 예약은 REST라 실시간 연결 끊김 · 다시 맞추는 중과 따로 열어 둔다(MB-43 · 웹과 같음).
 * 로컬 시뮬레이션 중에는 잠근다(MB-42) · 방 목록을 아직 못 받았으면 잠근다
 */
export function bookingOpen(input: {
  readonly mode: "server" | "local"
  readonly loaded: boolean
}): boolean {
  return input.mode !== "local" && input.loaded
}
