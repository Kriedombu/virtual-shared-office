// W-3 회의실 예약 · 재실 — AdminFrame 안 OverviewPage(폭 꽉 참 — D-033 · D-034 · 판정 표 09 W3-1)
// 머리(제목 · 배지 「함께 쓰는 데모」 · 제목 아래 한 줄 · 보조 단추 「데모 안내」(둘러보기 — W1-11 · D-077 · shell/Tour.tsx) · 주 단추 「예약하기」) → notice(연결 · 다시 맞추는 중 · 세대 · 권한 · 로컬 · 「서버가 잠들면…」) →
// 날짜 줄(‹ · 오늘 · › · 날짜 단추 · 오른쪽 구역) → 탭 「시간표」 · 「도면」 → 시간표 격자(좁은 폭은 방 카드) → 내 예약(오늘)
// 예약 상세 · 방 상세는 대화상자(W3-64 · W3-65) · 방 상세는 주소 `?room=` · 고른 날짜 · 탭 · 구역도 주소(`?date=&view=&zone=` — W3-51 점검 2)
// 데이터: 재실 · 기기는 실시간 스냅숏, 예약(실행 기록 · 손 조작 칸 · 상태)은 REST — 실행 기록 · 체크인은 실시간으로 오지 않아 2초마다 다시 받고,
//   실시간 예약 이벤트(수정 순번이 바뀜) · 세대가 바뀌면 곧바로 다시 받는다. REST의 세대가 스냅숏 세대와 같을 때만 쓴다(앞 세대 기록을 되살리지 않음 — W3-36)
import { roomNameOf } from "@vso/realtime"
import { useReservations } from "@vso/api/hooks"
import type { ApiClient } from "@vso/api"
import { canViewRoom, seoulDate, type Principal } from "@vso/core"
import {
  ConnectionNotice,
  SignInRequired,
  SyncingNotice,
  useHeldWhileSyncing,
} from "@vso/ui"
import {
  Alert,
  Button,
  DateField,
  EmptyState,
  ErrorState,
  IconButton,
  OverviewPage,
  Panel,
  Popover,
  Row,
  Select,
  Skeleton,
  SkeletonGroup,
  Stack,
  StickyBar,
  Tabs,
  ToggleButton,
} from "kriedombu-ui"
import { ChevronLeft, ChevronRight } from "lucide-react"
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import { connectionView, useNow } from "../connection-view.ts"
import { isDisconnected } from "../dashboard/connection.ts"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import { useServerPoll } from "../poll.ts"
import { DemoPage } from "../shell/DemoPage.tsx"
import {
  navigate,
  paths,
  roomsHref,
  roomsPick,
  useSearch,
  type RoomsPick,
} from "../router.ts"
import type { SessionStore } from "../session.ts"
import type { OfficeData, RealtimeSnapshot } from "../types.ts"
import { MyReservations, RoomCards } from "./cards.tsx"
import {
  BookDialog,
  ReservationDialog,
  RoomDialog,
  type Account,
  type BookOpen,
  type DetailOpen,
  type RoomsCtx,
} from "./dialogs.tsx"
import { TimeGrid } from "./grid.tsx"
import {
  cellTimes,
  dateButtonText,
  dayBars,
  dayText,
  defaultTimes,
  hhmmss,
  initialSlot,
  isDate,
  isFull,
  latestReport,
  localReservation,
  myToday,
  roomRows,
  shiftDate,
  zoneChoices,
  type RoomReservation,
} from "./model.ts"
import { RoomsPlan } from "./plan.tsx"

const t = messages.rooms
const c = messages.connection

/** 예약 목록을 다시 받는 간격 — 실행 기록 · 손 조작 칸 · 체크인은 실시간 연결로 오지 않는다(W-2 장애 주입 상태와 같은 꼴 [추가]) */
const POLL_MS = 2000

/**
 * 넓은 폭 · 좁은 폭 경계 — 본문 폭이 이 값 이상이면 격자 · 아래면 방 카드(판정 표 09 사람이 정할 것 14번 —
 * kriedombu-ui가 쓰는 경계 값 768 — W-2 도면 카드는 폭과 관계없이 비모달 팝오버라 이 경계를 쓰지 않음 · D-038)
 */
const WIDE_FROM = 768

/** 다른 날을 열 때 처음 보이는 칸 앞에 남기는 칸 수(오늘은 지금 칸 앞 한 시간이 보이게) [추가] */
const LEAD_SLOTS = 4

/** 본문 폭 — 처음 그림 앞(레이아웃 효과)에 잰다(W-2 `useWidth`와 같은 꼴) */
function useWidth(el: HTMLElement | null): number | undefined {
  const [width, setWidth] = useState<number | undefined>(undefined)
  useLayoutEffect(() => {
    if (el === null) return
    const measure = () => setWidth(el.clientWidth)
    measure()
    // 잰 값으로 다시 그리는 일은 다음 프레임에 — 관찰 콜백 안에서 그리면 그 바람에 바뀐 폭이 같은 프레임에 다시 잡혀
    // 「ResizeObserver loop completed with undelivered notifications」(WebKit — 세로 스크롤 막대가 생기고 없어지며 본문 폭이 바뀜)
    let frame = 0
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    })
    ro.observe(el)
    return () => {
      cancelAnimationFrame(frame)
      ro.disconnect()
    }
  }, [el])
  return width
}

const principalOf = (a: {
  readonly role: string
  readonly userId: string
  readonly zoneIds?: readonly string[]
}): Principal =>
  a.role === "admin"
    ? { role: "admin", userId: a.userId }
    : a.role === "operator"
      ? { role: "operator", userId: a.userId, zoneIds: a.zoneIds ?? [] }
      : { role: "user", userId: a.userId }

export function Rooms({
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
  const search = useSearch()
  const { snap } = state
  const offline = isDisconnected(snap)
  const tick = useNow(offline)
  // 붙잡은 값의 출처(연결 모드)가 바뀌면 내지 않는다 — 로컬에서 서버로 돌아와 맞추는 동안 로컬 값이 서버 값처럼 보이지 않게(U-6)
  const data = useHeldWhileSyncing<OfficeData | undefined>(
    snap.data,
    snap.syncing && !offline,
    snap.mode.kind
  )
  const now = useServerNow(data)
  const reservations = useReservationList(api, snap, data)
  const [local, setLocal] = useState<readonly RoomReservation[]>([])
  const localSeq = useRef(0)
  const mode = snap.mode.kind
  // 서버로 돌아오면 로컬에서 만든 예약은 버린다(W3-50)
  useEffect(() => {
    if (mode === "server") setLocal([])
  }, [mode])
  const [body, setBody] = useState<HTMLDivElement | null>(null)
  const width = useWidth(body)
  const wide = width === undefined ? undefined : width >= WIDE_FROM
  const gridRef = useRef<HTMLDivElement>(null)
  const [book, setBook] = useState<BookOpen | undefined>(undefined)
  const [detail, setDetail] = useState<DetailOpen | undefined>(undefined)
  const [pickOpen, setPickOpen] = useState(false)

  const pick = roomsPick(search)
  const today = seoulDate(now)
  const date = isDate(pick.date) ? pick.date : today
  const view = pick.view ?? "grid"
  const ready = data !== undefined && reservations.list !== undefined
  const memory = useScrollMemory(body, ready && wide !== undefined)

  const toLogin = () => {
    live.stop()
    sessions.signOut()
    navigate(paths.login, { replace: true })
  }
  const header = { title: t.title, description: t.lead }

  if (state.signIn !== undefined)
    return (
      <OverviewPage width="full" header={{ title: t.title, isHidden: true }}>
        <SignInRequired
          variant="card"
          title={messages.dashboard.signInTitle}
          description={messages.dashboard.signIn}
          status={state.signIn.status}
          problemCode={state.signIn.code}
          action={
            <Button onPress={toLogin}>{messages.dashboard.toLogin}</Button>
          }
        />
      </OverviewPage>
    )

  if (state.stateFailed)
    return (
      <DemoPage width="full" header={header}>
        <ErrorState
          variant="card"
          level={2}
          title={messages.control.stateFailedTitle}
          description={messages.control.stateFailed}
          retryLabel={messages.dashboard.retry}
          onRetry={() => live.retry()}
          live
          data-part="state-failed"
        />
      </DemoPage>
    )

  const notice = (
    <>
      <ConnectionNotice view={connectionView(snap, tick)} />
      <SyncingNotice syncing={snap.syncing && !offline} title={c.syncing} />
      {session?.restarted && (
        <Alert
          tone="info"
          title={messages.dashboard.restartedTitle}
          description={messages.dashboard.restarted}
          data-part="restarted"
        />
      )}
      {state.generationChanged && (
        <Alert
          tone="info"
          title={messages.dashboard.generationTitle}
          description={messages.dashboard.generation}
          live="status"
          data-part="generation-changed"
        />
      )}
      {state.permissionChanged && (
        <Alert
          tone="info"
          title={messages.dashboard.permissionTitle}
          description={messages.dashboard.permission}
          live="status"
          data-part="permission-changed"
        />
      )}
      {mode === "local" && (
        <Alert
          tone="info"
          title={t.localBookedTitle}
          description={t.localBooked}
          data-part="rooms-local"
        />
      )}
      <Alert
        tone="info"
        title={t.sleepTitle}
        description={t.sleepNote}
        data-part="rooms-sleep"
      />
    </>
  )

  if (!ready) {
    const failed = data !== undefined && reservations.failed
    return (
      <DemoPage width="full" header={header} notice={notice}>
        <div ref={setBody} data-part="rooms" data-date={date}>
          {failed ? (
            <ErrorState
              variant="card"
              level={2}
              title={t.loadFailedTitle}
              description={t.loadFailed}
              retryLabel={t.retry}
              onRetry={reservations.retry}
              live
              data-part="rooms-failed"
            />
          ) : (
            <SkeletonGroup label={t.loading} data-part="rooms-loading">
              <Skeleton lines={8} />
            </SkeletonGroup>
          )}
        </div>
      </DemoPage>
    )
  }

  const account: Account = {
    userId: session?.account.userId ?? "",
    role: session?.account.role ?? "user",
    name: session?.account.name ?? "",
  }
  const principal = principalOf(
    session?.account ?? { role: "user", userId: "" }
  )
  const list = [...reservations.list, ...local]
  const allRows = roomRows(data, list, now)
  // 구역 — 볼 수 있는 구역만(W3-67) · 주소의 구역을 볼 수 없으면 모든 구역
  const zones = zoneChoices(data, (id) => canViewRoom(principal, id))
  const zone = zones.some((z) => z.id === pick.zone) ? pick.zone : undefined
  const inZone = (roomId: string) =>
    zone === undefined || data.rooms.get(roomId)?.zoneId === zone
  const rows = allRows.filter((r) => inZone(r.id))
  const roomName = (id: string) => roomNameOf(data, id, messages.unknownRoom)
  const latest = latestReport(data)
  const lastSeen = latest === undefined ? null : hhmmss(latest)
  const day = dayText(date, today)
  const ctx: RoomsCtx = {
    api,
    data,
    now,
    today,
    account,
    localMode: mode === "local",
    offline,
    lastSeen,
    roomName,
    roomOptions: allRows.map((r) => ({ value: r.id, label: r.name })),
    list,
    onLocal: (value) => {
      localSeq.current += 1
      setLocal((l) => [
        ...l,
        localReservation(localSeq.current, value, account),
      ])
    },
  }

  // 주소 바꾸기 — 날짜 · 탭 · 구역은 바꿔 씀(기록을 쌓지 않음 — 점검 1) · 방 상세를 열 때만 쌓음(뒤로 = 닫기)
  const nav = (p: Partial<RoomsPick>, push = false) =>
    navigate(
      roomsHref({
        date: pick.date,
        room: pick.room,
        view: pick.view,
        zone: pick.zone,
        ...p,
      }),
      { replace: !push }
    )
  const goDate = (d: string) => nav({ date: d })
  const openRoom = (id: string) => nav({ room: id }, true)
  const closeRoom = () => nav({ room: undefined })
  const openDetail = (id: string, opener: HTMLElement | null) =>
    setDetail({ id, mode: "detail", opener })
  const firstRoom = rows[0]?.id ?? allRows[0]?.id ?? ""
  const openBook = (opener: HTMLElement | null, roomId?: string) =>
    setBook({
      roomId:
        roomId ??
        (pick.room !== undefined && data.rooms.has(pick.room)
          ? pick.room
          : firstRoom),
      times: defaultTimes(date, now),
      opener,
    })
  const mine = myToday(list, account.userId, now).filter((r) =>
    inZone(r.roomId)
  )
  const dayEmpty = rows.every((r) => dayBars(list, r.id, date).length === 0)

  const dateRow = (
    <Row justify="between" align="end" isWrap data-part="rooms-date-row">
      <Row gap="tight" align="center" aria-label={t.dayNav}>
        <IconButton
          label={t.prevDay}
          icon={<ChevronLeft />}
          variant="outline"
          onPress={() => goDate(shiftDate(date, -1))}
          data-part="day-prev"
        />
        <ToggleButton
          isSelected={date === today}
          onChange={() => goDate(today)}
          data-part="day-today"
        >
          {t.today}
        </ToggleButton>
        <IconButton
          label={t.nextDay}
          icon={<ChevronRight />}
          variant="outline"
          onPress={() => goDate(shiftDate(date, 1))}
          data-part="day-next"
        />
        <Popover
          trigger={
            <Button
              variant="outline"
              aria-label={t.datePick(dateButtonText(date, today))}
              data-part="day-pick"
            >
              {dateButtonText(date, today)}
            </Button>
          }
          title={t.datePickTitle}
          placement="bottom start"
          isOpen={pickOpen}
          onOpenChange={setPickOpen}
          data-part="day-pick-panel"
        >
          <DateField
            label={t.dateLabel}
            value={date}
            withCalendar
            onChange={(v) => {
              if (isDate(v)) goDate(v)
            }}
            data-part="rooms-date"
          />
        </Popover>
      </Row>
      <Select
        label={t.zoneLabel}
        options={[
          { value: "all", label: t.allZones },
          ...zones.map((z) => ({ value: z.id, label: z.name })),
        ]}
        value={zone ?? "all"}
        onChange={(v) =>
          nav({ zone: v === null || v === "all" ? undefined : v })
        }
        width="fit"
        data-part="rooms-zone"
      />
    </Row>
  )

  const gridTab = (
    <Stack gap="item">
      {wide === false ? (
        <RoomCards
          ctx={ctx}
          date={date}
          rows={rows}
          onBook={(roomId, opener) => openBook(opener, roomId)}
          onDetail={openDetail}
          onRoom={openRoom}
        />
      ) : (
        <TimeGrid
          ctx={ctx}
          date={date}
          day={day}
          rows={rows}
          scrollRef={gridRef}
          memoryKey={memory.gridKey}
          firstSlot={Math.max(
            0,
            initialSlot(date, today, now) - (date === today ? LEAD_SLOTS : 0)
          )}
          onBook={(roomId, from, to, opener) =>
            setBook({ roomId, times: cellTimes(from, to), opener })
          }
          onDetail={openDetail}
          onRoom={openRoom}
        />
      )}
      {dayEmpty && (
        <EmptyState
          variant="line"
          title={t.grid.dayEmpty(day)}
          data-part="grid-empty"
        />
      )}
    </Stack>
  )

  const my = (
    <Panel title={t.myTitle} headingLevel={2} data-part="my-panel">
      <MyReservations
        ctx={ctx}
        items={mine}
        checkInPending={() => false}
        onAction={(r, a, opener) =>
          a === "checkIn"
            ? setDetail({ id: r.id, mode: "detail", opener, auto: "checkIn" })
            : setDetail({ id: r.id, mode: a, opener })
        }
      />
    </Panel>
  )

  return (
    <DemoPage
      width="full"
      header={header}
      notice={notice}
      {...(wide === false
        ? {}
        : {
            primaryAction: {
              label: t.book,
              onPress: (opener: HTMLElement | null) => openBook(opener),
              "data-part": "book",
            },
          })}
    >
      <div
        ref={setBody}
        data-part="rooms"
        data-date={date}
        data-view={view}
        data-zone={zone ?? "all"}
        data-wide={wide === undefined ? undefined : String(wide)}
      >
        <Stack gap="card">
          {dateRow}
          {wide === false && my}
          <Tabs
            label={t.tabsLabel}
            selectedKey={view}
            onSelectionChange={(k) =>
              nav({ view: k === "plan" ? "plan" : undefined })
            }
            items={[
              { id: "grid", label: t.tabGrid, content: gridTab },
              {
                id: "plan",
                label: t.tabPlan,
                content: (
                  <RoomsPlan
                    ctx={ctx}
                    shown={new Set(rows.map((r) => r.id))}
                    onRoom={openRoom}
                  />
                ),
              },
            ]}
            data-part="rooms-tabs"
            // 데모 안내 둘러보기(D-077) — 넓으면 시간표 · 좁으면 아래 「예약하기」 막대(시간표가 화면보다 길어 밝힌 곳이 화면 전체가 됨)
            data-tour={wide === false ? undefined : "flow-book"}
          />
          {wide !== false && my}
        </Stack>
      </div>
      {wide === false && (
        <StickyBar position="sticky" data-part="book-bar" data-tour="flow-book">
          <Button
            variant="primary"
            fullWidth
            onPress={() =>
              openBook(
                document.querySelector<HTMLElement>(
                  '[data-part="book-bar"] [data-part="book"]'
                )
              )
            }
            data-part="book"
          >
            {t.book}
          </Button>
        </StickyBar>
      )}
      <BookDialog ctx={ctx} open={book} onClose={() => setBook(undefined)} />
      {pick.room !== undefined && (
        <RoomDialog
          ctx={ctx}
          roomId={pick.room}
          row={allRows.find((r) => r.id === pick.room)}
          date={date}
          day={day}
          onOpen={openDetail}
          onClose={closeRoom}
        />
      )}
      <ReservationDialog
        ctx={ctx}
        open={detail}
        onMode={(m) =>
          setDetail((d) =>
            d === undefined ? d : { ...d, mode: m, auto: undefined }
          )
        }
        onClose={() => setDetail(undefined)}
      />
    </DemoPage>
  )
}

// ── 서버 시각 · 예약 목록 ────────────────────────────────────────

/** 서버 시각 — 가장 늦은 기기 보고 시각에 맞춘 브라우저 시계(보고가 멈춰도 흘러감) [추가] */
function useServerNow(data: OfficeData | undefined): number {
  const latest = latestReport(data)
  const ref = useRef<{ latest: number | undefined; offset: number }>({
    latest: undefined,
    offset: 0,
  })
  if (latest !== undefined && latest !== ref.current.latest)
    ref.current = { latest, offset: latest - Date.now() }
  return Date.now() + ref.current.offset
}

type ReservationList = {
  /** 스냅숏 세대와 같은 세대의 예약(사람 계정 꼴) — 아직 없으면 undefined */
  readonly list: readonly RoomReservation[] | undefined
  /** 처음 받기가 실패함(받은 목록이 없음) */
  readonly failed: boolean
  readonly retry: () => void
}

function useReservationList(
  api: ApiClient,
  snap: RealtimeSnapshot,
  data: OfficeData | undefined
): ReservationList {
  const q = useReservations(api)
  const { refetch } = q
  const server = snap.mode.kind === "server"
  // 서버 모드에서 2초마다(로컬 시뮬레이션이면 서버에 묻지 않음 — W3-50 · 숨겨 연결을 놓은 동안도 묻지 않음 — DR-14)
  useServerPoll(snap, server, POLL_MS, refetch)
  // 실시간 예약 이벤트(수정 순번 · 상태 · 체크인) · 세대가 바뀌면 곧바로(다른 탭 — W3-2 · W3-80)
  const signature =
    data === undefined
      ? ""
      : `${data.generation}|${[...data.reservations.values()]
          .map(
            (r) =>
              `${r.id}:${r.revision}:${String(r["status"])}:${JSON.stringify(r["checkIn"] ?? null)}`
          )
          .join(",")}`
  useEffect(() => {
    if (server && signature !== "") void refetch()
  }, [server, signature, refetch])
  // 스냅숏 세대와 같은 세대의 목록만(로컬 시뮬레이션이면 마지막으로 받은 서버 목록 — 그 위에 로컬 예약을 얹음)
  const body = q.data
  const list =
    body === undefined
      ? undefined
      : !server || data === undefined || body.generation === data.generation
        ? body.reservations.filter(isFull)
        : undefined
  return {
    list,
    failed: q.isError && body === undefined,
    retry: () => void refetch(),
  }
}

/**
 * 뒤로 왔을 때 스크롤 위치(점검 3) — 창 · 본문이 든 스크롤 칸의 세로 위치를 주소마다 적고, 화면이 그려지면 되돌린다.
 * 격자의 가로 위치는 격자가 스스로 같은 주소 이름으로 적고 되살린다(탭을 옮겨 격자가 다시 그려져도 — 돌려주는 `gridKey`)
 */
function useScrollMemory(
  body: HTMLElement | null,
  ready: boolean
): { readonly gridKey: string } {
  // 주소(날짜 · 탭 · 구역)마다 한 번 되살린다 — 같은 화면 안에서 뒤로 가도(주소만 바뀜) 그 주소의 위치로(W3-51 점검 3)
  const restored = useRef<string | null>(null)
  // 방 상세(`room`)는 위치에 들지 않는다 — 대화상자를 열고 닫아도 뒤 화면 위치는 그대로
  const q = new URLSearchParams(location.search)
  q.delete("room")
  const key = `vso:rooms-scroll:${q.toString()}`
  // 브라우저의 자동 되살림(pushState 항목에도 돎)과 둘이 겨루지 않게 이 화면에 있는 동안은 수동으로
  // (Chrome 개발자 블로그 「History API - Scroll restoration」 · 되살림이 두 곳이면 누가 나중인지에 따라 결과가 바뀜)
  useEffect(() => {
    const before = window.history.scrollRestoration
    window.history.scrollRestoration = "manual"
    return () => {
      window.history.scrollRestoration = before
    }
  }, [])
  // 위치는 스크롤할 때마다 그 주소 이름으로 적는다 — 떠날 때(정리 함수) 적으면 주소가 바뀌어 레이아웃이 달라진 뒤의 값이 들어간다
  useEffect(() => {
    const save = () => {
      if (restored.current !== key) return
      const box = scrollParent(body)?.scrollTop ?? 0
      sessionStorage.setItem(key, `${window.scrollY},${box}`)
    }
    window.addEventListener("scroll", save, { passive: true, capture: true })
    return () => window.removeEventListener("scroll", save, { capture: true })
  }, [key, body])
  useLayoutEffect(() => {
    if (!ready || restored.current === key) return
    restored.current = key
    const saved = sessionStorage.getItem(key)
    if (saved === null) return
    const [win = 0, box = 0] = saved.split(",").map(Number)
    // 화면이 다 그려져 그 높이가 될 때까지 몇 프레임 다시 해 본다(그려지는 중인 쪽에 되살리면 잘림 — 지연 되살림 꼴)
    let frames = 0
    let id = 0
    const apply = () => {
      const scroller = scrollParent(body)
      if (scroller !== undefined) scroller.scrollTop = box
      window.scrollTo(0, win)
      const done =
        Math.abs(window.scrollY - win) <= 1 &&
        (scroller === undefined || Math.abs(scroller.scrollTop - box) <= 1)
      if (!done && ++frames < RESTORE_FRAMES) id = requestAnimationFrame(apply)
    }
    apply()
    return () => cancelAnimationFrame(id)
  }, [ready, key, body])
  return { gridKey: `vso:rooms-left:${q.toString()}` }
}

/** 스크롤 되살리기를 다시 해 보는 프레임 수(약 1초) [추가] */
const RESTORE_FRAMES = 60

function scrollParent(el: HTMLElement | null): HTMLElement | undefined {
  for (let p = el?.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight)
      return p
  }
  return undefined
}
