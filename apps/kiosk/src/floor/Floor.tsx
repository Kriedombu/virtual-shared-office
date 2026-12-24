// 화면 K-4 층 입구 안내(1920×1080 가로 · 읽기 전용 · 판정 표 11 KI-61-KI-66 · 화면 정리 K-4 · 와이어프레임 판정 5 · 시안 D5)
// 층 도면 칠하기 + 옆 방 목록(협업 요청 C-7 권고안). 맨 위 줄 「3층 · 날짜」 / 연결 모드 / 시각
// 방마다: 이름 · 상태 · 지금 예약(제목 · 주최 성만) 또는 「hh:mm까지 비어 있음」 · 재실 + 마지막 정상 보고 · 방향(구역 이름)
// 단추 없음(예약 · 연장 · 취소 · 체크인 · 지금 끝내기는 서버도 403). 로컬이면 현황을 알 수 없다고 · 끊기면 「hh:mm 기준」
import {
  FloorPlan,
  OccupancyStatus,
  PlanSpot,
  SyncingNotice,
  type Tone,
} from "@vso/ui"
import {
  Alert,
  List,
  ListRow,
  Panel,
  Skeleton,
  SkeletonGroup,
  Split,
  Stack,
  StatusBadge,
} from "kriedombu-ui"
import type { ReactNode } from "react"
import { Frame } from "../frame/Frame.tsx"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import {
  bookingsOf,
  dateOf,
  floorName,
  floorPlan,
  floorRooms,
  hm,
  roomNow,
  zoneName,
  type RoomNow,
} from "../model.ts"
import { bandText, nowText, occupancyShow } from "../show.ts"
import { bandTone } from "../status.ts"
import type { Session } from "../terminal.ts"
import { useLiveView } from "../view.ts"

const t = messages.floor
const c = messages.connection

/** tone → 방을 칠하는 옅은 면(테마 역할 — web W-3 도면과 같은 대응) */
const SOFT: Readonly<Record<Tone, string>> = {
  success: "var(--success-soft)",
  info: "var(--info-soft)",
  warning: "var(--warning-soft)",
  danger: "var(--danger-soft)",
  neutral: "var(--surface-secondary)",
}

export function Floor({
  live,
  session,
}: {
  readonly live: Live
  readonly session: Session
}) {
  const view = useLiveView(live)
  const { data, now } = view
  const name = data === undefined ? "" : floorName(data)
  const lead =
    data === undefined ? messages.demoNotice : `${name} · ${dateOf(now)}`

  const notices: ReactNode[] = [
    <SyncingNotice key="sync" syncing={view.syncing} title={c.syncing} />,
  ]
  if (view.state.generationChanged)
    notices.push(
      <Alert
        key="gen"
        tone="info"
        title={c.generation}
        live="status"
        data-part="generation-changed"
      />
    )
  if (view.local)
    notices.push(
      <Alert
        key="local"
        tone="warning"
        title={t.localUnknown}
        data-part="floor-local"
      />
    )
  else if (view.offline && view.state.receivedAt !== undefined)
    notices.push(
      <Alert
        key="asof"
        tone="warning"
        title={t.offlineAsOf(hm(view.state.receivedAt))}
        data-part="floor-as-of"
      />
    )
  if (view.state.poll.failedUntil !== undefined && !view.local)
    notices.push(
      <Alert
        key="poll"
        tone="warning"
        title={t.failed}
        data-part="poll-failed"
      />
    )

  return (
    <Frame
      screen="floor"
      data-part="floor"
      title={name === "" ? t.pageTitleLoading : t.pageTitle(name)}
      lead={lead}
      connection={view.connection}
      clock={hm(now)}
      notices={notices}
      trial={session.terminal.trial}
    >
      {data === undefined ? (
        <SkeletonGroup label={t.loading} data-part="floor-loading">
          <Split asideWidth={320}>
            {/* 도면은 비율(aspect-ratio)로 높이가 정해져 Skeleton height(길이 값)로 맞출 수 없다 — 도면 · 방 목록 모두 줄 꼴(장부 K-16) */}
            <Skeleton lines={4} />
            <Stack gap="item">
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} lines={2} />
              ))}
            </Stack>
          </Split>
        </SkeletonGroup>
      ) : (
        <FloorBody
          floor={name}
          rooms={floorRooms(data).map((room) =>
            roomNow(
              room,
              bookingsOf(data, view.state.poll.byId, room.id, now),
              now
            )
          )}
          zone={(id) => zoneName(data, id)}
          unknown={view.local}
        />
      )}
    </Frame>
  )
}

function FloorBody({
  floor,
  rooms,
  zone,
  unknown,
}: {
  readonly floor: string
  readonly rooms: readonly RoomNow[]
  readonly zone: (zoneId: string) => string
  /** 로컬 시뮬레이션 — 서버 현황을 알 수 없어 칠하지 않는다 */
  readonly unknown: boolean
}) {
  const plan = floorPlan(rooms.map((r) => r.room))
  const toneOf = (rn: RoomNow): Tone | undefined =>
    unknown ? undefined : bandTone(rn.band.kind)
  return (
    <Split asideWidth={320} data-part="floor-split">
      <Panel
        title={t.planLabel(floor)}
        headingLevel={2}
        data-part="floor-plan-panel"
      >
        <FloorPlan
          label={t.planLabel(floor)}
          width={plan.width}
          height={plan.height}
          drawing={
            <>
              {plan.rooms.map((box) => {
                const rn = rooms.find((r) => r.room.id === box.id)
                const tone = rn === undefined ? undefined : toneOf(rn)
                return (
                  <rect
                    key={box.id}
                    x={box.x}
                    y={box.y}
                    width={box.width}
                    height={box.height}
                    fill={tone === undefined ? "var(--surface)" : SOFT[tone]}
                    stroke="var(--border)"
                    vectorEffect="non-scaling-stroke"
                    data-part="plan-room-fill"
                    data-room={box.id}
                    data-band={unknown ? "none" : (rn?.band.kind ?? "none")}
                    data-tone={tone ?? "none"}
                  />
                )
              })}
              <rect
                x={plan.corridor.x}
                y={plan.corridor.y}
                width={plan.corridor.width}
                height={plan.corridor.height}
                fill="var(--surface-secondary)"
                stroke="var(--border)"
                vectorEffect="non-scaling-stroke"
                data-part="plan-corridor"
              />
            </>
          }
        >
          {plan.rooms.map((box) => {
            const rn = rooms.find((r) => r.room.id === box.id)
            if (rn === undefined) return null
            return (
              <PlanSpot
                key={box.id}
                x={box.x + box.width / 2}
                y={box.y + box.height / 2}
              >
                <Stack
                  gap="tight"
                  data-part="plan-room-head"
                  data-room={box.id}
                >
                  <span data-part="plan-room-name">{rn.room.name}</span>
                  {!unknown && (
                    <StatusBadge
                      tone={bandTone(rn.band.kind)}
                      data-part="plan-room-band"
                    >
                      {bandText(rn.band)}
                    </StatusBadge>
                  )}
                </Stack>
              </PlanSpot>
            )
          })}
        </FloorPlan>
      </Panel>
      <Panel title={t.listLabel} headingLevel={2} data-part="floor-list-panel">
        <List label={t.listLabel} variant="flush" data-part="floor-list">
          {rooms.map((rn) => (
            <ListRow
              key={rn.room.id}
              data-part="floor-room"
              data-room={rn.room.id}
              data-band={unknown ? "none" : rn.band.kind}
              title={rn.room.name}
              badge={
                unknown ? undefined : (
                  <StatusBadge
                    tone={bandTone(rn.band.kind)}
                    data-part="floor-room-band"
                  >
                    {bandText(rn.band)}
                  </StatusBadge>
                )
              }
              description={unknown ? undefined : nowText(rn, t.noReservations)}
              meta={
                // 로컬이면 재실도 로컬 값이라 그리지 않는다(KI-65 — 카드 값 대신 「서버가 답하지 않아…」)
                unknown ? undefined : (
                  <OccupancyStatus
                    show={occupancyShow(rn.room, t.unknownOccupancy)}
                  />
                )
              }
              note={`${t.direction} ${zone(rn.room.zoneId)}`}
            />
          ))}
        </List>
      </Panel>
    </Split>
  )
}
