// 화면 A-8 제어 기록 — AdminFrame + ListPage + 오른쪽 Drawer(화면 정리 A-8 · 와이어프레임 ④ 기록 꼴 · 업계 대조 I7 · D-083)
// 머리: 제목 · 설명 한 줄 · meta 건수(주 단추 대신 기간 고르기 — 와이어프레임 ④) / notice: 공통 줄 → 기록 안내 → 상태 줄
// A-8.1 기록 표: 거르기 줄(검색 · 기간 · 누가) → 표(첫 열 시각 링크 → 상세 · 누가 · 기기 · 목표 · 결과 · 구분) → 쪽 나눔(20줄씩). 좁으면 행 카드(DataTable list)
// A-8.2 기록 상세: 줄을 누르면 오른쪽 Drawer — 시각 · 누가 · 구분 · 이유(규칙 · 예약) · 기기 · 방 · 목표 · 결과 · 결과 시각 · 실패 이유 · 명령 ID · 순번
// 고른 줄 · 기간 · 쪽은 주소(`?entry=` · `?period=` · `?page=`)에 — 새로고침 뒤에도 남는다
// 관리자만(core canViewControlLog). 운영자는 요청하지 않고 거절 화면(A-2 · A-3과 같은 꼴) · 서버가 403이면 목록 자리에 거절
// 2초마다 다시 받기(useServerPoll — 끊긴 동안 · 숨긴 탭은 멈춤) · 초기화 회차가 바뀌면 곧바로 다시 받음(기록이 비워짐)
import { isApiError, type ApiClient } from "@vso/api"
import { roomNameOf } from "@vso/realtime"
import { useControlLog } from "@vso/api/hooks"
import {
  Alert,
  AlertList,
  CellLink,
  DataTable,
  DetailList,
  Drawer,
  EmptyState,
  ErrorState,
  FilterBar,
  ListPage,
  OverviewPage,
  Pagination,
  SearchField,
  Select,
  Stack,
  StatusBadge,
  type Column,
} from "kriedombu-ui"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import {
  CONTROL_PAGE_SIZE,
  controlActorText,
  controlCauseText,
  controlDeviceName,
  controlReasonText,
  controlTargetText,
  filterControl,
  latestReport,
  seoulHms,
} from "../model.ts"
import { useServerPoll } from "../poll.ts"
import {
  controlLogHref,
  controlLogQuery,
  navigate,
  useSearch,
  type ControlPeriod,
} from "../router.ts"
import type { SessionStore } from "../session.ts"
import { useDemoHead } from "../shell/demo.ts"
import {
  commonNotices,
  LiveGate,
  useLiveView,
  type LiveView,
} from "../shell/page.tsx"
import { controlTone } from "../status.ts"
import type { ControlEntry, OfficeData } from "../types.ts"

const cl = messages.controlLog
/** 다시 받는 간격 — 기록은 REST에만 있다(A-1 · A-4와 같은 2초) */
const POLL_MS = 2_000

type ActorKind = ControlEntry["actor"]["kind"]
const ACTOR_KINDS: readonly ActorKind[] = ["person", "automation", "terminal"]
const PERIODS: readonly ControlPeriod[] = ["all", "hour", "tenMinutes"]

export function ControlLog({
  live,
  sessions,
  api,
}: {
  readonly live: Live
  readonly sessions: SessionStore
  readonly api: ApiClient
}) {
  const session = useSyncExternalStore(sessions.subscribe, sessions.get)
  const view = useLiveView(live)
  const demo = useDemoHead()
  const gate = LiveGate({
    live,
    sessions,
    view,
    title: cl.title,
    description: cl.description,
  })
  if (gate !== null) return gate
  // 운영자 — 요청하지 않고 거절(화면 잠금은 권한이 아님 · 서버도 403 — A-2 · A-3과 같은 꼴)
  if (session?.account.role !== "admin")
    return (
      <OverviewPage
        width="full"
        {...demo({ title: cl.title, description: cl.description })}
        notice={commonNotices(view, session, [<ControlLogNote key="note" />])}
      >
        <ErrorState
          variant="page"
          inShell
          level={2}
          title={cl.forbiddenTitle}
          description={cl.forbidden}
          data-part="control-log-forbidden"
        />
      </OverviewPage>
    )
  return <ControlLogScreen sessions={sessions} api={api} view={view} />
}

/** 기록 안내 — 최근 100건 · 거절도 남음 · 늦은 응답은 결과를 바꾸지 않음 · 재시작되면 비워짐 */
export function ControlLogNote() {
  return (
    <Alert tone="info" title={cl.noteTitle} data-part="control-log-note">
      <AlertList items={cl.notes} />
    </Alert>
  )
}

function ControlLogScreen({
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
  const log = useControlLog(api)
  const { refetch } = log
  useServerPoll(view.snap, settled, POLL_MS, refetch)
  // 초기화 회차가 바뀌면(초기화 · 재시작) 곧바로 다시 받는다 — 기록이 비워짐
  const generation =
    view.snap.mode.kind === "server" ? data?.generation : undefined
  const lastGen = useRef(generation)
  useEffect(() => {
    if (generation === lastGen.current) return
    lastGen.current = generation
    if (generation !== undefined) void refetch()
  }, [generation, refetch])

  const search = useSearch()
  const q = controlLogQuery(search)
  const [query, setQuery] = useState("")
  const [actor, setActor] = useState<ActorKind | undefined>(undefined)

  const forbidden =
    log.isError &&
    isApiError(log.error) &&
    log.error.failure.kind === "forbidden"
  const entries = log.data?.entries
  // 기간은 서버 시각 어림(마지막 기기 보고) 기준 — 시험 시계를 옮긴 서버에서도 서버 기준(model serverNow와 같은 어림)
  const now = latestReport(data) ?? Date.now()
  const rows = filterControl(entries ?? [], {
    period: q.period,
    actor,
    query,
    now,
    data,
  })
  const pages = Math.max(1, Math.ceil(rows.length / CONTROL_PAGE_SIZE))
  const page = Math.min(q.page, pages)
  const pageRows = rows.slice(
    (page - 1) * CONTROL_PAGE_SIZE,
    page * CONTROL_PAGE_SIZE
  )
  const selected =
    q.entry === undefined ? undefined : entries?.find((e) => e.id === q.entry)
  const hrefWith = (over: Partial<Parameters<typeof controlLogHref>[0]>) =>
    controlLogHref({ period: q.period, page, entry: q.entry, ...over })

  const columns: Column<ControlEntry>[] = [
    {
      id: "at",
      label: cl.cols.at,
      isRowHeader: true,
      isNowrap: true,
      cell: (e) => (
        <CellLink
          href={hrefWith({ entry: e.id })}
          replace
          data-part="control-log-open"
        >
          {seoulHms(e.at) ?? ""}
        </CellLink>
      ),
    },
    { id: "actor", label: cl.cols.actor, cell: (e) => controlActorText(e) },
    {
      id: "device",
      label: cl.cols.device,
      cell: (e) => controlDeviceName(e, data),
    },
    {
      id: "target",
      label: cl.cols.target,
      isNowrap: true,
      cell: (e) => controlTargetText(e),
    },
    {
      id: "result",
      label: cl.cols.result,
      isNowrap: true,
      cell: (e) => (
        <StatusBadge tone={controlTone(e.result)} data-part="control-result">
          {cl.results[e.result]}
        </StatusBadge>
      ),
    },
    {
      id: "kind",
      label: cl.cols.kind,
      isNowrap: true,
      hideBelow: 800,
      cell: (e) => cl.kinds[e.actor.kind],
    },
  ]

  const extra = [<ControlLogNote key="note" />]
  if (state.generationChanged)
    extra.push(
      <Alert
        key="reverted"
        tone="info"
        title={cl.revertedTitle}
        description={cl.reverted}
        data-part="control-log-reverted"
      />
    )
  if (local)
    extra.push(
      <Alert
        key="local"
        tone="warning"
        title={cl.localTitle}
        description={cl.local}
        data-part="control-log-local"
      />
    )
  else if (offline)
    extra.push(
      <Alert
        key="paused"
        tone="warning"
        title={cl.paused}
        data-part="control-log-paused"
      />
    )

  const filters = (
    <FilterBar label={cl.filterLabel} data-part="control-log-filters">
      <SearchField
        label={cl.searchLabel}
        placeholder={cl.searchPlaceholder}
        value={query}
        onSearch={(v) => {
          setQuery(v)
          if (page !== 1) navigate(hrefWith({ page: 1 }), { replace: true })
        }}
        resultText={cl.resultCount(rows.length)}
        showResult
        data-part="control-log-search"
      />
      <Select
        label={cl.periodLabel}
        width="fit"
        options={PERIODS.map((p) => ({ value: p, label: cl.period[p] }))}
        value={q.period}
        onChange={(v) =>
          navigate(
            hrefWith({
              period: (v ?? "all") as ControlPeriod,
              page: 1,
            }),
            { replace: true }
          )
        }
        data-part="control-log-period"
      />
      <Select
        label={cl.actorLabel}
        width="fit"
        emptyOption={cl.actorAll}
        placeholder={cl.actorAll}
        options={ACTOR_KINDS.map((k) => ({ value: k, label: cl.kinds[k] }))}
        value={actor ?? null}
        onChange={(v) => {
          setActor(v === null ? undefined : (v as ActorKind))
          if (page !== 1) navigate(hrefWith({ page: 1 }), { replace: true })
        }}
        data-part="control-log-actor"
      />
    </FilterBar>
  )

  const body = forbidden ? (
    <ErrorState
      variant="card"
      level={2}
      title={cl.forbiddenTitle}
      description={cl.forbidden}
      data-part="control-log-forbidden"
    />
  ) : log.isError && entries === undefined ? (
    <ErrorState
      variant="card"
      level={2}
      title={cl.loadFailedTitle}
      description={cl.loadFailed}
      retryLabel={cl.retry}
      onRetry={() => log.refetch()}
      data-part="control-log-failed"
    />
  ) : log.isPending ? (
    <DataTable
      label={cl.listLabel}
      columns={columns}
      rows={[]}
      isLoading
      loadingLabel={cl.loading}
      skeletonRows={CONTROL_PAGE_SIZE}
      narrow="list"
      data-part="control-log-loading"
    />
  ) : entries !== undefined && entries.length === 0 ? (
    <EmptyState
      variant="card"
      level={2}
      title={cl.empty}
      description={cl.emptyHint}
      data-part="control-log-empty"
    />
  ) : (
    <Stack gap="item">
      {filters}
      <DataTable
        label={cl.listLabel}
        columns={columns}
        rows={pageRows}
        currentId={selected?.id}
        narrow="list"
        empty={<EmptyState variant="line" title={cl.noMatch} />}
        data-part="control-log-table"
      />
      <Pagination
        page={page}
        size={CONTROL_PAGE_SIZE}
        total={rows.length}
        hrefFor={(p) => hrefWith({ page: p, entry: undefined })}
        label={cl.pageLabel}
        data-part="control-log-pages"
      />
    </Stack>
  )

  return (
    <ListPage
      width="full"
      {...demo({
        title: cl.title,
        description: cl.description,
        meta:
          log.data === undefined
            ? undefined
            : cl.meta(log.data.entries.length, log.data.limit),
      })}
      notice={commonNotices(view, session, extra)}
    >
      {body}
      {selected !== undefined && (
        <EntryDrawer
          key={selected.id}
          entry={selected}
          data={data}
          onClose={() =>
            navigate(hrefWith({ entry: undefined }), { replace: true })
          }
        />
      )}
    </ListPage>
  )
}

/** 기록 상세(A-8.2) — 오른쪽 Drawer · 읽기만 */
function EntryDrawer({
  entry: e,
  data,
  onClose,
}: {
  readonly entry: ControlEntry
  readonly data: OfficeData | undefined
  readonly onClose: () => void
}) {
  const d = cl.detail
  const reason = controlReasonText(e)
  const room =
    e.roomId === null
      ? cl.lounge
      : data === undefined
        ? messages.unknownRoom
        : roomNameOf(data, e.roomId, messages.unknownRoom)
  return (
    <Drawer
      isOpen
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
      placement="right"
      title={cl.detailTitle}
      closeLabel={cl.close}
      data-part="control-log-drawer"
      data-entry={e.id}
    >
      <Stack gap="item">
        <StatusBadge tone={controlTone(e.result)} data-part="control-result">
          {cl.results[e.result]}
        </StatusBadge>
        <DetailList
          items={[
            { key: "at", label: d.at, value: seoulHms(e.at) ?? "" },
            { key: "actor", label: d.actor, value: controlActorText(e) },
            { key: "kind", label: d.kind, value: cl.kinds[e.actor.kind] },
            {
              key: "cause",
              label: d.cause,
              value: controlCauseText(e) ?? cl.none,
            },
            {
              key: "device",
              label: d.device,
              value: controlDeviceName(e, data),
            },
            { key: "room", label: d.room, value: room },
            { key: "target", label: d.target, value: controlTargetText(e) },
            { key: "result", label: d.result, value: cl.results[e.result] },
            {
              key: "resultAt",
              label: d.resultAt,
              value: seoulHms(e.resultAt) ?? "",
            },
            { key: "reason", label: d.reason, value: reason ?? cl.none },
            { key: "commandId", label: d.commandId, value: e.commandId },
            {
              key: "seq",
              label: d.seq,
              value: e.seq === null ? cl.none : String(e.seq),
            },
          ]}
          data-part="control-log-detail"
        />
      </Stack>
    </Drawer>
  )
}
