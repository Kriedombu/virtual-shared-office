// 시안 고르기 — 키오스크(가로 단말 · 와이어프레임 판정: 패널은 위 상태 띠 · 층 입구는 도면 칠하기 + 옆 방 목록)
// 방 이름 위 왼쪽 · 시계 위 오른쪽(제목 줄 meta) · 상태 글 · 단추 1-2개 · 오른쪽 하루 일정
import {
  Alert,
  Button,
  ButtonGroup,
  DetailList,
  List,
  ListRow,
  OverviewPage,
  Panel,
  PlainFrame,
  Split,
  Stack,
  StatusBadge,
  type StatusTone,
} from "kriedombu-ui"
import { hhmm, rangeText } from "../../../rooms/model.ts"
import { copy } from "../messages.ts"
import { NOW, office, reservations } from "../office.ts"
import { PlanView } from "./Plan.tsx"

const k = copy.kiosk
const live = (roomId: string) =>
  reservations.find(
    (r) =>
      r.roomId === roomId &&
      !r.cancelled &&
      Date.parse(r.startAt) <= NOW &&
      NOW < Date.parse(r.endAt)
  )
const soon = (roomId: string) =>
  reservations.find(
    (r) =>
      r.roomId === roomId &&
      !r.cancelled &&
      NOW < Date.parse(r.startAt) &&
      Date.parse(r.startAt) - NOW <= 30 * 60_000
  )

type RoomState = "free" | "busy" | "soon"
const stateOf = (roomId: string): RoomState =>
  live(roomId) !== undefined
    ? "busy"
    : soon(roomId) !== undefined
      ? "soon"
      : "free"
const TONE: Readonly<Record<RoomState, StatusTone>> = {
  free: "success",
  busy: "danger",
  soon: "warning",
}

export function DoorPanel() {
  const room = office.rooms.get("room-a")
  const now = live("room-a")
  const next = reservations
    .filter(
      (r) =>
        r.roomId === "room-a" && !r.cancelled && NOW < Date.parse(r.startAt)
    )
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))[0]
  const today = reservations
    .filter((r) => r.roomId === "room-a" && !r.cancelled)
    .sort((a, b) => Date.parse(a.startAt) - Date.parse(b.startAt))
  return (
    <PlainFrame>
      <OverviewPage
        width="full"
        header={{ title: room?.name ?? "", meta: hhmm(NOW) }}
        notice={
          now === undefined ? (
            <Alert tone="success" title={k.free} />
          ) : (
            <Alert
              tone="danger"
              title={k.busy(now.title)}
              description={k.until(hhmm(Date.parse(now.endAt)))}
            />
          )
        }
      >
        <Split layout="aside" asideAt="end" asideWidth={320}>
          <Panel title={k.nowTitle} headingLevel={2}>
            <Stack gap="section">
              <DetailList
                variant="bare"
                items={[
                  {
                    key: "state",
                    label: k.state,
                    value: (
                      <StatusBadge
                        tone={now === undefined ? "success" : "danger"}
                      >
                        {now === undefined
                          ? k.legendItems.free
                          : k.legendItems.busy}
                      </StatusBadge>
                    ),
                  },
                  {
                    key: "next",
                    label: k.next,
                    value:
                      next === undefined
                        ? k.none
                        : `${next.title} · ${rangeText(next.startAt, next.endAt)}`,
                  },
                  {
                    key: "organizer",
                    label: k.organizer,
                    value: next?.organizer?.name ?? k.none,
                  },
                  {
                    key: "people",
                    label: k.people,
                    value: k.peopleCount(room?.occupancy.count ?? 0),
                  },
                ]}
              />
              <ButtonGroup>
                <Button variant="primary" size="md">
                  {now === undefined ? k.book : k.extend}
                </Button>
              </ButtonGroup>
            </Stack>
          </Panel>
          <Panel title={k.todayTitle} headingLevel={2}>
            <List label={k.todayTitle} variant="flush">
              {today.map((r) => (
                <ListRow
                  key={r.id}
                  title={r.title}
                  description={rangeText(r.startAt, r.endAt)}
                />
              ))}
            </List>
          </Panel>
        </Split>
      </OverviewPage>
    </PlainFrame>
  )
}

export function FloorGuide({ plan }: { readonly plan: "fill" | "line" }) {
  const rooms = [...office.rooms.values()]
  return (
    <PlainFrame>
      <OverviewPage
        width="full"
        header={{
          title: k.floorTitle,
          description: k.touch,
          meta: hhmm(NOW),
        }}
      >
        <Split layout="aside" asideAt="end" asideWidth={320}>
          <Panel aria-label={k.floorTitle}>
            <PlanView
              label={k.floorTitle}
              mode={plan}
              devices={false}
              toneOf={(id) =>
                office.rooms.has(id) ? TONE[stateOf(id)] : undefined
              }
              badgeOf={(id) =>
                office.rooms.has(id)
                  ? {
                      tone: TONE[stateOf(id)],
                      text: k.legendItems[stateOf(id)],
                    }
                  : undefined
              }
            />
          </Panel>
          <Panel title={k.legend} headingLevel={2}>
            <List label={k.floorTitle} variant="flush">
              {rooms.map((r) => (
                <ListRow
                  key={r.id}
                  title={r.name}
                  badge={
                    <StatusBadge tone={TONE[stateOf(r.id)]}>
                      {k.legendItems[stateOf(r.id)]}
                    </StatusBadge>
                  }
                />
              ))}
            </List>
          </Panel>
        </Split>
      </OverviewPage>
    </PlainFrame>
  )
}
