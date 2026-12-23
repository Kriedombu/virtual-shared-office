// 화면 A-4 자동화 규칙 목록 — AdminFrame + ListPage(화면 정리 A-4 · 와이어프레임 ⑫ · 판정 표 18 AR-1 · AR-26 · AR-28-AR-33)
// 머리: 제목 · 설명 한 줄 · 주요 액션 「규칙 만들기」(→ A-5) / notice: 공통 줄 → 규칙 안내(함께 씀 · 서버가 잠들면 · 다시 뜨면) → 상태 줄
// 본문: 이름 검색 · 개수 → 표(이름 링크 → A-5 · 조건 · 동작 · 대상 · 마지막 실행 · 켜짐 스위치 — 행 끝). 좁으면(부모 400 아래) 표가 카드 목록
// 켜고 끔(AR-32): 누르면 곧 서버에 · 서버 응답 뒤에만 켜짐으로 그린다(낙관적으로 먼저 그리지 않음 — 응답의 규칙으로 목록을 바꿈)
// 관리자 · 운영자 모두 쓴다(core canManageRules — AR-5). 서버가 403이면 목록 자리에 거절 · 켜고 끔 잠금(AR-31 — 로컬로 넘어가지 않음)
import { useQueryClient } from "@tanstack/react-query"
import { isApiError, queryKeys, type ApiClient, type RuleList } from "@vso/api"
import { useRules, useSetRuleEnabled } from "@vso/api/hooks"
import {
  Alert,
  AlertList,
  ButtonLink,
  CellLink,
  DataTable,
  EmptyState,
  ErrorState,
  ListPage,
  notify,
  SearchField,
  Stack,
  Switch,
  type Column,
} from "kriedombu-ui"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import { commandError, problemCode } from "../errors.ts"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import {
  ruleActionText,
  ruleConditionText,
  ruleRunText,
  ruleTargetText,
} from "../model.ts"
import { useServerPoll } from "../poll.ts"
import { ruleHref } from "../router.ts"
import type { SessionStore } from "../session.ts"
import {
  commonNotices,
  LiveGate,
  useLiveView,
  type LiveView,
} from "../shell/page.tsx"
import { useDemoHead } from "../shell/demo.ts"
import type { AutomationRule } from "../types.ts"

const ru = messages.rules
/** 「마지막 실행」을 다시 받는 간격 — 실행 기록은 REST에만 있다(A-1 · A-2와 같은 2초) */
const POLL_MS = 2_000

export function Rules({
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
    title: ru.title,
    description: ru.description,
  })
  if (gate !== null) return gate
  return <RuleListScreen sessions={sessions} api={api} view={view} />
}

/** 규칙 안내 — 함께 쓰는 상태(AR-26) · 서버가 잠들면(플랜 440행) · 다시 뜨면(사람이 정할 것 10번) */
export function RulesNote() {
  return (
    <Alert tone="info" title={ru.noticeTitle} data-part="rules-note">
      <AlertList items={[ru.shared, ru.sleeps, ru.reverts]} />
    </Alert>
  )
}

function RuleListScreen({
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
  const client = useQueryClient()
  const scope = api.scope()
  const rules = useRules(api)
  const { refetch } = rules
  // 「마지막 실행」은 서버 실행 기록 — 맞춰져 있는 동안만 다시 받는다(끊긴 동안은 멈춤 — AR-33 · 숨긴 탭은 poll.ts가 멈춤)
  useServerPoll(view.snap, settled, POLL_MS, refetch)
  // 세대가 바뀌면(처음 상태로 · 다시 뜸) 곧바로 다시 받는다 — 규칙이 시드로 돌아감(AR-33)
  const generation =
    view.snap.mode.kind === "server" ? data?.generation : undefined
  const lastGen = useRef(generation)
  useEffect(() => {
    if (generation === lastGen.current) return
    lastGen.current = generation
    if (generation !== undefined) void refetch()
  }, [generation, refetch])

  const toggle = useSetRuleEnabled(api)
  const [pendingId, setPendingId] = useState<string | undefined>(undefined)
  const [query, setQuery] = useState("")

  const forbidden =
    rules.isError &&
    isApiError(rules.error) &&
    rules.error.failure.kind === "forbidden"

  const setEnabled = async (rule: AutomationRule, enabled: boolean) => {
    setPendingId(rule.id)
    try {
      const next = await toggle.submit({
        id: rule.id,
        body: { revision: rule.revision, enabled },
      })
      // 서버가 돌려준 규칙으로 곧바로 그린다(다시 받기를 기다리지 않음 · 응답 전에는 그리지 않음 — AR-32)
      client.setQueryData<RuleList>(queryKeys.rules(scope), (old) =>
        old === undefined
          ? old
          : {
              ...old,
              rules: old.rules.map((r) => (r.id === next.id ? next : r)),
            }
      )
      if (next.enabled)
        notify.success(ru.turnedOn, { description: ru.turnedOnWarn })
      else notify.success(ru.turnedOff)
    } catch (e) {
      // 409 — 다른 사람이 먼저 고침: 훅이 목록을 다시 받아 서버 값으로 그린다(AR-10)
      if (problemCode(e) === "RULE_CHANGED")
        notify.danger(ru.changedTitle, { description: ru.changed })
      else {
        const err = commandError(
          isApiError(e) ? e : null,
          ru.toggleFailed,
          ru.toggleFailedDetail
        )
        notify.danger(err?.title ?? ru.toggleFailed, {
          description: err?.detail ?? ru.toggleFailedDetail,
        })
      }
    } finally {
      setPendingId(undefined)
    }
  }

  const list = rules.data?.rules
  const q = query.trim()
  const rows: readonly AutomationRule[] = (list ?? []).filter(
    (r) => q === "" || r.name.includes(q)
  )
  // 켜고 끔 잠금 — 로컬 시뮬레이션(AR-33 · 로컬에서 켠 규칙이 서버로 가는 것처럼 보이지 않음) · 거절(AR-31)
  const lockSwitch = local || forbidden

  const columns: Column<AutomationRule>[] = [
    {
      id: "name",
      label: ru.cols.name,
      isRowHeader: true,
      cell: (r) => <CellLink href={ruleHref(r.id)}>{r.name}</CellLink>,
    },
    {
      id: "condition",
      label: ru.cols.condition,
      cell: (r) => ruleConditionText(r),
    },
    { id: "action", label: ru.cols.action, cell: (r) => ruleActionText(r) },
    {
      id: "target",
      label: ru.cols.target,
      cell: (r) => ruleTargetText(r, data),
    },
    {
      id: "lastRun",
      label: ru.cols.lastRun,
      cell: (r) => ruleRunText(r.lastRun, r.power),
    },
    {
      id: "enabled",
      label: ru.cols.enabled,
      // 스위치만 — 이름은 aria-label(열 머리 「켜짐」이 이미 보이는 이름 · v0.13.0 Switch children 선택 — 장부 C-61)
      cell: (r) => (
        <Switch
          isSelected={r.enabled}
          onChange={(v) => void setEnabled(r, v)}
          isPending={pendingId === r.id}
          isDisabled={lockSwitch}
          aria-label={ru.switchName(r.name)}
          data-part="rule-switch"
          data-rule={r.id}
        />
      ),
    },
  ]

  const extra = [<RulesNote key="rules" />]
  if (state.generationChanged)
    extra.push(
      <Alert
        key="reverted"
        tone="info"
        title={ru.revertedTitle}
        description={ru.reverted}
        data-part="rules-reverted"
      />
    )
  if (local)
    extra.push(
      <Alert
        key="local"
        tone="warning"
        title={ru.lockedLocal}
        data-part="rules-locked-local"
      />
    )
  else if (offline)
    extra.push(
      <Alert
        key="paused"
        tone="warning"
        title={ru.lastRunPaused}
        data-part="rules-paused"
      />
    )

  const body = forbidden ? (
    <ErrorState
      variant="card"
      level={2}
      title={ru.forbiddenTitle}
      description={ru.forbidden}
      data-part="rules-forbidden"
    />
  ) : rules.isError && list === undefined ? (
    <ErrorState
      variant="card"
      level={2}
      title={ru.loadFailedTitle}
      description={ru.loadFailed}
      retryLabel={ru.retry}
      onRetry={() => rules.refetch()}
      data-part="rules-failed"
    />
  ) : rules.isPending ? (
    // 처음 받는 동안 — 표 스켈레톤 행 · 읽는 글은 화면 글 「규칙을 불러오는 중입니다」(loadingLabel — 장부 K-10)
    <DataTable
      label={ru.listLabel}
      columns={columns}
      rows={[]}
      isLoading
      loadingLabel={ru.loading}
      narrow="list"
      data-part="rules-loading"
    />
  ) : list !== undefined && list.length === 0 ? (
    <EmptyState
      variant="card"
      title={ru.empty}
      description={ru.emptyHint}
      level={2}
      actions={<ButtonLink href={ruleHref()}>{ru.create}</ButtonLink>}
      data-part="rules-empty"
    />
  ) : (
    <Stack gap="item">
      <SearchField
        label={ru.searchLabel}
        placeholder={ru.searchPlaceholder}
        value={query}
        onSearch={(v) => setQuery(v)}
        resultText={ru.count(rows.length)}
        showResult
        data-part="rules-search"
      />
      <DataTable
        label={ru.listLabel}
        columns={columns}
        rows={rows}
        narrow="list"
        empty={<EmptyState variant="line" title={ru.noMatch} />}
        data-part="rules-table"
      />
    </Stack>
  )

  return (
    <ListPage
      width="full"
      {...demo({ title: ru.title, description: ru.description })}
      primaryAction={
        forbidden ? undefined : { label: ru.create, href: ruleHref() }
      }
      notice={commonNotices(view, session, extra)}
    >
      {body}
    </ListPage>
  )
}
