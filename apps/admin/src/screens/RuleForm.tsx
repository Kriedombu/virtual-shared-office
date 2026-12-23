// 화면 A-5 자동화 규칙 만들기 · 고치기 — AdminFrame + FormPage(한 열 · 저장은 아래 — 와이어프레임 ⑬ · 판정 표 18 AR-34-AR-39)
// 차례: 이름(1-40자) → 「언제」 조건 종류(영업 시작 시간 · 재실 0명이 이어지면) + 시각 칸 · 분 칸 → 「무엇을」 동작(조건이 정함 — 글만) · 대상 방 · 기기 종류 → 취소 · 저장
// 검사는 core checkRuleInput 한 곳(서버와 같은 검사 — AR-4). 서버 400 errors[]도 같은 칸 · 같은 오류 요약에(AR-11 · AR-35)
// 고치기: 고치기 전에 받은 수정 순번을 실어 보낸다 — 다르면 409(목록을 다시 받아 서버 값으로 다시 그림 · AR-10) · 없으면 404(AR-37)
// 다시 맞추는 중 · 세대 바뀜에도 고치던 값은 지우지 않는다(AR-37) · 로컬 시뮬레이션은 저장 잠금(AR-38) · 고친 값이 있으면 떠날 때 묻는다(AR-39)
// 결과를 모르는 실패(끊김 · 시간 초과 · 5xx) 뒤 값을 바꾸지 않고 다시 저장하면 같은 Idempotency-Key로 다시 보낸다(AR-9)
// 거절 · 받기 실패 · 없는 규칙은 본문 바탕 위 상자라 ErrorState card(v0.12.0 — 장부 K-5 · D-072)
import { useQueryClient } from "@tanstack/react-query"
import { isApiError, queryKeys, type ApiClient, type RuleInput } from "@vso/api"
import { useCreateRule, useRules, useUpdateRule } from "@vso/api/hooks"
import {
  checkRuleInput,
  RULE_DEVICE_KINDS,
  RULE_NAME_MAX,
  type RuleConditionKind,
} from "@vso/core"
import { roomNameOf } from "@vso/realtime"
import {
  Alert,
  ButtonLink,
  CheckboxGroup,
  ErrorState,
  ErrorSummary,
  Field,
  FormPage,
  FormSection,
  notify,
  Prose,
  RadioGroup,
  SetCrumb,
  Skeleton,
  SkeletonGroup,
  Stack,
  TimeField,
  useLeaveGuard,
  type ErrorSummaryItem,
  type PageAction,
} from "kriedombu-ui"
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type ReactNode,
} from "react"
import { commandError, fieldErrors, problemCode, retryable } from "../errors.ts"
import type { Live } from "../live.ts"
import { messages } from "../messages.ts"
import { ruleFieldMessages } from "../model.ts"
import { paths } from "../router.ts"
import type { SessionStore } from "../session.ts"
import {
  commonNotices,
  LiveGate,
  useLiveView,
  type LiveView,
} from "../shell/page.tsx"
import { useDemoHead } from "../shell/demo.ts"
import type { AutomationRule } from "../types.ts"
import { RulesNote } from "./Rules.tsx"

const ru = messages.rules

/** 칸 이름(본문 · 서버 errors[]의 field) → 칸 앵커 · 이름 */
const FIELDS = {
  name: { id: "rule-name", label: ru.nameField },
  condition: { id: "rule-condition", label: ru.conditionField },
  "condition.time": { id: "rule-time", label: ru.timeField },
  "condition.minutes": { id: "rule-minutes", label: ru.minutesField },
  roomIds: { id: "rule-rooms", label: ru.roomsField },
  kinds: { id: "rule-kinds", label: ru.kindsField },
} as const
type FieldKey = keyof typeof FIELDS
const FIELD_ORDER = Object.keys(FIELDS) as FieldKey[]

/** 양식 값 — 칸에 든 글 그대로(분은 글 — 비거나 수가 아니면 검사가 칸 오류로) */
type Draft = {
  readonly name: string
  readonly kind: RuleConditionKind
  readonly time: string
  readonly minutes: string
  readonly roomIds: readonly string[]
  readonly kinds: readonly string[]
}

const EMPTY: Draft = {
  name: "",
  kind: "openingTime",
  time: "",
  minutes: "",
  roomIds: [],
  kinds: [],
}

function draftOf(rule: AutomationRule): Draft {
  const c = rule.condition
  return {
    name: rule.name,
    kind: c.kind,
    time: c.kind === "openingTime" ? c.time : "",
    minutes: c.kind === "emptyFor" ? String(c.minutes) : "",
    roomIds: [...rule.roomIds],
    kinds: [...rule.kinds],
  }
}

/** 보낼 본문 — 고르지 않은 조건의 칸은 싣지 않는다 */
function bodyOf(d: Draft): unknown {
  const minutes = /^\d+$/.test(d.minutes.trim())
    ? Number(d.minutes.trim())
    : d.minutes
  return {
    name: d.name,
    condition:
      d.kind === "openingTime"
        ? { kind: "openingTime", time: d.time }
        : { kind: "emptyFor", minutes },
    roomIds: [...d.roomIds],
    kinds: [...d.kinds],
  }
}

const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b)

export function RuleForm({
  live,
  sessions,
  api,
  ruleId,
}: {
  readonly live: Live
  readonly sessions: SessionStore
  readonly api: ApiClient
  /** 고칠 규칙(주소 `?rule=`) — 없으면 만들기 */
  readonly ruleId: string | undefined
}) {
  const view = useLiveView(live)
  const title = ruleId === undefined ? ru.newTitle : ru.editTitle
  const gate = LiveGate({
    live,
    sessions,
    view,
    title,
    description: ru.formDescription,
  })
  if (gate !== null) return gate
  return (
    <RuleFormScreen sessions={sessions} api={api} view={view} ruleId={ruleId} />
  )
}

function RuleFormScreen({
  sessions,
  api,
  view,
  ruleId,
}: {
  readonly sessions: SessionStore
  readonly api: ApiClient
  readonly view: LiveView
  readonly ruleId: string | undefined
}) {
  const session = useSyncExternalStore(sessions.subscribe, sessions.get)
  const rules = useRules(api)
  const demo = useDemoHead()
  // 409 뒤 서버 값으로 다시 그릴 때마다 오른다 — 양식을 새로 붙인다(AR-10)
  const [epoch, setEpoch] = useState(0)
  // 한 번 연 규칙 — 저장 뒤 목록을 다시 받아 그 규칙이 없어져도(다시 떠 시드로 · 404) 양식을 떼지 않는다:
  // 고치던 값은 그대로 두고 404는 양식 위 얼럿으로(AR-37). 처음부터 없는 규칙만 「그 규칙이 없습니다」 화면
  const found = rules.data?.rules.find((r) => r.id === ruleId)
  const [opened, setOpened] = useState<AutomationRule | undefined>(undefined)
  if (found !== undefined && found !== opened) setOpened(found)
  const title = ruleId === undefined ? ru.newTitle : ru.editTitle
  const header = { title, description: ru.formDescription }
  const notices = (extra: readonly ReactNode[] = []) =>
    commonNotices(view, session, [<RulesNote key="rules" />, ...extra])

  const forbidden =
    rules.isError &&
    isApiError(rules.error) &&
    rules.error.failure.kind === "forbidden"
  if (forbidden)
    return (
      <FormPage layout="one" {...demo(header)} notice={notices()}>
        <ErrorState
          variant="card"
          level={2}
          title={ru.forbiddenTitle}
          description={ru.forbidden}
          data-part="rules-forbidden"
        />
      </FormPage>
    )

  if (ruleId === undefined)
    return (
      <Editor
        key="new"
        api={api}
        view={view}
        notices={notices}
        rule={undefined}
        conflict={false}
        onConflict={() => Promise.resolve()}
      />
    )

  const list = rules.data?.rules
  if (list === undefined)
    return rules.isError ? (
      <FormPage layout="one" {...demo(header)} notice={notices()}>
        <ErrorState
          variant="card"
          level={2}
          title={ru.loadFailedTitle}
          description={ru.loadFailed}
          retryLabel={ru.retry}
          onRetry={() => rules.refetch()}
          data-part="rules-failed"
        />
      </FormPage>
    ) : (
      <FormPage
        layout="one"
        {...demo(header)}
        notice={notices()}
        loading={{ label: ru.formLoading, "data-part": "rule-loading" }}
      >
        <Skeleton lines={6} />
      </FormPage>
    )
  const rule = found ?? opened
  if (rule === undefined)
    return (
      <FormPage layout="one" {...demo(header)} notice={notices()}>
        <ErrorState
          variant="card"
          level={2}
          title={ru.notFoundTitle}
          description={ru.notFound}
          actions={
            <ButtonLink href={paths.rules} variant="outline">
              {ru.toList}
            </ButtonLink>
          }
          data-part="rule-not-found"
        />
      </FormPage>
    )
  return (
    <Editor
      key={`${rule.id}:${epoch}`}
      api={api}
      view={view}
      notices={notices}
      rule={rule}
      conflict={epoch > 0}
      onConflict={async () => {
        await rules.refetch()
        setEpoch((n) => n + 1)
      }}
    />
  )
}

function Editor({
  api,
  view,
  notices,
  rule,
  conflict,
  onConflict,
}: {
  readonly api: ApiClient
  readonly view: LiveView
  readonly notices: (extra?: readonly ReactNode[]) => ReactNode
  /** 고칠 규칙 — 없으면 만들기 */
  readonly rule: AutomationRule | undefined
  /** 다른 사람이 먼저 고쳐 서버 값으로 다시 채운 양식(AR-10) */
  readonly conflict: boolean
  readonly onConflict: () => Promise<void>
}) {
  const { data, local, state } = view
  const client = useQueryClient()
  const demo = useDemoHead()
  const scope = api.scope()
  const create = useCreateRule(api)
  const update = useUpdateRule(api)
  const [initial] = useState<Draft>(() =>
    rule === undefined ? EMPTY : draftOf(rule)
  )
  // 고치기 시작한 수정 순번 — 저장에 싣는다. 그 사이 목록을 다시 받아도(주기 · 세대 바뀜) 바꾸지 않는다:
  // 다른 사람이 먼저 고쳤거나 서버가 다시 떠 시드로 돌아갔으면 서버가 409로 알린다(AR-10 · AR-37)
  const [baseRevision] = useState(() => rule?.revision)
  const [draft, setDraft] = useState<Draft>(initial)
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({})
  const [problem, setProblem] = useState<
    { readonly title: string; readonly detail: string } | undefined
  >(undefined)
  const [pending, setPending] = useState(false)
  // 결과를 모르는 실패 뒤의 본문 — 같은 본문이면 같은 키로 다시(AR-9)
  const failedBody = useRef<string | undefined>(undefined)
  const summary = useRef<HTMLDivElement>(null)
  const [focusSummary, setFocusSummary] = useState(0)
  useEffect(() => {
    if (focusSummary > 0) summary.current?.focus()
  }, [focusSummary])

  const guard = useLeaveGuard({ isDirty: !same(draft, initial) })
  const set = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }))
    if (problem !== undefined) setProblem(undefined)
  }

  // 방 보기 — 서버 방 차례 · 이름(내부 ID를 보이지 않음). 받기 전이면 고른 방만
  const roomIds =
    data === undefined ? [...draft.roomIds] : [...data.rooms.keys()]
  const roomOptions = roomIds.map((id) => ({
    value: id,
    label: roomNameOf(data, id, messages.unknownRoom),
  }))
  const kindOptions = RULE_DEVICE_KINDS.map((k) => ({
    value: k,
    label: ru.kinds[k],
  }))

  const fail = (next: Readonly<Record<string, string>>) => {
    setErrors(next)
    setFocusSummary((n) => n + 1)
  }

  const save = async () => {
    const body = bodyOf(draft)
    const known = new Set(
      data === undefined ? draft.roomIds : [...data.rooms.keys()]
    )
    const checked = checkRuleInput(body, known)
    if (!checked.ok) {
      fail(ruleFieldMessages(checked.errors))
      return
    }
    setErrors({})
    setProblem(undefined)
    // core 검사 결과(읽기 전용 배열) → 계약 본문
    const input: RuleInput = {
      ...checked.input,
      condition: { ...checked.input.condition },
      roomIds: [...checked.input.roomIds],
      kinds: [...checked.input.kinds],
    }
    const json = JSON.stringify(input)
    const again = failedBody.current === json
    setPending(true)
    try {
      if (rule === undefined) {
        if (again) await create.retry()
        else await create.submit(input)
        notify.success(ru.created, { description: ru.createdWarn })
      } else {
        const rulePatch = { ...input, revision: baseRevision ?? rule.revision }
        if (again) await update.retry()
        else await update.submit({ id: rule.id, rule: rulePatch })
        notify.success(ru.saved, { description: ru.savedWarn })
      }
      failedBody.current = undefined
      // 목록을 서버 값으로 받은 뒤 A-4로(AR-34 — 저장 뒤 A-4 값 · 수정 순번이 응답과 같음)
      await client.refetchQueries({ queryKey: queryKeys.rules(scope) })
      guard.done(paths.rules)
    } catch (e) {
      failedBody.current = retryable(e) ? json : undefined
      const code = problemCode(e)
      if (code === "RULE_CHANGED") {
        await onConflict()
        return
      }
      if (code === "BAD_RULE") {
        fail(fieldErrors(e))
        return
      }
      if (code === "NOT_FOUND") {
        setProblem({ title: ru.notFoundTitle, detail: ru.notFound })
        return
      }
      if (isApiError(e) && e.failure.kind === "forbidden") {
        setProblem({ title: ru.forbiddenTitle, detail: ru.forbidden })
        return
      }
      const err = commandError(
        isApiError(e) ? e : null,
        ru.saveFailed,
        ru.saveFailedDetail
      )
      setProblem(
        err === null
          ? { title: ru.saveFailed, detail: ru.saveFailedDetail }
          : {
              title: err.title,
              detail: retryable(e) ? ru.saveFailedDetail : err.detail,
            }
      )
    } finally {
      setPending(false)
    }
  }

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (local || pending) return
    void save()
  }

  const items: ErrorSummaryItem[] = FIELD_ORDER.flatMap((k) => {
    const message = errors[k]
    return message === undefined
      ? []
      : [
          {
            key: k,
            label: FIELDS[k].label,
            message,
            href: `#${FIELDS[k].id}`,
          },
        ]
  })

  const extra: ReactNode[] = []
  if (conflict)
    extra.push(
      <Alert
        key="conflict"
        tone="warning"
        title={ru.changedTitle}
        description={ru.changed}
        live="alert"
        data-part="rule-conflict"
      />
    )
  if (state.generationChanged)
    extra.push(
      <Alert
        key="reverted"
        tone="info"
        title={ru.formReverted}
        description={ru.formRevertedDetail}
        data-part="rule-reverted"
      />
    )
  if (local)
    extra.push(
      <Alert
        key="local"
        tone="warning"
        title={ru.lockedLocalSave}
        data-part="rule-locked-local"
      />
    )
  if (problem !== undefined)
    extra.push(
      <Alert
        key="problem"
        tone="danger"
        title={problem.title}
        description={problem.detail}
        live="alert"
        data-part="rule-save-failed"
      />
    )
  extra.push(
    <ErrorSummary
      key="summary"
      ref={summary}
      title={ru.errorTitle}
      items={items}
      data-part="rule-errors"
    />
  )

  const primaryAction: PageAction = local
    ? {
        label: ru.save,
        onPress: () => undefined,
        isDisabled: true,
        disabledReason: ru.lockedLocalSave,
      }
    : { label: ru.save, type: "submit", isPending: pending }

  return (
    <form method="post" onSubmit={onSubmit} noValidate data-part="rule-form">
      {rule === undefined ? null : (
        <SetCrumb label={rule.name} parentHref={paths.rules} />
      )}
      <FormPage
        layout="one"
        {...demo(
          {
            title: rule === undefined ? ru.newTitle : ru.editTitle,
            description: ru.formDescription,
            meta:
              baseRevision === undefined
                ? undefined
                : ru.revision(String(baseRevision)),
          },
          [{ label: ru.cancel, href: paths.rules }]
        )}
        primaryAction={primaryAction}
        notice={notices(extra)}
      >
        <Stack gap="card">
          <FormSection>
            <Field
              id={FIELDS.name.id}
              name="name"
              label={ru.nameField}
              description={ru.nameHelp}
              value={draft.name}
              onChange={(v) => set({ name: v })}
              showCount
              countMax={RULE_NAME_MAX}
              isRequired
              errorMessage={errors.name}
              isPending={pending}
              data-part="rule-name"
            />
          </FormSection>
          <FormSection title={ru.whenTitle} headingLevel={2}>
            <RadioGroup
              id={FIELDS.condition.id}
              name="condition"
              label={ru.conditionField}
              options={[
                {
                  value: "openingTime",
                  label: ru.conditionOpeningLabel,
                  help: ru.conditionOpeningHelp,
                },
                {
                  value: "emptyFor",
                  label: ru.conditionEmptyLabel,
                  help: ru.conditionEmptyHelp,
                },
              ]}
              value={draft.kind}
              onChange={(v) =>
                set({ kind: v === "emptyFor" ? "emptyFor" : "openingTime" })
              }
              isRequired
              errorMessage={errors.condition}
              isPending={pending}
              data-part="rule-condition"
            />
            {draft.kind === "openingTime" ? (
              <TimeField
                id={FIELDS["condition.time"].id}
                name="time"
                label={ru.timeField}
                description={ru.timeHelp}
                value={draft.time}
                onChange={(v) => set({ time: v })}
                hourCycle={24}
                isRequired
                errorMessage={errors["condition.time"]}
                isPending={pending}
                data-part="rule-time"
              />
            ) : (
              <Field
                id={FIELDS["condition.minutes"].id}
                name="minutes"
                label={ru.minutesField}
                description={ru.minutesHelp}
                value={draft.minutes}
                onChange={(v) => set({ minutes: v })}
                inputMode="numeric"
                suffix={ru.minutesUnit}
                width="quarter"
                isRequired
                errorMessage={errors["condition.minutes"]}
                isPending={pending}
                data-part="rule-minutes"
              />
            )}
          </FormSection>
          <FormSection title={ru.whatTitle} headingLevel={2}>
            <Prose>
              <p data-part="rule-action">
                <strong>{ru.actionField}</strong>{" "}
                {draft.kind === "openingTime"
                  ? ru.actionOnText
                  : ru.actionOffText}
              </p>
            </Prose>
            {roomOptions.length === 0 && data === undefined ? (
              <SkeletonGroup label={ru.roomsLoading}>
                <Skeleton lines={2} />
              </SkeletonGroup>
            ) : (
              <CheckboxGroup
                id={FIELDS.roomIds.id}
                name="roomIds"
                label={ru.roomsField}
                description={ru.roomsHelp}
                options={roomOptions}
                value={draft.roomIds}
                onChange={(v) => set({ roomIds: v })}
                columns={2}
                isRequired
                errorMessage={errors.roomIds}
                isPending={pending}
                data-part="rule-rooms"
              />
            )}
            <CheckboxGroup
              id={FIELDS.kinds.id}
              name="kinds"
              label={ru.kindsField}
              description={ru.kindsHelp}
              options={kindOptions}
              value={draft.kinds}
              onChange={(v) => set({ kinds: v })}
              isRequired
              errorMessage={errors.kinds}
              isPending={pending}
              data-part="rule-kinds"
            />
          </FormSection>
        </Stack>
      </FormPage>
    </form>
  )
}
