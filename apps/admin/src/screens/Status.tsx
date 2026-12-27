// 화면 A-1 서버 상태 — AdminFrame + OverviewPage(화면 정리 A-1 · 판정 표 10 AD-12-AD-31)
// 영역: 헤더(제목 · 설명 · meta 「지금 세대 3f9a… · hh:mm:ss에 떴습니다」 · 보조 동작 「초기화」(R-16)) → notice(공통 + 문구 둘 + 되돌림 결과)
//   → 숫자 타일(지금 세대 · 뜬 시각 · 열린 연결 · 기기 · 시연용 기기) → 패널 「재시작되면 돌아가는 것」 · 「되돌리기」 → 장애 주입 기록
// 값의 출처: 세대 · 뜬 시각 · 기기 수 = 실시간 스냅숏(= 같은 때 /api/state) · 열린 연결 = GET /api/admin/status(관리자만 — 운영자는 「—」) · 장애 = GET /api/faults
// 운영자(판정 표 10 사람이 정할 것 4번): 화면은 보되 「초기화」는 잠김 + 「관리자만 …」(AD-17)
// 로컬 시뮬레이션: 서버 값(타일 · 되돌리기 · 장애 기록)을 보이지 않고 「서버 상태를 알 수 없습니다」만 · 「초기화」 잠금(AD-28 · 화면 정리 7절 9번)
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { isApiError, queryKeys, type ApiClient } from "@vso/api"
import { useFaults } from "@vso/api/hooks"
import {
  Alert,
  Columns,
  ConfirmDialog,
  DataTable,
  DetailList,
  EmptyState,
  ErrorState,
  OverviewPage,
  Panel,
  Skeleton,
  StatTiles,
  type Column,
  type StatTile,
} from "kriedombu-ui"
import { useEffect, useRef, useState } from "react"
import { useSession } from "../stores.ts"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import {
  deviceCounts,
  faultRows,
  REVERTS,
  revertText,
  seoulHms,
  type FaultRow,
} from "../model.ts"
import { useServerPoll } from "../poll.ts"
import type { SessionStore } from "../session.ts"
import type { RealtimeSnapshot } from "../types.ts"
import {
  ChangesNote,
  commonNotices,
  LiveGate,
  useLiveView,
} from "../shell/page.tsx"
import { useDemoHead } from "../shell/demo.ts"
import { useReset, type ResetDone } from "./reset.ts"

const s = messages.status

/** 열린 연결 · 장애 기록을 다시 받는 간격 — 서버 연결이 맞춰져 있는 동안만(web 이상 기록 2초와 같은 값) */
const POLL_MS = 2_000

const FAULT_COLUMNS: Column<FaultRow>[] = [
  {
    id: "at",
    label: s.faultCols.at,
    isNowrap: true,
    cell: (r) => r.at ?? s.faultPending,
  },
  {
    id: "device",
    label: s.faultCols.device,
    isRowHeader: true,
    cell: (r) => r.deviceId,
  },
  { id: "scenario", label: s.faultCols.scenario, cell: (r) => r.scenario },
  { id: "source", label: s.faultCols.source, cell: (r) => r.source },
]

/** 서버 모드로 맞춰져 있는 동안 간격마다(poll.ts — 숨겨 연결을 놓은 동안은 멈춤) · 세대가 바뀌면 곧바로 다시 받는다 */
function usePolling(
  snap: Pick<RealtimeSnapshot, "phase">,
  active: boolean,
  generation: string | undefined,
  refetch: (options?: { readonly cancelRefetch?: boolean }) => unknown
) {
  useServerPoll(snap, active, POLL_MS, refetch)
  const last = useRef(generation)
  useEffect(() => {
    if (generation === last.current) return
    last.current = generation
    if (active && generation !== undefined) void refetch()
  }, [active, generation, refetch])
}

export function Status({
  live,
  sessions,
  api,
  raw,
  renew,
}: {
  readonly live: Live
  readonly sessions: SessionStore
  /** 401이면 새 토큰으로 한 번 다시 보내는 REST */
  readonly api: ApiClient
  /** 감싸지 않은 REST(처음 상태로 — reset.ts가 401을 스스로 다룸) */
  readonly raw: ApiClient
  readonly renew: () => Promise<unknown>
}) {
  const session = useSession(sessions)
  const view = useLiveView(live)
  const demo = useDemoHead()
  const { snap, offline, local, settled, data } = view
  const isAdmin = session?.account.role === "admin"
  const client = useQueryClient()

  // 열린 연결 — 관리자만(계약 1.7.0 adminGetStatus · 운영자는 부르지 않음)
  const status = useQuery({
    queryKey: queryKeys.adminStatus(api.scope()),
    queryFn: ({ signal }) => api.adminGetStatus({ signal }),
    enabled: isAdmin,
  })
  const faults = useFaults(api)
  const serverGen = snap.mode.kind === "server" ? data?.generation : undefined
  usePolling(snap, isAdmin && settled, serverGen, status.refetch)
  usePolling(snap, settled, serverGen, faults.refetch)

  const [open, setOpen] = useState(false)
  const [done, setDone] = useState<ResetDone | undefined>(undefined)
  const reset = useReset({
    raw,
    renew,
    generation: serverGen,
    connections: status.data?.connections,
    onDone: (d) => {
      setDone(d)
      void client.invalidateQueries({ queryKey: queryKeys.all(api.scope()) })
    },
  })

  const gate = LiveGate({
    live,
    sessions,
    view,
    title: s.title,
    description: s.description,
  })
  if (gate !== null) return gate

  const lock = !isAdmin
    ? s.resetAdminOnly
    : local
      ? s.resetLockedLocal
      : !settled
        ? s.resetLocked
        : undefined

  const extra = [<ChangesNote key="changes" />]
  if (lock !== undefined)
    extra.push(
      <Alert key="reset-lock" tone="info" title={lock} data-part="reset-lock" />
    )
  if (done !== undefined) {
    extra.push(
      <Alert
        key="reset-done"
        tone="success"
        title={s.resetDoneTitle}
        description={s.resetDone(done.generation)}
        live="status"
        data-part="reset-done"
      />
    )
    if (done.connections !== undefined && done.connections > 1)
      extra.push(
        <Alert
          key="reset-warn"
          tone="warning"
          title={s.resetDoneTitle}
          description={s.resetWarn(done.connections)}
          data-part="reset-warn"
        />
      )
  }
  const notice = commonNotices(view, session, extra)

  const started = seoulHms(data?.startedAt)
  const header = {
    title: s.title,
    description: s.description,
    meta:
      data === undefined || local || started === undefined
        ? undefined
        : s.meta(data.generation, started),
  }
  // 「초기화」는 보조 동작(outline · 위험 글) — 되돌릴 수 없는 일이 화면에서 가장 눈에 띄는 채운 단추였다(R-16 · 이름은 D-063 그대로).
  // 패키지 보조 동작에는 잠금 이유 칸(disabledReason)이 없어 이유는 알림 칸에 한 줄로 둔다(kriedombu-ui 요청 — 아래 notice)
  const secondaryActions = [
    {
      label: s.reset,
      onPress: () => setOpen(true),
      tone: "danger" as const,
      isDisabled: lock !== undefined,
      "data-part": "reset-open",
    },
  ]

  const dialog = (
    <ConfirmDialog
      isOpen={open}
      onOpenChange={(v) => {
        setOpen(v)
        if (!v) reset.cancel()
      }}
      title={s.resetAsk}
      notes={s.resetNotes}
      action={reset.retrying ? s.resetRetry : s.resetAction}
      pendingLabel={s.resetPending}
      cancel={s.cancel}
      tone="danger"
      onConfirm={() => reset.confirm()}
      error={resetError(reset.failure)}
      data-part="reset-dialog"
    />
  )

  if (data === undefined)
    return (
      <OverviewPage
        width="full"
        {...demo(header, secondaryActions)}
        notice={notice}
        loading={{ label: s.loading, "data-part": "status-loading" }}
      >
        <Skeleton shape="box" />
        <Skeleton lines={4} />
        {dialog}
      </OverviewPage>
    )

  const counts = deviceCounts(data)
  const tiles: StatTile[] = [
    {
      id: "generation",
      label: s.tiles.generation,
      value: s.generationShort(data.generation),
      hint: offline ? s.unconfirmed : undefined,
    },
    {
      id: "started",
      label: s.tiles.startedAt,
      value: started ?? "",
      hint: offline ? s.unconfirmed : undefined,
    },
    {
      id: "connections",
      label: s.tiles.connections,
      value: isAdmin ? (status.data?.connections ?? null) : null,
      unit: s.tiles.unitConnections,
      hint: !isAdmin
        ? s.connectionsAdminOnly
        : offline
          ? s.connectionsPaused
          : undefined,
    },
    {
      id: "devices",
      label: s.tiles.devices,
      value: counts.all,
      unit: s.tiles.unitDevices,
    },
    {
      id: "demo",
      label: s.tiles.demoDevices,
      value: counts.demo,
      unit: s.tiles.unitDevices,
    },
  ]

  const reverts = (
    <Panel title={s.revertsTitle} headingLevel={2} data-part="reverts">
      <DetailList
        aria-label={s.revertsLabel}
        items={REVERTS.map((r) => ({
          key: r.id,
          label: s.reverts[r.id],
          value: revertText(r.kind),
        }))}
      />
    </Panel>
  )

  if (local)
    return (
      <OverviewPage
        width="full"
        {...demo(header, secondaryActions)}
        notice={notice}
      >
        <EmptyState
          variant="card"
          title={s.localUnknownTitle}
          description={s.localUnknown}
          data-part="status-local"
        />
        {reverts}
        {dialog}
      </OverviewPage>
    )

  const board = faults.data
  const rows = board === undefined ? undefined : faultRows(board)
  return (
    <OverviewPage
      width="full"
      {...demo(header, secondaryActions)}
      notice={notice}
    >
      <StatTiles label={s.tiles.label} tiles={tiles} data-part="status-tiles" />
      <Columns>
        {reverts}
        <Panel title={s.rollbackTitle} headingLevel={2} data-part="rollback">
          <DetailList
            items={[
              { key: "next", label: s.nextDaily, value: s.nextDailyValue },
              { key: "last", label: s.lastRollback, value: started },
            ]}
          />
        </Panel>
      </Columns>
      <Panel title={s.faultsTitle} headingLevel={2} data-part="faults">
        {rows === undefined ? (
          faults.isError ? (
            <ErrorState
              variant="block"
              level={3}
              title={s.faultsFailed}
              retryLabel={s.faultsRetry}
              onRetry={() => faults.refetch()}
            />
          ) : (
            <Skeleton lines={3} />
          )
        ) : rows.length === 0 ? (
          <EmptyState
            variant="line"
            title={s.faultsEmpty}
            data-part="faults-empty"
          />
        ) : (
          <DataTable
            label={s.faultsLabel}
            columns={FAULT_COLUMNS}
            rows={rows}
            narrow="list"
            variant="flush"
          />
        )}
      </Panel>
      {dialog}
    </OverviewPage>
  )
}

/** 처음 상태로 실패 → 대화상자 거절 글(AD-24) */
function resetError(e: unknown) {
  if (e === undefined) return null
  if (isApiError(e)) {
    const f = e.failure
    if (f.kind === "network")
      return { title: s.resetFailedTitle, detail: messages.errors.network }
    if (f.kind === "timeout")
      return { title: s.resetFailedTitle, detail: messages.errors.timeout }
    if (f.kind === "forbidden")
      return {
        title: s.resetFailedTitle,
        detail: f.problem?.detail ?? s.resetAdminOnly,
      }
  }
  return { title: s.resetFailedTitle, detail: s.resetFailed }
}
