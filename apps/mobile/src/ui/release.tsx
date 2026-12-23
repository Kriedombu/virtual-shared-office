// 풀리기 전 앱 안 알림(B13 — 판정 표 15 MB-77 · 웹 W3-76 토스트의 모바일 판 · 외부 발송 · 운영체제 알림 없음)
// 내가 만든 체크인 전 예약이 풀리기 5분 전에 한 번, 세 탭 위 줄에: 「hh:mm 회의실 A 예약이 5분 뒤 자동 해제됩니다. 체크인을 눌러 주십시오」 + 「체크인」 · 「확인」
// - 후보는 실시간 스냅숏의 예약(model/rooms.ts `releaseCandidates`)에서 고르고, 띄우기 전에 REST로 한 번 다시 받아 서버가 아직
//   「체크인 전」이라고 할 때만 띄운다(실시간 예약 이벤트는 수정 순번이 그대로인 체크인을 옛 이벤트로 거름 — 웹과 같은 까닭). 받은 목록은 M-3 캐시에도 넣는다
// - 한 번만: 세대 + 예약 ID마다(이 세션 메모리 — 토큰과 같은 수명 · MB-20) · 다시 받기가 실패해도 다시 묻지 않음(주기 요청 아님 — DR-7)
// - 띄운 알림은 그 예약이 더는 알릴 것이 아니면(체크인 · 자동 해제 · 취소 · 서버가 재시작되어 세대가 바뀜) 닫는다(웹 W3-81)
import { useQueryClient } from "@tanstack/react-query"
import { queryKeys } from "@vso/api"
import { parseInstant } from "@vso/core"
import { roomNameOf } from "@vso/realtime"
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { useApp, useLive, useServerNow } from "../context.tsx"
import { messages } from "../messages.ts"
import { msHourMinute } from "../model/format.ts"
import {
  inNoticeWindow,
  releaseCandidates,
  releaseNoticeKey,
  roomErrorOf,
} from "../model/rooms.ts"
import { useCheckInReservation, useReservations } from "../query.ts"
import { Btn, Notice } from "./parts.tsx"

const t = messages.rooms

type Note =
  | {
      readonly kind: "soon"
      readonly id: string
      readonly room: string
      readonly startAt: number
      readonly generation: string
    }
  | {
      readonly kind: "done"
      readonly tone: "success" | "danger"
      readonly text: string
    }

type Ctx = {
  readonly note: Note | undefined
  readonly busy: boolean
  readonly checkIn: () => void
  readonly ack: () => void
}

const ReleaseContext = createContext<Ctx | null>(null)

export function ReleaseProvider({
  children,
}: {
  readonly children: ReactNode
}) {
  const { api, session } = useApp()
  const state = useLive()
  const now = useServerNow()
  const client = useQueryClient()
  const list = useReservations(api)
  const checkIn = useCheckInReservation(api)
  const data = state.snap.data
  const server = state.snap.mode.kind === "server"
  const generation = data?.generation
  const candidates =
    data === undefined || !server
      ? []
      : releaseCandidates(data.reservations.values(), session.account.userId)
  const asked = useRef(new Set<string>())
  const [note, setNote] = useState<Note | undefined>(undefined)

  // 더는 알릴 것이 아니면 닫음 — 후보에서 빠짐 · 세대 바뀜 · REST 목록(M-3에서 체크인 · 지금 끝내기 뒤 다시 받음)이 체크인 전이 아님
  const ids = candidates.map((c) => c.id).join(",")
  const served =
    note?.kind === "soon"
      ? list.data?.reservations.find((r) => r.id === note.id)
      : undefined
  const settled =
    served !== undefined &&
    "createdBy" in served &&
    (served.status !== "awaitingCheckIn" || served.checkIn !== null)
  useEffect(() => {
    if (note?.kind !== "soon") return
    const still = ids === "" ? [] : ids.split(",")
    if (note.generation !== generation || !still.includes(note.id) || settled)
      setNote(undefined)
  }, [generation, ids, note, settled])

  // 1초마다(서버 시각이 바뀔 때마다) 알릴 때가 된 후보를 본다 — 예약마다 한 번만 다시 받는다
  useEffect(() => {
    if (generation === undefined) return
    for (const c of candidates) {
      if (!inNoticeWindow(c, now)) continue
      const key = releaseNoticeKey(generation, c.id)
      if (asked.current.has(key)) continue
      asked.current.add(key)
      void api.listReservations().then(
        (body) => {
          client.setQueryData(queryKeys.reservations(api.scope()), body)
          if (body.generation !== generation) return
          const r = body.reservations.find((x) => x.id === c.id)
          if (r === undefined || !("createdBy" in r)) return
          if (r.status !== "awaitingCheckIn" || r.checkIn !== null) return
          setNote({
            kind: "soon",
            id: c.id,
            room: roomNameOf(data, c.roomId, messages.unknownRoom),
            startAt: c.startAt,
            generation,
          })
        },
        () => undefined
      )
    }
  }, [now, generation, ids])

  const value: Ctx = {
    note,
    busy: checkIn.isPending,
    ack: () => setNote(undefined),
    checkIn: () => {
      if (note?.kind !== "soon") return
      const room = note.room
      void checkIn.submit({ id: note.id }).then(
        (r) => {
          if (r === undefined) return
          const v = r.reservation
          const at =
            "checkIn" in v && v.checkIn !== null
              ? (parseInstant(v.checkIn.at) ?? now)
              : now
          setNote({
            kind: "done",
            tone: "success",
            text: t.checkedIn(msHourMinute(at), room),
          })
        },
        (e: unknown) =>
          setNote({
            kind: "done",
            tone: "danger",
            text: t.errors[roomErrorOf(e, "checkIn")],
          })
      )
    },
  }
  return (
    <ReleaseContext.Provider value={value}>{children}</ReleaseContext.Provider>
  )
}

/** 위 줄의 알림 자리(TopBar) — 공급자 밖(시험 등)이면 그리지 않음 */
export function ReleaseNotice() {
  const ctx = useContext(ReleaseContext)
  const note = ctx?.note
  if (ctx === null || note === undefined) return null
  if (note.kind === "done")
    return (
      <Notice
        tone={note.tone}
        text={note.text}
        live
        testID="release-result"
        action={
          <Btn label={t.releaseAck} variant="outline" onPress={ctx.ack} />
        }
      />
    )
  return (
    <Notice
      tone="warning"
      text={t.releaseSoon(msHourMinute(note.startAt), note.room)}
      live
      testID="release-soon"
      action={
        <>
          <Btn
            label={t.checkIn}
            busy={ctx.busy}
            onPress={ctx.checkIn}
            testID="release-check-in"
          />
          <Btn label={t.releaseAck} variant="outline" onPress={ctx.ack} />
        </>
      }
    />
  )
}
