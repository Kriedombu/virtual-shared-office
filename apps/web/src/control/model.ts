// W-2 도면 제어의 계산 — 화면 없는 함수(같은 입력이면 같은 결과 · 단위 시험 model.test.ts)
// - 기기 표시는 언제나 기기가 보고한 상태(DeviceEntry.state)에서만 만든다. 명령 기록(CommandRecord)은 따로 진행 표시로(판정 표 08 W2-1 · W2-2)
// - 도면 배치: 시드에 자리 좌표가 없어 데이터(구역 · 방 · 기기 차례)에서 정해진 꼴로 놓는다 — 서쪽 구역 방 · 동쪽 구역 방이 위 줄, 라운지 공용 기기가 아래(구역마다 반)
// 시각은 서버가 적은 ISO(+09:00) 글에서 자르거나(보고), 이 화면의 시계(Date.now)를 한국 시간으로 적는다(명령 — core toSeoulIso)
import { toSeoulIso } from "@vso/core"
import type { MarkerDot, Tone } from "@vso/ui"
import {
  buildDashboard,
  clockText,
  deviceName,
  valueText,
} from "../dashboard/model.ts"
import { messages } from "../messages.ts"
import { occupancyTone, type PowerView } from "../status.ts"
import type {
  CommandRecord,
  DeviceEntry,
  DeviceKind,
  OfficeData,
  Target,
} from "../types.ts"

const t = messages.control

/** 제어 단추가 있는 종류(core 권한의 CONTROLLABLE과 같은 셋 — 센서는 제어 대상이 아님 · D-014) */
const CONTROLLABLE: ReadonlySet<DeviceKind> = new Set([
  "light",
  "hvac",
  "outlet",
])

export const isControllable = (kind: DeviceKind): boolean =>
  CONTROLLABLE.has(kind)

// ── 도면 배치 ─────────────────────────────────────────────────────

/**
 * 도면 좌표 한 칸(기기 표시 하나의 자리). 높이는 줄어든 기기 표시(아이콘 + 상태 점 — 글 없음 · D-034 6번)에 맞춰
 * 1280 × 800 첫 화면 안에 도면이 들게 줄였다(판정 표 08 사람이 정할 것 12번 ① · W2-53)
 */
export const SLOT = { width: 150, height: 46 } as const
/** 방 안 기기 칸 — 두 열 */
const ROOM_COLUMNS = 2
/** 라운지 칸 — 구역마다 네 열 */
const LOUNGE_COLUMNS = 4
/** 방 이름 줄의 높이(도면 좌표 — 방 이름 단추 + 레이어 글 한 줄) */
export const ROOM_HEAD = 40

export type PlanRoom = {
  readonly id: string
  readonly name: string
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
  /** 이 칸의 기기(표시 차례) */
  readonly deviceIds: readonly string[]
}

export type Plan = {
  readonly width: number
  readonly height: number
  readonly rooms: readonly PlanRoom[]
  readonly lounge: PlanRoom
  /** 기기 ID → 표시 가운데 */
  readonly spots: ReadonlyMap<
    string,
    { readonly x: number; readonly y: number }
  >
  /** 기기 표시 차례(= Tab 차례) — 방(위 줄 왼쪽부터) 안 기기 · 그다음 라운지 */
  readonly order: readonly string[]
}

const zoneRank = (zoneId: string) => (zoneId === "z-west" ? 0 : 1)

/** 데이터 차례를 지키는 안정 정렬 */
function sortBy<T>(xs: readonly T[], key: (x: T) => number): T[] {
  return xs
    .map((x, i) => [x, i] as const)
    .sort((a, b) => key(a[0]) - key(b[0]) || a[1] - b[1])
    .map(([x]) => x)
}

/**
 * 도면 배치 — 같은 데이터면 같은 배치. 방은 구역(서 → 동) · 데이터 차례로 위 줄에 한 칸씩, 방 안 기기는 두 열.
 * 라운지(방 밖 공용 기기)는 아래 — 구역마다 네 열 · 서쪽 반 · 동쪽 반
 */
export function planLayout(data: OfficeData): Plan {
  const devices = [...data.devices.values()]
  const rooms = sortBy([...data.rooms.values()], (r) => zoneRank(r.zoneId))
  const perRoom = new Map<string, DeviceEntry[]>()
  for (const d of devices)
    if (d.roomId !== undefined && data.rooms.has(d.roomId)) {
      const list = perRoom.get(d.roomId) ?? []
      list.push(d)
      perRoom.set(d.roomId, list)
    }
  const roomRows = Math.max(
    1,
    ...[...perRoom.values()].map((l) => Math.ceil(l.length / ROOM_COLUMNS))
  )
  const roomWidth = SLOT.width * ROOM_COLUMNS
  const roomHeight = ROOM_HEAD + roomRows * SLOT.height
  const loungeDevices = devices.filter(
    (d) => d.roomId === undefined || !data.rooms.has(d.roomId)
  )
  const halves = [0, 1].map((z) =>
    loungeDevices.filter((d) => zoneRank(d.zoneId) === z)
  )
  const loungeRows = Math.max(
    1,
    ...halves.map((h) => Math.ceil(h.length / LOUNGE_COLUMNS))
  )
  const width = Math.max(
    roomWidth * Math.max(1, rooms.length),
    SLOT.width * LOUNGE_COLUMNS * 2
  )
  const loungeHeight = ROOM_HEAD + loungeRows * SLOT.height
  const spots = new Map<string, { x: number; y: number }>()
  const order: string[] = []
  const planRooms: PlanRoom[] = rooms.map((r, i) => {
    const x = i * roomWidth
    const list = perRoom.get(r.id) ?? []
    list.forEach((d, k) => {
      spots.set(d.id, {
        x: x + SLOT.width * ((k % ROOM_COLUMNS) + 0.5),
        y: ROOM_HEAD + SLOT.height * (Math.floor(k / ROOM_COLUMNS) + 0.5),
      })
      order.push(d.id)
    })
    return {
      id: r.id,
      name: r.name,
      x,
      y: 0,
      width: roomWidth,
      height: roomHeight,
      deviceIds: list.map((d) => d.id),
    }
  })
  const half = width / 2
  const loungeIds: string[] = []
  halves.forEach((list, z) => {
    const step = half / LOUNGE_COLUMNS
    list.forEach((d, k) => {
      spots.set(d.id, {
        x: z * half + step * ((k % LOUNGE_COLUMNS) + 0.5),
        y:
          roomHeight +
          ROOM_HEAD +
          SLOT.height * (Math.floor(k / LOUNGE_COLUMNS) + 0.5),
      })
      order.push(d.id)
      loungeIds.push(d.id)
    })
  })
  return {
    width,
    height: roomHeight + loungeHeight,
    rooms: planRooms,
    lounge: {
      id: "lounge",
      name: messages.lounge,
      x: 0,
      y: roomHeight,
      width,
      height: loungeHeight,
      deviceIds: loungeIds,
    },
    spots,
    order,
  }
}

/** 방 · 라운지 이름 자리(칸 위 머리 줄 가운데) */
export const headOf = (r: PlanRoom) => ({
  x: r.x + r.width / 2,
  y: r.y + ROOM_HEAD / 2,
})

/** 전체 상태의 층 이름(「3층」) — 꼴이 다르면 「층」 */
export function floorName(data: OfficeData): string {
  const f = data.floor
  if (typeof f === "object" && f !== null && "name" in f) {
    const name = (f as { readonly name: unknown }).name
    if (typeof name === "string" && name !== "") return name
  }
  return t.floorFallback
}

// ── 기기가 보고한 상태 ─────────────────────────────────────────────

export type Reported = {
  /** 전원이 있는 기기면 켜짐 · 꺼짐 · 보고 없음 */
  readonly power: PowerView
  /**
   * 도면 표시의 상태 점 모양(색만으로 가르지 않음 — WCAG 1.4.1 · U-3): 켜짐 채운 점 · 꺼짐 빈 점 · 보고 없음 줄표.
   * 센서(전원 없음)는 보고가 있으면 채운 점(neutral — 글은 값)
   */
  readonly dot: MarkerDot
  /** 도면 · 표의 짧은 글(「켜짐」 · 「22.5℃」 · 「보고 없음」) */
  readonly short: string
  /** 상세의 값 한 줄(종류마다 — 대시보드 기기 표와 같은 글) */
  readonly values: string | null
  /** 마지막 보고 hh:mm:ss */
  readonly lastReport: string | null
}

/** 전원 → 상태 점 모양(범례도 이 표로 그림) */
export const POWER_DOT: Readonly<Record<PowerView, MarkerDot>> = {
  on: "filled",
  off: "hollow",
  none: "dash",
}

export function reportedOf(d: DeviceEntry): Reported {
  const s = d.state
  if (s === null)
    return {
      power: "none",
      dot: "dash",
      short: t.reported.none,
      values: null,
      lastReport: null,
    }
  const v = s.values
  const lastReport = clockText(s.lastReportAt)
  const values = valueText(v)
  if (v.kind === "light" || v.kind === "hvac" || v.kind === "outlet") {
    const power: PowerView = v.power === "on" ? "on" : "off"
    return {
      power,
      dot: POWER_DOT[power],
      short: t.reported[power],
      values,
      lastReport,
    }
  }
  // 센서 — 전원이 없다. 도면 글은 값 한 줄의 첫 마디(온도 · 사람 수)
  return {
    power: "none",
    dot: "filled",
    short: values.split(" · ")[0] ?? values,
    values,
    lastReport,
  }
}

// ── 명령 진행 ─────────────────────────────────────────────────────

/** 이 화면 시계의 ms → 「14:03:15」(한국 시간 — core toSeoulIso를 잘라 씀 · 브라우저 ICU에 기대지 않음) */
export function msClock(ms: number): string {
  return clockText(toSeoulIso(ms)) ?? ""
}

/** 목표 → 「켜기」 · 「끄기」 · 「21도로」(목표 상태를 말함) */
export function actionText(target: Target): string {
  if ("power" in target)
    return target.power === "on" ? t.action.on : t.action.off
  return t.action.setpoint(target.setpoint)
}

/** 실패 까닭 → 화면 글. 브로커 발행 거절(PUBACK 135 Not authorized)과 서버 FORBIDDEN은 권한 거절 */
export type FailureKind =
  | "forbidden"
  | "unknownDevice"
  | "invalidTarget"
  | "generation"
  | "device"
  | "server"

export function failureOf(reason: string | undefined): FailureKind {
  if (reason === undefined) return "server"
  if (reason.startsWith("publish-") || reason === "FORBIDDEN")
    return "forbidden"
  if (reason === "UNKNOWN_DEVICE") return "unknownDevice"
  if (reason === "INVALID_TARGET") return "invalidTarget"
  if (reason === "GENERATION_MISMATCH") return "generation"
  // 기기 응답의 실패(reason fault · unsupported · 까닭 없는 실패 device — core stepCommand)
  if (reason === "fault" || reason === "unsupported" || reason === "device")
    return "device"
  return "server"
}

export const failureText: Readonly<Record<FailureKind, string>> = {
  forbidden: t.forbidden,
  unknownDevice: t.unknownDevice,
  invalidTarget: t.invalidTarget,
  generation: t.staleGeneration,
  device: t.failedDevice,
  server: t.failedServer,
}

/** 성공 + 경고 · 실패의 갈래(진행 표시 아래 얼럿 하나) */
export type CommandNote =
  | { readonly kind: "responded" }
  | { readonly kind: "timedOut"; readonly reported: string }
  | { readonly kind: "superseded" }
  | { readonly kind: "failed"; readonly failure: FailureKind }
  | { readonly kind: "local" }

export type CommandView = {
  readonly commandId: string
  readonly status: CommandRecord["status"]
  /** 「켜기 — 반영 확인 14:03:15」 */
  readonly text: string
  readonly busy: boolean
  readonly note?: CommandNote
  /** 끝난 뒤에 온 응답을 기록만 했음(W2-18) */
  readonly lateResponse: boolean
  /** 「다시 시도」를 보임(실패 · 시간 초과 — 새 명령 ID · W2-36) */
  readonly canRetry: boolean
  readonly local: boolean
  /** 지금 상태가 된 때(ms · 앱 시계) — 시험이 단계 길이를 그림 시각이 아니라 이 값으로 잼(검증기록 13 §11-7) */
  readonly statusAt: number
}

/**
 * 명령 기록 하나 → 진행 표시. 기기 표시(reported)는 따로 넘겨 「시간 초과인데 켜짐」 같은 성공 + 경고 글에만 쓴다 —
 * 명령 결과로 기기 표시를 덮지 않는다(W2-4 · W2-19)
 */
export function commandView(
  rec: CommandRecord,
  reported: Reported | undefined,
  local = false
): CommandView {
  const action = actionText(rec.target)
  const status = t.status[rec.status]
  const text =
    rec.status === "unknown"
      ? t.unknownRestart(action)
      : t.progress(action, status, msClock(rec.statusAt))
  const busy =
    rec.status === "sent" ||
    rec.status === "accepted" ||
    rec.status === "responded"
  const note: CommandNote | undefined = local
    ? { kind: "local" }
    : rec.status === "responded"
      ? { kind: "responded" }
      : rec.status === "timedOut"
        ? { kind: "timedOut", reported: reported?.short ?? t.reported.none }
        : rec.status === "failed"
          ? { kind: "failed", failure: failureOf(rec.reason) }
          : rec.status === "applied" &&
              rec.seq !== undefined &&
              rec.confirmedSeq !== undefined &&
              rec.confirmedSeq > rec.seq
            ? { kind: "superseded" }
            : undefined
  return {
    commandId: rec.commandId,
    status: rec.status,
    text,
    busy,
    ...(note === undefined ? {} : { note }),
    lateResponse: rec.ignored.some(
      (i) => i.event === "response" && i.why === "terminal"
    ),
    canRetry: !local && (rec.status === "failed" || rec.status === "timedOut"),
    local,
    statusAt: rec.statusAt,
  }
}

/** 최근 명령 기록에 남기는 수(화면 정리 W-2 넘침 자료 「잇단 명령 다섯」) */
export const HISTORY = 5

/** 그 기기에 이 화면이 낸 명령 — 새것부터 HISTORY개(서버 명령 · 로컬 명령을 낸 때 차례로) */
export function deviceCommands(
  deviceId: string,
  server: ReadonlyMap<string, CommandRecord>,
  local: ReadonlyMap<string, CommandRecord>
): { readonly rec: CommandRecord; readonly local: boolean }[] {
  const out: { rec: CommandRecord; local: boolean }[] = []
  for (const rec of server.values())
    if (rec.deviceId === deviceId) out.push({ rec, local: false })
  for (const rec of local.values())
    if (rec.deviceId === deviceId) out.push({ rec, local: true })
  return out.sort((a, b) => b.rec.sentAt - a.rec.sentAt).slice(0, HISTORY)
}

// ── 설정 온도 ─────────────────────────────────────────────────────

/** 설정 온도 입력 글 → 정수(16-30)면 값 · 아니면 undefined(소수 · 범위 밖 · 글) — 화면이 먼저 막는다(W2-6) */
export function parseSetpoint(
  text: string,
  min: number,
  max: number
): number | undefined {
  const s = text.trim()
  if (!/^-?\d+$/.test(s)) return undefined
  const n = Number(s)
  return Number.isInteger(n) && n >= min && n <= max ? n : undefined
}

// ── 표 보기 ───────────────────────────────────────────────────────

export type ControlRow = {
  readonly id: string
  readonly name: string
  readonly kind: DeviceKind
  readonly reported: Reported
  readonly demo: boolean
}

/** 표 보기 — 도면과 같은 기기 · 같은 차례 · 같은 보고 상태(W2-7) */
export function controlRows(data: OfficeData, plan: Plan): ControlRow[] {
  return plan.order.flatMap((id) => {
    const d = data.devices.get(id)
    if (d === undefined) return []
    return [
      {
        id,
        name: deviceName(d, data),
        kind: d.kind,
        reported: reportedOf(d),
        demo: d.demo,
      },
    ]
  })
}

// ── 장애 주입 ─────────────────────────────────────────────────────

export type FaultSourceView =
  | { readonly kind: "scenario"; readonly name: string }
  | { readonly kind: "random"; readonly seed: number; readonly seeded: boolean }

/** 켜진 장애의 글 — 시나리오 이름은 화면 글로(모르는 이름은 서버 글 · 그것도 없으면 이름 그대로) */
export function faultLabel(
  source: FaultSourceView,
  serverLabels: ReadonlyMap<string, string>
): string {
  if (source.kind === "random") return t.fault.randomLabel(String(source.seed))
  return (
    t.scenarios[source.name] ?? serverLabels.get(source.name) ?? source.name
  )
}

// ── 방 칠하기 레이어(W2-46 · W2-47) ─────────────────────────────────
// 방 칠은 기기가 보고한 상태 · 재실 보고에서만 만든다 — 명령 진행 · 장애 주입은 넣지 않는다(W2-1 · 사람이 정할 것 11번)

export type Layer = "status" | "occupancy"

export type RoomPaint = {
  /** 칠 tone — 없으면 칠 없음 */
  readonly tone: Tone | undefined
  /** 방 이름 옆 글(색만으로 말하지 않음) */
  readonly text: string
  /** 시험 · 범례용 갈래 */
  readonly kind: "over" | "stale" | "normal" | OccupancyKind | "noSensor"
}
type OccupancyKind = "present" | "absent" | "unknown"

/**
 * 방(라운지는 한 구역)마다 칠 — 레이어 「상태」: 그 칸 기기 보고 가운데 가장 나쁜 것(기준 넘음 warning > 끊김 · 보고 없음 neutral > 정상 칠 없음).
 * 넘음 · 끊김 판정은 W-1과 같은 함수(buildDashboard — 07 W1-23 · 끊김 DEVICE_STALE_MS). 글은 가장 나쁜 갈래의 기기 수.
 * 레이어 「재실」: 방의 재실 셋(occupancyTone — U-8) · 「알 수 없음」은 마지막 정상 보고와 함께 · 재실 센서가 없는 라운지는 칠 없음
 */
export function roomPaints(
  data: OfficeData,
  plan: Plan,
  layer: Layer
): ReadonlyMap<string, RoomPaint> {
  const out = new Map<string, RoomPaint>()
  const all = [...plan.rooms, plan.lounge]
  if (layer === "occupancy") {
    for (const r of all) {
      const room = data.rooms.get(r.id)
      if (room === undefined) {
        out.set(r.id, {
          tone: undefined,
          text: t.paint.noOccupancy,
          kind: "noSensor",
        })
        continue
      }
      const view = room.occupancy.view
      const last = clockText(room.occupancy.lastOkAt)
      out.set(r.id, {
        tone: occupancyTone(view),
        text:
          view === "unknown"
            ? last === null
              ? t.paint.unknownNone
              : t.paint.unknown(last)
            : messages.occupancy[view],
        kind: view,
      })
    }
    return out
  }
  const rows = new Map(buildDashboard(data).rows.map((r) => [r.id, r]))
  for (const r of all) {
    let over = 0
    let stale = 0
    for (const id of r.deviceIds) {
      const row = rows.get(id)
      if (row === undefined) continue
      if (row.exceeds.length > 0) over += 1
      if (row.link === "stale") stale += 1
    }
    out.set(
      r.id,
      over > 0
        ? { tone: "warning", text: t.paint.over(over), kind: "over" }
        : stale > 0
          ? { tone: "neutral", text: t.paint.stale(stale), kind: "stale" }
          : { tone: undefined, text: t.paint.normal, kind: "normal" }
    )
  }
  return out
}

// ── 방 단위 「모두 켜기」 · 「모두 끄기」(I2 · W2-54) ─────────────────

/** 방(라운지는 한 구역)의 제어 대상 — 조명 · 냉난방 · 콘센트(센서 뺌) · 내 범위에 보이는 기기만(전체 상태에 있는 것) · 도면 차례 */
export function roomTargets(room: PlanRoom, data: OfficeData): string[] {
  return room.deviceIds.filter((id) => {
    const d = data.devices.get(id)
    return d !== undefined && isControllable(d.kind)
  })
}

export type RoomSummary = {
  readonly applied: number
  readonly failed: number
  readonly timedOut: number
  readonly unknown: number
  /** 아직 끝나지 않은 명령 수 */
  readonly pending: number
}

/** 방 단위로 낸 명령들(기기마다 가장 새것)의 끝 상태 셈 — 거절된 기기(명령 없음)는 실패로 셈 */
export function roomSummary(
  statuses: readonly (CommandRecord["status"] | "refused")[]
): RoomSummary {
  let applied = 0
  let failed = 0
  let timedOut = 0
  let unknown = 0
  let pending = 0
  for (const s of statuses)
    if (s === "applied") applied += 1
    else if (s === "failed" || s === "refused") failed += 1
    else if (s === "timedOut") timedOut += 1
    else if (s === "unknown") unknown += 1
    else pending += 1
  return { applied, failed, timedOut, unknown, pending }
}
