// 예약 시간 규칙 — 플랜 3장 3번 「시간 규칙」. 서버와 화면이 함께 쓴다
// - 시간대는 Asia/Seoul 고정. 운영체제의 기본 시간대에 기대지 않는다(계산은 모두 epoch ms와 고정 오프셋)
// - API의 날짜 · 시간은 시간대가 적힌 ISO 8601
// - 예약은 [startAt, endAt) — 앞 예약의 종료와 뒤 예약의 시작이 같으면 겹치지 않는다
// - 종료는 시작보다 늦어야 한다 · 변경과 연장에도 같은 규칙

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

export type Reservation = TimeRange & {
  readonly id: string
  readonly roomId: string
  /** 수정 순번 — 시간 변경 · 연장 · 취소마다 오른다 */
  readonly revision: number
  readonly cancelled: boolean
}

/** 같은 방의 살아 있는 예약 가운데 겹치는 것(자기 자신은 뺀다 — 변경 · 연장) */
export function findConflict(
  existing: Iterable<Reservation>,
  candidate: TimeRange & { readonly roomId: string; readonly id?: string }
): Reservation | undefined {
  for (const r of existing) {
    if (r.cancelled || r.roomId !== candidate.roomId) continue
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
  readonly kind: "start" | "end"
}

/** 실행 직전에 다시 읽은 예약으로 이 작업이 아직 뜻이 있는지 — 취소 · 수정 순번 다름 · 세대 다름이면 아무것도 하지 않는다 */
export function isJobCurrent(
  job: AutomationJob,
  reservation: Reservation | undefined,
  generation: string
): boolean {
  if (reservation === undefined || reservation.cancelled) return false
  if (job.generation !== generation) return false
  return (
    reservation.id === job.reservationId &&
    reservation.revision === job.revision
  )
}
