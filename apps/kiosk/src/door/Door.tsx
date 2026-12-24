// 화면 K-2 문 앞 현황판(1280×800 가로 · 판정 표 11 KI-37-KI-47 · 화면 정리 K-2 · 와이어프레임 판정 4 A · 시안 D4 · W5)
// 왼쪽 큰 칸: 상태 띠 하나(StatusBadge xl — 멀리서 읽는 상태 밴드 · v0.13.0 · 장부 K-12 · 방 이름 옆 상태 배지는 두지 않음 — 협업 요청 C-8) → 방 이름 → 지금 예약 또는 「hh:mm까지 비어 있음」 →
//   재실 · 방 환경(온도 · 습도 — KI-9) → 터치 단추 줄 / 오른쪽 320: 오늘 일정
// 바탕을 상태 색으로 칠하지 않는다(앱 CSS로 패키지를 덮지 않음 — KI-3 · 7절 11번). 끊김 · 다시 맞추는 중 · 로컬이면 단추 잠금(KI-41-KI-43 · 사람이 정할 것 7번)
// 60초 손대지 않으면 대화상자를 닫고 입력 · 결과 안내를 지운다(KI-46)
import type { ApiClient, KioskReservation } from "@vso/api"
import { OccupancyStatus, SyncingNotice } from "@vso/ui"
import {
  Alert,
  Button,
  DetailList,
  List,
  ListRow,
  Panel,
  Row,
  SectionHead,
  Skeleton,
  SkeletonGroup,
  Split,
  Stack,
  StatusBadge,
  StatusLine,
} from "kriedombu-ui"
import { useCallback, useState, type ReactNode } from "react"
import { Frame } from "../frame/Frame.tsx"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import {
  bookingsOf,
  doorActions,
  extendWarning,
  hm,
  range,
  roomNow,
  scheduleWindow,
  type Booking,
} from "../model.ts"
import { bandText, nowText, occupancyShow, sensorValues } from "../show.ts"
import { bandTone } from "../status.ts"
import type { Session, TerminalStore } from "../terminal.ts"
import { useIdle } from "../idle.ts"
import { IDLE_MS, SCHEDULE_ROWS, type BookMinutes } from "../values.ts"
import { useLiveView, type LiveView } from "../view.ts"
import {
  BookDialog,
  BookingConfirm,
  ExtendDialog,
  type ConfirmKind,
  type Result,
} from "./dialogs.tsx"

const t = messages.door
const d = messages.dialog
const c = messages.connection

type Open =
  | { readonly kind: "book"; readonly minutes: BookMinutes; readonly n: number }
  | { readonly kind: "extend"; readonly n: number }
  | { readonly kind: ConfirmKind; readonly n: number }

function Schedule({
  today,
  current,
  now,
}: {
  readonly today: readonly Booking[]
  readonly current: Booking | undefined
  readonly now: number
}) {
  // 한 장에 들게 끝나지 않은 첫 예약부터 SCHEDULE_ROWS줄 · 남은 수는 한 줄로(KI-47 넘침)
  const { shown, more } = scheduleWindow(today, now, SCHEDULE_ROWS)
  return (
    <Panel title={t.schedule} headingLevel={2} data-part="schedule">
      <List
        label={t.schedule}
        variant="flush"
        empty={t.scheduleEmpty}
        data-part="schedule-list"
      >
        {shown.map((b) => (
          <ListRow
            key={b.id}
            data-part="schedule-item"
            data-id={b.id}
            data-current={b.id === current?.id ? "" : undefined}
            title={range(b.startAt, b.endAt)}
            description={`${b.title} · ${b.organizer}`}
            badge={
              b.id === current?.id ? (
                <StatusBadge tone="danger">{t.nowMark}</StatusBadge>
              ) : undefined
            }
          />
        ))}
      </List>
      {more > 0 && (
        <StatusLine data-part="schedule-more">
          {t.scheduleMore(more)}
        </StatusLine>
      )}
    </Panel>
  )
}

export function Door({
  live,
  api,
  terminals,
  session,
  trialStarted,
}: {
  readonly live: Live
  readonly api: ApiClient
  readonly terminals: TerminalStore
  readonly session: Session
  readonly trialStarted: boolean
}) {
  const view = useLiveView(live)
  const [open, setOpen] = useState<Open | undefined>(undefined)
  const [count, setCount] = useState(0)
  const [result, setResult] = useState<Result | undefined>(undefined)

  // 60초 손대지 않음 — 처음 화면(대화상자 닫음 · 입력 지움 · 결과 · 체험 시작 · 세대 안내 내림)
  const toStart = useCallback(() => {
    setOpen(undefined)
    setResult(undefined)
    terminals.settle()
    live.settle()
  }, [terminals, live])
  useIdle(true, IDLE_MS, toStart)

  const terminal = session.terminal
  const roomName = view.data?.rooms.get(terminal.roomId ?? "")?.name
  const notices: ReactNode[] = [
    <SyncingNotice key="sync" syncing={view.syncing} title={c.syncing} />,
  ]
  if (view.state.generationChanged)
    notices.push(
      <Alert
        key="gen"
        tone="info"
        title={c.generation}
        live="status"
        data-part="generation-changed"
      />
    )
  if (trialStarted)
    notices.push(
      <Alert
        key="trial"
        tone="warning"
        title={t.trialStarted(roomName ?? terminal.name)}
        live="status"
        data-part="trial-started"
      />
    )
  const failedUntil = view.state.poll.failedUntil
  if (failedUntil !== undefined && !view.local)
    notices.push(
      <Alert
        key="poll"
        tone="warning"
        title={t.pollFailed(
          Math.max(0, Math.ceil((failedUntil - Date.now()) / 1000))
        )}
        data-part="poll-failed"
      />
    )
  if (result !== undefined)
    notices.push(
      <Alert
        key="result"
        tone={result.tone}
        title={result.title}
        description={result.detail}
        live="status"
        data-part="result"
      />
    )

  return (
    <Frame
      screen="door"
      data-part="door"
      title={
        roomName === undefined ? t.pageTitleLoading : t.pageTitle(roomName)
      }
      lead={messages.demoNotice}
      connection={view.connection}
      clock={hm(view.now)}
      notices={notices}
      trial={terminal.trial}
    >
      <DoorBody
        view={view}
        session={session}
        api={api}
        open={open}
        count={count}
        onOpen={(o) => {
          setResult(undefined)
          setCount((n) => n + 1)
          setOpen(o)
        }}
        onClose={() => setOpen(undefined)}
        onBooked={(r) => live.acceptReservation(r)}
        onResult={(r) => {
          setResult(r)
          live.refreshReservations()
        }}
      />
    </Frame>
  )
}

function DoorBody({
  view,
  session,
  api,
  open: requested,
  count,
  onOpen,
  onClose,
  onBooked,
  onResult,
}: {
  readonly view: LiveView
  readonly session: Session
  readonly api: ApiClient
  readonly open: Open | undefined
  readonly count: number
  readonly onOpen: (o: Open) => void
  readonly onClose: () => void
  /** 즉시 예약 응답 — 다시 받기 전에 이 단말 것으로 얹음(D-087) */
  readonly onBooked: (r: KioskReservation) => void
  readonly onResult: (r: Result) => void
}) {
  const { data, now, lock } = view
  // 로컬 시뮬레이션이면 대화상자를 열지 않는다 — 연 채 로컬로 넘어가도 닫음(KI-58 · 로컬 값으로 예약하지 않음 — KI-43)
  const open = lock === "local" ? undefined : requested
  const terminal = session.terminal
  const roomId = terminal.roomId ?? ""
  const room = data?.rooms.get(roomId)
  if (data !== undefined && room === undefined)
    return (
      <Alert
        tone="danger"
        title={t.noRoomTitle}
        description={t.noRoom}
        data-part="no-room"
      />
    )
  if (data === undefined || room === undefined)
    return (
      <SkeletonGroup label={t.loading} data-part="door-loading">
        <Split asideWidth={320}>
          <Stack gap="card">
            {/* 상태 띠 자리 — 상자(Skeleton height — v0.13.0 · 장부 K-16) · 높이는 컨트롤 높이(앱은 디스플레이 스케일을 참조하지 않음 — 린트 kui/no-raw-font-size) */}
            <Skeleton shape="box" height="var(--kui-c-h)" />
            <Skeleton lines={3} />
          </Stack>
          <Skeleton lines={5} />
        </Split>
      </SkeletonGroup>
    )

  const bookings = bookingsOf(data, view.state.poll.byId, roomId, now)
  const rn = roomNow(room, bookings, now)
  const actions = doorActions(rn, terminal, now)
  const cur = rn.current
  // 취소는 시작 전 예약도(그 단말이 만든 다음 예약 — KI-56) · 체크인 · 지금 끝내기는 진행 중 예약
  const confirmTarget = open?.kind === "cancel" ? actions.cancelTarget : cur
  const sensor = [...data.devices.values()].find(
    (x) => x.kind === "envSensor" && x.roomId === roomId
  )
  const env = sensorValues(sensor)
  const locked = lock !== undefined
  const lockText =
    lock === "offline"
      ? t.lockedOffline
      : lock === "syncing"
        ? t.lockedSyncing
        : lock === "local"
          ? t.lockedLocal
          : undefined
  const nowLine = nowText(rn, t.freeRest)
  const extendNote =
    actions.extend && actions.extendBlocked === "limit"
      ? d.extendLimit
      : actions.extend && actions.extendBlocked === "conflict"
        ? d.extendConflict
        : undefined

  return (
    <>
      <Split asideWidth={320} data-part="door-split">
        <Stack gap="card" data-part="door-main">
          <StatusBadge
            tone={bandTone(rn.band.kind)}
            size="xl"
            data-part="band"
            data-band={rn.band.kind}
          >
            {bandText(rn.band)}
          </StatusBadge>
          <SectionHead
            title={room.name}
            level={2}
            description={nowLine}
            data-part="room-head"
          />
          {rn.next !== undefined && cur !== undefined && (
            <StatusLine data-part="next">
              {`${t.nextLabel} ${t.reservation(rn.next.title, range(rn.next.startAt, rn.next.endAt), rn.next.organizer)}`}
            </StatusLine>
          )}
          <DetailList
            variant="columns"
            columns={3}
            data-part="room-facts"
            items={[
              {
                key: "occ",
                label: t.occupancyLabel,
                value: <OccupancyStatus show={occupancyShow(room)} />,
              },
              {
                key: "temp",
                label: t.temperature,
                value:
                  env.temperature === undefined
                    ? t.noSensor
                    : t.celsius(env.temperature),
              },
              {
                key: "hum",
                label: t.humidity,
                value:
                  env.humidity === undefined
                    ? t.noSensor
                    : t.percent(env.humidity),
              },
            ]}
          />
          <Row gap="item" data-part="door-actions" aria-label={t.actionsLabel}>
            {actions.book &&
              actions.lengths.map((l) => (
                <Button
                  key={l.minutes}
                  variant={l.minutes === 30 ? "primary" : "secondary"}
                  isDisabled={locked}
                  onPress={() =>
                    onOpen({ kind: "book", minutes: l.minutes, n: count + 1 })
                  }
                  data-part="book"
                  data-minutes={l.minutes}
                >
                  {t.book(l.minutes)}
                </Button>
              ))}
            {actions.checkIn && (
              <Button
                variant="primary"
                isDisabled={locked}
                onPress={() => onOpen({ kind: "checkIn", n: count + 1 })}
                data-part="check-in"
              >
                {t.checkIn}
              </Button>
            )}
            {actions.extend && (
              <Button
                variant="secondary"
                isDisabled={locked || actions.extendBlocked !== undefined}
                onPress={() => onOpen({ kind: "extend", n: count + 1 })}
                data-part="extend"
              >
                {t.extend}
              </Button>
            )}
            {actions.end && (
              <Button
                variant="outline"
                isDisabled={locked}
                onPress={() => onOpen({ kind: "end", n: count + 1 })}
                data-part="end"
              >
                {t.end}
              </Button>
            )}
            {actions.cancel && (
              <Button
                variant="outline"
                isDisabled={locked}
                onPress={() => onOpen({ kind: "cancel", n: count + 1 })}
                data-part="cancel"
              >
                {t.cancel}
              </Button>
            )}
          </Row>
          <StatusLine data-part="lock-reason">
            {lockText ?? extendNote}
          </StatusLine>
        </Stack>
        <Schedule today={rn.today} current={cur} now={now} />
      </Split>
      {open?.kind === "book" && (
        <BookDialog
          key={open.n}
          isOpen
          onOpenChange={(o) => {
            if (!o) onClose()
          }}
          initial={open.minutes}
          actions={actions}
          lock={lock}
          api={api}
          onDone={(b) => {
            onBooked(b.reservation)
            onClose()
            const unknown = room.occupancy.view === "unknown"
            onResult({
              tone: unknown ? "warning" : "success",
              title: unknown
                ? d.bookedNoSensor
                : d.booked(range(b.start, b.end)),
              detail: d.automationNote,
            })
          }}
        />
      )}
      {open?.kind === "extend" &&
        cur !== undefined &&
        actions.extendTo !== undefined && (
          <ExtendDialog
            key={open.n}
            isOpen
            onOpenChange={(o) => {
              if (!o) onClose()
            }}
            current={cur}
            to={actions.extendTo}
            lock={lock}
            api={api}
            onDone={(end) => {
              onClose()
              const warn = extendWarning(end, rn.next)
              onResult(
                warn === undefined
                  ? { tone: "success", title: d.extended }
                  : { tone: "warning", title: d.extendedWarn(hm(warn)) }
              )
            }}
          />
        )}
      {open !== undefined &&
        (open.kind === "cancel" ||
          open.kind === "checkIn" ||
          open.kind === "end") &&
        confirmTarget !== undefined && (
          <BookingConfirm
            key={open.n}
            kind={open.kind}
            isOpen
            onOpenChange={(o) => {
              if (!o) onClose()
            }}
            current={confirmTarget}
            lock={lock}
            api={api}
            onDone={() => {
              const kind = open.kind
              onClose()
              onResult({
                tone: "success",
                title:
                  kind === "cancel"
                    ? d.cancelled
                    : kind === "checkIn"
                      ? d.checkedIn
                      : d.ended,
              })
            }}
          />
        )}
    </>
  )
}
