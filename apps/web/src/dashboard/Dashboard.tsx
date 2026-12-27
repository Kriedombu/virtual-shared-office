// W-1 관제 대시보드 — AdminFrame 안 OverviewPage(width full)(화면 정리 W-1 · 와이어프레임 W-1 · 판정 표 07 W1-54)
// 영역(위에서부터): 헤더(제목 · 배지 「함께 쓰는 데모」 · 「데모 안내」 단추 → 둘러보기 W1-11 · W1-52 — D-037 · D-077 · 설명 한 줄 W1-53 · meta 「1초마다 갱신 · 마지막 갱신 hh:mm:ss」 W1-22)
//   → notice(연결 모드 · 다시 맞추는 중 · 이상 요약 · 성공 + 경고 · 세대 · 권한 · 재시작) → 수치 카드 여섯
//   → Split aside(전력 추이 / 보조 칸: 이상 목록 ▾ · 기준 ▾ — 둘 다 접힘) → 방 카드 두 열(넷 — W1-61) → 기기 표(맨 아래 — D-034 1번)
// 머리는 shell/DemoPage.tsx(OverviewPage + 배지 · 단추 · 서랍 — W-2 · W-3과 같은 부품) · W-1만 첫 방문에 서랍이 저절로 열림(first)
// 상태(판정 표 07 W1-29-W1-47): 기본 · 로딩 · 빈 · 오류(전체 상태 · 패널 하나) · 성공 + 경고 · 끊김 · 다시 맞추는 중 · 로컬 · 세대 바뀜 · 인증 거절
import { useLiveState, useSession } from "../stores.ts"
import {
  ConnectionNotice,
  LiveStatTiles,
  OccupancyStatus,
  SignInRequired,
  SyncingNotice,
  useHeldWhileSyncing,
  type LiveStat,
} from "@vso/ui"
import type { ApiClient } from "@vso/api"
import {
  Alert,
  AlertList,
  AreaChart,
  Button,
  ChartFrame,
  Columns,
  DataTable,
  DetailList,
  Disclosure,
  EmptyState,
  ErrorState,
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
import { useEffect, useMemo, useRef, type ReactNode } from "react"
import { connectionView, useNow } from "../connection-view.ts"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import { DemoPage } from "../shell/DemoPage.tsx"
import { DEMO_LIGHT } from "../shell/guide.ts"
import { navigate, paths } from "../router.ts"
import type { SessionAccount, SessionStore } from "../session.ts"
import { linkTone, occupancyTone } from "../status.ts"
import type { OfficeData } from "../types.ts"
import { Anomalies } from "./Anomalies.tsx"
import { isDisconnected } from "./connection.ts"
import { perfHook, perfVariant, usePaintedMarks } from "./measure.ts"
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
  api,
}: {
  readonly live: Live
  readonly sessions: SessionStore
  /** 이상 기록 REST(401이면 새 토큰으로 한 번 다시 — @vso/api renewing) */
  readonly api: ApiClient
}) {
  const state = useLiveState(live)
  const session = useSession(sessions)
  const account: SessionAccount | undefined = session?.account
  const { snap } = state
  const offline = isDisconnected(snap)
  const now = useNow(offline)
  // 맞추는 동안(끊김 뒤 다시 붙어 전체 상태를 받는 중)은 맞추기 전 값을 그대로 — 한 번에 바뀐다(U-6 · W1-38)
  // 붙잡은 값의 출처(연결 모드)가 바뀌면 내지 않는다 — 로컬에서 서버로 돌아와 맞추는 동안 로컬 값이 서버 값처럼 보이지 않게(U-6)
  const data = useHeldWhileSyncing<OfficeData | undefined>(
    snap.data,
    snap.syncing && !offline,
    snap.mode.kind
  )
  const board = useMemo(
    () => (data === undefined ? undefined : buildDashboard(data)),
    [data]
  )

  // W1-48 그린 때 — 반영 순번이 바뀐 기기를 그린 뒤 적는다
  usePaintedMarks(data, state.appliedAt, state.receivedAt)
  // 대량 기기 성능 기록(판정 표 17 PF-18) — 이 상태로 그린 커밋을 알린다(측정 때만 손잡이가 있음)
  useEffect(() => {
    perfHook()?.committed(state)
  }, [state])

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
          variant="card"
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
      <DemoPage
        width="full"
        header={{ title: t.title, description: t.description }}
      >
        <ErrorState
          variant="card"
          level={2}
          title={t.stateFailedTitle}
          description={t.stateFailed}
          retryLabel={t.retry}
          onRetry={() => live.retry()}
          live
          data-part="state-failed"
        />
      </DemoPage>
    )

  // 설명 한 줄(W1-53)은 늘 같은 글 · 갱신 글은 제목 줄 meta 자리(W1-22 — 설명 자리와 다름)
  // 데모 안내 「지금 새로 고침」이 갱신 시각(meta)이 든 페이지 머리를 함께 짚음 — header의 data-*는 머리 뿌리에 붙음(kriedombu-ui v0.14.0 K-40 · D-094 시험 P-2 · D-107)
  const header = {
    "data-tour": "live-refresh",
    title: t.title,
    description: t.description,
    meta:
      board?.lastUpdate == null
        ? t.waitingFirst
        : offline
          ? t.stopped(board.lastUpdate)
          : t.refreshing(board.lastUpdate),
  }

  if (board === undefined || data === undefined)
    return (
      <DemoPage
        width="full"
        header={header}
        loading={{ label: t.loading, "data-part": "dashboard-loading" }}
        notice={<ConnectionNotice view={connectionView(snap, now)} />}
      >
        <Skeleton shape="box" />
        <Skeleton lines={4} />
      </DemoPage>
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
      <DemoPage width="full" header={header} notice={notice}>
        <EmptyState
          variant="card"
          title={t.emptyTitle}
          description={t.empty}
          data-part="dashboard-empty"
          data-tour="live-refresh live-anomaly"
        />
      </DemoPage>
    )

  const seen =
    offline && board.lastUpdate !== null
      ? t.lastSeen(board.lastUpdate)
      : undefined
  return (
    <DemoPage width="full" header={header} notice={notice}>
      <PanelBoundary variant="card">
        <Tiles board={board} seen={seen} />
      </PanelBoundary>
      <Split layout="aside" asideWidth={320}>
        {/* 제목은 그림 틀(ChartFrame — 그림 이름이기도 함) 하나만 — 패널 제목과 같은 글이 두 번 읽혔다(R-17 · 시안 Web.tsx와 같은 꼴) */}
        <Panel aria-label={t.chart.title} data-part="power-chart">
          <PanelBoundary>
            <ChartFrame
              title={t.chart.title}
              headingLevel={2}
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
        {/* 보조 칸 — 두 열(1280)이면 전력 추이 줄 높이를 넘지 않고 그 안에서 스크롤(app.css · W1-54) · 스크롤 영역이라 키보드로 닿게 */}
        <div
          className="vso-w1-aside"
          role="region"
          aria-label={t.anomalies.region}
          tabIndex={0}
          data-part="w1-aside"
        >
          <PanelBoundary variant="card">
            <Anomalies api={api} snap={snap} data={data} account={account} />
          </PanelBoundary>
          <ThresholdHelp />
        </div>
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
            // 1,000대 기기 표는 보이는 행만 그림(PF-24 · D-072) — 본 측정 「전」 · 「묶음」 판만 끔
            virtualize={perfVariant() === "full"}
          />
        </PanelBoundary>
      </Panel>
    </DemoPage>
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
      data-tour="live-refresh"
      stats={stats}
      formatValue={numberText}
    />
  )
}

/** 기준 도움말(W1-55 — 접힘 · 임계값 넷과 출처 · 끊김 · 해소 대기) */
function ThresholdHelp() {
  return (
    <Panel data-part="threshold-help">
      <Disclosure title={t.help.title} headingLevel={2}>
        <Prose>
          <ul>
            <li>{t.help.pm25}</li>
            <li>{t.help.humidity}</li>
            <li>{t.help.temperature}</li>
            <li>{t.help.outletWatts}</li>
            <li>{t.help.stale}</li>
            <li>{t.help.resolve}</li>
          </ul>
        </Prose>
      </Disclosure>
    </Panel>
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
      key: "reservation",
      label: t.room.reservation,
      value:
        room.reservation === null
          ? t.room.reservationNone
          : t.room.reservationUntil(
              room.reservation.title,
              room.reservation.end
            ),
    },
    {
      key: "devices",
      label: t.room.devices,
      value: t.room.deviceCount(room.devices, room.stale),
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
        // 안내 「끊긴 기기 보기」가 짚는 곳 — 장애를 건 시연용 조명 줄의 「연결」 · 「마지막 수신」에 늘 붙임(D-099).
        // 끊긴 줄에만 붙이던 앞 꼴(D-094 후속 P-2)은 끊기기 전 · 돌아온 뒤 수치 카드로 옮겨 가 밝힌 칸이 오갔다(사용자 2026-12-26)
        data-tour={r.id === DEMO_LIGHT ? "live-drop-see" : undefined}
      >
        {r.link === "stale" ? t.disconnected : t.devices.connected}
      </StatusBadge>
    ),
    isNowrap: true,
  },
  {
    id: "last",
    label: t.devices.lastReport,
    cell: (r) => {
      const text = r.lastReport === null ? t.noReport : t.lastSeen(r.lastReport)
      return r.id === DEMO_LIGHT ? (
        <span data-tour="live-drop-see">{text}</span>
      ) : (
        text
      )
    },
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
