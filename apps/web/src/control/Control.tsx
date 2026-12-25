// W-2 도면 제어 — AdminFrame 안 OverviewPage(폭 꽉 참) + 기기 카드 · 방 카드(D-034 · 와이어프레임 1절 2번 A · 2절 W-2)
// 제목 · 배지 「함께 쓰는 데모」 · 「데모 안내」 단추(둘러보기 — W1-11 · D-077 · shell/Tour.tsx) · 설명 한 줄(W2-56) → 본문 알림(연결 모드 · 다시 맞춤 · 세대 · 권한) → 위 왼쪽 층 고르기 · 위 오른쪽 방 칠하기(상태 · 재실)와 보기(도면 · 표)
// → 흰 카드 안 도면(머리 오른쪽 확대 · 축소 · 맞춤 · 배율 글 / 방 칠 · 방 이름 단추 + 레이어 글 · 기기 표시 = 종류 아이콘 + 상태 점 + 장애 표시) → 범례
// 기기를 누르면 기기 카드 · 방 이름을 누르면 방 카드(I2 — 기기마다 목표 상태 명령) — 둘 다 폭과 관계없이 비모달 팝오버(D-038 · 판정 표 08 사람이 정할 것 7-9번)
// 원칙(판정 표 08): 기기 표시 · 방 칠은 보고한 상태만(W2-1) · 명령 진행은 따로(W2-2) · 끊김 · 다시 맞추는 중은 제어 잠금(W2-33 · W2-34 — 카드 안에도 W2-52) ·
// 단추를 감추는 것은 권한이 아니다(서버 거절을 보임 — W2-24 · W2-55)
// kriedombu-ui `Popover` `isNonModal`(v0.10.0부터) — 카드가 열린 채 다른 기기 · 방 · 메뉴를 한 번에 누른다(다른 기기를 누르면 그 기기 카드로 바뀜 · 카드는 하나)
import { useClearFaults, useFaults, useInjectFault } from "@vso/api/hooks"
import type { ApiClient } from "@vso/api"
import { SETPOINT_MAX, SETPOINT_MIN } from "@vso/core"
import {
  ActionDenied,
  CommandProgress,
  ConnectionNotice,
  ControlLock,
  DeviceMarker,
  FloorPlan,
  PlanSpot,
  SignInRequired,
  StateDot,
  SyncingNotice,
  useControlLock,
  useHeldWhileSyncing,
  type Tone,
} from "@vso/ui"
import {
  Alert,
  AlertActions,
  Button,
  ButtonGroup,
  CellLink,
  DataTable,
  DetailList,
  Disclosure,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  List,
  ListRow,
  OverviewPage,
  Panel,
  Popover,
  Row,
  SegmentedControl,
  Select,
  Skeleton,
  SkeletonGroup,
  Stack,
  StatusBadge,
  Switch,
  type Column,
  type DetailItem,
} from "kriedombu-ui"
import {
  AirVent,
  Lightbulb,
  Maximize,
  Plug,
  Thermometer,
  TriangleAlert,
  Users,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import { flushSync } from "react-dom"
import { connectionView, useNow } from "../connection-view.ts"
import { isDisconnected } from "../dashboard/connection.ts"
import { usePaintedMarks } from "../dashboard/measure.ts"
import { deviceName } from "../dashboard/model.ts"
import type { Live, LiveState } from "../live.ts"
import { messages } from "../messages.ts"
import { useServerPoll } from "../poll.ts"
import { DemoPage } from "../shell/DemoPage.tsx"
import {
  controlHref,
  navigate,
  paths,
  selectedDevice,
  useSearch,
} from "../router.ts"
import type { SessionStore } from "../session.ts"
import { commandTone, occupancyTone, powerTone } from "../status.ts"
import type {
  CommandRecord,
  DeviceEntry,
  DeviceKind,
  OfficeData,
  RealtimeSnapshot,
  Target,
} from "../types.ts"
import {
  POWER_DOT,
  ROOM_HEAD,
  SLOT,
  commandView,
  controlRows,
  deviceCommands,
  failureOf,
  failureText,
  faultLabel,
  floorName,
  headOf,
  isControllable,
  parseSetpoint,
  planLayout,
  reportedOf,
  roomPaints,
  roomSummary,
  roomTargets,
  type CommandView,
  type ControlRow,
  type FaultSourceView,
  type Layer,
  type Plan,
  type PlanRoom,
  type RoomPaint,
} from "./model.ts"

const t = messages.control
const c = messages.connection

/** 확대 · 축소 단계(도면 칸 너비의 배 — 1 = 칸에 맞춤 · W2-49) */
const ZOOMS = [1, 1.5, 2, 3] as const
/** 도면 한 칸에서 표시가 차지해도 되는 몫 — 넘으면 도면을 넓힌다(표시끼리 겹치지 않게 · W2-8) */
const FILL = 0.9
/** 장애 주입 상태를 다시 받는 간격 — 장애는 실시간 연결로 오지 않는다(다른 브라우저 화면에도 보임 · W2-10) */
const FAULT_POLL_MS = 2000
/** 장애 시나리오 고르기의 무작위 항목(시드 없음 · 시연용 기기 넷) */
const RANDOM = "random"
/** 같은 단추를 잇달아 눌러도 명령 하나 — 보낸 명령이 스냅숏에 보이기 전 이 시간 동안도 막는다(W2-13 가 · W2-55 라) */
const PRESS_GUARD_MS = 1000
/**
 * 팝오버 카드 내용의 너비 칸 — 넘치는 내용(방 카드의 라운지 28줄 · 접힌 칸을 펼친 기기 카드)의 세로 스크롤은
 * kriedombu-ui Popover 몸통이 맡는다(v0.12.0 — 제목은 남고 몸통만 스크롤 · 장부 K-3). 앱은 너비와 화면 밖 자리 바꿈만
 */
const CARD_FIT = {
  // 너비 — 팝오버는 내용 너비로 줄어드는데(shrink-to-fit) 카드 안 부품(DetailList · Stack)이 크기 컨테인먼트라 너비를 내지 않아
  // 카드가 제목 너비(약 150px)로 좁아진다. 팝오버 최대 너비(kriedombu-ui min(320px, 90vw) — 320 = 옆 패널 토큰 400의 0.8)에서
  // 카드 안쪽 여백 둘을 뺀 너비로 둔다. 처음 값은 320 쪽 · 열린 뒤 팝오버 칸의 계산된 최대 너비로 다시 잰다
  // (좁은 폭 — 화면 356 아래에서는 90vw가 320보다 작다 · CardFit)
  inlineSize: "calc(var(--kui-panel-w) * 0.8 - var(--kui-card-p) * 2)",
} as const
/**
 * 도면 칸 높이 상한 — 화면 높이 토큰에서 상단 바 · 헤더 몫을 뺀 값(판정 표 08 사람이 정할 것 12번 ② · 06 U-3).
 * 넘으면 도면 칸 안에서 세로 스크롤(확대했을 때 페이지가 다시 길어지지 않게)
 */
const PLAN_MAX_BLOCK =
  "calc(var(--kui-screen-h) - var(--kui-top-h) - var(--kui-header-h))"

const KIND_ICON: Readonly<Record<DeviceKind, ReactNode>> = {
  light: <Lightbulb />,
  hvac: <AirVent />,
  outlet: <Plug />,
  envSensor: <Thermometer />,
  occupancySensor: <Users />,
}

/** tone → 방을 칠하는 옅은 면(테마 역할 · 시안 Plan.tsx와 같은 대응) */
const SOFT: Readonly<Record<Tone, string>> = {
  success: "var(--success-soft)",
  info: "var(--info-soft)",
  warning: "var(--warning-soft)",
  danger: "var(--danger-soft)",
  neutral: "var(--surface-secondary)",
}

type View = "plan" | "table"
type FaultInfo = {
  readonly source: FaultSourceView
  readonly label: string
  /** 남은 장애 단계 수(명령 장애는 명령에 쓰일 때마다 줄고 0이면 풀림) */
  readonly remaining: number
}
type FaultMap = ReadonlyMap<string, FaultInfo>

/** 방 카드로 낸 명령 한 벌 — 기기마다 명령 ID(거절된 기기는 까닭) */
type RoomRun = {
  readonly target: Target
  readonly at: number
  readonly ids: ReadonlyMap<string, string>
  readonly refused: ReadonlyMap<string, string>
}

const targetKey = (target: Target) =>
  "power" in target ? `power:${target.power}` : `setpoint:${target.setpoint}`

const IN_FLIGHT = new Set(["sent", "accepted", "responded"])

/** 이 화면이 낸 명령 하나(서버 · 로컬) */
const recordOf = (
  snap: RealtimeSnapshot,
  id: string
): CommandRecord | undefined =>
  snap.commands.get(id) ?? snap.localCommands.get(id)

export function Control({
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
  const now = useNow(offline)
  // 붙잡은 값의 출처(연결 모드)가 바뀌면 내지 않는다 — 로컬에서 서버로 돌아와 맞추는 동안 로컬 값이 서버 값처럼 보이지 않게(U-6)
  const data = useHeldWhileSyncing<OfficeData | undefined>(
    snap.data,
    snap.syncing && !offline,
    snap.mode.kind
  )
  // W2-41 그린 때 — 이 화면이 「다른 화면」일 때(반영 순번이 바뀐 기기를 그린 뒤 · W-1과 같은 기록)
  usePaintedMarks(data, state.appliedAt, state.receivedAt)
  const [view, setView] = useState<View>("plan")
  const [layer, setLayer] = useState<Layer>("status")
  const [zoom, setZoom] = useState(0)
  const [roomOpen, setRoomOpen] = useState<string | undefined>(undefined)
  const [runs, setRuns] = useState<ReadonlyMap<string, RoomRun>>(new Map())
  const [body, setBody] = useState<HTMLDivElement | null>(null)
  const faults = useFaultBoard(api, snap)
  // 카드(팝오버)는 그 기기 자리가 보인 뒤에 연다 — 확대했거나 긴 방 이름으로 도면이 넓어져 도면 칸 안에서 가려진 기기
  // (주소 `?device=` · 표의 아래쪽 줄)에 팝오버를 열면 기준점이 화면 밖이라 카드가 페이지 밖으로 나가 가로 스크롤이 생긴다(W2-38 · W2-8).
  // 자리를 도면 칸 · 페이지 안으로 스크롤한 다음 그림에서 연다(팝오버는 열 때 자리를 잰다). 도면 배율(맞춤 · 확대)이 바뀌면
  // 기기 자리가 옮겨 가므로 같은 기기라도 닫았다가 다시 보인 뒤 연다(열린 팝오버는 기준점이 움직여도 자리를 다시 재지 않음).
  // 여는 것은 다음 그림 차례(rAF)에서 — 비모달 팝오버는 기준점을 품은 칸이 스크롤되면 닫힌다(kriedombu-ui isNonModal).
  // 이 스크롤의 scroll 사건은 다음 그림의 스크롤 단계에서 나므로, 그 앞에 열면 방금 연 카드가 그 사건에 닫힌다
  // 보기(도면 · 표)를 바꾸는 누름은 기기 카드를 닫지 않는다 — 고른 기기(주소)는 남고 카드는 새 보기의 그 기기 옆에 다시 열린다(W2-51).
  // 비모달 팝오버는 바깥 누름의 시작(문서 캡처 pointerdown)에 닫고, 초점이 카드 밖 요소로 옮겨 가도 닫는다(React Aria
  // shouldCloseOnBlur — 파이어폭스는 라벨 누름이 끝날 때(click) 라디오로 초점을 옮김). 그래서 문서 캡처보다 앞서 도는 window
  // 캡처에서 누름 자리를 적고, 누름이 끝난 뒤(pointerup · pointercancel의 다음 작업 — click · 초점 옮김 뒤) 지운다.
  // Esc · 스크롤 · 다른 누름의 닫힘은 그대로
  const pressedAt = useRef<Element | null>(null)
  useEffect(() => {
    let clear: ReturnType<typeof setTimeout> | undefined
    const onDown = (e: PointerEvent) => {
      clearTimeout(clear)
      pressedAt.current = e.target instanceof Element ? e.target : null
    }
    const onEnd = () => {
      clearTimeout(clear)
      clear = setTimeout(() => (pressedAt.current = null))
    }
    addEventListener("pointerdown", onDown, true)
    addEventListener("pointerup", onEnd, true)
    addEventListener("pointercancel", onEnd, true)
    return () => {
      clearTimeout(clear)
      removeEventListener("pointerdown", onDown, true)
      removeEventListener("pointerup", onEnd, true)
      removeEventListener("pointercancel", onEnd, true)
    }
  }, [])
  const selectedNow = selectedDevice(search)
  const [planFit, setPlanFit] = useState(1)
  const [revealed, setRevealed] = useState<string | undefined>(undefined)
  const revealKey = (id: string) => `${id}@${planFit}@${zoom}`
  // 옆(end)에 연 카드가 화면 밖으로 나가면 그 카드만 아래(bottom)로 — React Aria는 주축(옆)에서 뒤집기만 하고 화면 안으로
  // 당기지 않는다(양쪽 모두 카드 폭이 안 되는 좁은 폭 · 320). 아래 · 위는 뒤집고 가로를 화면 안으로 당긴다(W2-8)
  const [below, setBelow] = useState<string | undefined>(undefined)
  const placeOf = (key: string) => (below === key ? "bottom" : "end")
  const toBelow = (key: string) => () => flushSync(() => setBelow(key))
  useLayoutEffect(() => {
    if (selectedNow === undefined || body === null) {
      setRevealed(undefined)
      return
    }
    const sel =
      view === "plan"
        ? `[data-part="plan-device"][data-device="${CSS.escape(selectedNow)}"]`
        : `[data-part="control-table"] a[data-device="${CSS.escape(selectedNow)}"]`
    const spot = [...body.querySelectorAll(sel)].find(
      (el) => el.getClientRects().length > 0
    )
    spot?.scrollIntoView({ block: "nearest", inline: "nearest" })
    const key = `${selectedNow}@${planFit}@${zoom}`
    const frame = requestAnimationFrame(() => setRevealed(key))
    return () => cancelAnimationFrame(frame)
  }, [selectedNow, body, view, data === undefined, planFit, zoom])
  const plan = useMemo(
    () => (data === undefined ? undefined : planLayout(data)),
    [data]
  )
  const paints = useMemo(
    () =>
      data === undefined || plan === undefined
        ? undefined
        : roomPaints(data, plan, layer),
    [data, plan, layer]
  )

  const toLogin = () => {
    live.stop()
    sessions.signOut()
    navigate(paths.login, { replace: true })
  }
  const header = { title: t.title, description: t.description }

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
          title={t.stateFailedTitle}
          description={t.stateFailed}
          retryLabel={messages.dashboard.retry}
          onRetry={() => live.retry()}
          live
          data-part="state-failed"
        />
      </DemoPage>
    )

  const notice = (
    <>
      <ConnectionNotice view={connectionView(snap, now)} />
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
    </>
  )

  const floor = data === undefined ? t.floorFallback : floorName(data)
  const ready = data !== undefined && plan !== undefined && paints !== undefined
  const toolbar = (
    <Row justify="between" align="end" data-part="control-toolbar">
      <Select
        label={t.floor}
        options={[{ value: "floor", label: floor }]}
        value="floor"
        isDisabled={!ready}
        width="fit"
        data-part="control-floor"
      />
      <Row gap="item" align="end">
        {view === "plan" && (
          <SegmentedControl
            label={t.layer.label}
            options={[
              { value: "status", label: t.layer.status },
              { value: "occupancy", label: t.layer.occupancy },
            ]}
            value={layer}
            isDisabled={!ready}
            onChange={(v) =>
              setLayer(v === "occupancy" ? "occupancy" : "status")
            }
            data-part="control-layer"
          />
        )}
        <SegmentedControl
          label={t.view.label}
          options={[
            { value: "plan", label: t.view.plan },
            { value: "table", label: t.view.table },
          ]}
          value={view}
          isDisabled={!ready}
          onChange={(v) => setView(v === "table" ? "table" : "plan")}
          data-part="control-view"
        />
      </Row>
    </Row>
  )

  if (!ready)
    return (
      <DemoPage width="full" header={header} notice={notice}>
        <div ref={setBody} data-part="control" data-tour="user-control">
          <Stack gap="card">
            {toolbar}
            <Panel title={t.planTitle(floor)} headingLevel={2}>
              <SkeletonGroup label={t.loading} data-part="control-loading">
                {/* 도면은 비율(aspect-ratio)로 높이가 정해져 Skeleton height(길이 값)로 맞출 수 없다 → 도면 줄 수만큼 줄 꼴(장부 K-16) */}
                <Skeleton lines={8} />
              </SkeletonGroup>
            </Panel>
          </Stack>
        </div>
      </DemoPage>
    )

  if (data.devices.size === 0)
    return (
      <DemoPage width="full" header={header} notice={notice}>
        <div ref={setBody} data-part="control" data-tour="user-control">
          <Stack gap="card">
            {toolbar}
            <Panel title={t.planTitle(floor)} headingLevel={2}>
              <EmptyState
                title={t.emptyTitle}
                description={t.empty}
                data-part="control-empty"
              />
            </Panel>
          </Stack>
        </div>
      </DemoPage>
    )

  const selectedId = selectedDevice(search)
  const device =
    selectedId === undefined ? undefined : data.devices.get(selectedId)
  const name = device === undefined ? undefined : deviceName(device, data)
  // 카드를 고르고 닫으면 주소를 바꿔 쓴다(뒤로 차례를 늘리지 않음 — W2-37)
  const select = (id: string) => {
    setRoomOpen(undefined)
    navigate(controlHref(id), { replace: true })
  }
  const closeCard = () => navigate(controlHref(), { replace: true })
  // 팝오버 쪽 닫힘(바깥 누름 · Esc · 스크롤 · 초점이 밖으로)은 그 카드가 지금 주소의 카드일 때만 주소에서 뺀다 — 열린 채
  // 다른 기기를 누르면 앞 카드의 닫힘(누름 시작)과 새 기기 고름(누름 끝)이 잇달아 오는데, 앞 카드의 닫힘이 늦게 와도
  // 새로 고른 기기를 지우지 않게(주소는 그때 읽음 — 그림의 값은 늦을 수 있음 · 판정 표 08 W2-8 · W2-50)
  const closeCardOf = (id: string) => {
    if (pressedAt.current?.closest('[data-part="control-view"]')) return
    if (selectedDevice(location.search) === id) closeCard()
  }
  const openRoom = (id: string) => {
    if (selectedId !== undefined) closeCard()
    setRoomOpen(id)
  }
  const closeRoom = () => setRoomOpen(undefined)
  const closeRoomOf = (id: string) =>
    setRoomOpen((cur) => (cur === id ? undefined : cur))

  const cardBody =
    device === undefined ? undefined : (
      <DeviceDetail
        key={device.id}
        live={live}
        state={state}
        device={device}
        name={name ?? device.id}
        offline={offline}
        fault={faults.map.get(device.id)}
        faults={faults}
        api={api}
        onClose={closeCard}
      />
    )
  const deviceOpen = (id: string, where: View) =>
    view === where && device?.id === id && revealed === revealKey(id)

  const roomBody = (r: PlanRoom) => (
    <RoomCard
      room={r}
      paint={paints.get(r.id)}
      data={data}
      live={live}
      state={state}
      offline={offline}
      run={runs.get(r.id)}
      onRun={(run) => setRuns((m) => new Map(m).set(r.id, run))}
      onClose={closeRoom}
    />
  )

  return (
    <DemoPage width="full" header={header} notice={notice}>
      <div ref={setBody} data-part="control" data-tour="user-control">
        <Stack gap="card">
          {selectedId !== undefined && device === undefined && (
            <Alert
              tone="warning"
              title={t.notFoundTitle}
              description={t.notFound}
              data-part="device-not-found"
            >
              <AlertActions>
                <Button variant="outline" onPress={closeCard}>
                  {t.backToPlan}
                </Button>
              </AlertActions>
            </Alert>
          )}
          {toolbar}
          {view === "plan" ? (
            <Panel
              title={t.planTitle(floor)}
              headingLevel={2}
              data-part="plan-panel"
              actions={
                <Row gap="tight" data-part="plan-zoom" data-zoom={ZOOMS[zoom]}>
                  <IconButton
                    label={t.zoomOut}
                    icon={<ZoomOut />}
                    variant="outline"
                    isDisabled={zoom === 0}
                    onPress={() => setZoom((z) => Math.max(0, z - 1))}
                  />
                  <StatusBadge tone="neutral" icon={null}>
                    {t.zoomLevel(ZOOMS[zoom]!)}
                  </StatusBadge>
                  <IconButton
                    label={t.zoomIn}
                    icon={<ZoomIn />}
                    variant="outline"
                    isDisabled={zoom === ZOOMS.length - 1}
                    onPress={() =>
                      setZoom((z) => Math.min(ZOOMS.length - 1, z + 1))
                    }
                  />
                  <IconButton
                    label={t.zoomFit}
                    icon={<Maximize />}
                    variant="outline"
                    isDisabled={zoom === 0}
                    onPress={() => setZoom(0)}
                    data-part="plan-fit"
                  />
                </Row>
              }
            >
              <Stack gap="item">
                <PlanView
                  data={data}
                  plan={plan}
                  floor={floor}
                  zoom={ZOOMS[zoom]!}
                  layer={layer}
                  paints={paints}
                  faults={faults.map}
                  onFit={setPlanFit}
                  marker={(id, m) => (
                    <Popover
                      isNonModal
                      trigger={m}
                      title={name}
                      placement={placeOf(revealKey(id))}
                      isOpen={deviceOpen(id, "plan")}
                      onOpenChange={(v) => {
                        if (v) select(id)
                        else closeCardOf(id)
                      }}
                      data-part="device-card"
                    >
                      {deviceOpen(id, "plan") ? (
                        <CardFit onOutside={toBelow(revealKey(id))}>
                          {cardBody}
                        </CardFit>
                      ) : null}
                    </Popover>
                  )}
                  head={(r, b) => (
                    <Popover
                      isNonModal
                      trigger={b}
                      title={r.name}
                      placement={placeOf(`room:${r.id}`)}
                      isOpen={roomOpen === r.id}
                      onOpenChange={(v) => {
                        if (v) openRoom(r.id)
                        else closeRoomOf(r.id)
                      }}
                      data-part="room-card"
                    >
                      {roomOpen === r.id ? (
                        <CardFit onOutside={toBelow(`room:${r.id}`)}>
                          {roomBody(r)}
                        </CardFit>
                      ) : null}
                    </Popover>
                  )}
                />
                <PlanLegend layer={layer} />
              </Stack>
            </Panel>
          ) : (
            <Panel title={t.table.label} headingLevel={2}>
              <DataTable
                label={t.table.label}
                columns={tableColumns(faults.map, (id, link) => (
                  <ShownOnly>
                    {(shown) => (
                      <Popover
                        isNonModal
                        trigger={link}
                        title={name}
                        placement={placeOf(`table:${revealKey(id)}`)}
                        isOpen={shown && deviceOpen(id, "table")}
                        onOpenChange={(v) => {
                          // 여는 것은 링크의 주소 바꿈(href) — 여기서는 닫힘만
                          if (!v) closeCardOf(id)
                        }}
                        data-part="device-card"
                      >
                        {shown && deviceOpen(id, "table") ? (
                          <CardFit
                            onOutside={toBelow(`table:${revealKey(id)}`)}
                          >
                            {cardBody}
                          </CardFit>
                        ) : null}
                      </Popover>
                    )}
                  </ShownOnly>
                ))}
                rows={controlRows(data, plan)}
                currentId={device?.id}
                narrow="list"
                data-part="control-table"
              />
            </Panel>
          )}
        </Stack>
      </div>
    </DemoPage>
  )
}

// ── 장애 주입 상태(시연용 기기) ───────────────────────────────────

type FaultBoardView = {
  readonly map: FaultMap
  readonly scenarios: readonly {
    readonly name: string
    readonly label: string
  }[]
  /** 기기마다 마지막으로 건 시간 장애(장애 기록의 마지막 시간 단계) — 끈 뒤 「저절로 끝났다」를 보임(D-099) */
  readonly lastTimed: ReadonlyMap<
    string,
    { readonly label: string; readonly at: string; readonly duration: string }
  >
}

/** 시간 단계의 길이 글 — 시간 단계가 아니면 undefined */
function timedDuration(step: {
  readonly kind: string
  readonly ms?: number
}): string | undefined {
  const f = t.fault.durations[step.kind]
  return f === undefined || step.ms === undefined ? undefined : f(step.ms)
}

function useFaultBoard(
  api: ApiClient,
  snap: Pick<RealtimeSnapshot, "phase">
): FaultBoardView {
  const q = useFaults(api)
  const { refetch } = q
  // 숨겨 연결을 놓은 동안은 묻지 않음(DR-14 — poll.ts)
  useServerPoll(snap, true, FAULT_POLL_MS, refetch)
  const labels = new Map(
    (q.data?.scenarios ?? []).map((s) => [s.name, s.label] as const)
  )
  const map = new Map<string, FaultInfo>()
  for (const a of q.data?.active ?? [])
    if (a.fault !== null)
      map.set(a.deviceId, {
        source: a.fault.source,
        label: faultLabel(a.fault.source, labels),
        remaining: a.fault.remaining,
      })
  const lastTimed = new Map<
    string,
    { label: string; at: string; duration: string }
  >()
  for (const e of q.data?.log ?? []) {
    const duration = timedDuration(e.step as { kind: string; ms?: number })
    if (duration === undefined) continue
    lastTimed.set(e.deviceId, {
      label: faultLabel(e.source, labels),
      // 서버가 한국 시간 ISO(+09:00)로 준다 — 시각만
      at: e.at.slice(11, 19),
      duration,
    })
  }
  return {
    map,
    scenarios: (q.data?.scenarios ?? []).map((s) => ({
      name: s.name,
      label: t.scenarios[s.name] ?? s.label,
    })),
    lastTimed,
  }
}

// ── 도면 ─────────────────────────────────────────────────────────

function PlanView({
  data,
  plan,
  floor,
  zoom,
  layer,
  paints,
  faults,
  marker,
  head,
  onFit,
}: {
  readonly data: OfficeData
  readonly plan: Plan
  readonly floor: string
  readonly zoom: number
  readonly layer: Layer
  readonly paints: ReadonlyMap<string, RoomPaint>
  readonly faults: FaultMap
  /** 기기 표시를 기기 카드 팝오버의 여는 단추로 감싼다(열고 닫는 것은 팝오버의 onOpenChange — 연 표시를 다시 누르면 닫힘) */
  readonly marker: (id: string, marker: ReactNode) => ReactNode
  /** 방 이름 단추를 방 카드 팝오버의 여는 단추로 감싼다(열고 닫는 것은 팝오버의 onOpenChange) */
  readonly head: (room: PlanRoom, button: ReactNode) => ReactNode
  /** 맞춤 배율이 바뀐 때(카드를 기기 자리 옆에 다시 열게) */
  readonly onFit: (fit: number) => void
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const [fit, setFit] = useState(1)
  useLayoutEffect(() => onFit(fit), [fit, onFit])
  const planKey = `${plan.width}:${plan.order.join(",")}`
  // 표시가 칸보다 넓으면 도면을 넓힌다 — 칸 너비 · 표시 크기가 바뀔 때마다 다시 잰다(ResizeObserver).
  // 기기 표시는 도면 한 칸(SLOT) · 방 머리(이름 단추 + 레이어 글)는 그 방 너비 × 머리 줄 높이와 견준다.
  // 줄이는 것은 칸 너비 · 레이어가 바뀔 때만 — 1초 보고로 글 폭이 바뀔 때마다 도면 전체가 커졌다 작아졌다 하지 않게(늘리기만 · 검증기록 W2)
  useLayoutEffect(() => {
    const el = wrap.current
    if (el === null) return
    let lastWidth = -1
    const measure = () => {
      const w = el.clientWidth
      if (w === 0) return
      const resized = w !== lastWidth
      lastWidth = w
      const unit = w / plan.width
      let need = 1
      for (const s of el.querySelectorAll<HTMLElement>(
        '[data-part="plan-device"]'
      ))
        need = Math.max(
          need,
          s.offsetWidth / (SLOT.width * FILL * unit),
          s.offsetHeight / (SLOT.height * FILL * unit)
        )
      for (const s of el.querySelectorAll<HTMLElement>(
        '[data-part="plan-room-head"]'
      ))
        need = Math.max(
          need,
          s.offsetWidth / (Number(s.dataset.span) * FILL * unit),
          s.offsetHeight / (ROOM_HEAD * FILL * unit)
        )
      setFit((prev) =>
        Math.abs(prev - need) < 0.01 || (!resized && need < prev) ? prev : need
      )
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    for (const s of el.querySelectorAll(
      '[data-part="plan-device"], [data-part="plan-room-head"]'
    ))
      ro.observe(s)
    return () => ro.disconnect()
    // planKey: 기기 자리가 바뀔 때만 다시 건다(값 갱신마다 걸지 않음) · layer: 방 머리 글이 바뀜(줄어들 수 있음)
  }, [planKey, plan.width, layer])

  const spot = (id: string, roomId: string) => {
    const d = data.devices.get(id)
    const at = plan.spots.get(id)
    if (d === undefined || at === undefined) return null
    const reported = reportedOf(d)
    const fault = faults.get(id)
    return (
      <PlanSpot key={id} x={at.x} y={at.y}>
        <div
          data-part="plan-device"
          data-device={id}
          data-room={roomId}
          // 안내 「도면 제어」(일반 사용자)가 짚는 곳 — 방 기기(라운지 뺌). 좁은 화면에서 예약한 방이 도면 상자 밖이면 안내가 도면을 옮김(D-094 후속)
          data-tour={roomId === plan.lounge.id ? undefined : "user-control"}
          data-power={reported.power}
          data-fault={fault === undefined ? undefined : ""}
        >
          {marker(
            id,
            <DeviceMarker
              name={deviceName(d, data)}
              reported={{
                tone: powerTone(reported.power),
                text: reported.short,
                dot: reported.dot,
              }}
              icon={KIND_ICON[d.kind]}
              extra={
                fault === undefined
                  ? undefined
                  : { icon: <TriangleAlert />, text: t.fault.onShort }
              }
            />
          )}
        </div>
      </PlanSpot>
    )
  }
  const roomHead = (r: PlanRoom) => {
    const at = headOf(r)
    const paint = paints.get(r.id)
    return (
      <PlanSpot key={`head-${r.id}`} x={at.x} y={at.y}>
        <div
          data-part="plan-room-head"
          data-room={r.id}
          data-span={r.width}
          data-kind={paint?.kind}
        >
          <Row gap="tight" isWrap={false}>
            {head(
              r,
              <Button
                variant="ghost"
                size="sm"
                aria-label={t.room.open(r.name)}
                data-part="plan-room-name"
                data-room={r.id}
              >
                {r.name}
              </Button>
            )}
            {paint !== undefined && (
              <StatusBadge
                tone={paint.tone ?? "neutral"}
                data-part="room-paint-text"
                data-room={r.id}
              >
                {paint.text}
              </StatusBadge>
            )}
          </Row>
        </div>
      </PlanSpot>
    )
  }
  const rooms: readonly PlanRoom[] = [...plan.rooms, plan.lounge]

  return (
    <div ref={wrap} data-part="control-plan" data-fit={fit} data-layer={layer}>
      <FloorPlan
        label={t.planLabel(floor)}
        width={plan.width}
        height={plan.height}
        scale={fit * zoom}
        maxBlockSize={PLAN_MAX_BLOCK}
        drawing={
          <>
            {rooms.map((r) => {
              const tone = paints.get(r.id)?.tone
              return (
                <rect
                  key={r.id}
                  x={r.x}
                  y={r.y}
                  width={r.width}
                  height={r.height}
                  fill={tone === undefined ? "var(--surface)" : SOFT[tone]}
                  stroke="var(--border)"
                  vectorEffect="non-scaling-stroke"
                  data-part="plan-room-fill"
                  data-room={r.id}
                  data-tone={tone ?? "none"}
                />
              )
            })}
          </>
        }
      >
        {rooms.map((r) => [
          roomHead(r),
          ...r.deviceIds.map((id) => spot(id, r.id)),
        ])}
      </FloorPlan>
    </div>
  )
}

/** 범례의 방 칠 견본 — 도면 방과 같은 옅은 면 */
function LegendFill({ tone }: { readonly tone: Tone | undefined }) {
  return (
    <svg
      viewBox="0 0 16 12"
      aria-hidden="true"
      focusable="false"
      style={{
        inlineSize: "var(--kui-space-4)",
        blockSize: "var(--kui-space-3)",
      }}
    >
      <rect
        x={0.5}
        y={0.5}
        width={15}
        height={11}
        fill={tone === undefined ? "var(--surface)" : SOFT[tone]}
        stroke="var(--border)"
      />
    </svg>
  )
}

function PlanLegend({ layer }: { readonly layer: Layer }) {
  const kinds: DeviceKind[] = [
    "light",
    "hvac",
    "outlet",
    "envSensor",
    "occupancySensor",
  ]
  const fills: readonly { tone: Tone | undefined; text: string }[] =
    layer === "status"
      ? [
          { tone: "warning", text: t.paint.legendOver },
          { tone: "neutral", text: t.paint.legendStale },
          { tone: undefined, text: `${t.legend.fillNone} · ${t.paint.normal}` },
        ]
      : (["present", "absent", "unknown"] as const).map((v) => ({
          tone: occupancyTone(v),
          text: messages.occupancy[v],
        }))
  const item = (mark: ReactNode, text: string, key: string) => (
    <Row key={key} gap="tight" align="center" isWrap={false}>
      {mark}
      <span>{text}</span>
    </Row>
  )
  return (
    <DetailList
      variant="bare"
      data-part="plan-legend"
      aria-label={t.legend.label}
      items={[
        {
          label: t.legend.kinds,
          value: (
            <Row gap="item">
              {kinds.map((k) => item(KIND_ICON[k], messages.kinds[k], k))}
            </Row>
          ),
        },
        {
          label: t.legend.states,
          value: (
            <Row gap="item">
              {(["on", "off", "none"] as const).map((p) =>
                item(
                  <StateDot dot={POWER_DOT[p]} tone={powerTone(p)} />,
                  t.reported[p],
                  p
                )
              )}
            </Row>
          ),
        },
        {
          label: t.legend.fault,
          value: item(<TriangleAlert />, t.fault.onShort, "fault"),
        },
        {
          label: t.legend.fill,
          value: (
            <Row gap="item" data-part="legend-fill" data-layer={layer}>
              {fills.map((f) =>
                item(<LegendFill tone={f.tone} />, f.text, f.text)
              )}
            </Row>
          ),
        },
      ]}
    />
  )
}

function tableColumns(
  faults: FaultMap,
  wrapLink: (id: string, link: ReactNode) => ReactNode
): Column<ControlRow>[] {
  return [
    {
      id: "name",
      label: t.table.name,
      isRowHeader: true,
      cell: (r) =>
        wrapLink(
          r.id,
          <CellLink href={controlHref(r.id)} replace data-device={r.id}>
            {r.name}
          </CellLink>
        ),
    },
    { id: "kind", label: t.table.kind, cell: (r) => messages.kinds[r.kind] },
    {
      id: "reported",
      label: t.table.reported,
      cell: (r) => (
        <StatusBadge
          tone={powerTone(r.reported.power)}
          data-part="table-reported"
          data-device={r.id}
          data-power={r.reported.power}
        >
          {r.reported.values ?? r.reported.short}
        </StatusBadge>
      ),
    },
    {
      id: "last",
      label: t.table.lastReport,
      cell: (r) => r.reported.lastReport ?? t.table.none,
      isNowrap: true,
    },
    {
      id: "fault",
      label: t.table.fault,
      cell: (r) => {
        const f = faults.get(r.id)
        return f === undefined ? (
          t.table.none
        ) : (
          <StatusBadge
            tone="warning"
            data-part="fault-badge"
            data-device={r.id}
          >
            {t.fault.on(f.label)}
          </StatusBadge>
        )
      },
    },
  ]
}

// ── 카드 안 공통 알림(W2-52) ──────────────────────────────────────
// 카드가 열린 동안 페이지 공통 줄(연결 모드 · 세대 · 권한)은 카드 뒤에 가리거나 화면 밖일 수 있다 → 카드 안에도 보인다(W2-52 — 비모달이라 낭독 범위에는 남음)

function CardNotices({
  state,
  offline,
  controls,
}: {
  readonly state: LiveState
  readonly offline: boolean
  /** 제어 단추가 있는 카드(잠금 · 로컬 알림을 보임) */
  readonly controls: boolean
}) {
  const { snap } = state
  return (
    <>
      {controls && snap.controlsLocked && (
        <Alert
          tone="warning"
          title={offline ? t.offlineLock : t.syncingLock}
          data-part="control-locked"
        />
      )}
      {controls && snap.mode.kind === "local" && (
        <Alert
          tone="info"
          title={t.localTitle}
          description={t.local}
          data-part="local-control"
        />
      )}
      {state.generationChanged && (
        <Alert
          tone="info"
          title={messages.dashboard.generationTitle}
          description={messages.dashboard.generation}
          data-part="card-generation"
        />
      )}
      {state.permissionChanged && (
        <Alert
          tone="info"
          title={messages.dashboard.permissionTitle}
          description={messages.dashboard.permission}
          data-part="card-permission"
        />
      )}
    </>
  )
}

// ── 기기 카드(W2-50) ─────────────────────────────────────────────

function DeviceDetail({
  live,
  state,
  device,
  name,
  offline,
  fault,
  faults,
  api,
  onClose,
}: {
  readonly live: Live
  readonly state: LiveState
  readonly device: DeviceEntry
  /** 기기 이름 — 전원 Switch의 이름(D-068) */
  readonly name: string
  readonly offline: boolean
  readonly fault: FaultInfo | undefined
  readonly faults: FaultBoardView
  readonly api: ApiClient
  readonly onClose: () => void
}) {
  const { snap } = state
  const reported = reportedOf(device)
  const [refusal, setRefusal] = useState<string | undefined>(undefined)
  const pressed = useRef(new Map<string, { id: string; at: number }>())
  const history = deviceCommands(device.id, snap.commands, snap.localCommands)
  const views = history.map((h) => commandView(h.rec, reported, h.local))
  const latest = views[0]
  const controls = isControllable(device.kind)

  const inFlight = (target: Target): boolean => {
    const p = pressed.current.get(targetKey(target))
    if (p === undefined) return false
    const rec = recordOf(snap, p.id)
    if (rec === undefined) return Date.now() - p.at < PRESS_GUARD_MS
    return IN_FLIGHT.has(rec.status)
  }
  const send = (target: Target) => {
    if (inFlight(target)) return
    const r = live.sendCommand(device.id, target)
    if (r.ok) {
      pressed.current.set(targetKey(target), {
        id: r.commandId,
        at: Date.now(),
      })
      setRefusal(undefined)
    } else setRefusal(r.reason)
  }
  const retry = (commandId: string) => {
    const r = live.retryCommand(commandId)
    setRefusal(r.ok ? undefined : r.reason)
  }

  const items: DetailItem[] = [
    { label: t.card.kind, value: messages.kinds[device.kind] },
    {
      label: t.detail.reported,
      value: (
        <StatusBadge
          tone={powerTone(reported.power)}
          data-part="detail-reported"
          data-power={reported.power}
        >
          {reported.short}
        </StatusBadge>
      ),
    },
    {
      label: t.detail.lastReport,
      value: reported.lastReport ?? t.table.none,
    },
    { label: t.detail.values, value: reported.values ?? t.table.none },
  ]
  if (device.demo)
    items.push({
      label: t.detail.fault,
      value:
        fault === undefined ? (
          t.detail.faultOff
        ) : (
          <StatusBadge tone="warning" data-part="fault-badge">
            {t.fault.on(fault.label)}
          </StatusBadge>
        ),
    })

  const hvac =
    device.state?.values.kind === "hvac" ? device.state.values : undefined

  return (
    <Stack gap="item" data-part="device-detail" data-device={device.id}>
      <DetailList items={items} data-part="card-reported" />
      <CardNotices state={state} offline={offline} controls={controls} />
      {/* 5단계(시간 초과)는 장애 주입 칸과 이 스위치를 함께 밝힌다 — 장애를 건 뒤 조명을 꺼 봄(D-094) */}
      {controls && (
        <Stack
          gap="item"
          data-part="controls"
          data-tour="command-on command-timeout"
        >
          <ControlLock locked={snap.controlsLocked}>
            <PowerSwitch
              name={name}
              power={reported.power}
              send={send}
              inFlight={inFlight}
            />
            {hvac !== undefined && (
              <SetpointForm
                initial={String(hvac.setpoint)}
                send={send}
                inFlight={inFlight}
              />
            )}
          </ControlLock>
          {refusal !== undefined && (
            <Alert
              tone="warning"
              title={
                refusal === "syncing"
                  ? t.syncingLock
                  : refusal === "unknownDevice"
                    ? t.unknownDevice
                    : t.failedServer
              }
              live="alert"
              data-part="send-refused"
              data-reason={refusal}
            />
          )}
        </Stack>
      )}
      {controls && (
        <Stack
          gap="tight"
          data-part="progress"
          data-tour="command-retry command-on"
        >
          {latest === undefined ? (
            <CommandProgress text={t.noCommand} tone="neutral" />
          ) : (
            <LatestCommand view={latest} onRetry={retry} />
          )}
        </Stack>
      )}
      {controls && (
        <Disclosure
          title={t.historyTitle}
          headingLevel={3}
          data-part="history-fold"
        >
          <List
            label={t.historyLabel}
            empty={t.historyEmpty}
            data-part="history"
          >
            {views.map((v) => (
              <ListRow
                key={v.commandId}
                title={v.text}
                data-command={v.commandId}
                data-status={v.status}
                badge={
                  v.local ? (
                    <StatusBadge tone="neutral">{t.localTag}</StatusBadge>
                  ) : undefined
                }
                description={
                  [
                    v.note?.kind === "superseded"
                      ? t.supersededTitle
                      : undefined,
                    v.lateResponse ? t.lateResponse : undefined,
                    snap.log.some(
                      (l) =>
                        l.kind === "resent" &&
                        l.detail?.commandId === v.commandId
                    )
                      ? t.resent
                      : undefined,
                  ]
                    .filter((x) => x !== undefined)
                    .join(" · ") || undefined
                }
              />
            ))}
          </List>
        </Disclosure>
      )}
      {device.demo && (
        <Disclosure
          title={t.fault.title}
          subtitle={
            fault === undefined ? t.detail.faultOff : t.fault.on(fault.label)
          }
          headingLevel={3}
          data-part="fault-fold"
          data-tour="live-drop command-timeout"
        >
          <FaultControls
            deviceId={device.id}
            active={fault}
            faults={faults}
            api={api}
          />
        </Disclosure>
      )}
      <ButtonGroup align="start">
        <Button variant="outline" onPress={onClose} data-part="card-close">
          {t.card.close}
        </Button>
      </ButtonGroup>
    </Stack>
  )
}

/**
 * 전원 Switch(D-068 — 사용자 「켜던 끄던 텍스트만 나오지 버튼이 바뀌지 않아서 직관적이지 않아」) — 켜짐 · 꺼짐은 기기가 보고한 상태만(W2-1).
 * 누르면 목표 상태 명령(켜기 · 끄기 — 뒤집는 명령 없음 W2-5)을 보내고, 그 명령이 끝날 때까지(보냄 · 접수됨 · 응답 받음) isPending.
 * 보고 없음 · 잠김(끊김 · 동기화하는 중 · 오프라인 모드 — ControlLock)이면 끔. 진행 줄은 따로(W2-2)
 */
function PowerSwitch({
  name,
  power,
  send,
  inFlight,
}: {
  readonly name: string
  readonly power: "on" | "off" | "none"
  readonly send: (t: Target) => void
  readonly inFlight: (t: Target) => boolean
}) {
  const locked = useControlLock()
  const pending = inFlight({ power: "on" }) || inFlight({ power: "off" })
  return (
    <Switch
      isSelected={power === "on"}
      isDisabled={locked || power === "none"}
      isPending={pending}
      onChange={(on) => {
        if (!pending) send({ power: on ? "on" : "off" })
      }}
      data-part="power-switch"
      data-power={power}
    >
      {name}
    </Switch>
  )
}

function SetpointForm({
  initial,
  send,
  inFlight,
}: {
  readonly initial: string
  readonly send: (t: Target) => void
  readonly inFlight: (t: Target) => boolean
}) {
  const locked = useControlLock()
  const [text, setText] = useState(initial)
  const [invalid, setInvalid] = useState(false)
  const value = parseSetpoint(text, SETPOINT_MIN, SETPOINT_MAX)
  const submit = () => {
    if (value === undefined) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    send({ setpoint: value })
  }
  return (
    <Row align="end" gap="tight" data-part="setpoint">
      <Field
        label={t.setpointLabel}
        description={t.setpointHelp}
        inputMode="numeric"
        value={text}
        onChange={(v) => {
          setText(v)
          setInvalid(false)
        }}
        isInvalid={invalid}
        errorMessage={invalid ? t.setpointInvalid : undefined}
        isDisabled={locked}
        width="quarter"
        data-part="setpoint-field"
      />
      <Button
        variant="outline"
        isDisabled={locked}
        isPending={value !== undefined && inFlight({ setpoint: value })}
        onPress={submit}
        data-part="setpoint-apply"
      >
        {t.setpointApply}
      </Button>
    </Row>
  )
}

function LatestCommand({
  view,
  onRetry,
}: {
  readonly view: CommandView
  readonly onRetry: (commandId: string) => void
}) {
  const note = view.note
  return (
    <Stack
      gap="tight"
      data-part="latest-command"
      data-status={view.status}
      data-status-at={view.statusAt}
      data-command={view.commandId}
    >
      <CommandProgress
        text={view.text}
        tone={commandTone(view.status)}
        busy={view.busy}
      />
      {note?.kind === "responded" && (
        <Alert
          tone="info"
          title={t.respondedTitle}
          description={t.responded}
          data-part="command-note"
          data-note="responded"
        />
      )}
      {note?.kind === "timedOut" && (
        <Alert
          tone="warning"
          title={t.timedOut(note.reported)}
          data-part="command-note"
          data-note="timedOut"
        />
      )}
      {note?.kind === "superseded" && (
        <Alert
          tone="warning"
          title={t.supersededTitle}
          description={t.superseded}
          data-part="command-note"
          data-note="superseded"
        />
      )}
      {note?.kind === "local" && (
        <Alert
          tone="info"
          title={t.localTitle}
          description={t.local}
          data-part="command-note"
          data-note="local"
        />
      )}
      {note?.kind === "failed" &&
        (note.failure === "forbidden" ? (
          <ActionDenied title={t.forbidden} description={t.forbiddenNote} />
        ) : (
          <Alert
            tone="danger"
            title={failureText[note.failure]}
            data-part="command-note"
            data-note={`failed-${note.failure}`}
          />
        ))}
      {view.canRetry && (
        <ButtonGroup align="start">
          <Button
            variant="outline"
            onPress={() => onRetry(view.commandId)}
            data-part="command-retry"
          >
            {t.retry}
          </Button>
        </ButtonGroup>
      )}
    </Stack>
  )
}

function FaultControls({
  deviceId,
  active,
  faults,
  api,
}: {
  readonly deviceId: string
  /** 지금 걸린 장애 — 없으면 꺼짐 */
  readonly active: FaultInfo | undefined
  readonly faults: FaultBoardView
  readonly api: ApiClient
}) {
  const inject = useInjectFault(api)
  const clear = useClearFaults(api)
  const [picked, setChoice] = useState<string>(
    faults.scenarios[0]?.name ?? RANDOM
  )
  // 걸려 있는 동안 고르기 칸은 걸린 장애를 보인다 — 카드를 다시 열면 첫 줄(3초)로 돌아가 걸린 장애(8초)와 어긋났다(사용자 「드랍다운에는 3초로」 · D-094)
  const choice =
    active === undefined
      ? picked
      : active.source.kind === "scenario"
        ? active.source.name
        : RANDOM
  const [failed, setFailed] = useState(false)
  // 걸린 시간 장애의 길이 — 시간 단계는 거는 순간 장애 기록에 남는다(이름이 같을 때만)
  const last = faults.lastTimed.get(deviceId)
  const activeDuration =
    active !== undefined && last !== undefined && last.label === active.label
      ? last.duration
      : undefined
  const pending = inject.isPending || clear.isPending
  const change = (on: boolean) => {
    setFailed(false)
    const run = on
      ? inject.submit(
          choice === RANDOM ? { random: {} } : { deviceId, scenario: choice }
        )
      : clear.submit({ deviceId })
    run.catch(() => setFailed(true))
  }
  return (
    <Stack gap="item" data-part="fault-controls">
      <p>{t.fault.description}</p>
      <Select
        label={t.fault.scenario}
        options={[
          ...faults.scenarios.map((s) => ({ value: s.name, label: s.label })),
          { value: RANDOM, label: t.fault.random },
        ]}
        value={choice}
        onChange={(v) => setChoice(v ?? RANDOM)}
        isDisabled={active !== undefined || pending}
        data-part="fault-scenario"
      />
      <Switch
        isSelected={active !== undefined}
        isPending={pending}
        onChange={change}
        data-part="fault-switch"
      >
        {t.fault.switchLabel}
      </Switch>
      {active !== undefined && (
        <p data-part="fault-ends">
          {activeDuration !== undefined
            ? t.fault.endsBy(activeDuration)
            : t.fault.endsByCommand(active.remaining)}
        </p>
      )}
      {active === undefined && last !== undefined && (
        <p data-part="fault-last">
          {t.fault.lastRun(last.label, last.at, last.duration)}
        </p>
      )}
      {failed && (
        <Alert
          tone="danger"
          title={t.fault.failed}
          live="alert"
          data-part="fault-failed"
        />
      )}
    </Stack>
  )
}

// ── 방 카드(I2 — W2-54 · W2-55) ──────────────────────────────────
// 계약을 바꾸지 않는다 — 기기마다 지금 명령 길(live.sendCommand)로 목표 상태 명령을 하나씩 낸다(사람이 정할 것 14번).
// 진행도 기기마다(일곱 글 · tone) · 기기 표시는 기기마다 보고를 따른다 · 다 끝나면 요약 한 줄

/**
 * 팝오버 카드 내용의 너비 칸(CARD_FIT) — 너비는 max-height를 가진 가장 가까운 조상(팝오버 칸)의 계산된
 * 최대 너비(kriedombu-ui min(320px, 90vw))에서 카드 안쪽 여백 둘을 뺀 값 — 좁은 폭에서도 카드가 팝오버 칸 안에 든다(W2-8).
 * 팝오버 칸의 자리가 바뀌면(스크롤 · 창 크기) 다시 잰다. 칸이 화면 밖(가로)이면 onOutside — 그 자리 바꿈은
 * React Aria가 자리를 적은 뒤(style 바뀜 — 마이크로태스크) 그림 앞에 끝나게 부르는 쪽이 flushSync로 그린다
 */
function CardFit({
  children,
  onOutside,
}: {
  readonly children: ReactNode
  /** 팝오버 칸이 화면 밖으로 나감(가로) — 부르는 쪽이 자리를 바꾼다 */
  readonly onOutside: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [inline, setInline] = useState<string>()
  const outside = useRef(onOutside)
  useLayoutEffect(() => {
    outside.current = onOutside
  })
  useLayoutEffect(() => {
    const el = ref.current
    let box = el?.parentElement ?? null
    while (box !== null && getComputedStyle(box).maxHeight === "none")
      box = box.parentElement
    if (el === null || box === null) return
    const panel = box
    // 자리 검사는 React Aria가 자리를 적은 뒤(style 바뀜 · 창 크기)에만 — 처음 잼(레이아웃 효과 안)은 자리를 적기 전이고 flushSync를 부를 수 없다
    const measure = (place: boolean) => {
      const at = panel.getBoundingClientRect()
      if (
        place &&
        at.width > 0 &&
        (at.left < 0 || at.right > document.documentElement.clientWidth)
      )
        outside.current()
      const style = getComputedStyle(panel)
      const widest = Number.parseFloat(style.maxWidth)
      if (Number.isFinite(widest)) {
        const next = `calc(${widest}px - var(--kui-card-p) * 2)`
        setInline((prev) => (prev === next ? prev : next))
      }
    }
    measure(false)
    const placed = () => measure(true)
    const mo = new MutationObserver(placed)
    mo.observe(panel, { attributes: true, attributeFilter: ["style"] })
    addEventListener("resize", placed)
    return () => {
      mo.disconnect()
      removeEventListener("resize", placed)
    }
  }, [])
  return (
    <div
      ref={ref}
      data-part="card-fit"
      style={{
        ...CARD_FIT,
        ...(inline === undefined ? {} : { inlineSize: inline }),
      }}
    >
      {children}
    </div>
  )
}

/**
 * 그려진(보이는) 자리에서만 카드를 엶 — DataTable은 같은 칸을 표(넓은 칸)와 리스트(좁은 칸 — 컨테이너 너비로 CSS가 한쪽을 감춤)
 * 두 자리에 함께 그린다. 두 자리 모두 팝오버를 열면 같은 기기 카드가 둘 열리고, 감춘 자리의 팝오버는 기준점이 없다.
 * 감춘 쪽은 크기가 0이 되므로 크기 관찰로 「보임」을 다시 잰다
 */
function ShownOnly({
  children,
}: {
  readonly children: (shown: boolean) => ReactNode
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [shown, setShown] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (el === null) return
    const measure = () => setShown(el.getClientRects().length > 0)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <span ref={ref} data-part="shown-only">
      {children(shown)}
    </span>
  )
}

function RoomCard({
  room,
  paint,
  data,
  live,
  state,
  offline,
  run,
  onRun,
  onClose,
}: {
  readonly room: PlanRoom
  readonly paint: RoomPaint | undefined
  readonly data: OfficeData
  readonly live: Live
  readonly state: LiveState
  readonly offline: boolean
  readonly run: RoomRun | undefined
  readonly onRun: (run: RoomRun) => void
  readonly onClose: () => void
}) {
  const { snap } = state
  const targets = roomTargets(room, data)
  /** 그 기기의 이 방 명령(다시 시도로 바뀐 ID 포함) */
  const statusOf = (
    id: string
  ): CommandRecord["status"] | "refused" | undefined => {
    if (run === undefined) return undefined
    if (run.refused.has(id)) return "refused"
    const cid = run.ids.get(id)
    return cid === undefined ? undefined : recordOf(snap, cid)?.status
  }
  const busy = (target: Target): boolean => {
    if (run === undefined || targetKey(run.target) !== targetKey(target))
      return false
    const seen = [...run.ids.values()].map((cid) => recordOf(snap, cid))
    if (seen.some((r) => r === undefined))
      return Date.now() - run.at < PRESS_GUARD_MS
    return seen.some((r) => r !== undefined && IN_FLIGHT.has(r.status))
  }
  const sendAll = (target: Target) => {
    if (busy(target)) return
    const ids = new Map<string, string>()
    const refused = new Map<string, string>()
    for (const id of targets) {
      const r = live.sendCommand(id, target)
      if (r.ok) ids.set(id, r.commandId)
      else refused.set(id, r.reason)
    }
    onRun({ target, at: Date.now(), ids, refused })
  }
  const retry = (deviceId: string, commandId: string) => {
    if (run === undefined) return
    const r = live.retryCommand(commandId)
    const ids = new Map(run.ids)
    const refused = new Map(run.refused)
    if (r.ok) {
      ids.set(deviceId, r.commandId)
      refused.delete(deviceId)
    } else refused.set(deviceId, r.reason)
    onRun({ ...run, ids, refused })
  }
  const statuses = targets.map(statusOf)
  const summary =
    run === undefined
      ? undefined
      : roomSummary(statuses.map((s) => s ?? "sent"))

  return (
    <Stack gap="item" data-part="room-detail" data-room={room.id}>
      {paint !== undefined && (
        <Row gap="tight">
          <StatusBadge tone={paint.tone ?? "neutral"}>{paint.text}</StatusBadge>
        </Row>
      )}
      <CardNotices
        state={state}
        offline={offline}
        controls={targets.length > 0}
      />
      {targets.length === 0 ? (
        <p data-part="room-no-targets">{t.room.noTargets}</p>
      ) : (
        <ControlLock locked={snap.controlsLocked}>
          <RoomButtons send={sendAll} busy={busy} />
        </ControlLock>
      )}
      {summary !== undefined && summary.pending === 0 && (
        <p role="status" data-part="room-summary">
          {[
            t.room.summary(summary.applied, summary.failed, summary.timedOut),
            ...(summary.unknown > 0
              ? [t.room.summaryUnknown(summary.unknown)]
              : []),
          ].join(" · ")}
        </p>
      )}
      {targets.length > 0 && (
        <List label={t.room.rowsLabel} variant="flush" data-part="room-rows">
          {targets.map((id) => {
            const d = data.devices.get(id)!
            const reported = reportedOf(d)
            const cid = run?.ids.get(id)
            const rec = cid === undefined ? undefined : recordOf(snap, cid)
            const local = cid !== undefined && snap.localCommands.has(cid)
            const view =
              rec === undefined ? undefined : commandView(rec, reported, local)
            const refused = run?.refused.get(id)
            const note = view?.note
            const failure =
              refused !== undefined
                ? refused === "syncing"
                  ? t.syncingLock
                  : refused === "unknownDevice"
                    ? t.unknownDevice
                    : failureText[failureOf(undefined)]
                : note?.kind === "failed"
                  ? failureText[note.failure]
                  : undefined
            return (
              <ListRow
                key={id}
                title={deviceName(d, data)}
                data-part="room-row"
                data-device={id}
                data-command={cid}
                data-status={refused !== undefined ? "refused" : view?.status}
                data-tone={
                  view === undefined ? undefined : commandTone(view.status)
                }
                description={
                  <Stack gap="tight">
                    <Row gap="tight">
                      <StatusBadge
                        tone={powerTone(reported.power)}
                        data-part="room-row-reported"
                        data-power={reported.power}
                      >
                        {reported.short}
                      </StatusBadge>
                      {view !== undefined && (
                        <StatusBadge
                          tone={commandTone(view.status)}
                          data-part="room-row-progress"
                        >
                          {view.text}
                        </StatusBadge>
                      )}
                    </Row>
                    {failure !== undefined && (
                      <span data-part="room-row-failure">{failure}</span>
                    )}
                  </Stack>
                }
                meta={
                  view?.canRetry === true ? (
                    <Button
                      variant="outline"
                      size="sm"
                      onPress={() => retry(id, view.commandId)}
                      data-part="room-row-retry"
                    >
                      {t.retry}
                    </Button>
                  ) : undefined
                }
              />
            )
          })}
        </List>
      )}
      <ButtonGroup align="start">
        <Button variant="outline" onPress={onClose} data-part="card-close">
          {t.card.close}
        </Button>
      </ButtonGroup>
    </Stack>
  )
}

function RoomButtons({
  send,
  busy,
}: {
  readonly send: (t: Target) => void
  readonly busy: (t: Target) => boolean
}) {
  const locked = useControlLock()
  return (
    <ButtonGroup align="start">
      <Button
        variant="outline"
        isDisabled={locked}
        isPending={busy({ power: "on" })}
        onPress={() => send({ power: "on" })}
        data-part="room-on"
      >
        {t.room.allOn}
      </Button>
      <Button
        variant="outline"
        isDisabled={locked}
        isPending={busy({ power: "off" })}
        onPress={() => send({ power: "off" })}
        data-part="room-off"
      >
        {t.room.allOff}
      </Button>
    </ButtonGroup>
  )
}
