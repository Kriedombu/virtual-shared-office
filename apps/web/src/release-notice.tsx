// 풀리기 전 웹 토스트(B13 — 판정 표 09 W3-76 · 사람이 정할 것 10번) — W-1 · W-2 · W-3 어느 화면에서나
// 내가 만든 체크인 전 예약이 풀리기 5분 전에 한 번: 「hh:mm 회의실 A 예약이 5분 뒤 자동 해제됩니다. 체크인을 눌러 주십시오」 + 「체크인」 단추
// - 후보는 REST 예약 목록(전체 꼴 — 내 예약 · 취소 아님 · 풀릴 시각이 있음)에서 고른다. 실시간 예약 사건은 공개용 꼴이라 그 칸이 없다 —
//   화면을 연 뒤 생긴 예약도 후보가 되게(D-091). 목록은 실시간 사건 지문(rooms/model.ts `reservationSignature`)이 바뀔 때 한 번 다시 받는다.
//   띄우기 전에 REST로 한 번 다시 받아 서버가 아직 「체크인 전」이라고 할 때만 띄운다(W3-34)
// - 한 번만: 세대 + 예약 ID를 이 브라우저 localStorage에 적는다 — 새로고침 · 다른 탭에서도 다시 띄우지 않음
//   (판정 줄의 「sessionStorage」는 D-037에서 localStorage로 바로잡힘 — sessionStorage는 탭마다 따로라 「다른 탭에서도」를 지키지 못함)
// - 띄운 토스트는 그 예약이 더는 알릴 것이 아니면(체크인 · 풀림 · 취소 · 서버가 다시 떠 세대가 바뀜) 닫는다 — 없는 예약의 「체크인」 단추를 남기지 않음(W3-81)
// - 외부 발송 없음(브라우저 안 토스트만)
import { roomNameOf } from "@vso/realtime"
import { useCheckInReservation, useReservations } from "@vso/api/hooks"
import type { ApiClient } from "@vso/api"
import { parseInstant } from "@vso/core"
import { Button, notify } from "kriedombu-ui"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import type { Live } from "./live.ts"
import { messages } from "./messages.ts"
import { commandFailure } from "./rooms/errors.ts"
import {
  hhmm,
  isFull,
  latestReport,
  reservationSignature,
} from "./rooms/model.ts"
import type { SessionStore } from "./session.ts"

const t = messages.rooms

/** 풀리기 몇 ms 앞에 알리는지(사람이 정할 것 10번 — 5분) */
export const RELEASE_NOTICE_MS = 5 * 60_000

/** 이미 띄운 예약을 적는 열쇠(세대마다 — 다시 뜬 서버의 같은 ID 예약은 다른 예약) */
export const releaseNoticeKey = (generation: string, id: string): string =>
  `vso:release-notice:${generation}:${id}`

type Candidate = {
  readonly id: string
  readonly roomId: string
  readonly startAt: number
  readonly releaseAt: number
}

const ms = (iso: unknown): number =>
  typeof iso === "string" ? (parseInstant(iso) ?? Number.NaN) : Number.NaN

/** 알릴 수 있는 예약 — 내가 만든 · 취소 아님 · 체크인 없음 · 풀릴 시각이 있음(시작 + 10분 — 서버 값) */
export function releaseCandidates(
  reservations: Iterable<unknown>,
  userId: string
): Candidate[] {
  const out: Candidate[] = []
  for (const x of reservations) {
    if (typeof x !== "object" || x === null) continue
    const r = x as Parameters<typeof isFull>[0]
    if (!isFull(r)) continue
    if (r.cancelled || r.checkIn !== null) continue
    if (r.createdBy.kind !== "user" || r.createdBy.id !== userId) continue
    if (
      r.status === "ended" ||
      r.status === "released" ||
      r.status === "cancelled"
    )
      continue
    const releaseAt = ms(r.releaseAt)
    const startAt = ms(r.startAt)
    if (Number.isNaN(releaseAt) || Number.isNaN(startAt)) continue
    out.push({ id: r.id, roomId: r.roomId, startAt, releaseAt })
  }
  return out
}

/** 지금 알릴 때인지 — 풀릴 시각 − 5분 ≤ 서버 지금 < 풀릴 시각 */
export const inNoticeWindow = (c: Candidate, now: number): boolean =>
  now >= c.releaseAt - RELEASE_NOTICE_MS && now < c.releaseAt

export function ReleaseNotice({
  live,
  sessions,
  api,
}: {
  readonly live: Live
  readonly sessions: SessionStore
  readonly api: ApiClient
}) {
  const state = useSyncExternalStore(live.subscribe, live.getState)
  const session = useSyncExternalStore(sessions.subscribe, sessions.get)
  const data = state.snap.data
  const userId = session?.account.userId
  const server = state.snap.mode.kind === "server"
  const checkIn = useCheckInReservation(api)
  const checkInRef = useRef(checkIn)
  checkInRef.current = checkIn
  const asking = useRef(new Set<string>())
  // 띄운 토스트 — 예약 ID → 토스트 열쇠 · 세대
  const shown = useRef(new Map<string, { key: string; generation: string }>())
  // 서버 지금 — 가장 늦은 기기 보고에 맞춘 브라우저 시계(W-3 `useServerNow`와 같은 꼴)
  const latest = latestReport(data)
  const offset = useRef<{ latest: number | undefined; offset: number }>({
    latest: undefined,
    offset: 0,
  })
  if (latest !== undefined && latest !== offset.current.latest)
    offset.current = { latest, offset: latest - Date.now() }
  const list = useReservations(api)
  const refetch = list.refetch
  const signature =
    data === undefined || !server
      ? undefined
      : `${data.generation}|${reservationSignature(data.reservations.values())}`
  const seen = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (signature === undefined) return
    if (seen.current !== undefined && seen.current !== signature) void refetch()
    seen.current = signature
  }, [signature, refetch])
  const candidates =
    data === undefined ||
    userId === undefined ||
    !server ||
    list.data === undefined ||
    list.data.generation !== data.generation
      ? []
      : releaseCandidates(list.data.reservations, userId)
  const has = candidates.length > 0
  const [tick, setTick] = useState(0)
  // 후보가 있는 동안만 1초마다 본다
  useEffect(() => {
    if (!has) return
    const id = setInterval(() => setTick((n) => n + 1), 1000)
    return () => clearInterval(id)
  }, [has])

  const generation = data?.generation
  const roomName = (id: string) => roomNameOf(data, id, messages.unknownRoom)
  const ids = candidates.map((c) => c.id).join(",")
  // 더는 알릴 것이 아닌 예약의 토스트를 닫음
  useEffect(() => {
    const still = new Set(ids === "" ? [] : ids.split(","))
    for (const [id, s] of shown.current)
      if (s.generation !== generation || !still.has(id)) {
        notify.close(s.key)
        shown.current.delete(id)
      }
  }, [generation, ids])
  useEffect(() => {
    if (generation === undefined) return
    const now = Date.now() + offset.current.offset
    for (const c of candidates) {
      const key = releaseNoticeKey(generation, c.id)
      if (!inNoticeWindow(c, now)) continue
      if (localStorage.getItem(key) !== null || asking.current.has(c.id))
        continue
      asking.current.add(c.id)
      void api
        .listReservations()
        .then((body) => {
          if (body.generation !== generation) return
          const r = body.reservations.find((x) => x.id === c.id)
          if (r === undefined || !isFull(r)) return
          if (r.status !== "awaitingCheckIn" || r.checkIn !== null) return
          if (localStorage.getItem(key) !== null) return
          localStorage.setItem(key, String(now))
          show(c, roomName(c.roomId), generation)
        })
        .catch(() => undefined)
        .finally(() => asking.current.delete(c.id))
    }
    // tick: 1초마다 다시 봄
  }, [tick, generation, ids])

  const show = (c: Candidate, room: string, gen: string) => {
    let toastKey = ""
    const press = () => {
      void checkInRef.current
        .submit({ id: c.id })
        .then((res) => {
          notify.close(toastKey)
          shown.current.delete(c.id)
          const v = res.reservation
          const at = ms("checkIn" in v ? v.checkIn?.at : undefined)
          notify.success(
            t.checkedIn(
              hhmm(Number.isNaN(at) ? Date.now() + offset.current.offset : at),
              room
            )
          )
        })
        .catch((e: unknown) => {
          const f = commandFailure(e, "checkIn")
          notify.warning(f.title, { description: f.detail })
        })
    }
    toastKey = notify.warning(t.releaseSoon(hhmm(c.startAt), room), {
      timeout: 0,
      description: (
        <Button
          variant="primary"
          size="sm"
          onPress={press}
          data-part="release-check-in"
          data-id={c.id}
        >
          {t.checkIn}
        </Button>
      ),
    })
    shown.current.set(c.id, { key: toastKey, generation: gen })
  }
  return null
}
