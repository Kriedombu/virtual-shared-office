// W-1 관제 대시보드 — SiteFrame 안 OverviewPage(width full)(화면 정리 W-1 · 패키지 예제 overview-page.tsx)
// 영역(위에서부터): 헤더(제목 · 「1초마다 갱신 · 마지막 갱신 hh:mm:ss」) → notice(연결 모드 · 다시 맞추는 중 · 이상 요약 · 성공 + 경고 · 세대 · 권한 · 재시작)
//   → 숫자 타일 줄 → Split aside(전력 추이 / 이상 목록 + 기준) → 방 넷(Columns) → 기기 표
// 상태(판정 표 07 W1-29-W1-47): 기본 · 로딩 · 빈 · 오류(전체 상태 · 패널 하나) · 성공 + 경고 · 끊김 · 다시 맞추는 중 · 로컬 · 세대 바뀜 · 인증 거절
import {
  ConnectionNotice,
  LiveStatTiles,
  OccupancyStatus,
  SignInRequired,
  SyncingNotice,
  useHeldWhileSyncing,
  type ConnectionView,
  type LiveStat,
} from "@vso/ui"
import {
  Alert,
  AlertList,
  AreaChart,
  Button,
  ChartFrame,
  Columns,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  List,
  ListRow,
  OverviewPage,
  Panel,
  Prose,
  Skeleton,
  Split,
  Stack,
  StatusBadge,
  type Column,
  type DetailItem,
} from "kriedombu-ui"
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import { navigate, paths } from "../router.ts"
import type { SessionStore } from "../session.ts"
import { linkTone, occupancyTone } from "../status.ts"
import type { OfficeData, RealtimeSnapshot } from "../types.ts"
import { isDisconnected } from "./connection.ts"
import { appliedChanges, markPainted } from "./measure.ts"
import {
  buildDashboard,
  exceedText,
  metricValueText,
  numberText,
  type Dashboard as Board,
  type DeviceRow,
  type RoomCard,
} from "./model.ts"
import { PanelBoundary } from "./PanelBoundary.tsx"

const t = messages.dashboard
const c = messages.connection

/** 전력 추이에 남기는 갱신 수 — 갱신(가장 늦은 보고 시각이 바뀜)마다 한 점 */
const HISTORY = 30

/** 끊긴 동안만 1초 안쪽으로 다시 그려 남은 초를 줄인다 — 그리는 때의 시각을 쓴다 */
function useNow(active: boolean): number {
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setTick((n) => n + 1), 250)
    return () => clearInterval(id)
  }, [active])
  return Date.now()
}

function connectionView(snap: RealtimeSnapshot, now: number): ConnectionView {
  if (snap.mode.kind === "local")
    return {
      kind: "local",
      title: c.localTitle,
      reason: c.localReason[snap.mode.reason],
      note: c.localNote,
    }
  if (isDisconnected(snap))
    return {
      kind: "offline",
      title: c.offlineTitle,
      reason: c.offlineReason,
      retryInMs: (snap.connection.nextRetryAt ?? now) - now,
      retryText: c.retryIn,
    }
  return { kind: "server", title: c.server }
}

function powerHistory(): {
  readonly push: (b: Board) => readonly { label: string; value: number }[]
} {
  let points: { label: string; value: number }[] = []
  let last: number | null = null
  return {
    push(b) {
      if (b.latestMs !== last && b.powerKw !== null && b.lastUpdate !== null) {
        last = b.latestMs
        points = [...points, { label: b.lastUpdate, value: b.powerKw }].slice(
          -HISTORY
        )
      }
      return points
    },
  }
}

export function Dashboard({
  live,
  sessions,
}: {
  readonly live: Live
  readonly sessions: SessionStore
}) {
  const state = useSyncExternalStore(live.subscribe, live.getState)
  const session = useSyncExternalStore(sessions.subscribe, sessions.get)
  const { snap } = state
  const offline = isDisconnected(snap)
  const now = useNow(offline)
  // 맞추는 동안(끊김 뒤 다시 붙어 전체 상태를 받는 중)은 맞추기 전 값을 그대로 — 한 번에 바뀐다(U-6 · W1-38)
  const data = useHeldWhileSyncing<OfficeData | undefined>(
    snap.data,
    snap.syncing && !offline
  )
  const board = useMemo(
    () => (data === undefined ? undefined : buildDashboard(data)),
    [data]
  )

  // W1-48 그린 때 — 반영 순번이 바뀐 기기를 그린 뒤 적는다
  const shown = useRef<OfficeData | undefined>(undefined)
  useEffect(() => {
    if (data === undefined) return
    markPainted(
      appliedChanges(shown.current, data),
      state.appliedAt,
      state.receivedAt
    )
    shown.current = data
  }, [data, state.appliedAt, state.receivedAt])

  const history = useRef(powerHistory())
  const points = board ? history.current.push(board) : []

  const toLogin = () => {
    live.stop()
    sessions.signOut()
    navigate(paths.login, { replace: true })
  }

  if (state.signIn !== undefined)
    return (
      <OverviewPage width="full" header={{ title: t.title, isHidden: true }}>
        <SignInRequired
          variant="block"
          title={t.signInTitle}
          description={t.signIn}
          status={state.signIn.status}
          problemCode={state.signIn.code}
          action={<Button onPress={toLogin}>{t.toLogin}</Button>}
        />
      </OverviewPage>
    )

  if (state.stateFailed)
    return (
      <OverviewPage width="full" header={{ title: t.title }}>
        <ErrorState
          variant="block"
          level={2}
          title={t.stateFailedTitle}
          description={t.stateFailed}
          retryLabel={t.retry}
          onRetry={() => live.retry()}
          live
          data-part="state-failed"
        />
      </OverviewPage>
    )

  const header = {
    title: t.title,
    description:
      board?.lastUpdate == null
        ? t.waitingFirst
        : offline
          ? t.stopped(board.lastUpdate)
          : t.refreshing(board.lastUpdate),
  }

  if (board === undefined)
    return (
      <OverviewPage
        width="full"
        header={header}
        loading={{ label: t.loading, "data-part": "dashboard-loading" }}
        notice={<ConnectionNotice view={connectionView(snap, now)} />}
      >
        <Skeleton shape="box" />
        <Skeleton lines={4} />
      </OverviewPage>
    )

  const notices: ReactNode[] = [
    <ConnectionNotice key="mode" view={connectionView(snap, now)} />,
    <SyncingNotice
      key="sync"
      syncing={snap.syncing && !offline}
      title={c.syncing}
    />,
  ]
  if (session?.restarted)
    notices.push(
      <Alert
        key="restarted"
        tone="info"
        title={t.restartedTitle}
        description={t.restarted}
        data-part="restarted"
      />
    )
  if (state.generationChanged)
    notices.push(
      <Alert
        key="generation"
        tone="info"
        title={t.generationTitle}
        description={t.generation}
        live="status"
        data-part="generation-changed"
      />
    )
  if (state.permissionChanged)
    notices.push(
      <Alert
        key="permission"
        tone="info"
        title={t.permissionTitle}
        description={t.permission}
        live="status"
        data-part="permission-changed"
      />
    )
  if (board.anomalies.length > 0)
    notices.push(
      <Alert
        key="exceed"
        tone="warning"
        title={t.exceedTitle}
        description={t.exceedSummary(
          board.anomalies.length,
          `${board.anomalies[0]!.name} ${exceedText(board.anomalies[0]!.exceed)}`
        )}
        data-part="exceed-summary"
      />
    )
  if (board.staleCount > 0 || board.unknownRooms.length > 0)
    notices.push(
      <Alert
        key="warn"
        tone="warning"
        title={t.warnTitle}
        data-part="partial-warning"
      >
        <AlertList
          items={[
            ...(board.staleCount > 0
              ? [t.warnStale(board.total, board.staleCount)]
              : []),
            ...board.unknownRooms.map((r) =>
              t.warnRoom(
                r.name,
                r.lastOk === null ? t.room.lastOkNone : t.room.lastOk(r.lastOk)
              )
            ),
          ]}
        />
      </Alert>
    )

  const notice = <Stack gap="tight">{notices}</Stack>

  if (board.total === 0)
    return (
      <OverviewPage width="full" header={header} notice={notice}>
        <EmptyState
          title={t.emptyTitle}
          description={t.empty}
          data-part="dashboard-empty"
        />
      </OverviewPage>
    )

  const seen =
    offline && board.lastUpdate !== null
      ? t.lastSeen(board.lastUpdate)
      : undefined
  return (
    <OverviewPage width="full" header={header} notice={notice}>
      <PanelBoundary>
        <Tiles board={board} seen={seen} />
      </PanelBoundary>
      <Split layout="aside" asideWidth={320}>
        <Panel title={t.chart.title} headingLevel={2} data-part="power-chart">
          <PanelBoundary>
            <ChartFrame
              title={t.chart.title}
              summary={t.chart.summary(
                points.length,
                board.powerKw === null ? "—" : numberText(board.powerKw)
              )}
              empty={t.chart.empty}
            >
              <AreaChart
                data={points}
                name={t.chart.name}
                format={(v) => `${numberText(v)} ${t.units.kw}`}
              />
            </ChartFrame>
          </PanelBoundary>
        </Panel>
        <Stack>
          <Panel
            title={t.anomalies.title}
            headingLevel={2}
            data-part="anomalies"
          >
            <PanelBoundary>
              <List
                label={t.anomalies.label}
                variant="flush"
                empty={t.anomalies.empty}
              >
                {board.anomalies.map((a) => (
                  <ListRow
                    key={a.key}
                    title={a.name}
                    description={exceedText(a.exceed)}
                    badge={<StatusBadge tone="warning">{t.over}</StatusBadge>}
                    data-device={a.deviceId}
                  />
                ))}
              </List>
            </PanelBoundary>
          </Panel>
          <Panel
            title={t.help.title}
            headingLevel={2}
            data-part="threshold-help"
          >
            <Prose>
              <ul>
                <li>{t.help.pm25}</li>
                <li>{t.help.humidity}</li>
                <li>{t.help.temperature}</li>
                <li>{t.help.outletWatts}</li>
                <li>{t.help.stale}</li>
              </ul>
            </Prose>
          </Panel>
        </Stack>
      </Split>
      <Columns count={2}>
        {board.rooms.map((r) => (
          <Panel
            key={r.id}
            title={r.name}
            headingLevel={2}
            description={seen}
            data-part="room"
            data-room={r.id}
          >
            <PanelBoundary>
              <RoomDetail room={r} />
            </PanelBoundary>
          </Panel>
        ))}
      </Columns>
      <Panel title={t.devices.title} headingLevel={2} data-part="devices">
        <PanelBoundary>
          <DataTable
            label={t.devices.label}
            columns={COLUMNS}
            rows={board.rows}
            narrow="list"
            variant="flush"
          />
        </PanelBoundary>
      </Panel>
    </OverviewPage>
  )
}

function Tiles({
  board,
  seen,
}: {
  readonly board: Board
  readonly seen?: string
}) {
  const over = (m: "temperature" | "humidity" | "pm25") =>
    board.avgExceeds[m] === undefined ? undefined : t.over
  const stats: LiveStat[] = [
    {
      id: "power",
      label: t.tiles.power,
      value: board.powerKw,
      unit: t.units.kw,
      lastSeen: seen,
    },
    {
      id: "connected",
      label: t.tiles.connected,
      value: board.connected,
      unit: t.units.of(board.total),
      lastSeen: seen,
    },
    {
      id: "temperature",
      label: t.tiles.temperature,
      value: board.avg.temperature,
      unit: messages.metrics.temperature.unit,
      alert: over("temperature"),
      lastSeen: seen,
    },
    {
      id: "humidity",
      label: t.tiles.humidity,
      value: board.avg.humidity,
      unit: messages.metrics.humidity.unit,
      alert: over("humidity"),
      lastSeen: seen,
    },
    {
      id: "pm25",
      label: t.tiles.pm25,
      value: board.avg.pm25,
      unit: messages.metrics.pm25.unit,
      alert: over("pm25"),
      lastSeen: seen,
    },
    {
      id: "occupied",
      label: t.tiles.occupied,
      value: board.occupied,
      unit: t.units.of(board.roomCount),
      lastSeen: seen,
    },
  ]
  return (
    <LiveStatTiles
      label={t.tiles.label}
      stats={stats}
      formatValue={numberText}
    />
  )
}

function metricValue(
  room: RoomCard,
  metric: "temperature" | "humidity" | "pm25"
): ReactNode {
  if (room.env === null) return t.room.noSensor
  const value = room.env[metric]
  const text = `${metricValueText(metric, value)}${messages.metrics[metric].unit}`
  const over = room.env.exceeds.find((e) => e.metric === metric)
  if (over === undefined) return text
  return (
    <>
      {text}{" "}
      <StatusBadge tone="warning" data-part="room-exceed">
        {t.over}
      </StatusBadge>
    </>
  )
}

function RoomDetail({ room }: { readonly room: RoomCard }) {
  const o = room.occupancy
  const items: DetailItem[] = [
    {
      key: "occupancy",
      label: t.room.occupancy,
      value:
        o.view === "unknown" ? (
          <OccupancyStatus
            show={{
              known: false,
              text: messages.occupancy.unknown,
              lastOk:
                o.lastOk === null ? t.room.lastOkNone : t.room.lastOk(o.lastOk),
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
        ),
    },
    {
      key: "temperature",
      label: t.room.temperature,
      value: metricValue(room, "temperature"),
    },
    {
      key: "humidity",
      label: t.room.humidity,
      value: metricValue(room, "humidity"),
    },
    { key: "pm25", label: t.room.pm25, value: metricValue(room, "pm25") },
    {
      key: "offline",
      label: t.room.offline,
      value: t.room.offlineCount(room.stale),
    },
  ]
  return <DetailList items={items} variant="bare" />
}

const COLUMNS: Column<DeviceRow>[] = [
  {
    id: "name",
    label: t.devices.name,
    cell: (r) => r.name,
    isRowHeader: true,
  },
  { id: "kind", label: t.devices.kind, cell: (r) => messages.kinds[r.kind] },
  {
    id: "value",
    label: t.devices.value,
    cell: (r) => r.value ?? t.devices.none,
  },
  {
    id: "link",
    label: t.devices.link,
    cell: (r) => (
      <StatusBadge
        tone={linkTone(r.link)}
        data-part="device-link"
        data-link={r.link}
      >
        {r.link === "stale" ? t.disconnected : t.devices.connected}
      </StatusBadge>
    ),
    isNowrap: true,
  },
  {
    id: "last",
    label: t.devices.lastReport,
    cell: (r) =>
      r.lastReport === null ? t.noReport : t.lastSeen(r.lastReport),
    isNowrap: true,
  },
  {
    id: "alert",
    label: t.devices.alert,
    cell: (r) =>
      r.exceeds.length === 0 ? (
        t.devices.none
      ) : (
        <StatusBadge tone="warning" data-part="device-exceed">
          {r.exceeds.map(exceedText).join(" · ")}
        </StatusBadge>
      ),
  },
]
