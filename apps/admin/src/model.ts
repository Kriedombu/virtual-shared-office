// 화면 없는 계산 — 서버 상태(A-1) · 권한 표(A-2) · 단말(A-3) · 자동화 규칙(A-4 · A-5)이 쓰는 값. 같은 입력이면 같은 결과(model.test.ts)
// 시각은 모두 한국 시간(core toSeoulIso — 브라우저 시간대가 달라도 · AD-12 · AD-18 · AD-53 점검 10)
import {
  canAckAnomaly,
  canControlDevice,
  canViewDevice,
  NO_ROOMS,
  parseInstant,
  RULE_DEVICE_KINDS,
  toSeoulIso,
  type Principal,
  type RuleFieldError,
} from "@vso/core"
import { roomNameOf } from "@vso/realtime"
import { dateTimeText } from "kriedombu-ui"
import { messages } from "./messages.ts"
import type { SessionAccount } from "./session.ts"
import type {
  Account,
  AutomationRule,
  ControlEntry,
  RoomUsage,
  RoomUsageReport,
  FaultBoard,
  OfficeData,
  RuleRun,
  Suggestion,
  SuggestionChange,
} from "./types.ts"

const s = messages.status
const u = messages.users
const tm = messages.terminals
const ru = messages.rules
const sg = messages.suggestions
const us = messages.usage
const cl = messages.controlLog

/** 「HH:MM:SS」(Asia/Seoul) — 읽지 못하는 글이면 undefined */
export function seoulHms(iso: string | null | undefined): string | undefined {
  if (iso == null) return undefined
  const at = parseInstant(iso)
  return at === undefined ? undefined : toSeoulIso(at).slice(11, 19)
}

// ── 서버 시각 ───────────────────────────────────────────────────

/** 가장 늦은 기기 보고 시각(epoch ms) — 받은 것이 없으면 undefined(web W-3과 같은 어림) */
export function latestReport(data: OfficeData | undefined): number | undefined {
  if (data === undefined) return undefined
  let latest: number | undefined
  for (const d of data.devices.values()) {
    const at = d.state === null ? Number.NaN : Date.parse(d.state.lastReportAt)
    if (!Number.isNaN(at) && (latest === undefined || at > latest)) latest = at
  }
  return latest
}

/**
 * 지금 서버 시각 어림 — 마지막으로 받은 보고 시각 + 받은 뒤 흐른 시간. 보고가 없으면 브라우저 시각.
 * 시험 시계를 옮긴 서버(검토 모드)에서도 코드 남은 시간이 서버 기준이 된다(AD-45 · AD-53 점검 10)
 */
export function serverNow(
  data: OfficeData | undefined,
  receivedWall: number,
  browserNow: number
): number {
  const latest = latestReport(data)
  return latest === undefined
    ? browserNow
    : latest + (browserNow - receivedWall)
}

/** 등록 코드 수명 — D-010 5번 · 계약 `createTerminal` · `reissueTerminal` 요약 「일회용 등록 코드(10분)」 */
export const CODE_TTL_MS = 10 * 60_000

/**
 * 코드 남은 시간을 셀 「지금 서버 시각」 — `serverNow` 어림은 마지막 보고 시각에 기대므로 보고 간격만큼 늦을 수 있다
 * (늦으면 「10분 1초 남음」처럼 수명보다 길게 보인다). 코드를 받은 때 서버 시각은 적어도 내준 시각(끝 - 수명)이므로
 * 받은 뒤 흐른 시간을 더한 그 값 아래로 내려가지 않게 받친다. 시험 시계를 앞으로 옮긴 서버는 어림이 더 크므로 그대로 따른다
 */
export function codeNow(
  expiresAt: string,
  issuedWall: number,
  estimate: number,
  browserNow: number
): number {
  const end = parseInstant(expiresAt)
  if (end === undefined) return estimate
  return Math.max(estimate, end - CODE_TTL_MS + (browserNow - issuedWall))
}

/** 등록 코드 남은 시간 글 · tone(DueText) — 끝나는 때는 한국 시간 「HH:MM:SS」 */
export function codeDue(
  expiresAt: string,
  now: number
): { readonly text: string; readonly tone: "later" | "today" | "over" } {
  const end = parseInstant(expiresAt) ?? now
  const until = toSeoulIso(end).slice(11, 19)
  const left = Math.ceil((end - now) / 1000)
  if (left <= 0) return { text: tm.dueOver(until), tone: "over" }
  return {
    text: tm.due(Math.floor(left / 60), left % 60, until),
    // 마지막 1분은 「오늘」(곧 끝남) 꼴로 눈에 띄게
    tone: left <= 60 ? "today" : "later",
  }
}

// ── 기기 수 · 구역 ──────────────────────────────────────────────

export function deviceCounts(data: OfficeData): {
  readonly all: number
  readonly demo: number
} {
  let demo = 0
  for (const d of data.devices.values()) if (d.demo) demo++
  return { all: data.devices.size, demo }
}

export type Zone = { readonly id: string; readonly name: string }

/** 전체 상태의 구역(계약 FullState.zones — realtime은 unknown으로 둔다) */
export function zonesOf(data: OfficeData | undefined): readonly Zone[] {
  const raw = data?.zones
  if (!Array.isArray(raw)) return []
  return raw.flatMap((z: unknown) => {
    const o = z as { id?: unknown; name?: unknown } | null
    return typeof o?.id === "string" && typeof o.name === "string"
      ? [{ id: o.id, name: o.name }]
      : []
  })
}

/** 사용자 표의 구역 요약 — 관리자 「모든 구역」 · 운영자 맡은 구역 이름 · 일반 사용자 「구역 없음」 */
export function zoneSummary(
  account: Pick<Account, "role" | "zoneIds">,
  zones: readonly Zone[]
): string {
  if (account.role === "admin") return u.zonesAll
  if (account.role !== "operator" || account.zoneIds.length === 0)
    return u.zonesNone
  return account.zoneIds
    .map((id) => zones.find((z) => z.id === id)?.name ?? id)
    .join(" · ")
}

// ── 권한 표(A-2 — core 권한 규칙의 결과 · AD-32) ────────────────

export type PermRow = {
  readonly id: string
  readonly label: string
  readonly isOn: boolean
}

function principalOf(
  a: Pick<Account, "userId" | "role" | "zoneIds">
): Principal {
  switch (a.role) {
    case "admin":
      return { role: "admin", userId: a.userId }
    case "operator":
      return { role: "operator", userId: a.userId, zoneIds: a.zoneIds }
    case "user":
      return { role: "user", userId: a.userId }
  }
}

/**
 * 되는 일과 안 되는 일 — 표의 줄은 지금 기기 목록에서 core 규칙(canViewDevice · canControlDevice · canAckAnomaly)을 돌린 결과다(손으로 적지 않음).
 * 「예약 중인 방의 기기 제어」는 그 방이 지금 예약 중이라고 놓고 본다(일반 사용자의 제어 범위)
 */
export function permissionRows(
  account: Pick<Account, "userId" | "role" | "zoneIds">,
  data: OfficeData,
  zones: readonly Zone[]
): readonly PermRow[] {
  const p = principalOf(account)
  const devices = [...data.devices.values()]
  const rows: PermRow[] = [
    {
      id: "view-all",
      label: u.perm.viewAll,
      isOn:
        devices.length > 0 &&
        devices.every((d) => canViewDevice(p, d, NO_ROOMS)),
    },
    {
      id: "view-shared",
      label: u.perm.viewShared,
      isOn: devices.some((d) => d.shared && canViewDevice(p, d, NO_ROOMS)),
    },
  ]
  for (const z of zones) {
    const inZone = devices.filter((d) => d.zoneId === z.id)
    rows.push({
      id: `control-${z.id}`,
      label: u.perm.control(z.name),
      isOn: inZone.some((d) => canControlDevice(p, d, NO_ROOMS)),
    })
  }
  rows.push({
    id: "control-reserved",
    label: u.perm.controlReserved,
    isOn: devices.some(
      (d) =>
        d.roomId !== undefined &&
        canControlDevice(p, d, {
          reservedRoomIds: new Set([d.roomId]),
          activeRoomIds: new Set([d.roomId]),
        })
    ),
  })
  for (const z of zones) {
    const inZone = devices.filter((d) => d.zoneId === z.id)
    rows.push({
      id: `ack-${z.id}`,
      label: u.perm.ack(z.name),
      isOn: inZone.some((d) => canAckAnomaly(p, d)),
    })
  }
  return rows
}

/** 화면 세션 계정 → 권한 표의 주체 꼴 */
export const sessionAsAccount = (
  a: SessionAccount
): Pick<Account, "userId" | "role" | "zoneIds"> => ({
  userId: a.userId,
  role: a.role,
  zoneIds: [...(a.zoneIds ?? [])],
})

// ── 재시작되면 돌아가는 것(AD-14 — 플랜 3장 3번 표 283-295행 · docs/운영.md 「서버가 잠들거나 다시 뜰 때 처음으로 돌아가는 것」) ──

export type RevertKind = "seed" | "gone"
export type RevertRow = {
  readonly id: keyof typeof s.reverts
  readonly kind: RevertKind
}

/** 표의 줄 요약 — 권한 · 단말 · 예약은 시드로 돌아감 · 명령 기록 · 자동화 기록 · 사용자 토큰 · 장애 주입은 사라짐 */
export const REVERTS: readonly RevertRow[] = [
  { id: "permissions", kind: "seed" },
  { id: "terminals", kind: "seed" },
  { id: "reservations", kind: "seed" },
  // 자동화 규칙(D-059 10번 — 플랜 표에 더한 줄 · docs/운영.md 「재시작된 뒤」 표와 같음)
  { id: "rules", kind: "seed" },
  // 승인형 제안(판정 표 19 SG-18 — 시드 제안 셋 · 이력 사라짐)
  { id: "suggestions", kind: "seed" },
  { id: "commands", kind: "gone" },
  // 제어 기록 · 오늘 회의실 사용 집계(D-083 — 서버 메모리 · 새 초기화 회차의 시작 시각부터 다시)
  { id: "controlLog", kind: "gone" },
  { id: "usage", kind: "gone" },
  { id: "automation", kind: "gone" },
  { id: "tokens", kind: "gone" },
  { id: "faults", kind: "gone" },
]

export const revertText = (k: RevertKind): string =>
  k === "seed" ? s.revertsSeed : s.revertsGone

// ── 장애 주입 기록(AD-20 — /api/faults의 log · 켜져 있는 것) ─────

export type FaultRow = {
  readonly id: string
  /** 켠 시각 「HH:MM:SS」 — 걸린 기록이면 그 때 · 켜져 있고 아직 걸리지 않았으면 undefined */
  readonly at: string | undefined
  readonly deviceId: string
  readonly scenario: string
  readonly source: string
}

function sourceLabel(
  source: FaultBoard["log"][number]["source"],
  scenarios: FaultBoard["scenarios"]
): { readonly scenario: string; readonly source: string } {
  if (source.kind === "scenario")
    return {
      // 화면 글은 messages 표(서버 글의 괄호 설명을 싣지 않음 — D-065) · 모르는 이름만 서버 글
      scenario:
        s.faultScenarios[source.name] ??
        scenarios.find((x) => x.name === source.name)?.label ??
        source.name,
      source: s.faultSource.scenario,
    }
  return { scenario: s.faultRandom(source.seed), source: s.faultSource.random }
}

/**
 * 켠 장애 하나에 한 줄 — 걸린 기록(/api/faults log)은 단계마다 한 줄이라 같은 기기 · 같은 출처(시나리오 · 무작위 시드)의 단계를 묶고
 * 처음 걸린 때를 「켠 시각」으로 둔다(새것이 위). 켜져 있으나 아직 한 단계도 걸리지 않은 장애는 맨 위 「켜 둠 · 아직 걸리지 않음」
 */
export function faultRows(board: FaultBoard): readonly FaultRow[] {
  const keyOf = (
    deviceId: string,
    source: FaultBoard["log"][number]["source"]
  ) => `${deviceId}|${JSON.stringify(source)}`
  const first = new Map<string, FaultBoard["log"][number]>()
  for (const e of board.log) {
    const k = keyOf(e.deviceId, e.source)
    if (!first.has(k)) first.set(k, e)
  }
  const logged: FaultRow[] = [...first.values()]
    .map((e, i) => ({
      id: `log-${i}`,
      at: seoulHms(e.at),
      deviceId: e.deviceId,
      ...sourceLabel(e.source, board.scenarios),
    }))
    .reverse()
  const pending: FaultRow[] = board.active.flatMap((a) =>
    a.fault === null ||
    a.fault.remaining === 0 ||
    first.has(keyOf(a.deviceId, a.fault.source))
      ? []
      : [
          {
            id: `active-${a.deviceId}`,
            at: undefined,
            deviceId: a.deviceId,
            ...sourceLabel(a.fault.source, board.scenarios),
          },
        ]
  )
  return [...pending, ...logged]
}

// ── 자동화 규칙(A-4 · A-5 — 판정 표 18) ─────────────────────────

/** 조건 칸 — 「영업 시작 매일 09:00」 · 「재실 0명 10분」 */
export function ruleConditionText(
  rule: Pick<AutomationRule, "condition">
): string {
  const c = rule.condition
  return c.kind === "openingTime"
    ? ru.conditionOpening(c.time)
    : ru.conditionEmpty(String(c.minutes))
}

/** 동작 칸 — 기기 종류(정한 차례) + 켜기 · 전원 차단(조건이 정함 — 사람이 정할 것 2 · 3번) */
export function ruleActionText(
  rule: Pick<AutomationRule, "kinds" | "power">
): string {
  const kinds = RULE_DEVICE_KINDS.filter((k) => rule.kinds.includes(k))
    .map((k) => ru.kinds[k])
    .join(" · ")
  return rule.power === "on" ? ru.actionOn(kinds) : ru.actionOff(kinds)
}

/** 대상 칸 — 방 이름(서버 방 차례) · 모르는 방은 앱 문구(내부 ID를 보이지 않음) */
export function ruleTargetText(
  rule: Pick<AutomationRule, "roomIds">,
  data: OfficeData | undefined
): string {
  const order = data === undefined ? [] : [...data.rooms.keys()]
  const ids = [...rule.roomIds].sort((a, b) => {
    const ia = order.indexOf(a)
    const ib = order.indexOf(b)
    return (ia < 0 ? order.length : ia) - (ib < 0 ? order.length : ib)
  })
  return ids.map((id) => roomNameOf(data, id, messages.unknownRoom)).join(" · ")
}

/**
 * 마지막 실행 칸 — 서버 실행 기록에서만(AR-28 — 시각으로 미루어 채우지 않음). 기록이 없으면 「아직 돌지 않았습니다」.
 * 시각은 한국 시간(브라우저 시간대가 달라도 — AR-40 점검 10)
 */
export function ruleRunText(
  run: RuleRun | null,
  power: AutomationRule["power"]
): string {
  if (run === null) return ru.neverRan
  // 「12월 21일 오전 9:00」 — 서울 시각(kriedombu-ui dateTimeText · 브라우저 시간대가 달라도)
  const when = dateTimeText(run.at, { style: "monthDay" }) || run.at
  const changed = run.rooms.filter((r) => r.commands.length > 0).length
  return `${when} · ${changed === 0 ? ru.ranNothing : ru.ranRooms(String(changed), power)}`
}

/** core 검사의 칸 오류 → 칸 이름마다 문장(서버 400 `errors[]`와 같은 문장 — AR-35) */
export function ruleFieldMessages(
  errors: readonly RuleFieldError[]
): Readonly<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const e of errors) {
    const byField: Readonly<Record<string, string>> = ru.fieldErrors[e.reason]
    out[e.field] = byField[e.field] ?? messages.errors.unexpected
  }
  return out
}

// ── 승인형 제안(A-6 — 판정 표 19) ─────────────────────────────

/** 제안 칸 값의 글 — 규칙 칸 글과 같은 낱말(「재실 0명 10분」이 아니라 칸 이름 옆이라 값만 — 「10분」 · 「09:00」 · 방 이름 · 기기 종류) */
export function suggestionValueText(
  field: SuggestionChange["field"],
  value: SuggestionChange["before"],
  data: OfficeData | undefined
): string {
  if (typeof value === "number") return sg.minutes(String(value))
  if (typeof value === "string") return value
  if (field === "kinds")
    return RULE_DEVICE_KINDS.filter((k) => value.includes(k))
      .map((k) => ru.kinds[k])
      .join(" · ")
  return ruleTargetText({ roomIds: value }, data)
}

/** 규칙의 지금 값에서 제안 칸 — 조건 꼴이 달라졌으면 없음 */
function currentValue(
  rule: AutomationRule,
  field: SuggestionChange["field"]
): SuggestionChange["before"] | undefined {
  switch (field) {
    case "condition.minutes":
      return rule.condition.kind === "emptyFor"
        ? rule.condition.minutes
        : undefined
    case "condition.time":
      return rule.condition.kind === "openingTime"
        ? rule.condition.time
        : undefined
    case "roomIds":
      return rule.roomIds
    case "kinds":
      return rule.kinds
  }
}

const sameValue = (
  a: SuggestionChange["before"] | undefined,
  b: SuggestionChange["before"] | undefined
) => JSON.stringify(a) === JSON.stringify(b)

/**
 * 전후 비교 줄(SG-20) — 제안됨: 왼쪽 「지금」 = 규칙 목록 응답의 지금 값 · 오른쪽 「제안」 = 후 값.
 * 끝난 제안: 왼쪽 「적용 전」 = 전 값 · 오른쪽 「적용 뒤」 = 후 값(지금 규칙은 그 뒤에 또 바뀌었을 수 있음)
 */
export function suggestionCompare(
  s: Suggestion,
  rule: AutomationRule | undefined,
  data: OfficeData | undefined
): {
  readonly leftLabel: string
  readonly rightLabel: string
  readonly items: readonly {
    readonly id: string
    readonly label: string
    readonly left: string | undefined
    readonly right: string
    readonly state: "different" | "same" | "onlyRight"
  }[]
} {
  const open = s.status === "proposed"
  const left = open
    ? rule === undefined
      ? undefined
      : currentValue(rule, s.change.field)
    : s.change.before
  const after = s.change.after
  const name = rule?.name ?? sg.unknownRule
  return {
    leftLabel: open
      ? sg.compareNow
      : s.status === "applied"
        ? sg.compareBefore
        : sg.compareAtProposal,
    rightLabel: s.status === "applied" ? sg.compareAfter : sg.compareProposed,
    items: [
      {
        id: "rule",
        label: sg.ruleName,
        left: name,
        right: name,
        state: "same",
      },
      {
        id: s.change.field,
        label: sg.fields[s.change.field],
        left:
          left === undefined
            ? undefined
            : suggestionValueText(s.change.field, left, data),
        right: suggestionValueText(s.change.field, after, data),
        state:
          left === undefined
            ? "onlyRight"
            : sameValue(left, after)
              ? "same"
              : "different",
      },
    ],
  }
}

/** 끝난 제안의 처리 — 마지막 때(적용 · 거절) · 누가 · 한국 시간(SG-10 · 8A 처리됨 줄) */
export function suggestionDone(s: Suggestion):
  | {
      readonly result: string
      readonly who: string
      readonly when: string
      readonly at: string
    }
  | undefined {
  if (s.status === "proposed") return undefined
  const last = s.history.at(-1)
  if (last === undefined) return undefined
  return {
    result: sg.status[s.status],
    who: last.by?.name ?? "",
    when: dateTimeText(last.at, { style: "monthDay" }) || last.at,
    at: last.at,
  }
}

/**
 * 적용한 규칙으로 실제로 돌았는가(SG-17) — 서버 실행 기록의 수정 순번이 적용한 순번 이상이고 적용한 때 뒤에 돌았을 때만.
 * 시각으로 미루어 말하지 않는다(AR-28 꼴)
 */
export function suggestionRan(
  s: Suggestion,
  rule: AutomationRule | undefined
): string | undefined {
  if (s.status !== "applied" || rule === undefined || rule.lastRun === null)
    return undefined
  const applied = s.history.find((e) => e.kind === "applied")
  if (applied === undefined) return undefined
  const run = rule.lastRun
  if (run.ruleRevision < s.ruleRevision + 1) return undefined
  if (Date.parse(run.at) < Date.parse(applied.at)) return undefined
  return dateTimeText(run.at, { style: "monthDay" }) || run.at
}

/** 겹침 경고의 방 이름(SG-23) — 서버 방 차례 */
export const overlapRooms = (
  roomIds: readonly string[],
  data: OfficeData | undefined
): string => ruleTargetText({ roomIds: [...roomIds] }, data)

// ── 오늘 회의실 사용(A-7 · D-083) ─────────────────────────────────

/** 방 넷의 합 — 수치 카드 줄(A-7.1) */
export function usageTotals(report: RoomUsageReport): {
  readonly reserved: number
  readonly present: number
  readonly released: number
} {
  let reserved = 0
  let present = 0
  let released = 0
  for (const r of report.rooms) {
    reserved += r.reservedMinutes
    present += r.presentMinutes
    released += r.releasedCount
  }
  return { reserved, present, released }
}

/**
 * 예약 대비 재실(칸 안 막대 — A-7.2). 예약 시간이 0이면 없음(나눌 수 없음).
 * pct는 반올림 · 100을 넘을 수 있음(예약 없이 있은 시간) — 막대는 예약 시간까지만 채움
 */
export function usageRatio(room: RoomUsage):
  | {
      readonly value: number
      readonly max: number
      readonly pct: number
    }
  | undefined {
  if (room.reservedMinutes <= 0) return undefined
  return {
    value: Math.min(room.presentMinutes, room.reservedMinutes),
    max: room.reservedMinutes,
    pct: Math.round((room.presentMinutes / room.reservedMinutes) * 100),
  }
}

/** 「HH:MM」(Asia/Seoul) */
export function seoulHm(iso: string): string {
  return seoulHms(iso)?.slice(0, 5) ?? ""
}

// ── 제어 기록(A-8 · D-083) ────────────────────────────────────────

/** 기기 이름 — 방(없으면 라운지) + 종류 + 번호(사용자 웹 관제와 같은 이름) */
export function controlDeviceName(
  e: Pick<ControlEntry, "deviceId" | "deviceKind" | "roomId">,
  data: OfficeData | undefined
): string {
  const place =
    e.roomId === null
      ? cl.lounge
      : data === undefined
        ? messages.unknownRoom
        : roomNameOf(data, e.roomId, messages.unknownRoom)
  const no = /-(\d+)$/.exec(e.deviceId)
  return cl.deviceName(
    place,
    cl.deviceKinds[e.deviceKind],
    no ? Number(no[1]) : undefined
  )
}

/** 누가 — 사람은 이름 · 역할 · 자동화 · 단말은 이름 */
export function controlActorText(e: Pick<ControlEntry, "actor">): string {
  const a = e.actor
  if (a.kind === "automation") return cl.automationName
  if (a.kind === "terminal") return a.name ?? cl.terminalName
  return a.role === null
    ? (a.name ?? cl.unknownName)
    : cl.personName(a.name ?? cl.unknownName, messages.roles[a.role])
}

/** 자동화의 이유 — 규칙 이름 · 예약 제목(지워졌으면 「이름 없음」). 사람 명령이면 없음 */
export function controlCauseText(
  e: Pick<ControlEntry, "cause">
): string | undefined {
  const c = e.cause
  if (c === null) return undefined
  const title = c.reservationTitle ?? cl.unknownName
  const rule = c.ruleName ?? cl.unknownName
  switch (c.kind) {
    case "start":
      return cl.causes.start(title)
    case "end":
      return cl.causes.end(title)
    case "release":
      return cl.causes.release(title)
    case "emptyOff":
      return cl.causes.emptyOff(rule)
    case "openingTime":
      return cl.causes.openingTime(rule)
  }
}

/** 목표 — 켜기 · 끄기 · 설정 온도 */
export function controlTargetText(e: Pick<ControlEntry, "target">): string {
  const t = e.target
  if ("power" in t) return t.power === "on" ? cl.targets.on : cl.targets.off
  return cl.targets.setpoint(String(t.setpoint))
}

/** 실패 · 거절 이유 — 서버 코드는 화면에 그대로 싣지 않음(D-065) */
export function controlReasonText(
  e: Pick<ControlEntry, "reason">
): string | undefined {
  if (e.reason === null) return undefined
  return cl.reasons[e.reason] ?? cl.reasonOther
}

/** 기간의 길이(ms) — 전체는 없음 */
export const CONTROL_PERIOD_MS: Readonly<
  Record<"all" | "hour" | "tenMinutes", number | undefined>
> = { all: undefined, hour: 60 * 60_000, tenMinutes: 10 * 60_000 }

/** 한 쪽 줄 수 — 최근 100건을 다섯 쪽으로 */
export const CONTROL_PAGE_SIZE = 20

/**
 * 거르기 — 기간(지금 서버 시각 어림 기준) · 누가(사람 · 자동화 · 단말) · 검색(기기 이름 · 누가 글 · 이유 글).
 * 차례는 서버 그대로(새것 먼저)
 */
export function filterControl(
  entries: readonly ControlEntry[],
  opts: {
    readonly period: "all" | "hour" | "tenMinutes"
    readonly actor: ControlEntry["actor"]["kind"] | undefined
    readonly query: string
    readonly now: number
    readonly data: OfficeData | undefined
  }
): readonly ControlEntry[] {
  const span = CONTROL_PERIOD_MS[opts.period]
  const q = opts.query.trim()
  return entries.filter((e) => {
    if (span !== undefined) {
      const at = parseInstant(e.at)
      if (at === undefined || at < opts.now - span) return false
    }
    if (opts.actor !== undefined && e.actor.kind !== opts.actor) return false
    if (q === "") return true
    return [
      controlDeviceName(e, opts.data),
      controlActorText(e),
      controlCauseText(e) ?? "",
    ].some((t) => t.includes(q))
  })
}

/** 오늘 사용 · 제어 기록이 쓰는 이름 글(us — 수치 카드 단위) */
export const usageMinutesText = (m: number): string => us.minutes(m)
