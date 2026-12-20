// M-3 회의실 예약과 QR 입장권의 계산 — 화면 없는 함수(판정 표 15 MB-38-MB-44)
// 예약 규칙 · 겹침은 서버가 판정한다(앱이 다시 판정하지 않음 — MB-38). 앱은 15분 칸으로 고르게 하고 서버 거절을 글로 바꾼다
import { isApiError, type Reservation, type ReservationView } from "@vso/api"
import {
  BOOKING_DAYS_AHEAD,
  BOOKING_MAX_LENGTH_MS,
  BOOKING_STEP_MS,
  BOOKING_RULE_CODES,
  parseInstant,
  seoulDate,
  seoulInstant,
  toSeoulIso,
} from "@vso/core"
import { messages } from "../messages.ts"
import { msHourMinute } from "./format.ts"

const t = messages.rooms

/** 끝나지 않은 예약 상태 */
const LIVE: ReadonlySet<string> = new Set([
  "scheduled",
  "awaitingCheckIn",
  "inUse",
])

/** 사람 계정 예약(키오스크 꼴이 아님)만 */
const isFull = (r: ReservationView): r is Reservation => "createdBy" in r

/** 내가 만든 · 끝나지 않은 예약 — 시작 차례(MB-41 — 연장 · 취소 단추는 내 예약에만) */
export function myReservations(
  list: readonly ReservationView[],
  userId: string
): Reservation[] {
  return list
    .filter(isFull)
    .filter(
      (r) =>
        r.createdBy.kind === "user" &&
        r.createdBy.id === userId &&
        !r.cancelled &&
        LIVE.has(r.status)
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
}

export function lineOf(
  r: Reservation,
  roomName: (id: string) => string
): MyLine {
  const start = parseInstant(r.startAt) ?? 0
  const end = parseInstant(r.endAt) ?? 0
  return {
    id: r.id,
    roomId: r.roomId,
    room: roomName(r.roomId),
    day: seoulDate(start),
    time: t.time(msHourMinute(start), msHourMinute(end)),
    start,
    end,
  }
}

/** 「오늘」 카드 — 지금(서버 시각)보다 늦게 끝나는 내 예약 가운데 가장 가까운 것(오늘 날짜에 있을 때만) */
export function todayCard(
  lines: readonly MyLine[],
  now: number
): MyLine | undefined {
  const today = seoulDate(now)
  return lines.find((l) => l.end > now && l.day === today)
}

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

/** 예약하기 — 고를 수 있는 날짜(오늘 + 6일 — core BOOKING_DAYS_AHEAD) */
export function dayChoices(now: number): string[] {
  const today = seoulDate(now)
  const base = seoulInstant(today, "12:00")
  return Array.from({ length: BOOKING_DAYS_AHEAD }, (_, i) =>
    seoulDate(base + i * 24 * 60 * 60 * 1000)
  )
}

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

/** REST 실패 → 거절 · 오류 글(MB-41 · MB-42) */
export function roomErrorOf(e: unknown): RoomError {
  if (!isApiError(e)) return "other"
  const f = e.failure
  if (f.kind === "auth") return "auth"
  if (f.kind === "forbidden") return "forbidden"
  if (f.kind === "network" || f.kind === "timeout") return "network"
  const code = e.code
  if (code === "CONFLICT") return "overlap"
  if (code === "CANCELLED" || code === "RELEASED" || code === "ENDED")
    return "gone"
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
