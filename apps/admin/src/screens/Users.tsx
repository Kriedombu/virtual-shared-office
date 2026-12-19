// 화면 A-2 사용자 · 권한 — AdminFrame + ListDetailPage(화면 정리 A-2 · 패키지 예제 list-detail-page.tsx · 판정 표 10 AD-32-AD-41)
// 목록: notice(공통 + 문구 둘 + 시드로 돌아감) → 사용자 표(이름 · 역할 · 구역 요약 · 열린 연결) — 고른 사용자는 주소 `?user=`(AD-41 점검 2)
// 상세: 이름 · 역할 → 역할 · 맡은 구역(EditableSection) → 권한 표(Mark — core 권한 규칙 결과) → 열린 연결 목록
// ListDetailPage에는 notice · 주요 액션 슬롯이 없다 → 공통 얼럿을 목록 영역 맨 위에 둔다(kriedombu-ui 장부에 넣을 것 — 보고)
// 운영자(판정 표 10 사람이 정할 것 4번): 목록은 REST가 403 → 요청하지 않고 ErrorState(page) 「사용자와 단말은 관리자만 볼 수 있습니다」
// 저장 잠금: 로컬 시뮬레이션 · 다시 맞추는 중 · 끊김에는 「수정」을 잠그고 이유를 보인다(AD-39 — 로컬에서 바꾼 권한이 되는 것처럼 보이지 않음)
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  isApiError,
  queryKeys,
  type AccountPatch,
  type ApiClient,
} from "@vso/api"
import { useAdminAccounts } from "@vso/api/hooks"
import { useSharedDemoNarrow } from "@vso/ui"
import {
  Alert,
  Button,
  ButtonLink,
  CellLink,
  CheckboxGroup,
  DataTable,
  DetailList,
  EditableSection,
  EmptyState,
  ErrorState,
  ListDetailPage,
  Mark,
  OverviewPage,
  Panel,
  Prose,
  RadioGroup,
  SectionHead,
  Skeleton,
  SkeletonGroup,
  Stack,
  type Column,
  type EditResult,
} from "kriedombu-ui"
import { useEffect, useRef, useSyncExternalStore } from "react"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import {
  permissionRows,
  seoulHms,
  zoneSummary,
  zonesOf,
  type Zone,
} from "../model.ts"
import { pickOf, usersHref, useSearch } from "../router.ts"
import type { SessionStore } from "../session.ts"
import {
  ChangesNote,
  commonNotices,
  LiveGate,
  useLiveView,
  type LiveView,
} from "../shell/page.tsx"
import type { Account, AdminStatus } from "../types.ts"

const u = messages.users
const POLL_MS = 2_000

type Row = Account & { readonly id: string }
type Role = Account["role"]
const ROLE_OPTIONS: readonly Exclude<Role, "kiosk">[] = [
  "admin",
  "operator",
  "user",
]

export function Users({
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
  const gate = LiveGate({
    live,
    sessions,
    view,
    title: u.title,
    description: u.description,
  })
  if (gate !== null) return gate
  if (session?.account.role !== "admin")
    return (
      <OverviewPage
        width="full"
        header={{ title: u.title, description: u.description }}
        notice={commonNotices(view, session)}
      >
        <ErrorState
          variant="page"
          inShell
          level={2}
          title={u.adminOnlyTitle}
          description={u.adminOnly}
          data-part="admin-only"
        />
      </OverviewPage>
    )
  return <AdminUsers sessions={sessions} api={api} view={view} />
}

function AdminUsers({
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
  // 공통 얼럿은 목록 열 안에 있지만 페이지 notice 자리를 대신한다 — 「좁은 폭」은 페이지(ListDetailPage 뿌리) 폭으로 잰다(AD-7)
  const pageBox = useRef<HTMLDivElement>(null)
  const narrow = useSharedDemoNarrow(pageBox)
  const accounts = useAdminAccounts(api)
  const status = useQuery({
    queryKey: queryKeys.adminStatus(api.scope()),
    queryFn: ({ signal }) => api.adminGetStatus({ signal }),
  })
  const { refetch: refetchStatus } = status
  const { refetch: refetchAccounts } = accounts
  useEffect(() => {
    if (!settled) return
    const id = setInterval(
      () => void refetchStatus({ cancelRefetch: false }),
      POLL_MS
    )
    return () => clearInterval(id)
  }, [settled, refetchStatus])
  // 세대가 바뀌면(처음 상태로 · 다시 뜸) 목록을 곧바로 다시 받는다 — 바꾼 권한이 시드로 돌아감(AD-38)
  const generation =
    view.snap.mode.kind === "server" ? data?.generation : undefined
  const lastGen = useRef(generation)
  useEffect(() => {
    if (generation === lastGen.current) return
    lastGen.current = generation
    if (generation !== undefined) {
      void refetchAccounts()
      void refetchStatus()
    }
  }, [generation, refetchAccounts, refetchStatus])

  const search = useSearch()
  const picked = pickOf(search, "user")
  const zones = zonesOf(data)
  const list = accounts.data?.accounts
  const rows: readonly Row[] = (list ?? []).map((a) => ({ ...a, id: a.userId }))
  const current = rows.find((r) => r.userId === picked)
  const conn = (userId: string) =>
    status.data?.accounts.find((a) => a.userId === userId)

  const columns: Column<Row>[] = [
    {
      id: "name",
      label: u.cols.name,
      isRowHeader: true,
      cell: (r) => (
        <CellLink href={usersHref(r.userId)} replace>
          {r.name}
        </CellLink>
      ),
    },
    {
      id: "role",
      label: u.cols.role,
      cell: (r) => messages.roles[r.role as Exclude<Role, "kiosk">],
    },
    { id: "zones", label: u.cols.zones, cell: (r) => zoneSummary(r, zones) },
    {
      id: "connections",
      label: u.cols.connections,
      isNumeric: true,
      cell: (r) => {
        const c = conn(r.userId)
        return c === undefined
          ? u.connectionsUnknown
          : u.connectionsCount(c.connections)
      },
    },
  ]

  const extra = [<ChangesNote key="changes" />]
  if (state.generationChanged)
    extra.push(
      <Alert
        key="reverted"
        tone="info"
        title={u.revertedTitle}
        description={u.reverted}
        data-part="users-reverted"
      />
    )
  if (offline)
    extra.push(
      <Alert
        key="paused"
        tone="warning"
        title={u.connectionsPaused}
        data-part="connections-paused"
      />
    )

  const lock = local ? u.lockedLocal : !settled ? u.lockedSync : undefined

  const listBody = (
    <Stack gap="card">
      {commonNotices(view, session, extra, narrow)}
      {accounts.isError && list === undefined ? (
        <ErrorState
          variant="block"
          level={2}
          title={u.loadFailedTitle}
          description={u.loadFailed}
          retryLabel={u.retry}
          onRetry={() => accounts.refetch()}
          data-part="users-failed"
        />
      ) : accounts.isPending ? (
        // 처음 받는 동안 — 화면 글 「…불러오는 중입니다」를 알림으로(DataTable의 isLoading은 패키지 글 「목록 — 불러오는 중」이라 판정 표 글과 다름)
        <SkeletonGroup label={u.loading} data-part="users-loading">
          <Skeleton lines={3} />
        </SkeletonGroup>
      ) : (
        <DataTable
          label={u.listLabel}
          columns={columns}
          rows={rows}
          currentId={current?.id}
          narrow="list"
          data-part="users-table"
        />
      )}
    </Stack>
  )

  return (
    <ListDetailPage
      ref={pageBox}
      header={{ title: u.title, description: u.description }}
      list={{ label: u.listLabel, children: listBody }}
      detail={{
        label: u.detailLabel,
        "data-part": "user-detail",
        children:
          current === undefined ? (
            accounts.isPending ? (
              <Skeleton lines={4} />
            ) : (
              <EmptyState
                variant="line"
                title={u.empty}
                data-part="users-empty"
              />
            )
          ) : (
            <Detail
              key={current.userId}
              account={current}
              zones={zones}
              data={data}
              open={conn(current.userId)}
              api={api}
              lock={lock}
              offline={offline}
            />
          ),
      }}
      showDetail={current !== undefined}
      announce={current === undefined ? undefined : current.name}
    />
  )
}

function Detail({
  account,
  zones,
  data,
  open,
  api,
  lock,
  offline,
}: {
  readonly account: Row
  readonly zones: readonly Zone[]
  readonly data: LiveView["data"]
  readonly open: AdminStatus["accounts"][number] | undefined
  readonly api: ApiClient
  readonly lock: string | undefined
  readonly offline: boolean
}) {
  const client = useQueryClient()
  const scope = api.scope()
  const roleName = messages.roles[account.role as Exclude<Role, "kiosk">]
  const zoneText = zoneSummary(account, zones)

  const save = async (
    values: Record<string, string>,
    ctx: { form: HTMLFormElement; key: string }
  ): Promise<EditResult> => {
    const role = values.role as Role
    const patch: AccountPatch = {
      role,
      zoneIds: new FormData(ctx.form)
        .getAll("zoneIds")
        .filter((v): v is string => typeof v === "string"),
    }
    try {
      const r = await api.adminUpdateAccount(account.userId, patch, ctx.key)
      return {
        ok: true,
        warning: { title: u.saved(r.disconnected), detail: u.savedWarn },
      }
    } catch (e) {
      return saveFailure(e)
    } finally {
      // 성공이든 실패든 서버가 처리했을 수 있다 — 목록 · 열린 연결을 서버 값으로 다시(AD-40 · 판정 A-11)
      void client.invalidateQueries({
        queryKey: queryKeys.adminAccounts(scope),
      })
      void client.invalidateQueries({ queryKey: queryKeys.adminStatus(scope) })
      void client.invalidateQueries({ queryKey: queryKeys.demoAccounts() })
    }
  }

  const viewList = (
    <DetailList
      items={[
        { key: "role", label: u.roleField, value: roleName },
        { key: "zones", label: u.zonesField, value: zoneText },
      ]}
    />
  )

  const perms =
    data === undefined ? undefined : permissionRows(account, data, zones)

  return (
    <Stack gap="card">
      <SectionHead
        title={account.name}
        description={roleName}
        action={
          <ButtonLink href={usersHref()} variant="outline" size="sm">
            {messages.back}
          </ButtonLink>
        }
      />
      {lock === undefined ? (
        <EditableSection
          id="role"
          title={u.roleSection}
          headingLevel={3}
          view={viewList}
          saveLabel={u.save}
          onSubmit={save}
          data-part="role-section"
          form={({ errors, isPending }) => (
            <Stack gap="item">
              <RadioGroup
                name="role"
                label={u.roleField}
                options={ROLE_OPTIONS.map((r) => ({
                  value: r,
                  label: messages.roles[r],
                }))}
                defaultValue={account.role}
                errorMessage={errors.role}
                isPending={isPending}
              />
              <CheckboxGroup
                name="zoneIds"
                label={u.zonesField}
                description={u.zonesHelp}
                options={zones.map((z) => ({ value: z.id, label: z.name }))}
                defaultValue={account.zoneIds}
                errorMessage={errors.zoneIds}
                isPending={isPending}
              />
            </Stack>
          )}
        />
      ) : (
        <Panel
          title={u.roleSection}
          headingLevel={3}
          actions={
            <Button size="sm" variant="outline" isDisabled>
              {u.edit}
            </Button>
          }
          data-part="role-locked"
        >
          <Stack gap="tight">
            {viewList}
            <Prose>
              <p data-part="role-lock-reason">{lock}</p>
            </Prose>
          </Stack>
        </Panel>
      )}
      <Stack gap="tight" data-part="perm-table">
        <SectionHead title={u.permTitle} level={3} />
        {perms === undefined ? (
          <Skeleton lines={3} />
        ) : (
          <DetailList
            aria-label={u.permLabel}
            items={perms.map((p) => ({
              key: p.id,
              label: p.label,
              value: (
                <Mark isOn={p.isOn} data-perm={p.id}>
                  {p.isOn ? u.permOn : u.permOff}
                </Mark>
              ),
            }))}
          />
        )}
      </Stack>
      <Stack gap="tight" data-part="open-connections">
        <SectionHead
          title={u.openTitle}
          level={3}
          description={offline ? u.connectionsPaused : undefined}
        />
        {open === undefined ? (
          <Skeleton lines={1} />
        ) : open.open.length === 0 ? (
          <EmptyState variant="line" title={u.openEmpty} />
        ) : (
          <DetailList
            aria-label={u.openLabel}
            items={open.open.map((o) => ({
              key: o.connectionId,
              label: o.connectionId,
              value: u.openAt(seoulHms(o.connectedAt) ?? ""),
            }))}
          />
        )}
      </Stack>
    </Stack>
  )
}

/** 저장 실패 → 섹션 안 얼럿 · 칸 오류(AD-34 · AD-36) */
function saveFailure(e: unknown): EditResult {
  if (!isApiError(e))
    return {
      ok: false,
      problem: { title: u.saveFailed, detail: u.saveFailedDetail },
      isRetryable: true,
    }
  const f = e.failure
  if (f.kind === "network" || f.kind === "timeout")
    return {
      ok: false,
      problem: { title: u.saveFailed, detail: u.saveFailedDetail },
      isRetryable: true,
    }
  const problem = "problem" in f ? f.problem : undefined
  if (f.kind === "forbidden")
    return {
      ok: false,
      problem: {
        title: u.cannotChange,
        detail: problem?.detail ?? messages.errors.forbidden,
        code: problem?.code,
      },
    }
  const errors: Record<string, string> = {}
  for (const fe of problem?.errors ?? []) errors[fe.field] = fe.message
  return {
    ok: false,
    errors,
    problem: {
      title: u.saveFailed,
      detail: problem?.detail ?? messages.errors.unexpected,
      code: problem?.code,
    },
    isRetryable: f.kind === "problem" && f.status >= 500,
  }
}
