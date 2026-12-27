// M-1 기기 제어의 계산 — 화면 없는 함수(판정 표 15 MB-22-MB-28). 명령 진행은 realtime 명령 기록 그대로(보고 상태와 따로 — MB-23)
import {
  SETPOINT_MAX,
  SETPOINT_MIN,
  type CommandRecord,
  type DeviceKind,
  type Target,
} from "@vso/core"
import type { DeviceEntry, OfficeData } from "@vso/realtime"
import { messages } from "../messages.ts"
import {
  VALUE_SEP,
  clockText,
  deviceName,
  msClock,
  valueText,
} from "./format.ts"

const t = messages.control

/** 켜고 끄는 기기 — 센서는 보기만 */
export const isControllable = (kind: DeviceKind): boolean =>
  kind === "light" || kind === "hvac" || kind === "outlet"

/** 방 고르기 칩 — 회의실(이름 차례) + 공용(방 밖 기기가 있으면) */
export type RoomChoice = { readonly key: string; readonly name: string }
export const SHARED = "shared"

export function roomChoices(data: OfficeData): RoomChoice[] {
  const withDevices = new Set<string>()
  let shared = false
  for (const d of data.devices.values()) {
    if (!isControllable(d.kind)) continue
    if (d.roomId === undefined) shared = true
    else withDevices.add(d.roomId)
  }
  const rooms = [...data.rooms.values()]
    .filter((r) => withDevices.has(r.id))
    .sort(byName)
    .map((r) => ({ key: r.id, name: r.name }))
  return shared ? [...rooms, { key: SHARED, name: messages.lounge }] : rooms
}

/** 화면에 보이는 이름 순서 — 숫자는 값으로(「조명 2」 앞에 「조명 10」이 오지 않게 · R-12) */
export function byName(
  a: { readonly name: string },
  b: { readonly name: string }
): number {
  return a.name.localeCompare(b.name, "ko", { numeric: true })
}

export type Reported = {
  readonly power: "on" | "off" | "none"
  /** 「켜짐」 · 「꺼짐」 · 「보고 없음」 */
  readonly short: string
  /** 값 한 줄(냉난방은 방 온도까지) */
  readonly values: string | null
  /** 전원 글을 뺀 나머지(냉난방 방 온도 · 콘센트 전력) — 큰 글 「켜짐」 아래 작은 글(같은 글을 두 번 쓰지 않게) */
  readonly extra: string | null
  readonly lastReport: string | null
  /** 냉난방 설정 온도 */
  readonly setpoint: number | null
}

export function reportedOf(d: DeviceEntry): Reported {
  const s = d.state
  if (s === null)
    return {
      power: "none",
      short: t.reported.none,
      values: null,
      extra: null,
      lastReport: null,
      setpoint: null,
    }
  const v = s.values
  const power = "power" in v ? (v.power === "on" ? "on" : "off") : "none"
  const values = valueText(v)
  const short = power === "none" ? values : t.reported[power]
  const lead = `${short}${VALUE_SEP}`
  return {
    power,
    short,
    values,
    extra: values.startsWith(lead) ? values.slice(lead.length) : null,
    lastReport: clockText(s.lastReportAt),
    setpoint: v.kind === "hvac" ? v.setpoint : null,
  }
}

export type Tile = {
  readonly id: string
  readonly name: string
  readonly kind: DeviceKind
  readonly reported: Reported
  /** 장애 주입이 켜져 있음(MB-28 — 웹과 같은 상태에서 읽음) */
  readonly fault: boolean
}

/** 고른 방의 제어 기기 타일(이름 차례) */
export function tilesFor(data: OfficeData, room: string): Tile[] {
  return [...data.devices.values()]
    .filter(
      (d) =>
        isControllable(d.kind) &&
        (room === SHARED ? d.roomId === undefined : d.roomId === room)
    )
    .map((d) => ({
      id: d.id,
      name: deviceName(d, data),
      kind: d.kind,
      reported: reportedOf(d),
      fault: d.fault !== null && d.fault !== undefined,
    }))
    .sort(byName)
}

// ── 명령 진행 ─────────────────────────────────────────────────────

export function actionText(target: Target): string {
  if ("power" in target)
    return target.power === "on" ? t.action.on : t.action.off
  return t.action.setpoint(target.setpoint)
}

export type FailureKind = keyof typeof t.failed

/** 실패 까닭 → 갈래(웹 W-2와 같은 대응 — 브로커 발행 거절 · FORBIDDEN은 권한 거절) */
export function failureOf(reason: string | undefined): FailureKind {
  if (reason === undefined) return "server"
  if (reason.startsWith("publish-") || reason === "FORBIDDEN")
    return "forbidden"
  if (reason === "UNKNOWN_DEVICE") return "unknownDevice"
  if (reason === "INVALID_TARGET") return "invalidTarget"
  if (reason === "GENERATION_MISMATCH") return "generation"
  if (reason === "fault" || reason === "unsupported" || reason === "device")
    return "device"
  return "server"
}

export type CommandView = {
  readonly commandId: string
  readonly status: CommandRecord["status"]
  /** 「켜기 — 반영 확인 14:03:15」 */
  readonly line: string
  /** 진행 중(보냄 · 접수됨 · 응답 받음) */
  readonly busy: boolean
  /** 진행 줄 아래 한 줄 — 성공 + 경고 · 실패 · 로컬 */
  readonly note: string | null
  readonly tone: "neutral" | "success" | "warning" | "danger"
  readonly canRetry: boolean
  readonly local: boolean
  /** 지금 상태가 된 때(앱 시계 ms — 시험이 단계 길이를 잼) */
  readonly statusAt: number
}

/** 명령 기록 하나 → 진행 표시. 기기 보고는 「시간 초과인데 켜짐」 글에만 쓴다(명령 결과로 보고 상태를 덮지 않음 — MB-23) */
export function commandView(
  rec: CommandRecord,
  reported: Reported | undefined,
  local: boolean
): CommandView {
  const action = actionText(rec.target)
  const line =
    rec.status === "unknown"
      ? t.unknownRestart(action)
      : t.line(action, t.status[rec.status], msClock(rec.statusAt))
  const busy =
    rec.status === "sent" ||
    rec.status === "accepted" ||
    rec.status === "responded"
  const superseded =
    rec.status === "applied" &&
    rec.seq !== undefined &&
    rec.confirmedSeq !== undefined &&
    rec.confirmedSeq > rec.seq
  const note = local
    ? t.local
    : rec.status === "responded"
      ? t.responded
      : rec.status === "timedOut"
        ? t.timedOut(reported?.short ?? t.reported.none)
        : rec.status === "failed"
          ? t.failed[failureOf(rec.reason)]
          : superseded
            ? t.superseded
            : null
  const tone =
    rec.status === "applied"
      ? superseded
        ? "warning"
        : "success"
      : rec.status === "timedOut" || rec.status === "unknown"
        ? "warning"
        : rec.status === "failed"
          ? "danger"
          : "neutral"
  return {
    commandId: rec.commandId,
    status: rec.status,
    line,
    busy,
    note,
    tone,
    canRetry: !local && (rec.status === "failed" || rec.status === "timedOut"),
    local,
    statusAt: rec.statusAt,
  }
}

/** 그 기기에 이 화면이 낸 가장 늦은 명령(서버 · 로컬 가운데 낸 때가 늦은 것) */
export function latestCommand(
  deviceId: string,
  server: ReadonlyMap<string, CommandRecord>,
  local: ReadonlyMap<string, CommandRecord>
): { readonly rec: CommandRecord; readonly local: boolean } | undefined {
  let best: { rec: CommandRecord; local: boolean } | undefined
  for (const [book, isLocal] of [
    [server, false],
    [local, true],
  ] as const)
    for (const rec of book.values())
      if (
        rec.deviceId === deviceId &&
        (best === undefined || rec.sentAt > best.rec.sentAt)
      )
        best = { rec, local: isLocal }
  return best
}

/** 설정 온도 한 칸 아래 · 위 — 범위 밖이면 null(단추 잠금 · MB-25) */
export function setpointSteps(current: number | null): {
  readonly down: number | null
  readonly up: number | null
} {
  if (current === null) return { down: null, up: null }
  return {
    down: current - 1 >= SETPOINT_MIN ? current - 1 : null,
    up: current + 1 <= SETPOINT_MAX ? current + 1 : null,
  }
}

export const SETPOINT_RANGE = t.setpointRange(SETPOINT_MIN, SETPOINT_MAX)

// ── 방 단위 「모두 켜기」 · 「모두 끄기」(I2 — 웹 W-2 방 카드 W2-54 · W2-55와 같은 규칙) ─────────────────

/** 방 단위로 낸 명령 한 묶음 — 낸 때(앱 시계) · 기기마다 명령 ID(보내지 못한 기기는 ID 없음) */
export type RoomBatch = {
  readonly room: string
  readonly target: Target
  readonly at: number
  readonly entries: readonly {
    readonly deviceId: string
    readonly commandId?: string
  }[]
}

export type RoomSummary = {
  readonly applied: number
  readonly failed: number
  readonly timedOut: number
  readonly unknown: number
  /** 아직 끝나지 않은 명령 수 */
  readonly pending: number
}

/**
 * 묶음의 끝 상태 셈 — 기기마다 묶음을 낸 뒤의 가장 새 명령(시트의 「다시 시도」는 그 기기만 새 명령 ID — 웹 W2-55 라) ·
 * 보내지 못한 기기(명령 없음)는 실패로 셈 · 기록은 서버 · 로컬 가운데 늦은 쪽(웹 `roomSummary`와 같은 셈)
 */
export function batchSummary(
  batch: RoomBatch,
  server: ReadonlyMap<string, CommandRecord>,
  local: ReadonlyMap<string, CommandRecord>
): RoomSummary {
  let applied = 0
  let failed = 0
  let timedOut = 0
  let unknown = 0
  let pending = 0
  for (const e of batch.entries) {
    const latest = latestCommand(e.deviceId, server, local)
    const own =
      e.commandId === undefined
        ? undefined
        : (server.get(e.commandId) ?? local.get(e.commandId))
    const rec =
      latest !== undefined && latest.rec.sentAt >= batch.at ? latest.rec : own
    const s =
      rec === undefined
        ? e.commandId === undefined
          ? "refused"
          : undefined
        : rec.status
    if (s === "applied") applied += 1
    else if (s === "failed" || s === "refused") failed += 1
    else if (s === "timedOut") timedOut += 1
    else if (s === "unknown") unknown += 1
    else pending += 1
  }
  return { applied, failed, timedOut, unknown, pending }
}

/** 끝 요약 한 줄(「반영 확인 5 · 실패 0 · 시간 초과 0」 · 알 수 없음이 있으면 덧붙임) — 아직 끝나지 않았으면 null */
export function summaryLine(sum: RoomSummary): {
  readonly text: string
  readonly tone: "success" | "warning"
} | null {
  if (sum.pending > 0) return null
  const base = t.room.summary(sum.applied, sum.failed, sum.timedOut)
  const text =
    sum.unknown > 0
      ? `${base}${VALUE_SEP}${t.room.summaryUnknown(sum.unknown)}`
      : base
  return {
    text,
    tone: sum.failed + sum.timedOut + sum.unknown === 0 ? "success" : "warning",
  }
}

/** 같은 목표인가(진행 중 단추 표시 — 켜기 묶음이면 「모두 켜기」만 처리 중) */
export const sameTarget = (a: Target, b: Target): boolean =>
  "power" in a && "power" in b ? a.power === b.power : false
