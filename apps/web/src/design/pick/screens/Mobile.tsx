// 시안 고르기 — 모바일(360 · 앱은 React Native라 여기는 같은 토큰을 쓴 웹 근사)
// 와이어프레임 과반: 공간 고르기 ▾ · 2열 카드 · 카드에서 켜고 끄기 · 아래 탭 이름표 · 알림 날짜 구역 / 지점 ▾ · 내 예약 · 방 카드 · 아래 시트 · 확정 단추 아래
import {
  BottomSheet,
  Button,
  CardGrid,
  List,
  ListRow,
  OverviewPage,
  Panel,
  PlainFrame,
  SectionHead,
  SegmentedControl,
  Select,
  Stack,
  StickyBar,
  StatusBadge,
  Switch,
} from "kriedombu-ui"
import {
  exceedText,
  buildDashboard,
  deviceName,
} from "../../../dashboard/model.ts"
import { messages } from "../../../messages.ts"
import { rangeText } from "../../../rooms/model.ts"
import { occupancyTone } from "../../../status.ts"
import { copy } from "../messages.ts"
import { office, reservations } from "../office.ts"

const m = copy.mobile
const board = buildDashboard(office)

function Tabs({ at }: { readonly at: keyof typeof m.tabs }) {
  return (
    <StickyBar position="fixed">
      <SegmentedControl
        label={copy.brand}
        isLabelHidden
        fullWidth
        options={Object.entries(m.tabs).map(([value, label]) => ({
          value,
          label,
        }))}
        defaultValue={at}
      />
    </StickyBar>
  )
}

export function MobileControl() {
  const devices = [...office.devices.values()].filter(
    (d) =>
      d.roomId === "room-a" &&
      (d.kind === "light" || d.kind === "hvac" || d.kind === "outlet")
  )
  return (
    <PlainFrame>
      <OverviewPage width="full" header={{ title: m.tabs.control }}>
        <Select
          label={m.space}
          options={[{ value: "a", label: m.spaceValue }]}
          defaultValue="a"
        />
        <CardGrid size="sm">
          {devices.slice(0, 6).map((d) => {
            const v = d.state?.values
            const on = v !== undefined && "power" in v && v.power === "on"
            return (
              <Panel key={d.id} aria-label={deviceName(d, office)}>
                <Switch defaultSelected={on}>{deviceName(d, office)}</Switch>
              </Panel>
            )
          })}
        </CardGrid>
        <SectionHead title={m.alertsTitle} level={2} />
        <Stack gap="tight">
          <SectionHead title={m.today} level={3} />
          <List label={m.alertsTitle} variant="card">
            {board.anomalies.map((a) => (
              <ListRow
                key={a.key}
                title={a.name}
                description={exceedText(a.exceed)}
                badge={
                  <StatusBadge tone="warning">
                    {messages.dashboard.over}
                  </StatusBadge>
                }
              />
            ))}
          </List>
        </Stack>
        <Tabs at="control" />
      </OverviewPage>
    </PlainFrame>
  )
}

export function MobileBook() {
  const mine = reservations.find((r) => r.roomId === "room-a")
  const rooms = [...office.rooms.values()]
  return (
    <PlainFrame>
      <OverviewPage width="full" header={{ title: m.tabs.rooms }}>
        <Select
          label={m.space}
          options={[{ value: "a", label: m.spaceValue }]}
          defaultValue="a"
        />
        {mine !== undefined && (
          <Panel
            title={m.myBooking}
            headingLevel={2}
            description={`${mine.title} · ${rangeText(mine.startAt, mine.endAt)}`}
          >
            <Button variant="primary" fullWidth>
              {m.qr}
            </Button>
          </Panel>
        )}
        <List label={m.tabs.rooms} variant="card">
          {rooms.map((r) => (
            <ListRow
              key={r.id}
              title={r.name}
              badge={
                <StatusBadge tone={occupancyTone(r.occupancy.view)}>
                  {messages.occupancy[r.occupancy.view]}
                </StatusBadge>
              }
            />
          ))}
        </List>
        <Tabs at="rooms" />
        <BottomSheet
          title={m.book}
          defaultOpen
          footer={
            <Button variant="primary" fullWidth>
              {m.confirm}
            </Button>
          }
        >
          <Select
            label={m.pickTime}
            options={[{ value: "30", label: m.duration }]}
            defaultValue="30"
          />
        </BottomSheet>
      </OverviewPage>
    </PlainFrame>
  )
}
