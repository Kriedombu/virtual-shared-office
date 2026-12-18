// 시안 고르기 — 웹 · 관리자 화면(와이어프레임 판정대로: AdminFrame 셸 · 첫 화면 맨 위 데모 안내 · 도면 팝오버 · 방 × 시간 격자)
// 값은 모두 임시 원고(office.json)에서 앱 계산 함수로 — 화면 글은 앱 문구를 먼저 쓴다
import {
  AdminFrame,
  AreaChart,
  Button,
  ButtonGroup,
  ChartFrame,
  Columns,
  DataTable,
  DetailList,
  Disclosure,
  Field,
  IconButton,
  List,
  ListPage,
  ListRow,
  OverviewPage,
  Panel,
  Popover,
  Prose,
  Row,
  Select,
  SegmentedControl,
  Split,
  Stack,
  StatTiles,
  StatusBadge,
  Tabs,
  type Column,
  type SideNavGroup,
} from "kriedombu-ui"
import {
  ChevronLeft,
  ChevronRight,
  Cpu,
  Gauge,
  History,
  Map as MapIcon,
  CalendarDays,
  Users,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import type { ReactNode } from "react"
import {
  buildDashboard,
  exceedText,
  metricValueText,
  numberText,
} from "../../../dashboard/model.ts"
import { messages } from "../../../messages.ts"
import { floorName } from "../../../control/model.ts"
import { deviceName } from "../../../dashboard/model.ts"
import { hhmm } from "../../../rooms/model.ts"
import { occupancyTone } from "../../../status.ts"
import type { ScreenId } from "../axes.ts"
import { copy } from "../messages.ts"
import { NOW, accounts, office, reservations, terminals } from "../office.ts"
import { PlanView, planRooms } from "./Plan.tsx"

const c = copy
const t = messages.dashboard
const board = buildDashboard(office)
const floor = floorName(office)
const zones = office.zones as readonly { id: string; name: string }[]
const zoneName = (id: string) => zones.find((z) => z.id === id)?.name ?? id

/** 셸 — 메뉴는 같은 쪽의 화면 쿼리만 바꾼다(고른 축은 그대로) */
export function WebShell({
  screen,
  isRail,
  hrefOf,
  children,
}: {
  readonly screen: ScreenId
  readonly isRail: boolean
  readonly hrefOf: (s: ScreenId) => string
  readonly children: ReactNode
}) {
  const nav: SideNavGroup[] = [
    {
      title: c.nav.main,
      items: [
        { href: hrefOf("w1"), label: c.nav.dashboard, icon: <Gauge /> },
        { href: hrefOf("w2"), label: c.nav.control, icon: <MapIcon /> },
        { href: hrefOf("w3"), label: c.nav.rooms, icon: <CalendarDays /> },
      ],
    },
    {
      title: c.nav.admin,
      items: [
        { href: hrefOf("a1"), label: c.nav.accounts, icon: <Users /> },
        { href: hrefOf("a1") + "#t", label: c.nav.terminals, icon: <Cpu /> },
        { href: hrefOf("a1") + "#l", label: c.nav.log, icon: <History /> },
      ],
    },
  ]
  const names: Partial<Record<ScreenId, string>> = {
    w1: c.nav.dashboard,
    w2: c.nav.control,
    w3: c.nav.rooms,
    a1: c.nav.accounts,
  }
  return (
    <AdminFrame
      brand={{ name: c.brand }}
      nav={nav}
      current={hrefOf(screen)}
      defaultIsRail={isRail}
      user={{
        name: c.account.name,
        description: c.account.role,
        items: [[{ label: c.account.logout, href: hrefOf("w1") }]],
      }}
      crumbs={[{ label: names[screen] ?? c.nav.dashboard }]}
    >
      {children}
    </AdminFrame>
  )
}

// ── W-1 ──

const series = Array.from({ length: 30 }, (_, i) => {
  const at = NOW - (29 - i) * 60_000
  const kw = board.powerKw ?? 0
  return {
    label: hhmm(at),
    value: Math.round(kw * (0.9 + 0.1 * Math.sin(i / 4)) * 10) / 10,
  }
})

function Guide() {
  return (
    <Panel aria-label={c.guide.title}>
      <Disclosure title={c.guide.title} defaultExpanded headingLevel={2}>
        <Prose>
          <ul>
            {c.guide.items.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
          <p>{c.guide.reset}</p>
        </Prose>
      </Disclosure>
    </Panel>
  )
}

export function Dashboard() {
  const avg = (m: "temperature" | "humidity" | "pm25") => board.avg[m]
  return (
    <OverviewPage
      width="full"
      header={{
        title: t.title,
        description: c.dashboard.description,
        meta: t.refreshing(board.lastUpdate ?? ""),
      }}
      secondaryActions={[
        {
          label: c.dashboard.period,
          menu: [
            {
              id: "period",
              items: [{ id: "today", label: c.dashboard.period }],
            },
          ],
          onAction: () => undefined,
        },
      ]}
    >
      <Guide />
      <StatTiles
        label={t.tiles.label}
        tiles={[
          {
            id: "power",
            label: t.tiles.power,
            value: board.powerKw,
            unit: t.units.kw,
          },
          {
            id: "connected",
            label: t.tiles.connected,
            value: board.connected,
            unit: t.units.of(board.total),
          },
          {
            id: "temperature",
            label: t.tiles.temperature,
            value: avg("temperature"),
            unit: messages.metrics.temperature.unit,
          },
          {
            id: "humidity",
            label: t.tiles.humidity,
            value: avg("humidity"),
            unit: messages.metrics.humidity.unit,
          },
          {
            id: "pm25",
            label: t.tiles.pm25,
            value: avg("pm25"),
            unit: messages.metrics.pm25.unit,
          },
          {
            id: "occupied",
            label: t.tiles.occupied,
            value: board.occupied,
            unit: t.units.of(board.roomCount),
          },
        ]}
      />
      <Split layout="aside" asideWidth={320}>
        <Panel aria-label={c.dashboard.powerTitle}>
          <ChartFrame
            title={c.dashboard.powerTitle}
            summary={t.chart.summary(
              series.length,
              numberText(board.powerKw ?? 0)
            )}
          >
            <AreaChart
              data={series}
              name={c.dashboard.powerName}
              format={(v) => `${numberText(v)} ${t.units.kw}`}
            />
          </ChartFrame>
        </Panel>
        <Panel title={c.dashboard.anomalies} headingLevel={2}>
          <Disclosure
            title={c.dashboard.anomaliesCount(board.anomalies.length)}
          >
            <List label={c.dashboard.anomalies} variant="flush">
              {board.anomalies.map((a) => (
                <ListRow
                  key={a.key}
                  title={a.name}
                  description={exceedText(a.exceed)}
                  badge={<StatusBadge tone="warning">{t.over}</StatusBadge>}
                />
              ))}
            </List>
          </Disclosure>
        </Panel>
      </Split>
      <Columns count={2}>
        {board.rooms.map((r) => (
          <Panel key={r.id} title={r.name} headingLevel={2}>
            <DetailList
              variant="bare"
              items={[
                {
                  key: "occ",
                  label: t.room.occupancy,
                  value: (
                    <StatusBadge tone={occupancyTone(r.occupancy.view)}>
                      {messages.occupancy[r.occupancy.view]}
                    </StatusBadge>
                  ),
                },
                ...(["temperature", "humidity", "pm25"] as const).map((m) => ({
                  key: m,
                  label: t.room[m],
                  value:
                    r.env === null
                      ? t.room.noSensor
                      : `${metricValueText(m, r.env[m])}${messages.metrics[m].unit}`,
                })),
              ]}
            />
          </Panel>
        ))}
      </Columns>
    </OverviewPage>
  )
}

// ── W-2 ──

export function Control({ plan }: { readonly plan: "fill" | "line" }) {
  const p = c.plan
  const openId = "room-a-light-1"
  const open = office.devices.get(openId)
  const openName = open === undefined ? openId : deviceName(open, office)
  return (
    <OverviewPage
      width="full"
      header={{ title: c.nav.control, description: p.description }}
    >
      <Row justify="between" align="end" isWrap>
        <Select
          label={p.floor}
          options={[{ value: "f3", label: floor }]}
          defaultValue="f3"
          width="fit"
        />
        <SegmentedControl
          label={p.layer}
          options={[
            { value: "device", label: p.layers.device },
            { value: "occupancy", label: p.layers.occupancy },
          ]}
          defaultValue="device"
        />
      </Row>
      <Panel
        aria-label={p.floor}
        actions={
          <Row gap="tight">
            <IconButton
              label={p.zoomOut}
              icon={<ZoomOut />}
              variant="outline"
            />
            <IconButton label={p.zoomIn} icon={<ZoomIn />} variant="outline" />
          </Row>
        }
      >
        <PlanView
          label={p.floor}
          mode={plan}
          devices
          toneOf={(id) => {
            const room = office.rooms.get(id)
            return room === undefined
              ? undefined
              : occupancyTone(room.occupancy.view)
          }}
          badgeOf={(id) => {
            const room = office.rooms.get(id)
            return room === undefined
              ? undefined
              : {
                  tone: occupancyTone(room.occupancy.view),
                  text: messages.occupancy[room.occupancy.view],
                }
          }}
          marker={(id, m) =>
            id === openId ? (
              <Popover trigger={m} defaultOpen title={p.popTitle(openName)}>
                <Stack gap="tight">
                  <StatusBadge tone="neutral">
                    {messages.kinds.light}
                  </StatusBadge>
                  <ButtonGroup>
                    <Button variant="primary">{p.on}</Button>
                    <Button variant="outline">{p.off}</Button>
                  </ButtonGroup>
                </Stack>
              </Popover>
            ) : (
              m
            )
          }
        />
      </Panel>
    </OverviewPage>
  )
}

// ── W-3 ──

type GridRow = { id: string; name: string; cells: (ReactNode | null)[] }

const startHour = new Date(NOW).getUTCHours() + 9 - 2
const hours = Array.from({ length: 8 }, (_, i) => (startHour + i) % 24)
const hourStart = (i: number) => NOW - (NOW % 3_600_000) + (i - 2) * 3_600_000

function gridRows(): GridRow[] {
  return [...office.rooms.values()].map((room) => ({
    id: room.id,
    name: room.name,
    cells: hours.map((_, i) => {
      const from = hourStart(i)
      const to = from + 3_600_000
      const r = reservations.find(
        (x) =>
          x.roomId === room.id &&
          !x.cancelled &&
          Date.parse(x.startAt) < to &&
          from < Date.parse(x.endAt)
      )
      if (r === undefined) return null
      const live = Date.parse(r.startAt) <= NOW && NOW < Date.parse(r.endAt)
      const tone = !live
        ? "neutral"
        : room.occupancy.view === "present"
          ? "info"
          : "warning"
      return <StatusBadge tone={tone}>{r.title}</StatusBadge>
    }),
  }))
}

export function Rooms({ plan }: { readonly plan: "fill" | "line" }) {
  const r = c.rooms
  const columns: Column<GridRow>[] = [
    { id: "room", label: r.room, cell: (x) => x.name, isRowHeader: true },
    ...hours.map((h, i) => ({
      id: `h${i}`,
      label: `${String(h).padStart(2, "0")}:00`,
      cell: (x: GridRow) => x.cells[i] ?? r.free,
      isNowrap: true,
    })),
  ]
  return (
    <OverviewPage
      width="full"
      header={{ title: c.nav.rooms, description: r.description }}
      primaryAction={{ label: r.newReservation, onPress: () => undefined }}
    >
      <Row justify="between" align="end" isWrap>
        <Row gap="tight" align="center">
          <IconButton label={r.prev} icon={<ChevronLeft />} variant="outline" />
          <Button variant="outline">{r.today}</Button>
          <IconButton
            label={r.next}
            icon={<ChevronRight />}
            variant="outline"
          />
        </Row>
        <Select
          label={r.filter}
          options={[
            { value: "all", label: r.allZones },
            ...zones.map((z) => ({ value: z.id, label: z.name })),
          ]}
          defaultValue="all"
          width="fit"
        />
      </Row>
      <Tabs
        label={r.gridLabel}
        items={[
          {
            id: "grid",
            label: r.tabGrid,
            content: (
              <Panel aria-label={r.gridLabel}>
                <DataTable
                  label={r.gridLabel}
                  columns={columns}
                  rows={gridRows()}
                  variant="flush"
                />
              </Panel>
            ),
          },
          {
            id: "plan",
            label: r.tabPlan,
            content: (
              <Panel aria-label={r.tabPlan}>
                <PlanView
                  label={r.tabPlan}
                  mode={plan}
                  devices={false}
                  toneOf={(id) =>
                    planRooms.some((x) => x.id === id) ? "success" : undefined
                  }
                />
              </Panel>
            ),
          },
        ]}
      />
    </OverviewPage>
  )
}

// ── 관리자 목록 ──

type AccountRow = (typeof accounts)[number] & { id: string }

export function AdminList() {
  const a = c.admin
  const columns: Column<AccountRow>[] = [
    {
      id: "name",
      label: a.columns.name,
      cell: (x) => x.name,
      isRowHeader: true,
    },
    {
      id: "role",
      label: a.columns.role,
      cell: (x) => messages.shell.roles[x.role],
    },
    {
      id: "zones",
      label: a.columns.zones,
      cell: (x) =>
        x.zoneIds.length === 0
          ? a.allZones
          : x.zoneIds.map(zoneName).join(" · "),
    },
    { id: "state", label: a.columns.state, cell: () => a.active },
    { id: "last", label: a.columns.last, cell: () => hhmm(NOW) },
  ]
  return (
    <ListPage
      width="full"
      header={{ title: a.title, description: a.description, meta: a.pageInfo }}
      primaryAction={{ label: a.add, onPress: () => undefined }}
      filter={{
        label: a.filter,
        children: (
          <Row gap="item" isWrap>
            <Field label={a.search} />
            <Select
              label={a.filter}
              options={[
                { value: "all", label: a.allZones },
                { value: "admin", label: messages.shell.roles.admin },
                { value: "operator", label: messages.shell.roles.operator },
                { value: "user", label: messages.shell.roles.user },
              ]}
              defaultValue="all"
              width="fit"
            />
          </Row>
        ),
      }}
    >
      <Panel aria-label={a.title}>
        <DataTable
          label={a.title}
          columns={columns}
          rows={accounts.map((x) => ({ ...x, id: x.userId }))}
          narrow="list"
          variant="flush"
        />
      </Panel>
      <Panel title={a.terminalsTitle} headingLevel={2}>
        <List label={a.terminalsTitle} variant="flush">
          {terminals.map((x) => (
            <ListRow
              key={x.terminalId}
              title={x.name}
              description={x.terminalId}
            />
          ))}
        </List>
      </Panel>
    </ListPage>
  )
}
