// 화면 없는 계산 — 문 앞(K-2) · 대화상자(K-3) · 층 입구(K-4)가 보일 값(판정 표 11 · `model.test.ts`)
// - 예약 = 실시간 데이터(이벤트 — 시각 · 제목 · 수정 순번)에 다시 받은 목록(이 단말이 만든 것 · 체크인 · 서버 상태)을 얹은 것.
//   이벤트가 더 새것(수정 순번이 큼)이면 이벤트 칸을 쓴다 — 다시 받기를 기다리지 않고 그린다(KI-38)
// - 지금 · 다음 · 「hh:mm까지 비어 있음」 · 띠(쓸 수 있음 · 쓰는 중 · 곧 시작 · 체크인 전 n분 뒤 자동 해제 — B6)
// - 즉시 예약 길이 칸(끝 시각 · 다음 예약과 겹치면 꺼 둠 — KI-50) · 연장(2번 · 다음 예약 — KI-51 · KI-52 · KI-53) · 취소 · 체크인 · 지금 끝내기(KI-56 · KI-76 · KI-77)
// - 시각은 늘 한국 시간(브라우저 시간대와 상관없음 — KI-47 10 · KI-66 10)
// 화면의 사전 검사일 뿐 — 서버가 따로 판정한다(KI 머리 「서버 판정이 기준」)
import { releaseAtOf, seoulDate, toSeoulIso } from "@vso/core"
import { dateText } from "kriedombu-ui"
import type {
  KioskReservation,
  OfficeData,
  ReservationEntry,
  ReservationStatus,
  RoomEntry,
  Terminal,
} from "./types.ts"
import {
  BOOK_MINUTES,
  EXTEND_LIMIT,
  EXTEND_MINUTES,
  EXTEND_WARN_MS,
  SOON_MS,
  TITLE_MAX,
  type BookMinutes,
} from "./values.ts"

const MINUTE = 60_000

// ── 한국 시간 글 ──

// core toSeoulIso(고정 +09:00 · ICU에 기대지 않음 — admin · web과 같은 꼴) · 날짜 글은 kriedombu-ui dateText(린트 kui/no-runtime-date-format)

/** 「14:05」 */
export const hm = (ms: number): string => toSeoulIso(ms).slice(11, 16)
/** 「14:01:40」 */
export const hms = (ms: number): string => toSeoulIso(ms).slice(11, 19)
/** 「14:05-14:35」(범위는 하이픈 — KI-2) */
export const range = (start: number, end: number): string =>
  `${hm(start)}-${hm(end)}`
/** 한국 날짜 열쇠 — 「2026-12-20」 */
export const seoulDay = (ms: number): string => seoulDate(ms)
/** 날짜 — 「12월 20일 (일)」 */
export const dateOf = (ms: number): string =>
  dateText(seoulDay(ms), { style: "monthDay", weekday: true })

// ── 예약 ──

export type Booking = {
  readonly id: string
  readonly roomId: string
  readonly startAt: number
  readonly endAt: number
  readonly title: string
  /** 「김○○」 또는 「현장 예약」(서버가 낸 그대로 — KI-39) */
  readonly organizer: string
  readonly revision: number
  readonly kioskExtensions: number
  /** 이 단말이 만든 예약 */
  readonly mine: boolean
  readonly checkedIn: boolean
  readonly status: ReservationStatus
  /** 체크인 전 — 풀릴 시각 */
  readonly releaseAt: number | undefined
}

const str = (v: unknown, or = ""): string => (typeof v === "string" ? v : or)
const num = (v: unknown, or = 0): number => (typeof v === "number" ? v : or)
const bool = (v: unknown): boolean | undefined =>
  typeof v === "boolean" ? v : undefined
const time = (v: unknown): number => {
  const t = Date.parse(str(v))
  return Number.isNaN(t) ? 0 : t
}

/**
 * 지금(서버 시각) 상태 — 시각으로 정해지는 것(시작 전 · 끝남)은 이 자리에서, 서버만 아는 것(풀림 · 뜬 때 진행 중이던 시드 예약)은 받은 상태로
 * (core reservationStatus와 같은 차례 — 체크인 · 풀림은 서버가 정함)
 */
function statusAt(
  b: Omit<Booking, "status" | "releaseAt">,
  told: ReservationStatus | undefined,
  cancelled: boolean,
  now: number
): ReservationStatus {
  if (cancelled) return "cancelled"
  if (told === "released") return "released"
  if (now >= b.endAt) return "ended"
  if (now < b.startAt) return "scheduled"
  if (b.checkedIn || told === "inUse") return "inUse"
  return "awaitingCheckIn"
}

/** 실시간 예약 하나 + 다시 받은 같은 예약 → 보일 예약 */
export function bookingOf(
  entry: ReservationEntry,
  polled: KioskReservation | undefined,
  now: number
): Booking {
  // 수정 순번이 큰 쪽의 시각 · 제목 · 연장 횟수(같으면 이벤트 — 다시 받은 목록이 늦게 온 것일 수 있음)
  const fresh =
    polled !== undefined && polled.revision > entry.revision ? polled : entry
  const f = fresh as Readonly<Record<string, unknown>>
  const extra = (polled ?? entry) as Readonly<Record<string, unknown>>
  const base = {
    id: entry.id,
    roomId: entry.roomId,
    startAt: time(f["startAt"]),
    endAt: time(f["endAt"]),
    title: str(f["title"]),
    organizer: str(f["organizer"]),
    revision: num(f["revision"]),
    kioskExtensions: num(f["kioskExtensions"]),
    mine: bool(extra["mine"]) ?? false,
    checkedIn: bool(extra["checkedIn"]) ?? false,
  }
  const cancelled = (f["cancelled"] as boolean | undefined) === true
  const told = extra["status"] as ReservationStatus | undefined
  const status = statusAt(base, told, cancelled, now)
  const releaseAt =
    status === "awaitingCheckIn"
      ? typeof extra["releaseAt"] === "string"
        ? time(extra["releaseAt"])
        : releaseAtOf(base.startAt)
      : undefined
  return { ...base, status, releaseAt }
}

/** 살아 있는 예약(취소 · 풀림 · 끝남이 아님) */
const live = (b: Booking) =>
  b.status !== "cancelled" && b.status !== "released" && b.status !== "ended"

/** 그 방의 예약 — 시작 차례 */
export function bookingsOf(
  data: OfficeData,
  polled: ReadonlyMap<string, KioskReservation>,
  roomId: string,
  now: number
): Booking[] {
  return [...data.reservations.values()]
    .filter((r) => r.roomId === roomId)
    .map((r) => bookingOf(r, polled.get(r.id), now))
    .sort((a, b) => a.startAt - b.startAt || a.id.localeCompare(b.id))
}

// ── 방 하나의 지금(K-2 · K-4가 같이 씀) ──

export type Band =
  | { readonly kind: "free" }
  | { readonly kind: "busy" }
  | { readonly kind: "soon" }
  | { readonly kind: "awaiting"; readonly minutes: number }

export type RoomNow = {
  readonly room: RoomEntry
  /** 지금 진행 중인 예약 */
  readonly current: Booking | undefined
  /** 다음 예약(지금 뒤에 시작) */
  readonly next: Booking | undefined
  /** 비어 있으면 다음 예약 시작까지(오늘 다음 예약이 없으면 undefined — 「오늘 남은 예약 없이」) */
  readonly freeUntil: number | undefined
  readonly band: Band
  /** 오늘(한국 날짜) 예약 — 취소 · 풀림 뺌 */
  readonly today: readonly Booking[]
}

/**
 * 오늘 일정 칸에 보일 줄(KI-47 — 한 장에 들게) — 끝나지 않은 첫 예약부터 rows개. 모두 끝났으면 마지막 rows개.
 * 앞의 끝난 예약은 줄이지 않고 빼고, 뒤에 남은 수를 more로 낸다(「그 뒤 예약 n건」)
 */
export function scheduleWindow(
  today: readonly Booking[],
  now: number,
  rows: number
): { readonly shown: readonly Booking[]; readonly more: number } {
  const first = today.findIndex((b) => b.endAt > now)
  const start = first === -1 ? Math.max(0, today.length - rows) : first
  const shown = today.slice(start, start + rows)
  return { shown, more: today.length - start - shown.length }
}

export function roomNow(
  room: RoomEntry,
  bookings: readonly Booking[],
  now: number
): RoomNow {
  const alive = bookings.filter(live)
  const current = alive.find((b) => b.startAt <= now && now < b.endAt)
  const next = alive.find((b) => b.startAt > now)
  const day = seoulDay(now)
  const today = bookings.filter(
    (b) =>
      b.status !== "cancelled" &&
      b.status !== "released" &&
      (seoulDay(b.startAt) === day || seoulDay(b.endAt - 1) === day)
  )
  const freeUntil =
    current === undefined &&
    next !== undefined &&
    seoulDay(next.startAt) === day
      ? next.startAt
      : undefined
  let band: Band
  if (current !== undefined)
    band =
      current.status === "awaitingCheckIn" && current.releaseAt !== undefined
        ? {
            kind: "awaiting",
            minutes: Math.max(0, Math.ceil((current.releaseAt - now) / MINUTE)),
          }
        : { kind: "busy" }
  else if (next !== undefined && next.startAt - now <= SOON_MS)
    band = { kind: "soon" }
  else band = { kind: "free" }
  return { room, current, next, freeUntil, band, today }
}

// ── K-2 단추 · K-3 대화상자 ──

/** 즉시 예약에 보낼 본문(계약 KioskReservationInput) */
export type BookInput = {
  readonly minutes: BookMinutes
  readonly title: string
}

/**
 * 즉시 예약 「예약」을 눌렀을 때 보낼 본문 — 응답만 끊긴 시도가 남아 있으면 그때 보낸 본문 그대로(같은 키로 다시 · KI-55),
 * 아니면 고른 길이 · 제목(빈 제목은 기본 글 · 40자까지). 고를 길이가 없으면 undefined(빈 시간 글).
 * 남은 시도를 화면의 길이 검사보다 먼저 본다 — 끊긴 요청으로 서버에 이미 예약이 생겼고 화면의 어림 시각이 서버보다 조금 늦으면
 * 그 예약이 「다음 예약」으로 보여 길이가 모두 막혀, 검사를 먼저 하면 다시 보냄이 나가지 않았다(검증기록 11 — 실제 시각 04:42-04:49에 늘 남)
 */
export function bookInput(
  kept: BookInput | undefined,
  chosen: LengthOption | undefined,
  title: string,
  defaultTitle: string
): BookInput | undefined {
  if (kept !== undefined) return kept
  if (chosen === undefined) return undefined
  const name = title.trim() === "" ? defaultTitle : title.trim()
  return { minutes: chosen.minutes, title: name.slice(0, TITLE_MAX) }
}

export type LengthOption = {
  readonly minutes: BookMinutes
  readonly start: number
  readonly end: number
  /** 다음 예약과 겹침 — 꺼 두고 까닭 글(KI-50) */
  readonly blockedBy: number | undefined
}

export type DoorActions = {
  /** 즉시 예약 — 지금 진행 중인 예약이 없고 허용 기능 instant가 켜져 있을 때 */
  readonly book: boolean
  readonly lengths: readonly LengthOption[]
  /** 고를 길이가 없음 — 다음 예약 시작(KI-50 빈) */
  readonly bookEmptyAt: number | undefined
  /** 연장 — 진행 중 예약 · 허용 기능 extend. 막힌 까닭(2번 · 다음 예약)은 단추를 잠그고 글로 */
  readonly extend: boolean
  readonly extendBlocked: "limit" | "conflict" | undefined
  readonly extendTo: number | undefined
  /**
   * 취소 — 이 단말이 만든 예약 · 허용 기능 cancel · 시작 전이나 진행 중 둘 다(KI-56 · 0-다 5번).
   * 진행 중 예약이 이 단말 것이면 그것, 진행 중 예약이 없고 다음 예약이 이 단말 것이면 그것
   */
  readonly cancel: boolean
  readonly cancelTarget: Booking | undefined
  /** 지금 끝내기 — 이 단말이 만든 진행 중 예약 · 허용 기능 cancel(KI-77) */
  readonly end: boolean
  /** 체크인 — 진행 중 · 체크인 전(누가 만들었든 — KI-76) */
  readonly checkIn: boolean
}

export function doorActions(
  now: RoomNow,
  terminal: Pick<Terminal, "kind" | "abilities">,
  at: number
): DoorActions {
  const door = terminal.kind === "door"
  const ab = terminal.abilities
  const cur = now.current
  const lengths = BOOK_MINUTES.map((minutes) => {
    const end = at + minutes * MINUTE
    const blockedBy =
      now.next !== undefined && now.next.startAt < end
        ? now.next.startAt
        : undefined
    return { minutes, start: at, end, blockedBy }
  })
  const bookEmptyAt =
    cur === undefined && lengths.every((l) => l.blockedBy !== undefined)
      ? now.next?.startAt
      : undefined
  const extendTo =
    cur === undefined ? undefined : cur.endAt + EXTEND_MINUTES * MINUTE
  const extendBlocked =
    cur === undefined
      ? undefined
      : cur.kioskExtensions >= EXTEND_LIMIT
        ? "limit"
        : now.next !== undefined &&
            extendTo !== undefined &&
            now.next.startAt < extendTo
          ? "conflict"
          : undefined
  const mineNow = cur !== undefined && cur.mine
  const cancelTarget =
    cur !== undefined
      ? cur.mine
        ? cur
        : undefined
      : now.next?.mine === true
        ? now.next
        : undefined
  return {
    book: door && ab.instant && cur === undefined,
    lengths,
    bookEmptyAt,
    extend: door && ab.extend && cur !== undefined,
    extendBlocked,
    extendTo,
    cancel: door && ab.cancel && cancelTarget !== undefined,
    cancelTarget,
    end: door && ab.cancel && mineNow,
    checkIn: door && cur !== undefined && cur.status === "awaitingCheckIn",
  }
}

/** 연장 「성공 + 경고」 — 연장 뒤 끝에서 다음 예약까지 15분 안이면 그 시작(사람이 정할 것 8번) */
export function extendWarning(
  newEnd: number,
  next: Booking | undefined
): number | undefined {
  return next !== undefined &&
    next.startAt >= newEnd &&
    next.startAt - newEnd <= EXTEND_WARN_MS
    ? next.startAt
    : undefined
}

// ── 층 입구(K-4) ──

/** 층 이름 — 서버가 낸 층(없으면 빈 글) */
export function floorName(data: OfficeData): string {
  const f = data.floor as { readonly name?: unknown } | null
  return typeof f?.name === "string" ? f.name : ""
}

/** 구역 이름(방향 — 「동쪽 구역」) */
export function zoneName(data: OfficeData, zoneId: string): string {
  const zones = Array.isArray(data.zones)
    ? (data.zones as readonly {
        readonly id?: unknown
        readonly name?: unknown
      }[])
    : []
  const z = zones.find((x) => x.id === zoneId)
  return typeof z?.name === "string" ? z.name : ""
}

/** 층의 방 — 서쪽 구역 → 동쪽 구역 · 이름 차례(도면에서 왼쪽 → 오른쪽 — web W-2 planLayout과 같은 차례) */
export function floorRooms(data: OfficeData): RoomEntry[] {
  const zones = Array.isArray(data.zones)
    ? (data.zones as readonly { readonly id?: unknown }[]).map((z) => z.id)
    : []
  // 구역 목록 차례의 거꾸로(시드: 동 · 서 → 서 · 동) — 모르는 구역은 끝
  const order = (zoneId: string) => {
    const i = zones.indexOf(zoneId)
    return i < 0 ? zones.length : -i
  }
  return [...data.rooms.values()].sort(
    (a, b) =>
      order(a.zoneId) - order(b.zoneId) ||
      a.name.localeCompare(b.name, "ko-KR", { numeric: true })
  )
}

export type PlanBox = {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** 도면 좌표 — 방 칸은 한 줄(서 → 동) · 아래 복도 한 칸 */
export const PLAN = { room: { width: 300, height: 200 }, corridor: 80 } as const

export function floorPlan(rooms: readonly RoomEntry[]): {
  readonly width: number
  readonly height: number
  readonly rooms: readonly PlanBox[]
  readonly corridor: PlanBox
} {
  const w = PLAN.room.width
  const h = PLAN.room.height
  const width = Math.max(1, rooms.length) * w
  return {
    width,
    height: h + PLAN.corridor,
    rooms: rooms.map((r, i) => ({
      id: r.id,
      x: i * w,
      y: 0,
      width: w,
      height: h,
    })),
    corridor: { id: "corridor", x: 0, y: h, width, height: PLAN.corridor },
  }
}
