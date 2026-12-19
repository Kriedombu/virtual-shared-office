// W-3 좁은 폭(본문 768 아래) — 격자 대신 방 카드 목록(판정 표 09 W3-69 · D-034 3번 · 와이어프레임 2절 W-3 360)
// 카드: 방 이름(누르면 방 상세) · 재실 + 마지막 정상 보고 · 자동 제어 상태 · 예약 줄(지금 · 다음 — 상태 글) · 그날 0-24시 가용 시간 막대(예약 조각 · 지금 표시) · 「이 방 예약」
// 막대 조각은 상태 색만 — 조각 안에 글을 넣지 않는다(좁아 「예…」로 잘림 · D-037). 상태는 읽는 이름 · 툴팁 「hh:mm-hh:mm 제목 · 상태」와
//   카드의 예약 줄(지금 · 다음 예약 — 상태 글 배지)에 글로 있다(색만으로 가르지 않음 — WCAG 1.4.1 · W3-69 · W3-75)
// + 내 예약(오늘 — W3-70 · 좁은 폭은 맨 위 · 넓은 폭은 격자 아래 — 같은 부품)
import {
  Button,
  EmptyState,
  List,
  ListRow,
  Panel,
  Row,
  Stack,
  StatusBadge,
} from "kriedombu-ui"
import { messages } from "../messages.ts"
import { autoStateTone, slotTone } from "../status.ts"
import {
  ActionButtons,
  OccupancyCell,
  StatusTag,
  type RoomsCtx,
} from "./dialogs.tsx"
import {
  actionsOf,
  currentOf,
  dayBars,
  missedStart,
  nextOf,
  nextText,
  nowLine,
  rangeText,
  statusText,
  type ActionKind,
  type RoomReservation,
  type RoomRow,
} from "./model.ts"

const t = messages.rooms

/** 한 방의 그날 가용 시간 막대 — 예약 자리는 상태 색 조각(글 없음 · 읽는 이름 · 툴팁 — 누르면 예약 상세) · 오늘이면 지금 표시 */
function Availability({
  ctx,
  row,
  date,
  onDetail,
}: {
  readonly ctx: RoomsCtx
  readonly row: RoomRow
  readonly date: string
  readonly onDetail: (id: string, opener: HTMLElement | null) => void
}) {
  const bars = dayBars(ctx.list, row.id, date)
  const line = nowLine(date, ctx.today, ctx.now)
  const startedAt = Date.parse(ctx.data.startedAt)
  return (
    <div
      className="vso-w3-avail"
      role="group"
      aria-label={t.availability(row.name)}
      data-part="room-avail"
      data-room={row.id}
    >
      {bars.map((b) => {
        const r = b.r
        const text = statusText(r, ctx.now)
        const range = rangeText(r.startAt, r.endAt)
        const missed = missedStart(r, startedAt)
        const label = [
          t.bar(range, r.title, text),
          ...(r.createdBy.kind === "terminal" ? [t.onSite] : []),
          ...(r.local === true ? [t.localTag] : []),
          ...(missed ? [t.autoState.missed] : []),
        ].join(t.joiner)
        return (
          <button
            key={r.id}
            type="button"
            className="vso-w3-piece"
            style={{ left: `${b.left}%`, width: `${b.width}%` }}
            aria-label={label}
            title={label}
            data-part="rsv-bar"
            data-room={r.roomId}
            data-id={r.id}
            data-status={r.status}
            data-tone={slotToneOf(r)}
            data-local={r.local === true ? "true" : undefined}
            data-missed={missed ? "true" : undefined}
            onClick={(e) => onDetail(r.id, e.currentTarget)}
          />
        )
      })}
      {line !== undefined && (
        <span
          className="vso-w3-avail-now"
          style={{ ["--vso-w3-at" as string]: String(line.pct) }}
          title={t.grid.now(line.time)}
          data-part="now-line"
          data-time={line.time}
        />
      )}
    </div>
  )
}

const slotToneOf = (r: RoomReservation) =>
  slotTone(r.cancelled ? "cancelled" : r.status)

/** 카드의 예약 줄 — 「지금 예약 · 10:00-11:00 주간 회의」 + 상태 글 배지(막대 조각과 같은 상태 글 · tone — W3-69 · W3-75) */
function RsvLine({
  ctx,
  part,
  roomId,
  label,
  r,
}: {
  readonly ctx: RoomsCtx
  readonly part: "room-current" | "room-next"
  readonly roomId: string
  readonly label: string
  readonly r: RoomReservation | undefined
}) {
  return (
    <Row
      gap="tight"
      align="center"
      isWrap
      data-part={part}
      data-room={roomId}
      data-id={r?.id}
    >
      <span>
        {label}
        {t.joiner}
        {r === undefined ? t.table.none : nextText(r, ctx.today)}
      </span>
      {r !== undefined && <StatusTag r={r} now={ctx.now} />}
    </Row>
  )
}

export function RoomCards({
  ctx,
  date,
  rows,
  onBook,
  onDetail,
  onRoom,
}: {
  readonly ctx: RoomsCtx
  readonly date: string
  readonly rows: readonly RoomRow[]
  readonly onBook: (roomId: string, opener: HTMLElement | null) => void
  readonly onDetail: (id: string, opener: HTMLElement | null) => void
  readonly onRoom: (roomId: string) => void
}) {
  return (
    <Stack gap="item" aria-label={t.cardsLabel} data-part="room-cards">
      {rows.map((row) => {
        const current = currentOf(ctx.list, row.id, ctx.now)
        const next = nextOf(ctx.list, row.id, ctx.now)
        return (
          <Panel
            key={row.id}
            aria-label={row.name}
            data-part="room-card"
            data-room={row.id}
            data-current={row.current?.id}
            data-next={row.next?.id}
          >
            <Stack gap="item">
              <Row justify="between" align="center" isWrap>
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() => onRoom(row.id)}
                  data-part="room-open"
                  data-room={row.id}
                >
                  {row.name}
                </Button>
                <StatusBadge
                  tone={autoStateTone(row.auto)}
                  data-part="room-auto"
                  data-room={row.id}
                  data-auto={row.auto}
                >
                  {t.autoState[row.auto]}
                </StatusBadge>
              </Row>
              <OccupancyCell
                row={row}
                offline={ctx.offline}
                lastSeen={ctx.lastSeen}
              />
              <RsvLine
                ctx={ctx}
                part="room-current"
                roomId={row.id}
                label={t.table.current}
                r={current}
              />
              <RsvLine
                ctx={ctx}
                part="room-next"
                roomId={row.id}
                label={t.nextLabel}
                r={next}
              />
              <Availability
                ctx={ctx}
                row={row}
                date={date}
                onDetail={onDetail}
              />
              <Button
                variant="outline"
                size="sm"
                onPress={() =>
                  onBook(
                    row.id,
                    document.querySelector<HTMLElement>(
                      `[data-part="book-room"][data-room="${CSS.escape(row.id)}"]`
                    )
                  )
                }
                aria-label={t.bookRoomLabel(row.name)}
                data-part="book-room"
                data-room={row.id}
              >
                {t.bookRoom}
              </Button>
            </Stack>
          </Panel>
        )
      })}
    </Stack>
  )
}

/** 오늘 내 예약(W3-70) — 시각 · 방 · 제목 · 상태 글 · 고를 수 있는 단추 · 수정 순번(바뀐 적 있으면) */
export function MyReservations({
  ctx,
  items,
  onAction,
  checkInPending,
}: {
  readonly ctx: RoomsCtx
  readonly items: readonly RoomReservation[]
  readonly onAction: (
    r: RoomReservation,
    a: ActionKind,
    opener: HTMLElement | null
  ) => void
  readonly checkInPending: (id: string) => boolean
}) {
  return (
    <Stack gap="item" data-part="my-reservations">
      {items.length === 0 ? (
        <EmptyState variant="line" title={t.myEmpty} data-part="my-empty" />
      ) : (
        <List label={t.myTitle} data-part="my-list">
          {items.map((r) => {
            const range = rangeText(r.startAt, r.endAt)
            const actions = ctx.localMode ? [] : actionsOf(r, ctx.account)
            return (
              <ListRow
                key={r.id}
                title={`${range} ${ctx.roomName(r.roomId)}`}
                description={r.title}
                note={r.revision > 1 ? t.revision(r.revision) : undefined}
                badge={<StatusTag r={r} now={ctx.now} />}
                data-part="my-rsv"
                data-id={r.id}
                data-status={r.status}
                data-revision={r.revision}
                meta={
                  actions.length === 0 ? undefined : (
                    <ActionButtons
                      actions={actions}
                      pending={checkInPending(r.id)}
                      onAction={(a) =>
                        onAction(
                          r,
                          a,
                          document.querySelector<HTMLElement>(
                            `[data-part="my-rsv"][data-id="${CSS.escape(r.id)}"] [data-part="${a === "checkIn" ? "check-in" : a}"]`
                          )
                        )
                      }
                    />
                  )
                }
              />
            )
          })}
        </List>
      )}
    </Stack>
  )
}
