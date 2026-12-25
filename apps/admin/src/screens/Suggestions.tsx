// 화면 A-6 승인형 제안 — AdminFrame + ListPage + 오른쪽 Drawer(wide) + ConfirmDialog(화면 정리 A-6 · 판정 표 19 SG-1 - SG-27)
// 배치: 와이어프레임 고를 것 7A(목록 위에 덮는 오른쪽 서랍 — Drawer wide 640 · C-58 · C-77) · 8A(상태 탭 「새 제안 · 처리됨」(건수) — 처리됨 표 칸 결과 · 처리한 사람 · 처리한 때 · C-59).
//   시안 대장 A-6 ②(옆 상세 + 결정 줄 — D13 · D16)는 ListDetailPage에 notice 자리가 없어 쓰지 않음(K-23 · D-060) — 결정(승인 · 거절)은 서랍 안 단추 줄 + 확인 대화상자 · 이력은 Timeline 대신 처리 한 줄(C-64)
// - 제안 = 시드에 고정한 모의 분석 결과(가상 운영 데이터). 화면 어디에도 「AI」라고 쓰지 않는다(SG-2 · 사람이 정할 것 2번)
// - 승인은 서버가 적용과 한 덩어리로 한다 — 응답의 규칙 · 제안으로 그린다(낙관적으로 먼저 그리지 않음). 결과를 모르는 실패 뒤 다시 누르면 같은 키(SG-14)
// - 승인 · 거절은 관리자만(운영자는 보기만 — 잠금은 화면 몫일 뿐 서버가 403으로 다시 본다 · SG-13 · SG-22) · 로컬 시뮬레이션 · 동기화 중 잠금(SG-24)
// - 실시간 토픽이 없어 2초마다 다시 받는다(다른 방문자의 승인이 보임 — SG-19) · 세대가 바뀌면 곧바로 다시 받는다(SG-18)
import { useQueryClient } from "@tanstack/react-query"
import {
  isApiError,
  queryKeys,
  type ApiClient,
  type RuleList,
  type SuggestionList,
} from "@vso/api"
import {
  useApproveSuggestion,
  useRejectSuggestion,
  useRules,
  useSuggestions,
} from "@vso/api/hooks"
import {
  Alert,
  AlertList,
  Button,
  ButtonGroup,
  CellLink,
  ConfirmDialog,
  DataTable,
  DetailList,
  Drawer,
  EmptyState,
  ErrorState,
  ListPage,
  Prose,
  SectionHead,
  Stack,
  StatusBadge,
  StatusTabs,
  Tag,
  ValueCompare,
  type Column,
} from "kriedombu-ui"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { commandError, problemCode, retryable } from "../errors.ts"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import {
  overlapRooms,
  suggestionCompare,
  suggestionDone,
  suggestionRan,
} from "../model.ts"
import { useServerPoll } from "../poll.ts"
import {
  navigate,
  pickOf,
  suggestionsHref,
  useSearch,
  type SuggestionTab,
} from "../router.ts"
import type { SessionStore } from "../session.ts"
import {
  commonNotices,
  LiveGate,
  useLiveView,
  type LiveView,
} from "../shell/page.tsx"
import { useDemoHead } from "../shell/demo.ts"
import { suggestionTone } from "../status.ts"
import type {
  AutomationRule,
  OfficeData,
  Suggestion,
  SuggestionApplied,
} from "../types.ts"

const sg = messages.suggestions
/** 제안 · 규칙을 다시 받는 간격 — 실시간 토픽이 없다(A-4와 같은 2초) */
const POLL_MS = 2_000
/** 서버가 먼저 처리된 것으로 알려 준 거절 — 대화상자를 닫고 서버 값으로 다시 그린다(SG-15 · SG-16) */
const SETTLED_CODES = new Set(["SUGGESTION_FINISHED", "RULE_CHANGED"])

type Outcome = {
  readonly id: string
  readonly tone: "success" | "warning" | "info"
  readonly title: string
  readonly text?: string
  readonly part: string
}

export function Suggestions({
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
    title: sg.title,
    description: sg.description,
  })
  if (gate !== null) return gate
  return <SuggestionScreen sessions={sessions} api={api} view={view} />
}

/** 모의 분석 안내 — 가상 운영 데이터(SG-2) · 함께 쓰는 상태(SG-19) · 다시 뜨면(SG-18) */
export function SuggestionsNote() {
  return (
    <Alert tone="info" title={sg.noticeTitle} data-part="suggestions-note">
      <AlertList items={[sg.mockNote, sg.shared, sg.reverts]} />
    </Alert>
  )
}

function SuggestionScreen({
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
  const isAdmin = session?.account.role === "admin"
  const client = useQueryClient()
  const scope = api.scope()
  const search = useSearch()
  const tab: SuggestionTab = pickOf(search, "tab") === "done" ? "done" : "new"
  const selectedId = pickOf(search, "suggestion")

  const suggestions = useSuggestions(api)
  const rules = useRules(api)
  const refetchList = suggestions.refetch
  const refetchRules = rules.refetch
  useServerPoll(view.snap, settled, POLL_MS, refetchList, refetchRules)
  const generation =
    view.snap.mode.kind === "server" ? data?.generation : undefined
  const lastGen = useRef(generation)
  useEffect(() => {
    if (generation === lastGen.current) return
    lastGen.current = generation
    if (generation !== undefined) {
      void refetchList()
      void refetchRules()
    }
  }, [generation, refetchList, refetchRules])

  const [outcome, setOutcome] = useState<Outcome | undefined>(undefined)

  const forbidden =
    suggestions.isError &&
    isApiError(suggestions.error) &&
    suggestions.error.failure.kind === "forbidden"

  const all = suggestions.data?.suggestions
  const fresh = (all ?? []).filter((s) => s.status === "proposed")
  const done = (all ?? []).filter((s) => s.status !== "proposed")
  const rows = tab === "new" ? fresh : done
  const ruleOf = (id: string) => rules.data?.rules.find((r) => r.id === id)
  const selected =
    selectedId === undefined ? undefined : all?.find((s) => s.id === selectedId)
  const closeHref = suggestionsHref(tab)

  // 승인 · 거절 잠금(SG-22 · SG-24) — 운영자 → 로컬 → 동기화 · 끊김
  const lock = !isAdmin
    ? sg.adminOnly
    : local
      ? sg.lockedLocal
      : !settled
        ? sg.lockedSync
        : undefined

  const statusCell = (s: Suggestion) => {
    const tone = s.stale ? "stale" : s.status
    return (
      <StatusBadge tone={suggestionTone(tone)} data-part="suggestion-status">
        {s.stale ? sg.stale : sg.status[s.status]}
      </StatusBadge>
    )
  }
  const titleCell = (s: Suggestion) => (
    <CellLink href={suggestionsHref(tab, s.id)} replace>
      {s.title}
    </CellLink>
  )
  const columns: Column<Suggestion>[] =
    tab === "new"
      ? [
          {
            id: "title",
            label: sg.cols.title,
            isRowHeader: true,
            cell: titleCell,
          },
          {
            id: "period",
            label: sg.cols.period,
            isNowrap: true,
            cell: (s) => sg.period(String(s.periodDays)),
          },
          {
            id: "rule",
            label: sg.cols.rule,
            cell: (s) => ruleOf(s.ruleId)?.name ?? sg.unknownRule,
          },
          {
            id: "status",
            label: sg.cols.status,
            isNowrap: true,
            cell: statusCell,
          },
        ]
      : [
          {
            id: "title",
            label: sg.cols.title,
            isRowHeader: true,
            cell: titleCell,
          },
          {
            id: "result",
            label: sg.cols.result,
            isNowrap: true,
            cell: statusCell,
          },
          {
            id: "who",
            label: sg.cols.who,
            isNowrap: true,
            cell: (s) => suggestionDone(s)?.who ?? "",
          },
          {
            id: "when",
            label: sg.cols.when,
            isNowrap: true,
            cell: (s) => suggestionDone(s)?.when ?? "",
          },
        ]

  const extra = [<SuggestionsNote key="note" />]
  if (!isAdmin && !forbidden)
    extra.push(
      <Alert
        key="admin-only"
        tone="info"
        title={sg.adminOnly}
        description={sg.adminOnlyHint}
        data-part="suggestions-admin-only"
      />
    )
  if (state.generationChanged)
    extra.push(
      <Alert
        key="reverted"
        tone="info"
        title={sg.revertedTitle}
        description={sg.reverted}
        data-part="suggestions-reverted"
      />
    )
  if (local)
    extra.push(
      <Alert
        key="local"
        tone="warning"
        title={sg.lockedLocal}
        data-part="suggestions-locked-local"
      />
    )
  else if (offline)
    extra.push(
      <Alert
        key="paused"
        tone="warning"
        title={sg.listPaused}
        data-part="suggestions-paused"
      />
    )
  // 결과 얼럿 — 서랍이 그 제안으로 열려 있으면 서랍 안에(덮인 페이지 notice는 보이지 않음), 아니면 페이지 notice에
  const outcomeAlert = (o: Outcome) => (
    <Alert
      key="outcome"
      tone={o.tone}
      title={o.title}
      {...(o.text === undefined ? {} : { description: o.text })}
      live="status"
      data-part={o.part}
    />
  )
  if (outcome !== undefined && outcome.id !== selected?.id)
    extra.push(outcomeAlert(outcome))

  const tabs = (
    <StatusTabs
      label={sg.tabsLabel}
      items={[
        {
          label: sg.tabNew,
          href: suggestionsHref("new"),
          isCurrent: tab === "new",
          ...(all === undefined ? {} : { count: fresh.length }),
        },
        {
          label: sg.tabDone,
          href: suggestionsHref("done"),
          isCurrent: tab === "done",
          ...(all === undefined ? {} : { count: done.length }),
        },
      ]}
      data-part="suggestion-tabs"
    />
  )

  const body = forbidden ? (
    <ErrorState
      variant="card"
      level={2}
      title={sg.forbiddenTitle}
      description={sg.forbidden}
      data-part="suggestions-forbidden"
    />
  ) : suggestions.isError && all === undefined ? (
    <ErrorState
      variant="card"
      level={2}
      title={sg.loadFailedTitle}
      description={sg.loadFailed}
      retryLabel={sg.retry}
      onRetry={() => suggestions.refetch()}
      data-part="suggestions-failed"
    />
  ) : suggestions.isPending || (rules.isPending && !rules.isError) ? (
    // 처음 받는 동안 — 표 스켈레톤 행 · 읽는 글은 화면 글 「제안을 불러오는 중입니다」(SG-21 · loadingLabel — 장부 K-10).
    // 바꿀 규칙 이름 · 지금 값이 규칙 목록에서 오므로 둘 다 올 때까지
    <DataTable
      label={sg.listLabel}
      columns={columns}
      rows={[]}
      isLoading
      loadingLabel={sg.loading}
      narrow="list"
      data-part="suggestions-loading"
    />
  ) : (
    <Stack gap="item">
      {tabs}
      {rows.length === 0 ? (
        <EmptyState
          variant="card"
          title={tab === "new" ? sg.empty : sg.emptyDone}
          description={tab === "new" ? sg.emptyHint : sg.emptyDoneHint}
          level={2}
          data-part="suggestions-empty"
        />
      ) : (
        <DataTable
          label={sg.listLabel}
          columns={columns}
          rows={rows}
          narrow="list"
          data-part="suggestions-table"
        />
      )}
    </Stack>
  )

  return (
    <ListPage
      width="full"
      {...demo({ title: sg.title, description: sg.description })}
      notice={commonNotices(view, session, extra)}
    >
      {body}
      {selected !== undefined && !suggestions.isPending && !rules.isPending && (
        <SuggestionDrawer
          key={selected.id}
          api={api}
          suggestion={selected}
          rule={ruleOf(selected.ruleId)}
          data={data}
          lock={lock}
          outcome={
            outcome?.id === selected.id ? outcomeAlert(outcome) : undefined
          }
          onClose={() => {
            setOutcome(undefined)
            navigate(closeHref, { replace: true })
          }}
          onOutcome={setOutcome}
          onApplied={(r) => {
            // 응답의 제안 · 규칙으로 곧바로 그린다(다시 받기를 기다리지 않음 · 응답 전에는 그리지 않음)
            client.setQueryData<SuggestionList>(
              queryKeys.suggestions(scope),
              (old) =>
                old === undefined
                  ? old
                  : {
                      ...old,
                      suggestions: old.suggestions.map((s) =>
                        s.id === r.suggestion.id ? r.suggestion : s
                      ),
                    }
            )
            client.setQueryData<RuleList>(queryKeys.rules(scope), (old) =>
              old === undefined
                ? old
                : {
                    ...old,
                    rules: old.rules.map((x) =>
                      x.id === r.rule.id ? r.rule : x
                    ),
                  }
            )
          }}
          onRejected={(s) =>
            client.setQueryData<SuggestionList>(
              queryKeys.suggestions(scope),
              (old) =>
                old === undefined
                  ? old
                  : {
                      ...old,
                      suggestions: old.suggestions.map((x) =>
                        x.id === s.id ? s : x
                      ),
                    }
            )
          }
        />
      )}
    </ListPage>
  )
}

/** 상세 서랍(A-6.2) — 모의 표시 · 제목 · 근거 수치 · 전후 비교 · 처리 결과 · 결정 줄(승인 · 거절 — A-6.3 확인 대화상자) */
function SuggestionDrawer({
  api,
  suggestion: s,
  rule,
  data,
  lock,
  outcome,
  onClose,
  onOutcome,
  onApplied,
  onRejected,
}: {
  readonly api: ApiClient
  readonly suggestion: Suggestion
  readonly rule: AutomationRule | undefined
  readonly data: OfficeData | undefined
  readonly lock: string | undefined
  readonly outcome: React.ReactNode
  readonly onClose: () => void
  readonly onOutcome: (o: Outcome | undefined) => void
  readonly onApplied: (r: SuggestionApplied) => void
  readonly onRejected: (s: Suggestion) => void
}) {
  const approve = useApproveSuggestion(api)
  const reject = useRejectSuggestion(api)
  const [ask, setAsk] = useState<"approve" | "reject" | undefined>(undefined)
  // 결과를 모르는 실패 뒤 같은 동작이면 같은 키로(SG-14 — 서버가 이미 적용했을 수 있다)
  const failed = useRef<"approve" | "reject" | undefined>(undefined)
  // 처리 뒤 초점이 갈 곳 — 승인 · 거절 단추(대화상자를 연 단추)는 처리와 함께 사라진다. kriedombu-ui 확인 대화상자의
  // returnFocus(「연 버튼이 사라졌을 때 포커스가 갈 위치」)로 서랍 맨 위 결과 글을 준다. 주지 않으면 서랍 밖으로 떨어져
  // Escape가 서랍에 닿지 않는다(firefox · webkit — 흐름 시험 18이 닫기 전마다 봄)
  const outcomeRef = useRef<HTMLDivElement>(null)
  const open = s.status === "proposed"
  const compare = suggestionCompare(s, rule, data)
  const doneInfo = suggestionDone(s)
  const ran = suggestionRan(s, rule)

  /** 409 — 다른 관리자가 먼저 처리 · 제안 뒤 규칙이 바뀜: 대화상자를 닫고 훅이 다시 받은 서버 값으로 그린다 */
  const settledByServer = (e: unknown): boolean => {
    const code = problemCode(e)
    if (code === "SUGGESTION_FINISHED") {
      onOutcome({
        id: s.id,
        tone: "info",
        title: sg.finishedTitle,
        text: sg.finished,
        part: "suggestion-finished",
      })
      return true
    }
    if (code === "RULE_CHANGED") {
      onOutcome({
        id: s.id,
        tone: "warning",
        title: sg.changedTitle,
        text: sg.changed,
        part: "suggestion-changed",
      })
      return true
    }
    return false
  }

  const doApprove = async () => {
    onOutcome(undefined)
    try {
      const again = failed.current === "approve" && retryable(approve.error)
      const r = again
        ? await approve.retry()
        : await approve.submit({ id: s.id })
      failed.current = undefined
      onApplied(r)
      onOutcome(
        r.overlaps.length > 0
          ? {
              id: s.id,
              tone: "warning",
              title: sg.appliedOverlap(overlapRooms(r.overlaps, data)),
              text: sg.appliedOverlapHint,
              part: "suggestion-applied-overlap",
            }
          : {
              id: s.id,
              tone: "success",
              title: sg.applied,
              part: "suggestion-applied",
            }
      )
    } catch (e) {
      if (settledByServer(e)) return
      failed.current = "approve"
      throw e
    }
  }

  const doReject = async () => {
    onOutcome(undefined)
    try {
      const again = failed.current === "reject" && retryable(reject.error)
      const r = again ? await reject.retry() : await reject.submit({ id: s.id })
      failed.current = undefined
      onRejected(r)
      onOutcome({
        id: s.id,
        tone: "success",
        title: sg.rejected,
        part: "suggestion-rejected",
      })
    } catch (e) {
      if (settledByServer(e)) return
      failed.current = "reject"
      throw e
    }
  }

  const dialogError = (
    e: unknown,
    title: string,
    detail: string
  ): ReturnType<typeof commandError> =>
    SETTLED_CODES.has(problemCode(e) ?? "")
      ? null
      : commandError(isApiError(e) ? e : null, title, detail)

  return (
    <Drawer
      isOpen
      onOpenChange={(v) => {
        if (!v) onClose()
      }}
      placement="right"
      // 넓은 상세 Drawer(640 · 좁은 화면 85% — 장부 K-23 길 A) — 전후 비교 칸 넷이 옆으로 밀리지 않음(K-22)
      size="wide"
      // Drawer를 연 표 줄이 처리로 다른 탭에 옮겨 사라지면 갈 곳 — 그 제안의 줄 링크가 남았으면 그것, 아니면 지금 탭(v0.13.0 returnFocus — 장부 K-21).
      // 닫는 때 찾도록 getter(연 때의 줄은 처리 뒤 사라짐)
      returnFocus={{
        get current() {
          return listFocusOf(s.id)
        },
      }}
      title={sg.detailTitle}
      closeLabel={sg.close}
      footer={
        open ? (
          <ButtonGroup>
            <Button
              isDisabled={lock !== undefined || s.stale}
              onPress={() => setAsk("approve")}
              data-part="suggestion-approve"
            >
              {sg.approve}
            </Button>
            <Button
              variant="outline"
              isDisabled={lock !== undefined}
              onPress={() => setAsk("reject")}
              data-part="suggestion-reject"
            >
              {sg.reject}
            </Button>
          </ButtonGroup>
        ) : undefined
      }
      data-part="suggestion-drawer"
      data-suggestion={s.id}
    >
      <Stack gap="item">
        {outcome !== undefined && (
          <div ref={outcomeRef} tabIndex={-1} data-part="suggestion-outcome">
            {outcome}
          </div>
        )}
        <Tag data-part="suggestion-mock">{sg.mock}</Tag>
        <Prose>
          <p data-part="suggestion-title">{s.title}</p>
        </Prose>
        {open && s.stale && (
          <Alert
            tone="warning"
            title={sg.staleTitle}
            description={sg.staleHint}
            data-part="suggestion-stale"
          />
        )}
        {doneInfo !== undefined && (
          <DetailList
            items={[
              {
                key: "done",
                label: sg.cols.result,
                value: sg.doneBy(doneInfo.result, doneInfo.who, doneInfo.when),
              },
              ...(s.status === "applied"
                ? [
                    {
                      key: "ran",
                      label: sg.ranLabel,
                      value:
                        ran === undefined ? sg.notRanYet : sg.ranApplied(ran),
                    },
                  ]
                : []),
            ]}
            data-part="suggestion-done"
          />
        )}
        {/* 창 안 Panel은 v0.12.0부터 평평한 칸 — 머리 + 목록으로(장부 K-23 길 A) */}
        <Stack gap="tight" data-part="suggestion-evidence">
          <SectionHead
            title={`${sg.evidenceLabel} · ${sg.evidenceNote}`}
            level={3}
          />
          <DetailList
            items={[
              {
                key: "period",
                label: sg.cols.period,
                value: sg.period(String(s.periodDays)),
              },
              ...s.evidence.map((e, i) => ({
                key: `e${i}`,
                label: e.label,
                value: sg.evidenceValue(String(e.value), e.unit),
              })),
            ]}
          />
        </Stack>
        {/* 계산 방식 — 계산하지 않고 방식만 밝힘(SG-32 · D-097) */}
        <Stack gap="tight" data-part="suggestion-method">
          <SectionHead
            title={`${sg.methodLabel} · ${sg.methodNote}`}
            level={3}
          />
          <DetailList
            items={[
              ...(["input", "calc", "threshold", "output"] as const).map(
                (k) => ({
                  key: k,
                  label: sg.methodRows[k],
                  value: sg.method[s.change.field][k],
                })
              ),
              {
                key: "common",
                label: sg.methodRows.common,
                value: sg.methodCommon,
              },
            ]}
          />
        </Stack>
        <ValueCompare
          label={sg.compareLabel}
          leftLabel={compare.leftLabel}
          rightLabel={compare.rightLabel}
          items={compare.items}
          data-part="suggestion-compare"
        />
        {open && lock !== undefined && (
          <Prose>
            <p data-part="suggestion-lock-reason">{lock}</p>
          </Prose>
        )}
      </Stack>
      <ConfirmDialog
        isOpen={ask === "approve"}
        onOpenChange={(v) => {
          if (!v) setAsk(undefined)
        }}
        title={sg.approveAsk}
        notes={sg.approveNotes}
        action={sg.approveAction}
        pendingLabel={sg.approvePending}
        cancel={sg.cancel}
        tone="primary"
        onConfirm={doApprove}
        error={dialogError(approve.error, sg.applyFailed, sg.applyFailedDetail)}
        returnFocus={outcomeRef}
        data-part="approve-dialog"
      />
      <ConfirmDialog
        isOpen={ask === "reject"}
        onOpenChange={(v) => {
          if (!v) setAsk(undefined)
        }}
        title={sg.rejectAsk}
        notes={sg.rejectNotes}
        action={sg.rejectAction}
        pendingLabel={sg.rejectPending}
        cancel={sg.cancel}
        tone="danger"
        onConfirm={doReject}
        error={dialogError(
          reject.error,
          sg.rejectFailed,
          sg.rejectFailedDetail
        )}
        returnFocus={outcomeRef}
        data-part="reject-dialog"
      />
    </Drawer>
  )
}

/** 서랍을 닫은 뒤 초점 자리 — 그 제안의 제목 링크(보이는 것 — 좁은 폭은 카드) · 없으면 지금 탭 */
function listFocusOf(id: string): HTMLElement | null {
  const links = document.querySelectorAll<HTMLElement>(
    `[data-part="suggestions-table"] a[href*="suggestion=${encodeURIComponent(id)}"]`
  )
  for (const a of links) if (a.checkVisibility()) return a
  return document.querySelector<HTMLElement>(
    '[data-part="suggestion-tabs"] a[aria-current="page"]'
  )
}
