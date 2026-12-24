// 화면 K-3 — 즉시 예약 · 연장(FormDialog) · 취소 · 체크인 · 지금 끝내기(ConfirmDialog)(판정 표 11 KI-48-KI-60 · KI-76 · KI-77)
// - 같은 대화상자 안에서 응답만 끊긴 뒤 다시 누르면 같은 Idempotency-Key(KI-55) — 입력이 바뀌거나 서버가 답하면 새 키
//   다시 보냄은 그때 보낸 입력 그대로 · 화면의 길이 검사 없이 보낸다: 끊긴 요청으로 서버에는 이미 예약이 생겼을 수 있고,
//   화면의 어림 시각이 서버보다 조금 늦으면 그 예약이 「다음 예약」으로 보여 길이가 모두 막혀 다시 보냄이 나가지 않았다(검증기록 11)
// - 두 번 눌러도 요청 하나(부품의 처리 중 + 여기서 한 번 더 막음 — KI-55)
// - 연결이 끊겼거나 다시 맞추는 중이면 보내지 않고 까닭(KI-58 · 사람이 정할 것 7번) — FormDialog 보내기 잠금(isSubmitDisabled · disabledReason — v0.13.0 · 장부 K-13)
//   ConfirmDialog에는 까닭 칸이 없어(isConfirmDisabled뿐) 오류 자리에 미리 보이고 누르면 거절(장부 K-25)
// - 보내지 않고 닫는 바닥 단추는 FormDialog 기본 「취소」 · ×는 「{제목} 닫기」(장부 K-18) — ConfirmDialog는 ×가 없어 「닫기」 그대로
// - 서버가 거절하면 대화상자를 닫지 않고 그 까닭(서버 판정이 기준 — 화면의 사전 검사를 빼도 같은 거절)
import {
  isApiError,
  newIdempotencyKey,
  type ApiClient,
  type KioskReservation,
} from "@vso/api"
import {
  ConfirmDialog,
  Field,
  FormDialog,
  Prose,
  RadioGroup,
  Stack,
  type DialogError,
} from "kriedombu-ui"
import { useRef, useState } from "react"
import type { Lock } from "../connection.ts"
import { messages } from "../messages.ts"
import {
  bookInput,
  hm,
  range,
  type BookInput,
  type Booking,
  type DoorActions,
  type LengthOption,
} from "../model.ts"
import { TITLE_MAX, type BookMinutes } from "../values.ts"

const d = messages.dialog
const door = messages.door

export type Result = {
  readonly tone: "success" | "warning"
  readonly title: string
  readonly detail?: string
}

/** 서버 거절 · 실패 → 대화상자 오류 */
export function errorOf(e: unknown, fallback: string): DialogError {
  if (isApiError(e)) {
    const f = e.failure
    if (f.kind === "forbidden") return { title: d.denied }
    const code = e.code
    if (code === "CONFLICT")
      return { title: d.conflict, detail: d.conflictDetail }
    if (code === "EXTEND_LIMIT") return { title: d.extendLimit }
    if (code === "ENDED") return { title: d.alreadyEnded }
    if (code === "CANCELLED") return { title: d.alreadyCancelled }
    if (code === "RELEASED") return { title: d.released }
  }
  return { title: fallback, detail: d.failedDetail }
}

/** 대화상자 안 보내기 잠금 까닭 — 끊김 · 다시 맞추는 중 모두 「연결이 끊겨 예약할 수 없습니다」(판정 표 KI-58 원문) · 로컬은 대화상자가 닫힘 */
const lockReason = (lock: Lock): string | undefined =>
  lock === undefined
    ? undefined
    : lock === "local"
      ? door.lockedLocal
      : door.lockedOffline

/** ConfirmDialog 몫 — 까닭 칸이 없어 오류 자리에(장부 K-25) */
const lockError = (lock: Lock): DialogError | null => {
  const why = lockReason(lock)
  return why === undefined ? null : { title: why }
}

/** 응답의 예약 시각(ms) — 꼴이 틀리면 undefined(KI-59 「서버 500 · 꼴 → 예약하지 못했습니다」 — 틀린 꼴을 성공으로 그리지 않음) */
function timeOf(
  r: { readonly reservation?: unknown } | null,
  field: "startAt" | "endAt"
): number | undefined {
  const res = r?.reservation as Record<string, unknown> | undefined
  const v = res?.[field]
  if (typeof v !== "string") return undefined
  const ms = Date.parse(v)
  return Number.isNaN(ms) ? undefined : ms
}

/** 응답만 끊긴 실패면 같은 키를 남긴다(같은 키로 다시 — 서버에서 한 번) */
const keepKey = (e: unknown) =>
  isApiError(e) &&
  (e.failure.kind === "network" || e.failure.kind === "timeout")

/** 한 대화상자의 한 시도 — 키 · 처리 중 · 오류 · 응답만 끊긴 시도의 입력 */
function useAttempt<I = undefined>() {
  const key = useRef<string | undefined>(undefined)
  const kept = useRef<I | undefined>(undefined)
  const busy = useRef(false)
  const [error, setError] = useState<DialogError | null>(null)
  // 응답만 끊긴 시도가 남아 있는가 — 그리기에서 읽는 값(빈 상태 잠금은 남은 시도가 없을 때만 — 머리 주석)
  const [hasKept, setHasKept] = useState(false)
  return {
    error,
    setError,
    hasKept,
    /** 입력이 바뀌면 새 키 */
    reset: () => {
      key.current = undefined
      kept.current = undefined
      setHasKept(false)
    },
    /** 응답만 끊긴 시도가 남아 있으면 그때 보낸 입력(같은 키로 그대로 다시 보낼 것) */
    keptInput: (): I | undefined =>
      key.current === undefined ? undefined : kept.current,
    async run<R>(
      send: (key: string) => Promise<R>,
      fallback: string,
      input?: I
    ): Promise<R> {
      if (busy.current) throw new Error("busy")
      busy.current = true
      key.current ??= newIdempotencyKey()
      kept.current = input
      setError(null)
      try {
        const r = await send(key.current)
        key.current = undefined
        kept.current = undefined
        setHasKept(false)
        return r
      } catch (e) {
        if (keepKey(e)) setHasKept(true)
        else {
          key.current = undefined
          kept.current = undefined
          setHasKept(false)
        }
        setError(errorOf(e, fallback))
        throw e
      } finally {
        busy.current = false
      }
    },
  }
}

// ── 즉시 예약 ──

export function BookDialog({
  isOpen,
  onOpenChange,
  initial,
  actions,
  lock,
  api,
  onDone,
}: {
  readonly isOpen: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly initial: BookMinutes
  readonly actions: DoorActions
  readonly lock: Lock
  readonly api: ApiClient
  /** reservation — 응답의 예약(이 단말 표시 mine · 상태 — 다시 받기 전에 얹음 · D-087) */
  readonly onDone: (b: {
    readonly start: number
    readonly end: number
    readonly reservation: KioskReservation
  }) => void
}) {
  const first =
    actions.lengths.find(
      (l) => l.minutes === initial && l.blockedBy === undefined
    ) ?? actions.lengths.find((l) => l.blockedBy === undefined)
  const [minutes, setMinutes] = useState<BookMinutes | undefined>(
    first?.minutes
  )
  const [title, setTitle] = useState<string>(d.titleDefault)
  const attempt = useAttempt<BookInput>()
  const chosen: LengthOption | undefined = actions.lengths.find(
    (l) => l.minutes === minutes && l.blockedBy === undefined
  )
  const empty = actions.bookEmptyAt
  // 보내기 잠금 까닭 — 연결 잠금이 먼저 · 빈 상태는 응답만 끊긴 시도가 없을 때만(그 시도는 같은 본문으로 다시 보냄 — 머리 주석)
  const reason =
    lockReason(lock) ??
    (empty !== undefined && !attempt.hasKept ? d.empty(hm(empty)) : undefined)

  // 잠그면 부품이 부르지 않는다(누름 · Enter 모두 — isSubmitDisabled)
  const submit = async () => {
    // 응답만 끊긴 시도가 있으면 그 본문 그대로(서버가 한 번만 처리 · 같은 응답) — 화면의 길이 검사는 새 시도에만(model bookInput)
    const input = bookInput(attempt.keptInput(), chosen, title, d.titleDefault)
    if (input === undefined) {
      attempt.setError({ title: d.empty(hm(empty ?? 0)) })
      throw new Error("empty")
    }
    const r = await attempt.run(
      (key) => api.createKioskReservation(input, key),
      d.failed,
      input
    )
    const start = timeOf(r, "startAt")
    const end = timeOf(r, "endAt")
    if (start === undefined || end === undefined) {
      attempt.setError({ title: d.failed, detail: d.failedDetail })
      throw new Error("shape")
    }
    onDone({ start, end, reservation: r.reservation })
  }

  return (
    <FormDialog
      title={d.bookTitle}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onSubmit={submit}
      description={d.bookDescription}
      submitLabel={d.submit}
      pendingLabel={d.pending}
      isSubmitDisabled={reason !== undefined}
      disabledReason={reason}
      error={attempt.error}
      data-part="book-dialog"
    >
      <Stack>
        {empty === undefined && (
          <RadioGroup
            label={d.lengthLabel}
            value={minutes === undefined ? null : String(minutes)}
            onChange={(v) => {
              attempt.reset()
              attempt.setError(null)
              setMinutes(v === null ? undefined : (Number(v) as BookMinutes))
            }}
            options={actions.lengths.map((l) => ({
              value: String(l.minutes),
              label: d.length(l.minutes, range(l.start, l.end)),
              isDisabled: l.blockedBy !== undefined,
              help:
                l.blockedBy === undefined
                  ? undefined
                  : d.lengthBlocked(hm(l.blockedBy)),
            }))}
            data-part="book-length"
          />
        )}
        {empty === undefined && (
          <Field
            label={d.titleLabel}
            value={title}
            onChange={(v) => {
              attempt.reset()
              setTitle(v)
            }}
            maxLength={TITLE_MAX}
            description={d.titleHelp}
            autoComplete="off"
            data-part="book-title"
          />
        )}
      </Stack>
    </FormDialog>
  )
}

// ── 연장 ──

export function ExtendDialog({
  isOpen,
  onOpenChange,
  current,
  to,
  lock,
  api,
  onDone,
}: {
  readonly isOpen: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly current: Booking
  readonly to: number
  readonly lock: Lock
  readonly api: ApiClient
  readonly onDone: (newEnd: number) => void
}) {
  const attempt = useAttempt()
  const reason = lockReason(lock)
  // 잠그면 부품이 부르지 않는다(isSubmitDisabled)
  const submit = async () => {
    const r = await attempt.run(
      (key) => api.extendReservation(current.id, {}, key),
      d.extendFailed
    )
    const end = timeOf(r, "endAt")
    if (end === undefined) {
      attempt.setError({ title: d.extendFailed, detail: d.failedDetail })
      throw new Error("shape")
    }
    onDone(end)
  }
  return (
    <FormDialog
      title={d.extendTitle}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onSubmit={submit}
      description={d.extendDescription}
      submitLabel={d.extendSubmit}
      pendingLabel={d.extendPending}
      isSubmitDisabled={reason !== undefined}
      disabledReason={reason}
      error={attempt.error}
      data-part="extend-dialog"
    >
      <Prose>
        <p data-part="extend-target">
          {d.target(current.title, range(current.startAt, current.endAt))}
        </p>
        <p data-part="extend-range">
          {d.extendRange(hm(current.endAt), hm(to))}
        </p>
      </Prose>
    </FormDialog>
  )
}

// ── 취소 · 체크인 · 지금 끝내기 ──

export type ConfirmKind = "cancel" | "checkIn" | "end"

const CONFIRM = {
  cancel: {
    title: d.cancelTitle,
    action: d.cancelAction,
    pending: d.cancelPending,
    note: d.cancelNote,
    failed: d.cancelFailed,
    tone: "danger",
  },
  checkIn: {
    title: d.checkInTitle,
    action: d.checkInAction,
    pending: d.checkInPending,
    note: d.checkInNote,
    failed: d.checkInFailed,
    tone: "primary",
  },
  end: {
    title: d.endTitle,
    action: d.endAction,
    pending: d.endPending,
    note: d.endNote,
    failed: d.endFailed,
    tone: "danger",
  },
} as const

export function BookingConfirm({
  kind,
  isOpen,
  onOpenChange,
  current,
  lock,
  api,
  onDone,
}: {
  readonly kind: ConfirmKind
  readonly isOpen: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly current: Booking
  readonly lock: Lock
  readonly api: ApiClient
  readonly onDone: () => void
}) {
  const c = CONFIRM[kind]
  const attempt = useAttempt()
  const confirm = async () => {
    const locked = lockError(lock)
    if (locked !== null) {
      attempt.setError(locked)
      throw new Error("locked")
    }
    await attempt.run(
      (key) =>
        kind === "cancel"
          ? api.cancelReservation(current.id, key)
          : kind === "checkIn"
            ? api.checkInReservation(current.id, key)
            : api.finishReservation(current.id, key),
      c.failed
    )
    onDone()
  }
  return (
    <ConfirmDialog
      title={c.title}
      action={c.action}
      pendingLabel={c.pending}
      tone={c.tone}
      cancel={d.cancel}
      notes={[
        d.target(current.title, range(current.startAt, current.endAt)),
        c.note,
      ]}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      onConfirm={confirm}
      error={attempt.error ?? lockError(lock)}
      data-part={`${kind}-dialog`}
    />
  )
}
