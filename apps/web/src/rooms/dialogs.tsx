// W-3 대화상자 — 예약 만들기(FormDialog) · 예약 상세(W3-64) · 방 상세(W3-65)
// 예약 상세에서 바꾸기 · 연장 · 취소 · 지금 끝내기는 겹친 대화상자를 열지 않고 같은 대화상자 안에서 양식으로 바뀐다
// (판정 표 09 사람이 정할 것 12번 — FormDialog는 kind가 바뀌어도 같은 대화상자 요소를 둔다 · 「뒤로」 · Esc · ×는 상세로)
// 명령은 결과를 모르는 실패(끊김 · 시간 초과) 뒤 같은 입력이면 같은 Idempotency-Key로 다시 보낸다(W3-8 · W3-80 · D-020)
import {
  useCancelReservation,
  useCheckInReservation,
  useCreateReservation,
  useExtendReservation,
  useFinishReservation,
  useRetimeReservation,
} from "@vso/api/hooks"
import type { ApiClient } from "@vso/api"
import { OccupancyStatus } from "@vso/ui"
import {
  Alert,
  Button,
  DateField,
  DetailList,
  EmptyState,
  Field,
  FormDialog,
  List,
  ListRow,
  Row,
  SectionHead,
  Select,
  Stack,
  StatusBadge,
  notify,
} from "kriedombu-ui"
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react"
import { messages } from "../messages.ts"
import { automationTone, occupancyTone, slotTone } from "../status.ts"
import type { OfficeData } from "../types.ts"
import { commandFailure, type CommandFailure } from "./errors.ts"
import {
  TITLE_MAX,
  actionsOf,
  automationLines,
  bookableDates,
  dayReservations,
  extendChoices,
  hhmm,
  localReservation,
  missedStart,
  nextOf,
  nextText,
  rangeText,
  readForm,
  readTimes,
  statusText,
  timeOptions,
  pastTime,
  timesOf,
  type ActionKind,
  type FormErrors,
  type FormInput,
  type RoomReservation,
  type RoomRow,
  type TimesInput,
} from "./model.ts"

const t = messages.rooms

export type Account = {
  readonly userId: string
  readonly role: string
  readonly name: string
}

/** 화면 한 벌의 공통 값 — 대화상자 · 격자 · 카드가 함께 읽는다 */
export type RoomsCtx = {
  readonly api: ApiClient
  readonly data: OfficeData
  /** 서버 지금(ms) */
  readonly now: number
  readonly today: string
  readonly account: Account
  readonly localMode: boolean
  readonly offline: boolean
  readonly lastSeen: string | null
  readonly roomName: (id: string) => string
  /** 고를 수 있는 방(구역 필터 뒤) */
  readonly roomOptions: readonly {
    readonly value: string
    readonly label: string
  }[]
  readonly list: readonly RoomReservation[]
  readonly onLocal: (value: Parameters<typeof localReservation>[1]) => void
}

// ── 명령 한 벌 ──────────────────────────────────────────────────

type Command<I, R> = {
  readonly submit: (input: I) => Promise<R>
  readonly retry: () => Promise<R>
  readonly isPending: boolean
}

/** 보내기 · 거절 글 — 결과를 모르는 실패 뒤 같은 입력이면 같은 키로(W3-8) · 「다시 시도」 단추도 같은 키 */
function useDialogCommand<I, R>(
  cmd: Command<I, R>,
  onDone: (result: R) => void,
  op?: "checkIn" | "finish"
) {
  const [failure, setFailure] = useState<CommandFailure | null>(null)
  const lastInput = useRef<string | undefined>(undefined)
  const send = async (input: I): Promise<R> => {
    const text = JSON.stringify(input)
    const again = failure?.retryable === true && lastInput.current === text
    lastInput.current = text
    setFailure(null)
    try {
      const r = again ? await cmd.retry() : await cmd.submit(input)
      onDone(r)
      return r
    } catch (e) {
      setFailure(commandFailure(e, op))
      throw e
    }
  }
  const retryNow = async (after?: () => void): Promise<void> => {
    setFailure(null)
    try {
      onDone(await cmd.retry())
      after?.()
    } catch (e) {
      setFailure(commandFailure(e, op))
    }
  }
  const error = (after?: () => void) =>
    failure === null
      ? null
      : {
          title: failure.title,
          detail: failure.detail,
          action: failure.retryable ? (
            <Button
              variant="outline"
              isDisabled={cmd.isPending}
              onPress={() => void retryNow(after)}
              data-part="dialog-retry"
            >
              {t.retry}
            </Button>
          ) : undefined,
        }
  return { send, error, failure, reset: () => setFailure(null) }
}

/** 필드 오류가 있으면 대화상자를 연 채로 둔다(FormDialog는 던지면 열린 채 — 첫 오류 필드로 초점) */
class FieldInvalid extends Error {}

// ── 시각 칸 ─────────────────────────────────────────────────────

/** 시작 · 끝 날짜(오늘부터 7일 안 — 달력에서 그 밖은 못 누름) · 시각(15분 칸 고르기 — R1-R4 · W3-78) */
function TimeFields({
  value,
  errors,
  now,
  keep,
  onChange,
}: {
  readonly value: TimesInput
  readonly errors: FormErrors
  readonly now: number
  /** 바꾸기 — 지금 값(칸이 아닌 시드 시각)도 고를 수 있게 */
  readonly keep?: TimesInput
  readonly onChange: (v: TimesInput) => void
}) {
  const range = bookableDates(now)
  // 지난 칸은 고를 수 없음(W3-78) — 바꾸기의 지금 값은 지났어도 남긴다(그대로 두고 끝만 바꿀 수 있게)
  const opts = (date: string, current: string | undefined, end: boolean) =>
    timeOptions(current).map((v) => ({
      value: v,
      label: v,
      isDisabled: v !== current && pastTime(date, v, now, end),
    }))
  return (
    <>
      <DateField
        label={t.form.startDate}
        value={value.startDate}
        minValue={keep === undefined ? range.min : undefined}
        maxValue={range.max}
        onChange={(v) => onChange({ ...value, startDate: v })}
        errorMessage={errors.startDate}
        withCalendar
        data-part="field-start-date"
      />
      <Select
        label={t.form.startTime}
        options={opts(value.startDate, keep?.startTime, false)}
        value={value.startTime === "" ? null : value.startTime}
        onChange={(v) => onChange({ ...value, startTime: v ?? "" })}
        errorMessage={errors.startTime}
        data-part="field-start-time"
      />
      <DateField
        label={t.form.endDate}
        value={value.endDate}
        onChange={(v) => onChange({ ...value, endDate: v })}
        errorMessage={errors.endDate}
        withCalendar
        data-part="field-end-date"
      />
      <Select
        label={t.form.endTime}
        options={opts(value.endDate, keep?.endTime, true)}
        value={value.endTime === "" ? null : value.endTime}
        onChange={(v) => onChange({ ...value, endTime: v ?? "" })}
        errorMessage={errors.endTime}
        data-part="field-end-time"
      />
    </>
  )
}

// ── 예약 만들기 ─────────────────────────────────────────────────

export type BookOpen = {
  readonly roomId: string
  readonly times: TimesInput
  /** 연 칸 · 단추 — 닫으면 그리로 초점(W3-51 점검 7) */
  readonly opener: HTMLElement | null
}

export function BookDialog({
  ctx,
  open,
  onClose,
}: {
  readonly ctx: RoomsCtx
  readonly open: BookOpen | undefined
  readonly onClose: () => void
}) {
  // 열 때마다 새 폼(처음 값은 연 자리에서 — 빈 칸 · 주 단추 · 「이 방 예약」)
  return open === undefined ? null : (
    <BookForm
      key={JSON.stringify(open.times) + open.roomId}
      ctx={ctx}
      open={open}
      onClose={onClose}
    />
  )
}

function BookForm({
  ctx,
  open,
  onClose,
}: {
  readonly ctx: RoomsCtx
  readonly open: BookOpen
  readonly onClose: () => void
}) {
  const create = useCreateReservation(ctx.api)
  const opener = useRef<HTMLElement | null>(open.opener)
  const [form, setForm] = useState<FormInput>({
    roomId: open.roomId,
    title: "",
    ...open.times,
  })
  const [errors, setErrors] = useState<FormErrors>({})
  const cmd = useDialogCommand(create, (r) => {
    const v = r.reservation
    notify.success(
      t.booked(rangeText(v.startAt, v.endAt), ctx.roomName(v.roomId)),
      { description: t.bookedWarning }
    )
  })
  return (
    <FormDialog
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      returnFocus={opener as RefObject<HTMLElement | null>}
      title={t.form.createTitle}
      submitLabel={t.form.submit}
      cancel={t.form.close}
      pendingLabel={t.form.pending}
      error={cmd.error(onClose)}
      data-part="book-dialog"
      onSubmit={async (e) => {
        e.preventDefault()
        const read = readForm(form, { now: ctx.now })
        if (!read.ok) {
          setErrors(read.errors)
          throw new FieldInvalid()
        }
        setErrors({})
        if (ctx.localMode) {
          ctx.onLocal(read.value)
          notify.info(t.localBookedTitle, { description: t.localBooked })
          return
        }
        try {
          await cmd.send({
            roomId: read.value.roomId,
            ...(read.value.title === "" ? {} : { title: read.value.title }),
            startAt: read.value.startAt,
            endAt: read.value.endAt,
          })
        } catch (err) {
          const f = commandFailure(err)
          if (f.fields !== undefined) setErrors(f.fields)
          throw err
        }
      }}
    >
      <Stack gap="item">
        <Select
          label={t.form.room}
          options={ctx.roomOptions}
          value={form.roomId === "" ? null : form.roomId}
          onChange={(v) => setForm({ ...form, roomId: v ?? "" })}
          errorMessage={errors.roomId}
          data-part="field-room"
        />
        <Field
          label={t.form.titleLabel}
          description={t.form.titleHelp}
          value={form.title}
          onChange={(v) => setForm({ ...form, title: v })}
          showCount
          countMax={TITLE_MAX}
          errorMessage={errors.title}
          data-part="field-title"
        />
        <TimeFields
          value={form}
          errors={errors}
          now={ctx.now}
          onChange={(v) => setForm({ ...form, ...v })}
        />
      </Stack>
    </FormDialog>
  )
}

// ── 예약 상세 ───────────────────────────────────────────────────

export type DetailMode = "detail" | "retime" | "extend" | "cancel" | "finish"

export type DetailOpen = {
  readonly id: string
  readonly mode: DetailMode
  readonly opener: HTMLElement | null
  /** 내 예약의 「체크인」으로 열었으면 열자마자 체크인을 보낸다(결과 · 거절 글은 이 대화상자에 — W3-72 · W3-80) */
  readonly auto?: "checkIn"
}

/** 예약 한 줄의 배지 — 현장 예약 · 취소됨 · 로컬 */
function Tags({ r }: { readonly r: RoomReservation }) {
  const onSite = r.createdBy.kind === "terminal"
  return (
    <Row gap="tight" isWrap>
      {onSite && (
        <StatusBadge tone="neutral" data-part="on-site">
          {t.onSite}
        </StatusBadge>
      )}
      {r.cancelled && (
        <StatusBadge tone="neutral" data-part="cancelled">
          {t.cancelled}
        </StatusBadge>
      )}
      {r.local === true && (
        <StatusBadge tone="neutral" data-part="local-tag">
          {t.localTag}
        </StatusBadge>
      )}
    </Row>
  )
}

export function ReservationDialog({
  ctx,
  open,
  onMode,
  onClose,
}: {
  readonly ctx: RoomsCtx
  readonly open: DetailOpen | undefined
  readonly onMode: (mode: DetailMode) => void
  readonly onClose: () => void
}) {
  const r =
    open === undefined ? undefined : ctx.list.find((x) => x.id === open.id)
  if (open === undefined || r === undefined) return null
  return (
    <DetailBody
      key={open.id}
      ctx={ctx}
      r={r}
      mode={open.mode}
      opener={open.opener}
      auto={open.auto}
      onMode={onMode}
      onClose={onClose}
    />
  )
}

function DetailBody({
  ctx,
  r,
  mode,
  opener,
  auto,
  onMode,
  onClose,
}: {
  readonly ctx: RoomsCtx
  readonly r: RoomReservation
  readonly mode: DetailMode
  readonly opener: HTMLElement | null
  readonly auto: "checkIn" | undefined
  readonly onMode: (mode: DetailMode) => void
  readonly onClose: () => void
}) {
  const ret = useRef<HTMLElement | null>(opener)
  const range = rangeText(r.startAt, r.endAt)
  const room = ctx.roomName(r.roomId)
  const retime = useRetimeReservation(ctx.api)
  const extend = useExtendReservation(ctx.api)
  const cancel = useCancelReservation(ctx.api)
  const finish = useFinishReservation(ctx.api)
  const checkIn = useCheckInReservation(ctx.api)
  const [times, setTimes] = useState<TimesInput>(() => timesOf(r))
  const [errors, setErrors] = useState<FormErrors>({})
  const choices = extendChoices(r)
  const [minutes, setMinutes] = useState<string>(String(choices[0] ?? ""))
  const retimeCmd = useDialogCommand(retime, (res) => {
    const v = res.reservation
    notify.success(t.retimed(rangeText(v.startAt, v.endAt), room))
  })
  const extendCmd = useDialogCommand(extend, (res) => {
    const v = res.reservation
    notify.success(t.extended(rangeText(v.startAt, v.endAt), room))
  })
  const cancelCmd = useDialogCommand(cancel, () =>
    notify.success(t.cancelledDone(range, room))
  )
  const finishCmd = useDialogCommand(
    finish,
    (res) => {
      const v = res.reservation
      notify.success(t.finished(rangeText(v.startAt, v.endAt), room))
    },
    "finish"
  )
  const checkInCmd = useDialogCommand(
    checkIn,
    (res) => {
      const v = res.reservation
      notify.success(
        t.checkedIn(
          hhmm(
            Date.parse(("checkIn" in v ? v.checkIn?.at : undefined) ?? "") ||
              ctx.now
          ),
          room
        )
      )
    },
    "checkIn"
  )
  // 내 예약의 「체크인」 — 열자마자 한 번(개발 모드 StrictMode의 효과 두 번에도 한 번 — ref)
  const autoSent = useRef(false)
  useEffect(() => {
    if (auto !== "checkIn" || autoSent.current) return
    autoSent.current = true
    void checkInCmd.send({ id: r.id }).catch(() => undefined)
    // 처음 열 때만
  }, [])
  // 같은 대화상자 안에서 모드를 바꾸면(상세 ↔ 양식) 초점이 든 칸이 없어져 본문으로 떨어진다(Firefox · WebKit) —
  // 상세로 돌아오면 그 양식을 연 단추로, 양식으로 가면 대화상자로 초점을 둔다(W3-64 · W3-51 점검 7)
  const fromAction = useRef<DetailMode | undefined>(undefined)
  const firstMode = useRef(true)
  useEffect(() => {
    if (firstMode.current) {
      firstMode.current = false
      return
    }
    const frame = requestAnimationFrame(() => {
      const host = document.querySelector<HTMLElement>(
        `[data-part="rsv-detail"][data-id="${CSS.escape(r.id)}"]`
      )
      const dialog =
        host?.closest<HTMLElement>('[role="dialog"]') ??
        host?.querySelector<HTMLElement>('[role="dialog"]') ??
        host
      if (dialog === null || dialog === undefined) return
      if (dialog.contains(document.activeElement)) return
      const back =
        mode === "detail" && fromAction.current !== undefined
          ? dialog.querySelector<HTMLElement>(
              `[data-part="reservation-actions"] [data-part="${fromAction.current}"]`
            )
          : null
      ;(back ?? dialog).focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [mode, r.id])
  const go = (next: DetailMode) => {
    if (next !== "detail") fromAction.current = next
    setTimes(timesOf(r))
    setErrors({})
    setMinutes(String(choices[0] ?? ""))
    retimeCmd.reset()
    extendCmd.reset()
    cancelCmd.reset()
    finishCmd.reset()
    onMode(next)
  }
  // 양식에서 닫으면(뒤로 · Esc · ×) 상세로 · 상세에서 닫으면 닫힘
  const onOpenChange = (next: boolean) => {
    if (next) return
    if (mode === "detail") onClose()
    else go("detail")
  }
  const common = {
    isOpen: true,
    onOpenChange,
    returnFocus: ret as RefObject<HTMLElement | null>,
    "data-part": "rsv-detail",
    "data-id": r.id,
    "data-mode": mode,
    "data-revision": r.revision,
    "data-status": r.cancelled ? "cancelled" : r.status,
    "data-cancelled": r.cancelled ? "true" : "false",
    "data-local": r.local === true ? "true" : undefined,
    "data-manual": r.manualOverride ? "true" : "false",
  } as const

  if (mode === "retime")
    return (
      <FormDialog
        {...common}
        title={t.form.retimeTitle}
        submitLabel={t.form.retimeSubmit}
        cancel={t.back}
        pendingLabel={t.form.pending}
        error={retimeCmd.error(() => go("detail"))}
        onSubmit={async (e) => {
          e.preventDefault()
          const read = readTimes(times, { now: ctx.now, previous: r })
          if (!read.ok) {
            setErrors(read.errors)
            throw new FieldInvalid()
          }
          setErrors({})
          try {
            await retimeCmd.send({ id: r.id, times: read.value })
          } catch (err) {
            const f = commandFailure(err)
            if (f.fields !== undefined) setErrors(f.fields)
            throw err
          }
        }}
      >
        <Stack gap="item">
          <TimeFields
            value={times}
            errors={errors}
            now={ctx.now}
            keep={timesOf(r)}
            onChange={setTimes}
          />
        </Stack>
      </FormDialog>
    )
  if (mode === "extend")
    return (
      <FormDialog
        {...common}
        title={t.form.extendTitle}
        submitLabel={t.form.extendSubmit}
        cancel={t.back}
        pendingLabel={t.form.pending}
        error={extendCmd.error(() => go("detail"))}
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            await extendCmd.send({ id: r.id, minutes: Number(minutes) })
          } catch (err) {
            const f = commandFailure(err)
            if (f.fields?.minutes !== undefined)
              setErrors({ minutes: f.fields.minutes })
            throw err
          }
        }}
      >
        <Select
          label={t.form.minutes}
          options={choices.map((n) => ({
            value: String(n),
            label: t.form.minutesOption(n),
          }))}
          value={minutes === "" ? null : minutes}
          onChange={(v) => setMinutes(v ?? "")}
          errorMessage={errors.minutes}
          data-part="field-minutes"
        />
      </FormDialog>
    )
  if (mode === "cancel")
    return (
      <FormDialog
        {...common}
        title={t.cancelConfirm(r.title, range)}
        submitLabel={t.cancelAction}
        cancel={t.keep}
        tone="danger"
        pendingLabel={t.form.pending}
        error={cancelCmd.error(() => go("detail"))}
        onSubmit={async (e) => {
          e.preventDefault()
          await cancelCmd.send({ id: r.id })
        }}
      >
        <p data-part="cancel-note">{t.cancelNote}</p>
      </FormDialog>
    )
  if (mode === "finish")
    return (
      <FormDialog
        {...common}
        title={t.finishConfirm(range, r.title)}
        submitLabel={t.finish}
        cancel={t.keepGoing}
        tone="danger"
        pendingLabel={t.form.pending}
        error={finishCmd.error(() => go("detail"))}
        onSubmit={async (e) => {
          e.preventDefault()
          await finishCmd.send({ id: r.id })
        }}
      >
        <p data-part="finish-note">{t.finishNote}</p>
      </FormDialog>
    )

  const startedAt = Date.parse(ctx.data.startedAt)
  const missed = missedStart(r, startedAt)
  const lines = automationLines(r.automation, ctx.data)
  const actions = actionsOf(r, ctx.account)
  const checkInError = checkInCmd.error()
  const status = r.cancelled ? "cancelled" : r.status
  return (
    <FormDialog
      {...common}
      kind="info"
      title={t.detailTitle(range, r.title)}
      footer={
        actions.length === 0 ? undefined : ctx.localMode ? undefined : (
          <ActionButtons
            actions={actions}
            pending={checkIn.isPending}
            onAction={(a) => {
              if (a === "checkIn")
                void checkInCmd.send({ id: r.id }).catch(() => undefined)
              else go(a)
            }}
          />
        )
      }
    >
      <Stack gap="card">
        <DetailList
          items={[
            { label: t.timeLabel, value: range },
            { label: t.titleLabel, value: r.title },
            {
              label: t.organizer,
              value:
                r.createdBy.kind === "terminal" ? t.onSite : r.organizer.name,
            },
            {
              label: t.statusLabel,
              value: (
                <StatusBadge
                  tone={slotTone(status)}
                  data-part="rsv-status"
                  data-status={status}
                >
                  {statusText(r, ctx.now)}
                </StatusBadge>
              ),
            },
            {
              label: t.revisionLabel,
              value: (
                <span data-part="rsv-revision">{t.revision(r.revision)}</span>
              ),
            },
          ]}
        />
        <Tags r={r} />
        {r.manualOverride && !r.cancelled && (
          <Alert
            tone="warning"
            title={t.autoState.manual}
            description={t.manualNote}
            data-part="manual-override"
          />
        )}
        {missed && (
          <Alert
            tone="warning"
            title={t.autoState.missed}
            description={t.missed(hhmm(Date.parse(r.startAt)))}
            data-part="automation-missed"
          />
        )}
        <Stack gap="item">
          <SectionHead level={3} title={t.automationTitle} />
          <List
            label={t.automationLabel(r.title)}
            empty={t.automationEmpty}
            data-part="automation"
          >
            {lines.map((l) => (
              <ListRow
                key={l.key}
                title={l.title}
                description={l.devices}
                note={l.kept}
                noteTone="warning"
                badge={
                  <StatusBadge tone={automationTone(l.kind)}>
                    {t.automationTitle}
                  </StatusBadge>
                }
                data-part="automation-line"
                data-kind={l.kind}
              />
            ))}
          </List>
        </Stack>
        {actions.length > 0 && ctx.localMode && (
          <Alert tone="info" title={t.localLocked} data-part="local-locked" />
        )}
        {checkInError !== null && (
          <Alert
            tone="danger"
            title={checkInError.title}
            description={checkInError.detail}
            data-part="checkin-error"
          >
            {checkInError.action}
          </Alert>
        )}
      </Stack>
    </FormDialog>
  )
}

/** 예약 하나의 단추 — 체크인 · 지금 끝내기 · 바꾸기 · 연장 · 취소(상태마다 고를 수 있는 것만) */
export function ActionButtons({
  actions,
  pending,
  onAction,
}: {
  readonly actions: readonly ActionKind[]
  readonly pending: boolean
  readonly onAction: (a: ActionKind) => void
}) {
  const label: Readonly<Record<ActionKind, string>> = {
    checkIn: t.checkIn,
    finish: t.finish,
    retime: t.retime,
    extend: t.extend,
    cancel: t.cancel,
  }
  return (
    <Row gap="tight" isWrap data-part="reservation-actions">
      {actions.map((a) => (
        <Button
          key={a}
          variant={a === "checkIn" ? "primary" : "outline"}
          isPending={a === "checkIn" && pending}
          pendingLabel={t.form.pending}
          onPress={() => onAction(a)}
          data-part={a === "checkIn" ? "check-in" : a}
        >
          {label[a]}
        </Button>
      ))}
    </Row>
  )
}

// ── 방 상세(주소 `?room=` — W3-65) ──────────────────────────────

/** 재실 칸 — 「알 수 없음」은 「0명」 · 「재실 없음」으로 보이지 않음(W3-23) · 끊기면 멈춘 때(W3-48) */
export function OccupancyCell({
  row,
  offline,
  lastSeen,
}: {
  readonly row: RoomRow
  readonly offline: boolean
  readonly lastSeen: string | null
}) {
  const o = row.occupancy
  return (
    <Stack
      gap="tight"
      data-part="room-occupancy"
      data-room={row.id}
      data-view={o.view}
    >
      {o.view === "unknown" ? (
        <OccupancyStatus
          show={{
            known: false,
            text: messages.occupancy.unknown,
            lastOk: o.lastOk === null ? t.lastOkNone : t.lastOk(o.lastOk),
          }}
        />
      ) : (
        <OccupancyStatus
          show={{
            known: true,
            tone: occupancyTone(o.view),
            text: messages.occupancy[o.view],
          }}
        />
      )}
      {o.view === "unknown" && (
        <span data-part="unknown-hold">{t.unknownHold}</span>
      )}
      {offline && (
        <span data-part="occupancy-frozen">
          {lastSeen === null ? t.frozenNone : t.frozen(lastSeen)}
        </span>
      )}
    </Stack>
  )
}

export function RoomDialog({
  ctx,
  roomId,
  row,
  date,
  day,
  onOpen,
  onClose,
}: {
  readonly ctx: RoomsCtx
  readonly roomId: string
  readonly row: RoomRow | undefined
  readonly date: string
  readonly day: string
  /** 그날 예약을 누름 → 예약 상세(겹쳐 염 — 닫으면 방 상세로) */
  readonly onOpen: (id: string, opener: HTMLElement | null) => void
  readonly onClose: () => void
}) {
  const onOpenChange = (next: boolean) => {
    if (!next) onClose()
  }
  if (row === undefined)
    return (
      <FormDialog
        kind="info"
        isOpen
        onOpenChange={onOpenChange}
        title={t.notFoundTitle}
        data-part="room-detail"
        data-room={roomId}
        footer={
          <Button variant="outline" onPress={onClose}>
            {t.backToRooms}
          </Button>
        }
      >
        <EmptyState
          variant="line"
          title={t.notFoundTitle}
          description={t.notFound}
          data-part="room-not-found"
        />
      </FormDialog>
    )
  const items = dayReservations(ctx.list, roomId, date)
  const next = nextOf(ctx.list, roomId, ctx.now)
  return (
    <FormDialog
      kind="info"
      isOpen
      onOpenChange={onOpenChange}
      title={t.roomDetailTitle(row.name, day)}
      data-part="room-detail"
      data-room={roomId}
    >
      <Stack gap="card">
        <Stack gap="item" data-part="room-sensor">
          <SectionHead level={3} title={t.sensorTitle} />
          <DetailList
            items={[
              {
                label: messages.dashboard.room.occupancy,
                value: (
                  <OccupancyCell
                    row={row}
                    offline={ctx.offline}
                    lastSeen={ctx.lastSeen}
                  />
                ),
              },
              {
                label: t.peopleLabel,
                value:
                  row.occupancy.count === null
                    ? t.table.none
                    : t.people(row.occupancy.count),
              },
              {
                label: t.nextLabel,
                value: (
                  <span
                    data-part="room-next"
                    data-room={roomId}
                    data-id={next?.id}
                  >
                    {next === undefined
                      ? t.table.none
                      : nextText(next, ctx.today)}
                  </span>
                ),
              },
            ]}
          />
        </Stack>
        <Stack gap="item">
          <SectionHead level={3} title={t.dayListLabel(day)} />
          {items.length === 0 ? (
            <EmptyState
              variant="line"
              title={t.dayEmpty(day, row.name)}
              data-part="day-empty"
            />
          ) : (
            <Stack gap="tight" data-part="day-list">
              {items.map((r) => (
                <DayItem key={r.id} r={r} now={ctx.now} onOpen={onOpen} />
              ))}
            </Stack>
          )}
        </Stack>
      </Stack>
    </FormDialog>
  )
}

/** 방 상세의 그날 예약 한 줄 — 누르면 예약 상세(취소됨 · 풀림도 남김 — D-034 1번) */
function DayItem({
  r,
  now,
  onOpen,
}: {
  readonly r: RoomReservation
  readonly now: number
  readonly onOpen: (id: string, opener: HTMLElement | null) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const status = r.cancelled ? "cancelled" : r.status
  const range = rangeText(r.startAt, r.endAt)
  const text = statusText(r, now)
  return (
    <div
      ref={ref}
      data-part="room-rsv"
      data-id={r.id}
      data-status={status}
      data-cancelled={r.cancelled ? "true" : "false"}
      data-local={r.local === true ? "true" : undefined}
    >
      <Row gap="tight" align="center" isWrap>
        <Button
          variant="ghost"
          onPress={() =>
            onOpen(r.id, ref.current?.querySelector("button") ?? null)
          }
          aria-label={t.bar(range, r.title, text)}
        >
          {t.table.slot(range, r.title)}
        </Button>
        <StatusBadge tone={slotTone(status)}>{text}</StatusBadge>
        <Tags r={r} />
      </Row>
    </div>
  )
}

/** 대화상자 밖에서 쓰는 글 묶음(내 예약 · 카드 · 격자) */
export function StatusTag({
  r,
  now,
}: {
  readonly r: RoomReservation
  readonly now: number
}): ReactNode {
  const status = r.cancelled ? "cancelled" : r.status
  return (
    <StatusBadge
      tone={slotTone(status)}
      data-part="rsv-status"
      data-status={status}
    >
      {statusText(r, now)}
    </StatusBadge>
  )
}
