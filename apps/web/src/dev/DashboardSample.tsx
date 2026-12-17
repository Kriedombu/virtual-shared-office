// 견본 (가) W-1 관제 대시보드 꼴 — 화면 정리 초안 W-1 배치: SiteFrame + OverviewPage(width full)
// 헤더 → notice(연결 모드 · 이상 요약) → 숫자 타일 → Split aside(전력 추이 / 이상 목록) → 방마다 패널 → 기기 표
// 예제 페이지 dist/examples/site-frame.tsx · overview-page.tsx 꼴을 따랐다
import { WifiOff } from "lucide-react"
import {
  Alert,
  AreaChart,
  ButtonLink,
  CellLink,
  ChartFrame,
  Columns,
  DataTable,
  DetailList,
  List,
  ListRow,
  OverviewPage,
  Panel,
  SiteFrame,
  Split,
  Stack,
  StatTiles,
  StatusBadge,
  TextLink,
  timeText,
  type Column,
} from "kriedombu-ui"
import type { ReactNode } from "react"
import { sampleMessages as m } from "./messages.ts"
import { PAGE_PATH } from "./options.ts"
import {
  ACCOUNT,
  DEVICES,
  FAULTS,
  LAST_OK,
  NOW,
  POWER_TREND,
  ROOMS,
  SITE_NAME,
  STATE_TONE,
  TILES,
  type DeviceSample,
  type DeviceState,
  type Occupancy,
  type RoomSample,
} from "./sample-data.ts"

const STATE_LABEL: Record<DeviceState, string> = {
  ok: m.stateOk,
  warn: m.stateWarn,
  danger: m.stateDanger,
  off: m.stateOff,
}

function StateBadge({ state }: { state: DeviceState }) {
  return state === "off" ? (
    <StatusBadge tone={STATE_TONE[state]} icon={WifiOff}>
      {STATE_LABEL[state]}
    </StatusBadge>
  ) : (
    <StatusBadge tone={STATE_TONE[state]}>{STATE_LABEL[state]}</StatusBadge>
  )
}

function OccupancyBadge({ value }: { value: Occupancy }): ReactNode {
  if (value === "occupied")
    return <StatusBadge tone="info">{m.occupied}</StatusBadge>
  if (value === "vacant")
    return <StatusBadge tone="neutral">{m.vacant}</StatusBadge>
  return <StatusBadge tone="warning">{m.unknown}</StatusBadge>
}

const kw = (v: number) => `${v.toFixed(1)} kW`

const DEVICE_COLUMNS: Column<DeviceSample>[] = [
  {
    id: "name",
    label: m.colDevice,
    cell: (d) => d.name,
    isRowHeader: true,
  },
  { id: "place", label: m.colRoom, cell: (d) => d.place },
  {
    id: "state",
    label: m.colState,
    cell: (d) => <StateBadge state={d.state} />,
  },
  { id: "value", label: m.colValue, cell: (d) => d.value },
  { id: "last", label: m.colLast, cell: (d) => timeText(d.last) },
  {
    id: "control",
    label: m.colControl,
    cell: (d) => (
      <CellLink href={`${PAGE_PATH}#${d.id}`} label={`${d.place} ${d.name}`}>
        {m.control}
      </CellLink>
    ),
  },
]

function RoomPanel({ room }: { room: RoomSample }) {
  return (
    <Panel title={room.name} headingLevel={2} description={room.zone}>
      <Stack gap="item">
        <DetailList
          items={[
            {
              label: m.labelOccupancy,
              value: <OccupancyBadge value={room.occupancy} />,
              note:
                room.occupancy === "unknown"
                  ? m.unknownNote(timeText(LAST_OK))
                  : undefined,
            },
            { label: m.labelTemp, value: `${room.temperature}℃` },
            { label: m.labelHumidity, value: `${room.humidity}%` },
            { label: m.labelPm, value: `${room.pm25}㎍/㎥` },
            { label: m.labelOffline, value: `${room.offline}대` },
            {
              label: m.labelNow,
              value: room.reservation
                ? `${room.reservation.title} · ${timeText(room.reservation.from)} - ${timeText(room.reservation.to)}`
                : m.noReservation,
            },
          ]}
        />
        <TextLink href={`${PAGE_PATH}#${room.id}`} isStandalone>
          {m.roomLink}
        </TextLink>
      </Stack>
    </Panel>
  )
}

export function DashboardSample() {
  return (
    <SiteFrame
      brand={{ name: SITE_NAME, href: PAGE_PATH }}
      nav={[
        { href: PAGE_PATH, label: m.navDashboard },
        { href: `${PAGE_PATH}#floor`, label: m.navFloor },
        { href: `${PAGE_PATH}#rooms`, label: m.navRooms },
      ]}
      navTitle={SITE_NAME}
      account={{
        name: ACCOUNT.name,
        description: ACCOUNT.role,
        items: [[{ label: m.logout, onPress: () => undefined }]],
      }}
      top={{
        label: m.siteNoticeLabel,
        text: m.siteNotice,
        shortText: m.siteNoticeShort,
      }}
      footer={{ lines: [m.footerLine] }}
    >
      <OverviewPage
        width="full"
        header={{
          title: m.dashboardTitle,
          description: m.dashboardDescription(timeText(NOW)),
        }}
        primaryAction={{ label: m.goFloor, href: `${PAGE_PATH}#floor` }}
        notice={
          <Stack gap="item">
            <Alert
              tone="info"
              title={m.modeServer}
              description={m.modeServerText}
            />
            <Alert tone="warning" title={m.partialTitle(timeText(LAST_OK))} />
          </Stack>
        }
      >
        <StatTiles
          label={m.tilesLabel}
          tiles={[
            {
              id: "power",
              label: m.tilePower,
              value: TILES.powerKw,
              unit: "kW",
              hint: m.tilePowerHint,
            },
            {
              id: "devices",
              label: m.tileDevices,
              value: TILES.connected,
              unit: "대",
              hint: m.tileDevicesHint,
              tone: "success",
            },
            {
              id: "temp",
              label: m.tileTemp,
              value: TILES.avgTemp,
              unit: "℃",
            },
            {
              id: "humidity",
              label: m.tileHumidity,
              value: TILES.avgHumidity,
              unit: "%",
            },
            {
              id: "pm",
              label: m.tilePm,
              value: TILES.pm25,
              unit: "㎍/㎥",
              hint: m.tilePmHint,
              tone: "warning",
            },
            {
              id: "occupied",
              label: m.tileOccupied,
              value: TILES.occupiedRooms,
              unit: "개",
              hint: m.tileOccupiedHint,
            },
          ]}
        />
        <Split layout="aside" asideWidth={320}>
          <ChartFrame title={m.chartTitle} summary={m.chartSummary}>
            <AreaChart
              name={m.chartName}
              data={POWER_TREND.map((p) => ({
                label: timeText(p.at),
                value: p.kw,
              }))}
              format={kw}
            />
          </ChartFrame>
          <Panel title={m.faultsTitle} headingLevel={2}>
            <List label={m.faultsLabel}>
              {FAULTS.map((f) => (
                <ListRow
                  key={f.id}
                  title={f.title}
                  meta={timeText(f.at)}
                  badge={<StateBadge state={f.state} />}
                />
              ))}
            </List>
          </Panel>
        </Split>
        <Columns count={2}>
          {ROOMS.map((room) => (
            <RoomPanel key={room.id} room={room} />
          ))}
        </Columns>
        <Panel
          title={m.devicesTitle}
          headingLevel={2}
          description={m.devicesDescription}
          actions={
            <ButtonLink href={`${PAGE_PATH}#floor`}>{m.devicesOpen}</ButtonLink>
          }
        >
          <DataTable
            label={m.devicesTitle}
            columns={DEVICE_COLUMNS}
            rows={DEVICES}
          />
        </Panel>
      </OverviewPage>
    </SiteFrame>
  )
}
