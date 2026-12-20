// 화면 없는 계산 — 서버 상태(A-1) · 권한 표(A-2) · 단말(A-3)이 쓰는 값. 같은 입력이면 같은 결과(model.test.ts)
// 시각은 모두 한국 시간(core toSeoulIso — 브라우저 시간대가 달라도 · AD-12 · AD-18 · AD-53 점검 10)
import {
  canAckAnomaly,
  canControlDevice,
  canViewDevice,
  NO_ROOMS,
  parseInstant,
  toSeoulIso,
  type Principal,
} from "@vso/core"
import { messages } from "./messages.ts"
import type { SessionAccount } from "./session.ts"
import type { Account, FaultBoard, OfficeData } from "./types.ts"

const s = messages.status
const u = messages.users
const tm = messages.terminals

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

// ── 다시 뜨면 돌아가는 것(AD-14 — 플랜 3장 3번 표 283-295행 · README 「서버가 잠들거나 다시 뜰 때 처음으로 돌아가는 것」) ──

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
  { id: "commands", kind: "gone" },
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
      scenario:
        scenarios.find((x) => x.name === source.name)?.label ?? source.name,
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
