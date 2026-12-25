// W-3 시간표 격자(와이어프레임 판정 3 · D-034 4번 · 판정 표 09 W3-60-W3-63) — 줄 = 방 · 가로 = 고른 날 0-24시 15분 칸 96개
// ARIA grid 꼴(APG Data Grid): 줄(row) = 행 머리(rowheader) + 칸(gridcell) · 예약은 덮는 칸을 한 칸으로 묶고(aria-colspan) 그 안에 막대
// 키보드: 칸 사이 화살표 · 빈 칸 Enter = 예약 대화상자 · Shift+→ · Shift+←로 고른 칸을 늘리고 줄임 · 막대 Enter = 예약 상세 · Esc = 고름 풂
// 끌기: 빈 칸을 누른 채 같은 줄로 끌면 여러 칸(4시간에서 멈춤 · 고를 수 없는 칸에서 멈춤 — R1-R4)
// 행 머리는 가로 스크롤해도 붙어 있다(앱 CSS `.vso-w3-head` — kriedombu-ui에 직접 만든 격자의 붙는 열 부품이 없음 · 보고에 적음)
import { Button, Stack, StatusBadge } from "kriedombu-ui"
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react"
import { messages } from "../messages.ts"
import { autoStateTone, slotTone } from "../status.ts"
import { OccupancyCell, type RoomsCtx } from "./dialogs.tsx"
import {
  HOURS,
  SLOTS,
  dayBars,
  hhmm,
  missedStart,
  nowLine,
  rangeText,
  rowSegments,
  slotAt,
  slotBlocked,
  statusText,
  stretch,
  type Bar,
  type RoomRow,
  type Segment,
} from "./model.ts"

const t = messages.rooms

/** 가로 위치를 다시 해 보는 프레임 수(약 1초) [추가] */
const RESTORE_FRAMES = 60

/** 고른 칸(한 줄 안 [from, to)) */
type Pick = {
  readonly room: string
  readonly anchor: number
  readonly from: number
  readonly to: number
}

/** 막대 한 개 — 상태 글이 막대 안과 이름표에 늘 있다(색만으로 가르지 않음 — W3-62) */
export function BarButton({
  bar,
  seg,
  now,
  roomName,
  onDetail,
  tabIndex,
  missed,
}: {
  readonly bar: Bar
  /** 막대가 든 칸 묶음 [from, to) — 막대 자리는 묶음 안의 % */
  readonly seg: { readonly from: number; readonly to: number }
  readonly now: number
  readonly roomName: string
  readonly onDetail: (id: string, opener: HTMLElement | null) => void
  readonly tabIndex: number
  /** 다시 뜬 뒤 시작 자동화가 돌지 않은 예약(W3-49) */
  readonly missed: boolean
}) {
  const r = bar.r
  const status = r.status
  const text = statusText(r, now)
  const range = rangeText(r.startAt, r.endAt)
  const span = ((seg.to - seg.from) / SLOTS) * 100
  const left = ((bar.left - (seg.from / SLOTS) * 100) / span) * 100
  const width = (bar.width / span) * 100
  const label = [
    t.bar(range, r.title, text),
    ...(r.createdBy.kind === "terminal" ? [t.onSite] : []),
    ...(r.local === true ? [t.localTag] : []),
    ...(missed ? [t.autoState.missed] : []),
    // 보이는 글이 이름 앞에 그대로 이어지게(axe label-content-name-mismatch) — 방 이름은 맨 끝
    roomName,
  ].join(t.joiner)
  return (
    <button
      type="button"
      className="vso-w3-bar"
      style={{ left: `${left}%`, width: `${width}%` }}
      tabIndex={tabIndex}
      aria-label={label}
      title={label}
      data-part="rsv-bar"
      data-stop=""
      data-room={r.roomId}
      data-from={bar.from}
      data-to={bar.to}
      data-id={r.id}
      data-status={status}
      data-tone={slotTone(status)}
      data-local={r.local === true ? "true" : undefined}
      data-missed={missed ? "true" : undefined}
      onClick={(e) => onDetail(r.id, e.currentTarget)}
    >
      <span className="vso-w3-bar-time">{range}</span>{" "}
      <span className="vso-w3-bar-title">{r.title}</span>{" "}
      <span className="vso-w3-bar-status" data-part="bar-status">
        {text}
      </span>{" "}
      {r.createdBy.kind === "terminal" && (
        <span className="vso-w3-bar-status" data-part="on-site">
          {t.onSite}
        </span>
      )}{" "}
      {r.local === true && (
        <span className="vso-w3-bar-status" data-part="local-tag">
          {t.localTag}
        </span>
      )}{" "}
      {missed && (
        <span className="vso-w3-bar-status" data-part="bar-missed">
          {t.autoState.missed}
        </span>
      )}
    </button>
  )
}

export function TimeGrid({
  ctx,
  date,
  day,
  rows,
  scrollRef,
  memoryKey,
  firstSlot,
  onBook,
  onDetail,
  onRoom,
}: {
  readonly ctx: RoomsCtx
  readonly date: string
  readonly day: string
  readonly rows: readonly RoomRow[]
  readonly scrollRef: RefObject<HTMLDivElement | null>
  /** 가로 위치를 적는 열쇠(주소마다 — 뒤로 왔을 때 그 위치 · W3-51 점검 3) */
  readonly memoryKey: string
  /** 적힌 위치가 없을 때 처음 보이는 칸(오늘 = 지금 칸 앞 · 다른 날 = 08:00 — W3-60) */
  readonly firstSlot: number
  readonly onBook: (
    roomId: string,
    from: number,
    to: number,
    opener: HTMLElement | null,
    /** 한 칸만 골랐을 때 이어 쓸 수 있는 끝(다음 칸이 비면 그 칸 끝 · 차 있으면 이 칸 끝 — N-2) */
    reach: number
  ) => void
  readonly onDetail: (id: string, opener: HTMLElement | null) => void
  readonly onRoom: (roomId: string) => void
}) {
  const now = ctx.now
  const startedAt = Date.parse(ctx.data.startedAt)
  const lines = rows.map((row) => ({
    row,
    segments: rowSegments(dayBars(ctx.list, row.id, date)),
  }))
  const [pick, setPick] = useState<Pick | undefined>(undefined)
  const [active, setActive] = useState<
    { readonly room: string; readonly from: number } | undefined
  >(undefined)
  const drag = useRef<
    | { readonly room: string; readonly anchor: number; moved: boolean }
    | undefined
  >(undefined)
  const free = (slot: number) =>
    slotBlocked(slotAt(date, slot), now) === undefined
  const line = nowLine(date, ctx.today, now)
  // 처음 가로 위치 — 이 주소에 적힌 위치, 없으면 처음 칸(칸 너비 = 정시 머리 칸의 1/4). 탭을 옮겨 다시 그려져도 다시 맞춤.
  // 그려지는 중이라 너비가 아직 모자라면 몇 프레임 다시 해 본다(지연 되살림 꼴)
  useLayoutEffect(() => {
    const box = scrollRef.current
    if (box === null) return
    const saved = sessionStorage.getItem(memoryKey)
    const want = () => {
      if (saved !== null && !Number.isNaN(Number(saved))) return Number(saved)
      const hour = box.querySelector<HTMLElement>('[data-part="grid-hour"]')
      return hour === null ? 0 : (hour.offsetWidth / 4) * firstSlot
    }
    let frames = 0
    let id = 0
    const apply = () => {
      const w = want()
      box.scrollLeft = w
      const reached =
        Math.abs(box.scrollLeft - w) <= 1 ||
        box.scrollLeft >= box.scrollWidth - box.clientWidth - 1
      if (!reached && ++frames < RESTORE_FRAMES)
        id = requestAnimationFrame(apply)
    }
    apply()
    return () => cancelAnimationFrame(id)
    // 주소가 바뀔 때 · 다시 그려질 때만(처음 칸은 그때의 값)
  }, [memoryKey])
  // 날짜가 바뀌면 고른 칸을 푼다
  useEffect(() => {
    setPick(undefined)
    setActive(undefined)
  }, [date])

  // 줄마다 Tab이 닿는 칸 하나(로빙 tabindex) — 처음은 첫 줄의 처음 보이는 칸
  const first = lines[0]
  const activeRoom = active?.room ?? first?.row.id
  const activeFrom = active?.from ?? scrollSlot(scrollRef, first?.segments)
  const isActive = (room: string, from: number, to: number) =>
    room === activeRoom && from <= activeFrom && activeFrom < to

  const open = (
    room: string,
    from: number,
    to: number,
    el: HTMLElement | null
  ) => {
    const segs = lines.find((l) => l.row.id === room)?.segments ?? []
    const reach = stretch(segs, from, from + 1, free).to
    onBook(room, slotAt(date, from), slotAt(date, to), el, slotAt(date, reach))
  }

  const stopOf = (el: Element | null): HTMLElement | null =>
    el instanceof HTMLElement ? el.closest<HTMLElement>("[data-stop]") : null

  const focusStop = (room: string, slot: number, dir: 1 | -1 | 0) => {
    const box = scrollRef.current
    if (box === null) return
    const stops = [
      ...box.querySelectorAll<HTMLElement>(
        `[data-stop][data-room="${CSS.escape(room)}"]`
      ),
    ].sort((a, b) => Number(a.dataset.from) - Number(b.dataset.from))
    const at = (s: HTMLElement) => ({
      from: Number(s.dataset.from),
      to: Number(s.dataset.to),
    })
    let target: HTMLElement | undefined
    if (dir === 0)
      target =
        stops.find((s) => at(s).from <= slot && slot < at(s).to) ??
        stops.find((s) => at(s).from >= slot) ??
        stops.at(-1)
    else if (dir > 0) target = stops.find((s) => at(s).from > slot)
    else target = [...stops].reverse().find((s) => at(s).to <= slot)
    if (target === undefined) return
    setActive({ room, from: at(target).from })
    target.focus()
    target.scrollIntoView({ block: "nearest", inline: "nearest" })
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const stop = stopOf(e.target as Element)
    if (stop === null) return
    const room = stop.dataset.room ?? ""
    const from = Number(stop.dataset.from)
    const to = Number(stop.dataset.to)
    const isCell = stop.dataset.part === "grid-cell"
    const rowIndex = lines.findIndex((l) => l.row.id === room)
    const segs = lines[rowIndex]?.segments ?? []
    if (
      e.shiftKey &&
      isCell &&
      (e.key === "ArrowRight" || e.key === "ArrowLeft")
    ) {
      e.preventDefault()
      if (!free(from)) return
      const base: Pick =
        pick !== undefined &&
        pick.room === room &&
        pick.from <= from &&
        from < pick.to
          ? pick
          : { room, anchor: from, from, to: from + 1 }
      const edge = base.from === base.anchor ? base.to - 1 : base.from
      const next = stretch(
        segs,
        base.anchor,
        edge + (e.key === "ArrowRight" ? 1 : -1),
        free
      )
      setPick({ room, anchor: base.anchor, ...next })
      const moved = next.from === base.anchor ? next.to - 1 : next.from
      focusStop(room, moved, 0)
      return
    }
    switch (e.key) {
      case "ArrowRight":
        e.preventDefault()
        focusStop(room, from, 1)
        return
      case "ArrowLeft":
        e.preventDefault()
        focusStop(room, from, -1)
        return
      case "ArrowUp":
      case "ArrowDown": {
        e.preventDefault()
        const next = lines[rowIndex + (e.key === "ArrowUp" ? -1 : 1)]
        if (next !== undefined) focusStop(next.row.id, from, 0)
        return
      }
      case "Home":
        e.preventDefault()
        focusStop(room, 0, 0)
        return
      case "End":
        e.preventDefault()
        focusStop(room, SLOTS - 1, 0)
        return
      case "Escape":
        if (pick !== undefined) {
          e.preventDefault()
          e.stopPropagation()
          setPick(undefined)
        }
        return
      case "Enter":
      case " ":
        if (!isCell) return
        e.preventDefault()
        if (!free(from)) return
        if (
          pick !== undefined &&
          pick.room === room &&
          pick.from <= from &&
          from < pick.to
        )
          open(room, pick.from, pick.to, stop)
        else open(room, from, to, stop)
        return
    }
  }

  // 끌기 — 누른 칸에서 같은 줄로(포인터가 지나는 칸을 문서 좌표로 찾음). 손가락(터치)은 끌지 않고 누름만(가로 스크롤과 겨루지 않게)
  const cellAt = (x: number, y: number): HTMLElement | null => {
    const el = document.elementFromPoint(x, y)
    return el instanceof HTMLElement
      ? el.closest<HTMLElement>('[data-part="grid-cell"]')
      : null
  }
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    const cell = (e.target as Element).closest<HTMLElement>(
      '[data-part="grid-cell"]'
    )
    if (cell === null) return
    const room = cell.dataset.room ?? ""
    const from = Number(cell.dataset.from)
    if (!free(from)) return
    drag.current = { room, anchor: from, moved: false }
    setActive({ room, from })
    setPick({ room, anchor: from, from, to: from + 1 })
    if (e.pointerType === "mouse") e.preventDefault()
    cell.focus()
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (d === undefined || e.pointerType !== "mouse") return
    const cell = cellAt(e.clientX, e.clientY)
    if (cell === null || cell.dataset.room !== d.room) return
    const slot = Number(cell.dataset.from)
    const segs = lines.find((l) => l.row.id === d.room)?.segments ?? []
    const next = stretch(segs, d.anchor, slot, free)
    if (next.to - next.from > 1) d.moved = true
    setPick({ room: d.room, anchor: d.anchor, ...next })
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    drag.current = undefined
    if (d === undefined) return
    const cell = scrollRef.current?.querySelector<HTMLElement>(
      `[data-part="grid-cell"][data-room="${CSS.escape(d.room)}"][data-from="${d.anchor}"]`
    )
    const p = pick
    if (d.moved && p !== undefined && p.room === d.room)
      open(d.room, p.from, p.to, cell ?? null)
    else open(d.room, d.anchor, d.anchor + 1, cell ?? (e.target as HTMLElement))
  }

  const cell = (room: string, roomName: string, slot: number) => {
    const at = slotAt(date, slot)
    const blocked = slotBlocked(at, now)
    const selected =
      pick !== undefined &&
      pick.room === room &&
      pick.from <= slot &&
      slot < pick.to
    const time = hhmm(at)
    const label =
      blocked !== undefined
        ? t.grid.blocked(
            time,
            roomName,
            blocked === "past" ? t.grid.past : t.grid.range
          )
        : selected && pick !== undefined
          ? t.grid.selected(
              `${hhmm(slotAt(date, pick.from))}-${hhmm(slotAt(date, pick.to))}`,
              roomName
            )
          : t.grid.free(time, roomName)
    return (
      <div
        key={slot}
        role="gridcell"
        className="vso-w3-cell"
        tabIndex={isActive(room, slot, slot + 1) ? 0 : -1}
        aria-label={label}
        aria-selected={selected}
        aria-disabled={blocked !== undefined ? true : undefined}
        title={blocked === undefined ? undefined : label}
        data-part="grid-cell"
        data-stop=""
        data-room={room}
        data-from={slot}
        data-to={slot + 1}
        data-at={time}
        data-state={blocked ?? (selected ? "selected" : "free")}
        data-q={slot % 4}
      />
    )
  }

  const segment = (room: string, roomName: string, s: Segment) =>
    s.kind === "free" ? (
      cell(room, roomName, s.slot)
    ) : (
      <div
        key={`busy-${s.from}`}
        role="gridcell"
        className="vso-w3-busy"
        style={{ gridColumn: `span ${s.to - s.from}` }}
        aria-colspan={s.to - s.from}
        data-part="grid-busy"
        data-room={room}
        data-from={s.from}
        data-to={s.to}
        data-q={s.from % 4}
      >
        {s.bars.map((b) => (
          <BarButton
            key={b.r.id}
            bar={b}
            seg={s}
            now={now}
            roomName={roomName}
            onDetail={onDetail}
            tabIndex={isActive(room, b.from, b.to) ? 0 : -1}
            missed={missedStart(b.r, startedAt)}
          />
        ))}
      </div>
    )

  return (
    <div
      ref={scrollRef}
      className="vso-w3-scroll"
      data-part="rooms-grid-scroll"
      onScroll={(e) =>
        sessionStorage.setItem(memoryKey, String(e.currentTarget.scrollLeft))
      }
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        drag.current = undefined
      }}
    >
      <div
        role="grid"
        aria-label={t.grid.label(day)}
        aria-rowcount={rows.length + 1}
        aria-colcount={SLOTS + 1}
        aria-describedby="vso-w3-keys"
        className="vso-w3-grid"
        data-part="rooms-grid"
        data-date={date}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
      >
        <div role="row" className="vso-w3-row vso-w3-hours" aria-rowindex={1}>
          <div role="columnheader" className="vso-w3-head vso-w3-corner">
            {t.grid.room}
          </div>
          {HOURS.map((h) => (
            <div
              key={h}
              role="columnheader"
              className="vso-w3-hour"
              aria-colspan={4}
              data-part="grid-hour"
            >
              {h}
            </div>
          ))}
        </div>
        {lines.map(({ row, segments }, i) => (
          <div
            key={row.id}
            role="row"
            className="vso-w3-row"
            aria-rowindex={i + 2}
            data-part="grid-row"
            data-room={row.id}
          >
            <div
              role="rowheader"
              className="vso-w3-head"
              data-part="row-head"
              data-room={row.id}
              data-current={row.current?.id}
              data-next={row.next?.id}
            >
              <Stack gap="tight">
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() => onRoom(row.id)}
                  data-part="room-open"
                  data-room={row.id}
                >
                  {row.name}
                </Button>
                <OccupancyCell
                  row={row}
                  offline={ctx.offline}
                  lastSeen={ctx.lastSeen}
                />
                <StatusBadge
                  tone={autoStateTone(row.auto)}
                  data-part="room-auto"
                  data-room={row.id}
                  data-auto={row.auto}
                >
                  {t.autoState[row.auto]}
                </StatusBadge>
              </Stack>
            </div>
            {segments.map((s) => segment(row.id, row.name, s))}
          </div>
        ))}
      </div>
      {line !== undefined && (
        <div
          className="vso-w3-now"
          style={{ ["--vso-w3-at" as string]: String(line.pct) }}
          data-part="now-line"
          data-time={line.time}
        >
          <span className="vso-w3-now-label">{t.grid.now(line.time)}</span>
        </div>
      )}
      <p id="vso-w3-keys" hidden>
        {t.grid.keys}
      </p>
    </div>
  )
}

/** 로빙 tabindex의 처음 칸 — 격자가 보이는 첫 칸(스크롤 위치) · 아직 없으면 0 */
function scrollSlot(
  ref: RefObject<HTMLDivElement | null>,
  segments: readonly Segment[] | undefined
): number {
  const box = ref.current
  if (box === null || segments === undefined) return 0
  const cellW =
    box.querySelector<HTMLElement>('[data-part="grid-cell"]')?.offsetWidth ?? 0
  if (cellW === 0) return 0
  return Math.min(SLOTS - 1, Math.max(0, Math.round(box.scrollLeft / cellW)))
}
