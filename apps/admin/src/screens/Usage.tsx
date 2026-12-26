// 화면 A-7 오늘 회의실 사용 — AdminFrame + OverviewPage(화면 정리 A-7 · 와이어프레임 ⑮ · 업계 대조 B12 · D-083)
// 머리: 제목 · 설명 한 줄(오늘 00:00부터 · 서버가 재시작되면 처음부터) · meta 「날짜 · 시작부터 지금까지」 / notice: 공통 줄 → 세는 방법 → 상태 줄
// A-7.1 수치 카드 줄: 예약 시간 합 · 재실 있음 시간 합 · 자동 해제된 예약 · 갱신 시각(좁으면 2열 — StatTiles가 정함)
// A-7.2 방마다 표: 방 · 오늘 예약 · 예약 시간 · 재실 있음 시간 · 자동 해제 · 예약 대비 재실(칸 안 막대 — 방 넷이라 따로 차트 판을 두지 않음). 좁으면 방 카드(DataTable list)
// 「오늘」 고정 · 기간 고르기 없음(와이어프레임 4-1 알림 2 — 서버 메모리가 그 초기화 회차 것만 가짐)
// 관리자 · 운영자 모두 본다(core canViewRoomUsage — 화면 정리 624행에 거절 상태가 없음 · A-4 · A-6 운영 화면과 같음). 서버가 403이면 목록 자리에 거절
// 2초마다 다시 받기(useServerPoll — 끊긴 동안 · 숨긴 탭은 멈춤) · 초기화 회차가 바뀌면 곧바로 다시 받음
import { isApiError, type ApiClient } from "@vso/api"
import { useTodayUsage } from "@vso/api/hooks"
import {
  Alert,
  AlertList,
  DataTable,
  EmptyState,
  ErrorState,
  Meter,
  OverviewPage,
  StatTiles,
  Stack,
  type Column,
  type StatTile,
} from "kriedombu-ui"
import { useEffect, useRef, useSyncExternalStore } from "react"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import { seoulHm, seoulHms, usageRatio, usageTotals } from "../model.ts"
import { useServerPoll } from "../poll.ts"
import type { SessionStore } from "../session.ts"
import { useDemoHead } from "../shell/demo.ts"
import {
  commonNotices,
  LiveGate,
  useLiveView,
  type LiveView,
} from "../shell/page.tsx"
import type { RoomUsage } from "../types.ts"

const us = messages.usage
/** 다시 받는 간격 — 집계는 REST에만 있다(A-1 · A-4와 같은 2초) */
const POLL_MS = 2_000

export function Usage({
  live,
  sessions,
  api,
}: {
  readonly live: Live
  readonly sessions: SessionStore
  readonly api: ApiClient
}) {
  const view = useLiveView(live)
  const gate = LiveGate({
    live,
    sessions,
    view,
    title: us.title,
    description: us.description,
  })
  if (gate !== null) return gate
  return <UsageScreen sessions={sessions} api={api} view={view} />
}

/** 세는 방법 — 예약 시간(지난 몫 · 자동 해제는 해제된 때까지) · 재실 있음 · 재시작되면 처음부터 */
export function UsageNote() {
  return (
    <Alert tone="info" title={us.noteTitle} data-part="usage-note">
      <AlertList items={us.notes} />
    </Alert>
  )
}

function UsageScreen({
  sessions,
  api,
  view,
}: {
  readonly sessions: SessionStore
  readonly api: ApiClient
  readonly view: LiveView
}) {
  const session = useSyncExternalStore(sessions.subscribe, sessions.get)
  const { settled, local, offline, data, state } = view
  const demo = useDemoHead()
  const usage = useTodayUsage(api)
  const { refetch } = usage
  useServerPoll(view.snap, settled, POLL_MS, refetch)
  // 초기화 회차가 바뀌면(초기화 · 재시작) 곧바로 다시 받는다 — 셈이 새 회차의 시작 시각부터
  const generation =
    view.snap.mode.kind === "server" ? data?.generation : undefined
  const lastGen = useRef(generation)
  useEffect(() => {
    if (generation === lastGen.current) return
    lastGen.current = generation
    if (generation !== undefined) void refetch()
  }, [generation, refetch])

  const report = usage.data
  const forbidden =
    usage.isError &&
    isApiError(usage.error) &&
    usage.error.failure.kind === "forbidden"

  const extra = [<UsageNote key="note" />]
  if (state.generationChanged)
    extra.push(
      <Alert
        key="reverted"
        tone="info"
        title={us.revertedTitle}
        description={us.reverted}
        data-part="usage-reverted"
      />
    )
  if (local)
    extra.push(
      <Alert
        key="local"
        tone="warning"
        title={us.localTitle}
        description={us.local}
        data-part="usage-local"
      />
    )
  else if (offline)
    extra.push(
      <Alert
        key="paused"
        tone="warning"
        title={us.paused}
        data-part="usage-paused"
      />
    )

  const columns: Column<RoomUsage & { readonly id: string }>[] = [
    { id: "room", label: us.cols.room, isRowHeader: true, cell: (r) => r.name },
    {
      id: "reservations",
      label: us.cols.reservations,
      isNumeric: true,
      cell: (r) => us.count(r.reservations),
    },
    {
      id: "reserved",
      label: us.cols.reserved,
      isNumeric: true,
      cell: (r) => us.minutes(r.reservedMinutes),
    },
    {
      id: "present",
      label: us.cols.present,
      isNumeric: true,
      cell: (r) => us.minutes(r.presentMinutes),
    },
    {
      id: "released",
      label: us.cols.released,
      isNumeric: true,
      cell: (r) => us.count(r.releasedCount),
    },
    {
      id: "ratio",
      label: us.cols.ratio,
      width: "30%",
      cell: (r) => {
        const ratio = usageRatio(r)
        return ratio === undefined ? (
          us.noReservation
        ) : (
          // 표 행(36) 높이 그대로 — 작은 막대 + 값 오른쪽 한 줄(kriedombu-ui v0.14.0 K-36 · Carbon progress bar inline · D-099 · D-107)
          <Meter
            label={us.ratioName(r.name)}
            hideLabel
            size="sm"
            layout="inline"
            value={ratio.value}
            maxValue={ratio.max}
            valueLabel={us.ratioValue(ratio.pct)}
            data-part="usage-ratio"
          />
        )
      },
    },
  ]
  const rows = (report?.rooms ?? []).map((r) => ({ ...r, id: r.roomId }))

  const totals = report === undefined ? undefined : usageTotals(report)
  const tiles: StatTile[] =
    totals === undefined || report === undefined
      ? []
      : [
          {
            id: "reserved",
            label: us.tiles.reserved,
            value: us.minutes(totals.reserved),
          },
          {
            id: "present",
            label: us.tiles.present,
            value: us.minutes(totals.present),
          },
          {
            id: "released",
            label: us.tiles.released,
            value: totals.released,
            unit: us.tiles.unitCount,
          },
          {
            id: "updated",
            label: us.tiles.updated,
            value: seoulHms(report.until) ?? "",
          },
        ]

  const body = forbidden ? (
    <ErrorState
      variant="card"
      level={2}
      title={us.forbiddenTitle}
      description={us.forbidden}
      data-part="usage-forbidden"
    />
  ) : usage.isError && report === undefined ? (
    <ErrorState
      variant="card"
      level={2}
      title={us.loadFailedTitle}
      description={us.loadFailed}
      retryLabel={us.retry}
      onRetry={() => usage.refetch()}
      data-part="usage-failed"
    />
  ) : usage.isPending ? (
    // 처음 받는 동안 — 카드 · 표 모두 스켈레톤(읽는 글은 하나 — 표의 loadingLabel)
    <Stack gap="card">
      <StatTiles
        label={us.tilesLabel}
        tiles={[]}
        isLoading
        skeletonTiles={4}
        data-part="usage-tiles"
      />
      <DataTable
        label={us.tableLabel}
        columns={columns}
        rows={[]}
        isLoading
        loadingLabel={us.loading}
        narrow="list"
        data-part="usage-loading"
      />
    </Stack>
  ) : rows.length === 0 ? (
    <EmptyState
      variant="card"
      level={2}
      title={us.empty}
      description={us.emptyHint}
      data-part="usage-empty"
    />
  ) : (
    <Stack gap="card">
      <StatTiles label={us.tilesLabel} tiles={tiles} data-part="usage-tiles" />
      <DataTable
        label={us.tableLabel}
        columns={columns}
        rows={rows}
        narrow="list"
        data-part="usage-table"
      />
    </Stack>
  )

  return (
    <OverviewPage
      width="full"
      {...demo({
        title: us.title,
        description: us.description,
        meta:
          report === undefined
            ? undefined
            : us.meta(
                report.date,
                seoulHm(report.since),
                seoulHm(report.until)
              ),
      })}
      notice={commonNotices(view, session, extra)}
    >
      {body}
    </OverviewPage>
  )
}
