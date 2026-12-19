// W-1 이상 목록(판정 표 07 W1-23 · W1-56-W1-60) — 보조 칸 첫 패널(접힘 · 머리 「기준을 넘은 값 n건」)
// - 서버 모드: 서버 이상 기록(`GET /api/anomalies`)을 2초마다 다시 받음(W-3 예약 목록과 같은 꼴) · 세대가 바뀌면 곧바로 · 스냅숏과 같은 세대의 목록만
//   연결이 끊긴 동안은 다시 받지 않고 마지막 목록 그대로(W1-36)
// - 로컬 시뮬레이션: 브라우저 안 값으로 core AnomalyLog가 셈(「지금」만 · 확인 단추 없음 · 「오늘 해소됨」 자리에 안내) — 서버로 돌아오면 버림
// - 확인(W1-58): 확인할 수 있는 역할(core canAckAnomaly)에게 확인하지 않은 줄마다 단추 · 실패는 그 줄 아래 까닭(+ 다시 시도는 같은 키)
import { isApiError, type ApiClient, type ApiError } from "@vso/api"
import { useAckAnomaly, useAnomalies } from "@vso/api/hooks"
import {
  AnomalyLog,
  canAckAnomaly,
  parseInstant,
  type Principal,
} from "@vso/core"
import {
  Button,
  Disclosure,
  ErrorState,
  List,
  ListRow,
  Panel,
  Prose,
  SectionHead,
  Skeleton,
  SkeletonGroup,
  Stack,
  StatusBadge,
} from "kriedombu-ui"
import { useEffect, useMemo, useRef, useState } from "react"
import { messages } from "../messages.ts"
import type { SessionAccount } from "../session.ts"
import { anomalyTone } from "../status.ts"
import type { OfficeData, RealtimeSnapshot } from "../types.ts"
import { isDisconnected } from "./connection.ts"
import {
  anomalyGroups,
  fromLog,
  fromServer,
  type AnomalyLine,
  type AnomalyRecord,
} from "./model.ts"

const a = messages.dashboard.anomalies

/** 서버 이상 기록을 다시 받는 간격(판정 표 07 「사람이 정할 것」 14번 — W-3 예약 목록과 같은 2초) */
const POLL_MS = 2000

const EMPTY: readonly AnomalyRecord[] = []

type ServerRecords = {
  /** 스냅숏과 같은 세대의 기록 · 아직 없으면 undefined(처음 받는 중 · 세대가 바뀐 직후) */
  readonly records: readonly AnomalyRecord[] | undefined
  readonly failed: boolean
  readonly retry: () => void
}

function useServerRecords(
  api: ApiClient,
  snap: RealtimeSnapshot,
  data: OfficeData | undefined
): ServerRecords {
  const q = useAnomalies(api)
  const { refetch } = q
  const polling = snap.mode.kind === "server" && !isDisconnected(snap)
  useEffect(() => {
    if (!polling) return
    const id = setInterval(
      () => void refetch({ cancelRefetch: false }),
      POLL_MS
    )
    return () => clearInterval(id)
  }, [polling, refetch])
  // 세대가 바뀌면(관리자 처음 상태로 · 서버 다시 뜸) 다음 주기를 기다리지 않고 곧바로 — 처음 그릴 때는 첫 조회가 이미 나감
  const generation = data?.generation
  const lastGeneration = useRef(generation)
  useEffect(() => {
    if (generation === lastGeneration.current) return
    lastGeneration.current = generation
    if (polling && generation !== undefined) void refetch()
  }, [polling, generation, refetch])
  const body = q.data
  const records = useMemo(
    () =>
      body === undefined ||
      generation === undefined ||
      body.generation !== generation
        ? undefined
        : body.anomalies.map(fromServer),
    [body, generation]
  )
  return {
    records,
    failed: q.isError && records === undefined,
    retry: () => void refetch(),
  }
}

/** 로컬 시뮬레이션 — 받아들인 보고(기기마다 마지막 보고 시각이 바뀐 것)를 core AnomalyLog에 넣는다 */
function useLocalRecords(
  local: boolean,
  data: OfficeData | undefined
): readonly AnomalyRecord[] {
  const [rows, setRows] = useState<readonly AnomalyRecord[]>(EMPTY)
  const box = useRef<{
    readonly log: AnomalyLog
    readonly seen: Map<string, string>
    readonly timers: Set<ReturnType<typeof setTimeout>>
    latest: number
  } | null>(null)

  useEffect(() => {
    if (!local) return
    let n = 0
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const state = {
      seen: new Map<string, string>(),
      timers,
      latest: 0,
      log: undefined as unknown as AnomalyLog,
    }
    // 해소 대기의 「지금」은 보고 시각의 시계(가장 늦은 보고) — 시뮬레이션 시계와 브라우저 시계가 달라도 끊김을 잘못 보지 않는다
    state.log = new AnomalyLog({
      now: () => state.latest,
      after: (ms, fn) => {
        const id = setTimeout(() => {
          timers.delete(id)
          fn()
          setRows(state.log.list().map(fromLog))
        }, ms)
        timers.add(id)
      },
      newId: () => `local-${++n}`,
    })
    box.current = state
    return () => {
      for (const id of timers) clearTimeout(id)
      box.current = null
      setRows(EMPTY)
    }
  }, [local])

  useEffect(() => {
    const b = box.current
    if (!local || b === null || data === undefined) return
    let changed = false
    for (const d of data.devices.values()) {
      const at = d.state?.lastReportAt
      if (d.state == null || typeof at !== "string" || b.seen.get(d.id) === at)
        continue
      b.seen.set(d.id, at)
      const ms = parseInstant(at)
      if (ms === undefined) continue
      if (ms > b.latest) b.latest = ms
      b.log.observe(d, d.state.values, ms)
      changed = true
    }
    if (changed) setRows(b.log.list().map(fromLog))
  }, [local, data])

  return local ? rows : EMPTY
}

function principalOf(account: SessionAccount): Principal {
  switch (account.role) {
    case "admin":
      return { role: "admin", userId: account.userId }
    case "operator":
      return {
        role: "operator",
        userId: account.userId,
        zoneIds: account.zoneIds ?? [],
      }
    case "user":
      return { role: "user", userId: account.userId }
  }
}

/** 확인 실패 → 까닭 글 · 다시 시도할 수 있는지(403 · 404 · 401은 같은 요청을 다시 보내도 같다 — W1-43) */
function ackFailure(e: ApiError | Error): {
  readonly text: string
  readonly retry: boolean
} {
  if (!isApiError(e)) return { text: a.ackServer, retry: true }
  const f = e.failure
  switch (f.kind) {
    case "forbidden":
      return { text: a.ackForbidden, retry: false }
    case "auth":
      return { text: a.ackAuth, retry: false }
    case "network":
    case "timeout":
      return { text: a.ackNetwork, retry: true }
    case "problem":
      return f.status === 404
        ? { text: a.ackNotFound, retry: false }
        : { text: a.ackServer, retry: true }
    default:
      return { text: a.ackServer, retry: true }
  }
}

const BADGE: Record<AnomalyLine["state"], string> = {
  over: a.over,
  waiting: a.waiting,
  resolved: a.done,
}

function AnomalyRow({
  line,
  api,
  canAck,
}: {
  readonly line: AnomalyLine
  readonly api: ApiClient
  /** 확인 단추를 그리는지 — 로컬이 아님 · 확인할 수 있는 역할 · 그 기기 */
  readonly canAck: boolean
}) {
  const ack = useAckAnomaly(api)
  // 두 번 눌러도 요청 하나(W1-58) — 처리 중 표시(isPending)는 다음 그림부터라 같은 틈의 두 번째 누름을 막지 못한다(로그인 단추와 같은 꼴)
  const busy = useRef(false)
  const send = (run: () => Promise<unknown>) => {
    if (busy.current) return
    busy.current = true
    void run()
      .catch(() => undefined)
      .finally(() => {
        busy.current = false
      })
  }
  const failure = ack.error === null ? undefined : ackFailure(ack.error)
  const showAck = canAck && !line.acked
  const meta =
    line.ack !== null ? (
      line.ack
    ) : !showAck ? undefined : failure?.retry === true ? (
      <Button
        variant="outline"
        size="sm"
        isPending={ack.isPending}
        onPress={() => send(ack.retry)}
        data-part="anomaly-retry"
      >
        {a.retry}
      </Button>
    ) : failure === undefined ? (
      <Button
        variant="outline"
        size="sm"
        isPending={ack.isPending}
        onPress={() => send(() => ack.submit({ id: line.id }))}
        data-part="anomaly-ack"
      >
        {a.ack}
      </Button>
    ) : undefined
  return (
    <ListRow
      title={line.name}
      description={line.text}
      badge={
        <StatusBadge tone={anomalyTone(line.state)}>
          {BADGE[line.state]}
        </StatusBadge>
      }
      meta={meta}
      note={line.acked ? undefined : failure?.text}
      noteTone="danger"
      data-anomaly={line.id}
      data-device={line.deviceId}
      data-state={line.state}
      data-acked={line.acked ? "" : undefined}
    />
  )
}

export function Anomalies({
  api,
  snap,
  data,
  account,
}: {
  readonly api: ApiClient
  readonly snap: RealtimeSnapshot
  readonly data: OfficeData
  readonly account: SessionAccount | undefined
}) {
  const local = snap.mode.kind === "local"
  const server = useServerRecords(api, snap, data)
  const localRows = useLocalRecords(local, data)
  const records = local ? localRows : server.records
  // 「오늘」 · 「지금 값」의 기준은 서버 시각(가장 늦은 기기 보고 — W-3과 같은 기준)
  let latest = 0
  for (const d of data.devices.values()) {
    const ms = parseInstant(d.state?.lastReportAt ?? "")
    if (ms !== undefined && ms > latest) latest = ms
  }
  const groups =
    records === undefined ? undefined : anomalyGroups(records, data, latest)
  const principal = account === undefined ? undefined : principalOf(account)
  const canAck = (deviceId: string): boolean => {
    if (local || principal === undefined) return false
    const device = data.devices.get(deviceId)
    return device !== undefined && canAckAnomaly(principal, device)
  }

  return (
    <Panel data-part="anomalies">
      <Disclosure
        title={a.title}
        subtitle={
          groups !== undefined
            ? a.head(groups.now.length)
            : server.failed
              ? a.failedTitle
              : a.loading
        }
        headingLevel={2}
        data-part="anomalies-fold"
      >
        {groups !== undefined ? (
          <Stack gap="tight">
            <SectionHead title={a.now} level={3} />
            <List
              label={a.nowLabel}
              variant="flush"
              empty={a.nowEmpty}
              data-part="anomalies-now"
            >
              {groups.now.map((line) => (
                <AnomalyRow
                  key={line.id}
                  line={line}
                  api={api}
                  canAck={canAck(line.deviceId)}
                />
              ))}
            </List>
            <SectionHead title={a.resolved} level={3} />
            {local ? (
              <Prose>
                <p data-part="anomalies-local">{a.localResolved}</p>
              </Prose>
            ) : (
              <List
                label={a.resolvedLabel}
                variant="flush"
                empty={a.resolvedEmpty}
                data-part="anomalies-resolved"
              >
                {groups.resolved.map((line) => (
                  <AnomalyRow
                    key={line.id}
                    line={line}
                    api={api}
                    canAck={canAck(line.deviceId)}
                  />
                ))}
              </List>
            )}
          </Stack>
        ) : server.failed ? (
          <ErrorState
            variant="block"
            level={3}
            title={a.failedTitle}
            description={a.failed}
            retryLabel={a.retry}
            onRetry={server.retry}
            live
            data-part="anomalies-failed"
          />
        ) : (
          <SkeletonGroup label={a.loading} data-part="anomalies-loading">
            <Skeleton lines={3} />
          </SkeletonGroup>
        )}
      </Disclosure>
    </Panel>
  )
}
