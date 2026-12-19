// 화면 A-3 단말 등록 · 상태 — AdminFrame + ListDetailPage + FormDialog(코드 내주기) · ConfirmDialog(폐기 · 다시 내주기)(화면 정리 A-3 · 판정 표 10 AD-42-AD-53)
// 목록: notice(공통 + 문구 둘 + 결과) → 「등록 코드 내주기」 → 단말 표(이름 · 맡은 방 · 상태 · 마지막 갱신 · 열린 연결) — 고른 단말은 주소 `?terminal=`
// 상세: 이름 · 맡은 방 · 상태 · 할 수 있는 일(Mark) · 「폐기」 · 「다시 내주기」 · 체험 단말이면 「시드에 고정 — 넓힐 수 없음」
// 등록 코드는 대화상자 안 상태에만 둔다 — 닫으면 버리고(mutation.reset) 다시 보이지 않는다 · 브라우저 저장소 · 콘솔에 남기지 않는다(AD-43 · 플랜 337행)
// 잠금: 체험 단말은 데모 배포(dist-demo)일 때만 화면이 잠근다(D-021 — 검토 모드에서는 폐기 · 다시 내주기가 됨 · 서버는 꼴과 관계없이 DEMO_LOCKED · AD-48)
//   로컬 시뮬레이션 · 다시 맞추는 중 · 끊김은 코드 내주기 · 폐기 · 다시 내주기 잠금(AD-50)
import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  isApiError,
  queryKeys,
  type ApiClient,
  type ApiError,
  type TerminalInput,
} from "@vso/api"
import {
  useAdminCreateTerminal,
  useAdminReissueTerminal,
  useAdminRevokeTerminal,
  useAdminTerminals,
} from "@vso/api/hooks"
import { KIOSK_ABILITIES } from "@vso/core"
import { useSharedDemoNarrow } from "@vso/ui"
import {
  Alert,
  Button,
  ButtonGroup,
  ButtonLink,
  CellLink,
  CheckboxGroup,
  Code,
  ConfirmDialog,
  CopyButton,
  DataTable,
  DetailList,
  DueText,
  EmptyState,
  ErrorState,
  Field,
  FormDialog,
  ListDetailPage,
  Mark,
  OverviewPage,
  Prose,
  RadioGroup,
  Row,
  SectionHead,
  Skeleton,
  SkeletonGroup,
  Stack,
  StatusBadge,
  type Column,
} from "kriedombu-ui"
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react"
import { useNow } from "../connection.ts"
import { demoDeploy } from "../config.ts"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import { codeDue, codeNow, seoulHms, serverNow } from "../model.ts"
import { pickOf, terminalsHref, useSearch } from "../router.ts"
import type { SessionStore } from "../session.ts"
import {
  ChangesNote,
  commonNotices,
  LiveGate,
  useLiveView,
  type LiveView,
} from "../shell/page.tsx"
import { terminalState, terminalTone } from "../status.ts"
import type { AdminStatus, Terminal } from "../types.ts"

const tm = messages.terminals
const POLL_MS = 2_000

type Row = Terminal & { readonly id: string }

/** 내준 등록 코드 — 대화상자가 열린 동안만 */
type Issued = {
  readonly code: string
  readonly expiresAt: string
  readonly terminalId: string
  /** 응답을 받은 브라우저 시각 — 남은 시간이 수명보다 길게 보이지 않게(`codeNow`) */
  readonly issuedWall: number
}

/** 목록 위 결과 얼럿 하나 */
type Outcome = {
  readonly tone: "success" | "info"
  readonly title: string
  readonly text?: string
  readonly part: string
}

export function Terminals({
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
    title: tm.title,
    description: tm.description,
  })
  if (gate !== null) return gate
  if (session?.account.role !== "admin")
    return (
      <OverviewPage
        width="full"
        header={{ title: tm.title, description: tm.description }}
        notice={commonNotices(view, session)}
      >
        <ErrorState
          variant="page"
          inShell
          level={2}
          title={messages.users.adminOnlyTitle}
          description={messages.users.adminOnly}
          data-part="admin-only"
        />
      </OverviewPage>
    )
  return <AdminTerminals sessions={sessions} api={api} view={view} />
}

function AdminTerminals({
  sessions,
  api,
  view,
}: {
  readonly sessions: SessionStore
  readonly api: ApiClient
  readonly view: LiveView
}) {
  const session = useSyncExternalStore(sessions.subscribe, sessions.get)
  const { settled, local, offline, data } = view
  // 공통 얼럿은 목록 열 안에 있지만 페이지 notice 자리를 대신한다 — 「좁은 폭」은 페이지(ListDetailPage 뿌리) 폭으로 잰다(AD-7)
  const pageBox = useRef<HTMLDivElement>(null)
  const narrow = useSharedDemoNarrow(pageBox)
  const client = useQueryClient()
  const terminals = useAdminTerminals(api)
  const status = useQuery({
    queryKey: queryKeys.adminStatus(api.scope()),
    queryFn: ({ signal }) => api.adminGetStatus({ signal }),
  })
  const { refetch: refetchStatus } = status
  const { refetch: refetchTerminals } = terminals
  // 열린 연결 · 마지막 갱신은 키오스크가 붙고 떨어질 때 바뀐다 — 맞춰져 있는 동안 2초마다(AD-44)
  useEffect(() => {
    if (!settled) return
    const id = setInterval(() => {
      void refetchStatus({ cancelRefetch: false })
      void refetchTerminals({ cancelRefetch: false })
    }, POLL_MS)
    return () => clearInterval(id)
  }, [settled, refetchStatus, refetchTerminals])

  // 세대가 바뀌면 시드에 없는 단말이 사라진다 — 바뀌기 전 목록에서 센 수를 알린다(AD-50)
  const list = terminals.data?.terminals
  const nonSeed = useRef(0)
  useEffect(() => {
    if (list !== undefined) nonSeed.current = list.filter((t) => !t.seed).length
  }, [list])
  const [gone, setGone] = useState(0)
  const generation =
    view.snap.mode.kind === "server" ? data?.generation : undefined
  const lastGen = useRef(generation)
  useEffect(() => {
    if (generation === lastGen.current) return
    const before = lastGen.current
    lastGen.current = generation
    if (generation === undefined) return
    if (before !== undefined) setGone(nonSeed.current)
    nonSeed.current = 0
    void refetchTerminals()
    void refetchStatus()
  }, [generation, refetchTerminals, refetchStatus])

  const search = useSearch()
  const picked = pickOf(search, "terminal")
  const rows: readonly Row[] = (list ?? []).map((t) => ({
    ...t,
    id: t.terminalId,
  }))
  const current = rows.find((r) => r.terminalId === picked)
  const conn = (id: string) =>
    status.data?.terminals.find((t) => t.terminalId === id)
  // 층 입구 단말은 맡은 방이 없다(계약 1.8.0 — roomId null · D-045)
  const roomName = (id: string | null) =>
    id === null ? tm.floorWide : (data?.rooms.get(id)?.name ?? id)

  const [outcome, setOutcome] = useState<Outcome | undefined>(undefined)
  const [issued, setIssued] = useState<Issued | undefined>(undefined)
  const [issueOpen, setIssueOpen] = useState(false)
  const create = useAdminCreateTerminal(api)

  const lock = local ? tm.lockedLocal : !settled ? tm.lockedSync : undefined

  const columns: Column<Row>[] = [
    {
      id: "name",
      label: tm.cols.name,
      isRowHeader: true,
      cell: (r) => (
        <CellLink href={terminalsHref(r.terminalId)} replace>
          {r.name}
        </CellLink>
      ),
    },
    { id: "room", label: tm.cols.room, cell: (r) => roomName(r.roomId) },
    {
      id: "state",
      label: tm.cols.state,
      fit: [
        <StatusBadge key="r" tone={terminalTone("registered")}>
          {tm.state.registered}
        </StatusBadge>,
        <StatusBadge key="v" tone={terminalTone("revoked")}>
          {tm.state.revoked}
        </StatusBadge>,
      ],
      cell: (r) => (
        <StatusBadge tone={terminalTone(terminalState(r))}>
          {tm.state[terminalState(r)]}
        </StatusBadge>
      ),
    },
    {
      id: "refreshed",
      label: tm.cols.refreshed,
      isNowrap: true,
      cell: (r) => seoulHms(r.lastRefreshedAt) ?? tm.refreshedNever,
    },
    {
      id: "connections",
      label: tm.cols.connections,
      isNumeric: true,
      cell: (r) => {
        const c = conn(r.terminalId)
        return c === undefined
          ? messages.users.connectionsUnknown
          : tm.connectionsCount(c.connections)
      },
    },
  ]

  const extra: ReactNode[] = [<ChangesNote key="changes" />]
  if (gone > 0)
    extra.push(
      <Alert
        key="gone"
        tone="info"
        title={tm.goneTitle(gone)}
        description={tm.gone}
        data-part="terminals-gone"
      />
    )
  if (offline)
    extra.push(
      <Alert
        key="paused"
        tone="warning"
        title={tm.connectionsPaused}
        data-part="connections-paused"
      />
    )
  if (outcome !== undefined)
    extra.push(
      <Alert
        key="outcome"
        tone={outcome.tone}
        title={outcome.title}
        description={outcome.text}
        live="status"
        data-part={outcome.part}
      />
    )

  const listBody = (
    <Stack gap="card">
      {commonNotices(view, session, extra, narrow)}
      <Stack gap="tight">
        <ButtonGroup>
          <Button
            variant="primary"
            isDisabled={lock !== undefined}
            onPress={() => {
              setOutcome(undefined)
              setIssueOpen(true)
            }}
            data-part="issue-open"
          >
            {tm.issue}
          </Button>
        </ButtonGroup>
        {lock !== undefined && (
          <Prose>
            <p data-part="issue-lock-reason">{lock}</p>
          </Prose>
        )}
      </Stack>
      {terminals.isError && list === undefined ? (
        <ErrorState
          variant="block"
          level={2}
          title={tm.loadFailedTitle}
          description={tm.loadFailed}
          retryLabel={tm.retry}
          onRetry={() => terminals.refetch()}
          data-part="terminals-failed"
        />
      ) : terminals.isPending ? (
        // 처음 받는 동안 — 화면 글 「…불러오는 중입니다」를 알림으로(DataTable의 isLoading은 패키지 글 「목록 — 불러오는 중」이라 판정 표 글과 다름)
        <SkeletonGroup label={tm.loading} data-part="terminals-loading">
          <Skeleton lines={2} />
        </SkeletonGroup>
      ) : (
        <DataTable
          label={tm.listLabel}
          columns={columns}
          rows={rows}
          currentId={current?.id}
          narrow="list"
          data-part="terminals-table"
        />
      )}
    </Stack>
  )

  const afterCommand = () => {
    void client.invalidateQueries({
      queryKey: queryKeys.adminTerminals(api.scope()),
    })
    void client.invalidateQueries({
      queryKey: queryKeys.adminStatus(api.scope()),
    })
  }

  return (
    <>
      <ListDetailPage
        ref={pageBox}
        header={{ title: tm.title, description: tm.description }}
        list={{ label: tm.listLabel, children: listBody }}
        detail={{
          label: tm.detailLabel,
          "data-part": "terminal-detail",
          children:
            current === undefined ? (
              terminals.isPending ? (
                <Skeleton lines={4} />
              ) : (
                <EmptyState
                  variant="line"
                  title={tm.empty}
                  data-part="terminals-empty"
                />
              )
            ) : (
              <Detail
                key={current.terminalId}
                terminal={current}
                roomName={roomName(current.roomId)}
                open={conn(current.terminalId)}
                api={api}
                lock={lock}
                onOutcome={setOutcome}
                onIssued={setIssued}
                afterCommand={afterCommand}
              />
            ),
        }}
        showDetail={current !== undefined}
        announce={current === undefined ? undefined : current.name}
      />
      <IssueDialog
        isOpen={issueOpen}
        onOpenChange={setIssueOpen}
        rooms={data === undefined ? [] : [...data.rooms.values()]}
        create={create}
        onIssued={(r) => {
          setIssued(r)
          afterCommand()
        }}
      />
      <CodeDialog
        issued={issued}
        view={view}
        onClose={() => {
          setIssued(undefined)
          create.reset()
        }}
      />
    </>
  )
}

// ── 상세 ────────────────────────────────────────────────────────

function Detail({
  terminal,
  roomName,
  open,
  api,
  lock,
  onOutcome,
  onIssued,
  afterCommand,
}: {
  readonly terminal: Row
  readonly roomName: string
  readonly open: AdminStatus["terminals"][number] | undefined
  readonly api: ApiClient
  readonly lock: string | undefined
  readonly onOutcome: (o: Outcome | undefined) => void
  readonly onIssued: (i: Issued) => void
  readonly afterCommand: () => void
}) {
  const revoke = useAdminRevokeTerminal(api)
  const reissue = useAdminReissueTerminal(api)
  const [revokeOpen, setRevokeOpen] = useState(false)
  const [reissueOpen, setReissueOpen] = useState(false)
  const trialLock = terminal.trial && demoDeploy ? tm.trialLocked : undefined
  const actionLock = lock ?? trialLock
  const st = terminalState(terminal)

  /** 폐기 — 보내기 전에 서버 목록을 다시 읽어 다른 관리자가 이미 폐기했으면 보내지 않고 「폐기됨」으로 다시 그린다(AD-52 점검 8) */
  const doRevoke = async () => {
    onOutcome(undefined)
    const fresh = await api.adminListTerminals()
    const now = fresh.terminals.find(
      (t) => t.terminalId === terminal.terminalId
    )
    if (now?.revoked) {
      afterCommand()
      onOutcome({
        tone: "info",
        title: tm.alreadyRevoked,
        part: "already-revoked",
      })
      return
    }
    const r = await revoke.submit({ terminalId: terminal.terminalId })
    onOutcome({
      tone: "success",
      title: tm.revokedTitle,
      text: tm.revoked(r.disconnected),
      part: "revoked",
    })
  }

  const doReissue = async () => {
    onOutcome(undefined)
    const r = await reissue.submit({ terminalId: terminal.terminalId })
    onOutcome({
      tone: "success",
      title: tm.reissue,
      text: tm.reissued(r.disconnected),
      part: "reissued",
    })
    onIssued({
      code: r.registrationCode,
      expiresAt: r.codeExpiresAt,
      terminalId: r.terminal.terminalId,
      issuedWall: Date.now(),
    })
  }

  return (
    <Stack gap="card">
      <SectionHead
        title={terminal.name}
        description={terminal.trial ? tm.trial : undefined}
        action={
          <ButtonLink href={terminalsHref()} variant="outline" size="sm">
            {messages.back}
          </ButtonLink>
        }
      />
      <DetailList
        items={[
          { key: "room", label: tm.room, value: roomName },
          {
            key: "state",
            label: tm.cols.state,
            value: (
              <StatusBadge tone={terminalTone(st)} data-part="terminal-state">
                {tm.state[st]}
              </StatusBadge>
            ),
          },
          {
            key: "refreshed",
            label: tm.cols.refreshed,
            value: seoulHms(terminal.lastRefreshedAt) ?? tm.refreshedNever,
          },
          {
            key: "connections",
            label: tm.cols.connections,
            value:
              open === undefined
                ? messages.users.connectionsUnknown
                : tm.connectionsCount(open.connections),
          },
        ]}
      />
      <Stack gap="tight" data-part="abilities">
        <SectionHead
          title={tm.abilitiesTitle}
          level={3}
          description={terminal.trial ? tm.seedFixed : undefined}
        />
        <DetailList
          aria-label={tm.abilitiesLabel}
          items={KIOSK_ABILITIES.map((a) => ({
            key: a,
            label: tm.abilities[a],
            value: (
              <Mark isOn={terminal.abilities[a]} data-ability={a}>
                {terminal.abilities[a]
                  ? messages.users.permOn
                  : messages.users.permOff}
              </Mark>
            ),
          }))}
        />
      </Stack>
      <Stack gap="tight">
        <ButtonGroup>
          <Button
            variant="outline"
            tone="danger"
            isDisabled={actionLock !== undefined || terminal.revoked}
            onPress={() => setRevokeOpen(true)}
            data-part="revoke-open"
          >
            {tm.revoke}
          </Button>
          <Button
            variant="outline"
            isDisabled={actionLock !== undefined}
            onPress={() => setReissueOpen(true)}
            data-part="reissue-open"
          >
            {tm.reissue}
          </Button>
        </ButtonGroup>
        {actionLock !== undefined && (
          <Prose>
            <p data-part="terminal-lock-reason">{actionLock}</p>
          </Prose>
        )}
      </Stack>
      <ConfirmDialog
        isOpen={revokeOpen}
        onOpenChange={(v) => {
          setRevokeOpen(v)
          if (!v) revoke.reset()
        }}
        title={tm.revokeAsk(terminal.name)}
        notes={tm.revokeNotes}
        action={tm.revokeAction}
        pendingLabel={tm.revokePending}
        cancel={messages.status.cancel}
        tone="danger"
        onConfirm={doRevoke}
        error={commandError(
          revoke.error,
          tm.revokeFailed,
          messages.errors.server
        )}
        data-part="revoke-dialog"
      />
      <ConfirmDialog
        isOpen={reissueOpen}
        onOpenChange={(v) => {
          setReissueOpen(v)
          if (!v) reissue.reset()
        }}
        title={tm.reissueAsk(terminal.name)}
        notes={tm.reissueNotes}
        action={tm.reissueAction}
        pendingLabel={tm.reissuePending}
        cancel={messages.status.cancel}
        tone="primary"
        onConfirm={doReissue}
        error={commandError(
          reissue.error,
          tm.reissueFailed,
          messages.errors.server
        )}
        data-part="reissue-dialog"
      />
    </Stack>
  )
}

// ── 코드 내주기(AD-43 · AD-49 · AD-51 · AD-52) ──────────────────

function IssueDialog({
  isOpen,
  onOpenChange,
  rooms,
  create,
  onIssued,
}: {
  readonly isOpen: boolean
  readonly onOpenChange: (v: boolean) => void
  readonly rooms: readonly { readonly id: string; readonly name: string }[]
  readonly create: ReturnType<typeof useAdminCreateTerminal>
  readonly onIssued: (i: Issued) => void
}) {
  /** 앞 시도가 끊김 · 5xx로 끝났을 때의 입력 — 같은 입력이면 같은 키로 다시(AD-52 · D-020) */
  const failedInput = useRef<string | undefined>(undefined)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    const f = new FormData(e.currentTarget)
    const on = new Set(f.getAll("abilities"))
    const name = String(f.get("name") ?? "").trim()
    const input: TerminalInput = {
      roomId: String(f.get("roomId") ?? ""),
      abilities: {
        instant: on.has("instant"),
        extend: on.has("extend"),
        cancel: on.has("cancel"),
      },
      ...(name === "" ? {} : { name }),
    }
    const json = JSON.stringify(input)
    try {
      const r =
        failedInput.current === json
          ? await create.retry()
          : await create.submit(input)
      failedInput.current = undefined
      onIssued({
        code: r.registrationCode,
        expiresAt: r.codeExpiresAt,
        terminalId: r.terminal.terminalId,
        issuedWall: Date.now(),
      })
    } catch (err) {
      failedInput.current = retryable(err) ? json : undefined
      throw err
    }
  }
  return (
    <FormDialog
      isOpen={isOpen}
      onOpenChange={(v) => {
        onOpenChange(v)
        if (!v) {
          failedInput.current = undefined
          if (create.isError) create.reset()
        }
      }}
      title={tm.issueTitle}
      submitLabel={tm.issueSubmit}
      pendingLabel={tm.issuePending}
      cancel={messages.status.cancel}
      onSubmit={submit}
      isPending={create.isPending}
      error={commandError(create.error, tm.issueFailed, tm.issueFailedDetail)}
      data-part="issue-dialog"
    >
      <Stack gap="item">
        <Field
          name="name"
          label={tm.nameField}
          description={tm.nameHelp}
          maxLength={40}
          isOptional
        />
        <RadioGroup
          name="roomId"
          label={tm.roomField}
          options={rooms.map((r) => ({ value: r.id, label: r.name }))}
          defaultValue={rooms[0]?.id ?? null}
          isRequired
        />
        <CheckboxGroup
          name="abilities"
          label={tm.abilitiesField}
          description={tm.abilitiesHelp}
          options={KIOSK_ABILITIES.map((a) => ({
            value: a,
            label: tm.abilities[a],
          }))}
          defaultValue={KIOSK_ABILITIES}
        />
      </Stack>
    </FormDialog>
  )
}

function CodeDialog({
  issued,
  view,
  onClose,
}: {
  readonly issued: Issued | undefined
  readonly view: LiveView
  readonly onClose: () => void
}) {
  const now = useNow(issued !== undefined)
  const due =
    issued === undefined
      ? undefined
      : codeDue(
          issued.expiresAt,
          codeNow(
            issued.expiresAt,
            issued.issuedWall,
            serverNow(view.data, view.state.receivedWall, now),
            now
          )
        )
  return (
    <FormDialog
      kind="info"
      isOpen={issued !== undefined}
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
      title={tm.codeTitle}
      data-part="code-dialog"
    >
      {issued === undefined || due === undefined ? null : (
        <Stack gap="item">
          <Prose>
            <p data-part="code-made">{tm.codeMade(issued.code)}</p>
          </Prose>
          <Row gap="tight" align="center">
            <Code data-part="code">{issued.code}</Code>
            <CopyButton
              value={issued.code}
              label={tm.copy}
              copiedLabel={tm.copied}
              failedLabel={tm.copyFailed}
              accessibleLabel={tm.copyWhat}
            />
          </Row>
          <DueText text={due.text} tone={due.tone} data-part="code-due" />
          <Prose>
            <p>{tm.codeOnce}</p>
          </Prose>
          <Alert
            tone="warning"
            title={tm.registeredWarn}
            data-part="registered-warn"
          />
        </Stack>
      )}
    </FormDialog>
  )
}

const retryable = (e: unknown) =>
  !isApiError(e) ||
  e.failure.kind === "network" ||
  e.failure.kind === "timeout" ||
  (e.failure.kind === "problem" && e.failure.status >= 500)

/** 명령 실패 → 대화상자 거절 글(서버 problem detail이 있으면 그대로 — 체험 단말 DEMO_LOCKED 등) */
function commandError(e: ApiError | null, title: string, serverFailed: string) {
  if (e === null) return null
  const f = e.failure
  if (f.kind === "network") return { title, detail: messages.errors.network }
  if (f.kind === "timeout") return { title, detail: messages.errors.timeout }
  const detail = "problem" in f ? f.problem?.detail : undefined
  if (f.kind === "forbidden")
    return { title, detail: detail ?? messages.errors.forbidden }
  if (f.kind === "problem" && f.status >= 500)
    return { title, detail: detail ?? serverFailed }
  return { title, detail: detail ?? messages.errors.unexpected }
}
