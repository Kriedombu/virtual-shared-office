// 상태 저장소 — 플랜 3장 3번 「상태 저장소」 · 설계 초안 5-4
// 기기별 현재 상태 · 지금 세대의 명령별 기록 · 예약 · 권한 · 단말의 기준이다. 모두 메모리이고 디스크에 남기지 않는다.
// 받아들일 만한 보고만 반영하고 그때 상태 버전을 올린다(core acceptReport). 한 세대에 한 벌 — 다시 뜨면(처음 상태로 포함) 새로 만든다
import { randomUUID } from "node:crypto"
import {
  acceptOccupancy,
  acceptReport,
  disconnectOccupancy,
  findConflict,
  checkRange,
  toWholeSecond,
  type CheckIn,
  type CommandRecord,
  type Device,
  type DeviceLookup,
  type DeviceReport,
  type DeviceState,
  type KioskAbilities,
  type KioskKind,
  type OccupancyState,
  type PermissionContext,
  type Principal,
  type Reservation,
  type Room,
  type RuleInput,
  type AutomationRule,
  type Suggestion,
  type SuggestionEvent,
  withEvent,
  addPresence,
  type PresenceMark,
  type TimeRange,
} from "@vso/core"
import {
  createIntake,
  pruneIntake,
  type FaultStep,
  type IntakeStore,
} from "@vso/core/sim"
import {
  ACCOUNTS,
  DEVICES,
  RESERVATIONS,
  ROOMS,
  RULES,
  SEED_VERSION,
  SUGGESTIONS,
  TERMINALS,
} from "./seed.ts"
import { IdempotencyStore } from "./idempotency.ts"
import { ControlLog } from "./control-log.ts"

export type Account = {
  readonly userId: string
  role: "admin" | "operator" | "user"
  zoneIds: string[]
  readonly label: string
  readonly name: string
  readonly contact: string
  /** 권한 판 — 역할 · 구역이 바뀌면 오른다(옛 판 토큰은 받지 않음) */
  rev: number
}

export type Terminal = {
  readonly terminalId: string
  readonly name: string
  /** 단말 꼴(계약 1.8.0 — D-045) — 관리자가 내주는 단말은 문 앞 */
  readonly kind: KioskKind
  /** 맡은 방 — 문 앞만 · 층 입구는 null */
  readonly roomId: string | null
  /** 단말이 선 층 */
  readonly floorId: string
  readonly trial: boolean
  /** 시드에 있는 단말 */
  readonly seed: boolean
  revoked: boolean
  /** 권한 판 — 폐기 · 재발급마다 오른다 */
  rev: number
  /** 허용 기능(계약 1.7.0) — 코드를 내줄 때 정하고 바꾸지 않는다 · 시드 단말은 시드 값 */
  readonly abilities: KioskAbilities
  /** 이 세대에서 마지막으로 단말 토큰을 낸 때(등록 · 갱신 · 체험 시작 — 계약 1.7.0) — 없으면 null */
  lastRefreshedAt: number | null
}

export type StoredReservation = Reservation & {
  readonly title: string
  /** 사용자가 만든 예약이면 그 사용자 ID */
  readonly organizerId?: string
  readonly organizerName: string
  readonly organizerContact?: string
  readonly createdBy: {
    readonly kind: "user" | "terminal"
    readonly id: string
  }
  /** 키오스크에서 한 연장 수(D-010 5번 — 예약 하나에 2번까지) */
  readonly kioskExtensions: number
  /** 체크인이 없어 풀림(R5 · 계약 1.5.0 · S-54) */
  readonly released: boolean
  /** 체크인 — 체크인 전이면 null(계약 1.5.0 · S-52 · S-53) */
  readonly checkIn: CheckIn | null
}

export type AutomationEntry = {
  readonly at: number
  readonly generation: string
  readonly kind: "start" | "end" | "emptyOff" | "release"
  readonly roomId: string
  readonly reservationId?: string
  readonly revision?: number
  /** 이 기록을 낸 자동화 규칙 · 그때 수정 순번(재실 0명 끄기 — 계약 1.9.0) */
  readonly ruleId?: string
  readonly ruleRevision?: number
  /** 실제로 낸 명령 — 비었으면 돌았지만 바꿀 것이 없었음(이미 켜짐 · 다음 예약이 이어져 둠 등) */
  readonly commands: readonly {
    readonly deviceId: string
    readonly commandId: string
    readonly power: "on" | "off"
  }[]
  /** 이미 그 상태라 명령을 내지 않은 기기(시작 때 이미 켜짐 · 종료 때 이미 꺼짐) — 화면 「그대로 두었습니다」(판정 표 09 W3-14 · [추가]) */
  readonly kept: readonly string[]
  /** 종료 · 풀림 때 같은 방 다음 예약이 15분 안에 이어져 그대로 둠(D-010 4번 ④ — 판정 표 09 W3-17 · [추가]) */
  readonly keptForNext?: boolean
  readonly note: string
}

/** 저장한 자동화 규칙 — `countFrom`은 다시 켠 때(그 앞의 0명 · 지난 시각은 세지 않음 — 판정 표 18 AR-21) */
export type StoredRule = AutomationRule & { readonly countFrom?: number }

/** 규칙이 실제로 돈 한 번(판정 표 18 AR-28 — 「마지막 실행」은 이것에서만) */
export type RuleRunEntry = {
  readonly at: number
  readonly ruleRevision: number
  readonly rooms: readonly {
    readonly roomId: string
    readonly note: string
    readonly commands: AutomationEntry["commands"]
    readonly kept: readonly string[]
  }[]
}

export type RejectEntry = {
  readonly at: number
  readonly where: "connect" | "publish" | "subscribe" | "intake" | "report"
  readonly reason: string
  readonly connectionId?: string
  readonly commandId?: string
  readonly deviceId?: string
  readonly topic?: string
}

export type FaultSource =
  | { readonly kind: "scenario"; readonly name: string }
  | { readonly kind: "random"; readonly seed: number; readonly seeded: boolean }

export type FaultLogEntry = {
  readonly at: number
  readonly deviceId: string
  readonly step: FaultStep
  readonly source: FaultSource
  /** 걸린 조건 — 어떤 사건에 걸렸는지(명령 ID · 보고 순번 등) */
  readonly condition: string
}

const LOG_LIMIT = 500

function pushBounded<T>(list: T[], item: T): void {
  list.push(item)
  if (list.length > LOG_LIMIT) list.splice(0, list.length - LOG_LIMIT)
}

const MINUTE = 60 * 1000

/** 살아 있는 예약 — 취소 · 풀림이 아님(지금 예약 · 다음 예약 · 권한의 사실) */
const isLive = (r: StoredReservation) => !r.cancelled && !r.released

export class Store {
  readonly generation = randomUUID()
  readonly seedVersion = SEED_VERSION
  /** 기기 목록 — 시드 60대(DEVICES) · 성능 시드면 합성 기기를 더한 목록(판정 표 17 PF-5) */
  readonly devices: ReadonlyMap<string, Device>
  readonly rooms: ReadonlyMap<string, Room> = new Map(
    ROOMS.map((r) => [r.id, r])
  )
  readonly accounts = new Map<string, Account>()
  readonly terminals = new Map<string, Terminal>()
  readonly deviceStates = new Map<string, DeviceState>()
  readonly occupancy = new Map<string, OccupancyState>()
  readonly intake: IntakeStore
  /** 서버 쪽 명령별 기록(core 제어 상태 모델) — 기록 열쇠(주체 범위 + 명령 ID — core recordKey) → 기록 */
  readonly commands = new Map<string, CommandRecord>()
  /** 기록 열쇠 → 그 명령을 지금 가진 연결 ID(응답을 직접 넘길 곳 — 재전송 사본이면 새 연결) */
  readonly commandOrigin = new Map<string, string>()
  /** REST 명령의 Idempotency-Key 기록(판정 표 B-12) — 한 세대 안 · 10분 */
  readonly idempotency = new IdempotencyStore()
  readonly reservations = new Map<string, StoredReservation>()
  /** 등록 코드 해시 → 단말 · 만료 */
  readonly codes = new Map<string, { terminalId: string; expiresAt: number }>()
  /** 갱신 자격 해시 → 단말 · 만료 */
  readonly refresh = new Map<
    string,
    { terminalId: string; expiresAt: number }
  >()
  readonly automationLog: AutomationEntry[] = []
  /** 자동화 규칙(판정 표 18) — 시드 둘에서 시작 · 다시 뜨면 시드로 */
  readonly rules = new Map<string, StoredRule>()
  /** 규칙마다 마지막으로 실제로 돈 한 번 */
  readonly ruleRuns = new Map<string, RuleRunEntry>()
  /** 자동화(예약 시작 · 영업 시작)가 그 방을 켠 마지막 때 — 0명 셈의 새 시작(판정 표 18 사람이 정할 것 8번) */
  readonly autoOnAt = new Map<string, number>()
  private ruleCounter = 0
  /** 승인형 제안(판정 표 19) — 시드 셋에서 시작 · 다시 뜨면 시드로(SG-18) */
  readonly suggestions = new Map<string, Suggestion>()
  /** 손 조작이 앞서는 방 → 그 예약 ID(풀림: 예약 종료 · 취소 · 같은 방 다음 예약 시작) */
  readonly manualOverride = new Map<string, string>()
  readonly rejects: RejectEntry[] = []
  readonly faultLog: FaultLogEntry[] = []
  /** 제어 기록 최근 100건(계약 1.11.0 · S-67) — 중복 기록(commands · 10분)과 따로 · 세대마다 새로 */
  readonly controlLog = new ControlLog()
  /** 방마다 재실 표시가 바뀐 점(시각 차례 — 계약 1.11.0 오늘 회의실 사용 · S-69) · 세대마다 새로 */
  readonly presence = new Map<string, readonly PresenceMark[]>()
  private reservationCounter = 0
  private terminalCounter = 0

  readonly lookup: DeviceLookup = {
    device: (id) => this.devices.get(id),
    hasFloor: (floorId) =>
      [...this.rooms.values()].some((r) => r.floorId === floorId),
  }

  readonly startedAt: number

  constructor(startedAt: number, devices: readonly Device[] = DEVICES) {
    this.startedAt = startedAt
    this.devices = new Map(devices.map((d) => [d.id, d]))
    this.intake = createIntake(this.generation)
    for (const a of ACCOUNTS)
      this.accounts.set(a.userId, { ...a, zoneIds: [...a.zoneIds], rev: 1 })
    for (const t of TERMINALS)
      this.terminals.set(t.terminalId, {
        ...t,
        abilities: { ...t.abilities },
        seed: true,
        revoked: false,
        rev: 1,
        lastRefreshedAt: null,
      })
    for (const r of RULES)
      this.rules.set(r.id, {
        ...r,
        roomIds: [...r.roomIds],
        kinds: [...r.kinds],
      })
    for (const g of SUGGESTIONS)
      this.suggestions.set(g.id, {
        ...g,
        evidence: g.evidence.map((e) => ({ ...e })),
        status: "proposed",
        history: [{ kind: "proposed", at: startedAt, by: null }],
      })
    // 시드 예약 시각 = 뜬 때 + 상대 시각(올림 없음 — backend `src/seed.ts:2` · 판정 표 B-5)
    const base = startedAt
    for (const r of RESERVATIONS) {
      const organizer = this.accounts.get(r.organizerId)
      this.reservations.set(r.id, {
        id: r.id,
        roomId: r.roomId,
        startAt: base + r.startMin * MINUTE,
        endAt: base + r.endMin * MINUTE,
        revision: 1,
        cancelled: false,
        title: r.title,
        organizerId: r.organizerId,
        organizerName: organizer?.name ?? "",
        ...(organizer ? { organizerContact: organizer.contact } : {}),
        createdBy: { kind: "user", id: r.organizerId },
        kioskExtensions: 0,
        released: false,
        checkIn: null,
      })
    }
  }

  // ── 권한 ──────────────────────────────────────────────────────────

  /** 그때의 사실 — 일반 사용자가 예약한 방(보기) · 지금 예약 중인 방(제어) */
  permissionContext(p: Principal, now: number): PermissionContext {
    if (p.role !== "user")
      return { reservedRoomIds: new Set(), activeRoomIds: new Set() }
    const reserved = new Set<string>()
    const active = new Set<string>()
    for (const r of this.reservations.values()) {
      if (!isLive(r) || r.organizerId !== p.userId || r.endAt <= now) continue
      reserved.add(r.roomId)
      if (r.startAt <= now) active.add(r.roomId)
    }
    return { reservedRoomIds: reserved, activeRoomIds: active }
  }

  reject(entry: RejectEntry): void {
    pushBounded(this.rejects, entry)
  }

  // ── 기기 보고 ────────────────────────────────────────────────────

  /**
   * 기기 보고를 받는다 — 세대가 다르거나 순번이 같거나 낮으면 거절(상태 버전 그대로).
   * 재실 센서면 재실 상태도 함께(core acceptOccupancy)
   */
  acceptDeviceReport(
    report: DeviceReport,
    now: number
  ):
    | { accepted: true; state: DeviceState; occupancyChanged: boolean }
    | { accepted: false; reason: string } {
    const device = this.devices.get(report.deviceId)
    if (device === undefined)
      return { accepted: false, reason: "unknownDevice" }
    const verdict = acceptReport(
      this.deviceStates.get(report.deviceId),
      report,
      this.generation,
      now
    )
    if (!verdict.accepted) return { accepted: false, reason: verdict.reason }
    this.deviceStates.set(report.deviceId, verdict.state)
    let occupancyChanged = false
    if (
      device.kind === "occupancySensor" &&
      device.roomId !== undefined &&
      report.values.kind === "occupancySensor"
    ) {
      const occ = acceptOccupancy(
        this.occupancy.get(device.roomId),
        {
          roomId: device.roomId,
          generation: report.generation,
          reportSeq: report.reportSeq,
          count: report.values.count,
          createdAt: report.createdAt,
        },
        this.generation,
        now
      )
      if (occ.accepted) {
        this.occupancy.set(device.roomId, occ.state)
        occupancyChanged = true
      }
    }
    return { accepted: true, state: verdict.state, occupancyChanged }
  }

  /** 센서 연결이 끊김 — 그 방의 재실은 「알 수 없음」 */
  sensorLinkDown(deviceId: string): string | undefined {
    const device = this.devices.get(deviceId)
    if (device?.kind !== "occupancySensor" || device.roomId === undefined)
      return undefined
    const occ = this.occupancy.get(device.roomId)
    if (occ === undefined) return undefined
    this.occupancy.set(device.roomId, disconnectOccupancy(occ))
    return device.roomId
  }

  /** 중복 기록을 지운다 — 접수한 지 10분이 지난 것(core pruneIntake) · 같은 명령의 서버 쪽 기록 · REST 재전송 기록도 */
  prune(now: number): void {
    pruneIntake(this.intake, now)
    this.idempotency.prune(now)
    for (const id of this.commands.keys()) {
      if (!this.intake.records.has(id)) {
        this.commands.delete(id)
        this.commandOrigin.delete(id)
      }
    }
  }

  /** 서버 쪽 명령 기록을 넣거나 고친다 — 제어 기록 줄의 사본도 함께(S-68) */
  recordCommand(key: string, record: CommandRecord): void {
    this.commands.set(key, record)
    this.controlLog.update(key, record)
  }

  /** 재실 표시를 내보낼 때마다 — 「있음」인지 바뀐 때만 점을 더함(S-69) */
  markPresence(roomId: string, present: boolean, at: number): void {
    this.presence.set(
      roomId,
      addPresence(this.presence.get(roomId) ?? [], { at, present })
    )
  }

  // ── 예약 ──────────────────────────────────────────────────────────

  activeReservation(
    roomId: string,
    now: number
  ): StoredReservation | undefined {
    for (const r of this.reservations.values())
      if (isLive(r) && r.roomId === roomId && r.startAt <= now && now < r.endAt)
        return r
    return undefined
  }

  /** 같은 방에서 이 때 뒤로 처음 시작하는 예약 */
  nextReservation(
    roomId: string,
    after: number,
    exceptId?: string
  ): StoredReservation | undefined {
    let best: StoredReservation | undefined
    for (const r of this.reservations.values()) {
      if (!isLive(r) || r.roomId !== roomId || r.id === exceptId) continue
      if (r.startAt < after) continue
      if (best === undefined || r.startAt < best.startAt) best = r
    }
    return best
  }

  /**
   * 겹침 검사와 만들기를 한 덩어리로 — 기다림 없는 동기 함수(플랜 3장 3번).
   * 웹 · 모바일 · 키오스크의 예약이 모두 이 길을 탄다
   */
  createReservation(input: {
    roomId: string
    range: TimeRange
    title: string
    organizerId?: string
    organizerName: string
    organizerContact?: string
    createdBy: StoredReservation["createdBy"]
  }):
    | { ok: true; reservation: StoredReservation }
    | { ok: false; reason: "room" | "order" | "conflict" } {
    if (!this.rooms.has(input.roomId)) return { ok: false, reason: "room" }
    const range = checkRange(wholeSeconds(input.range))
    if (!range.ok) return { ok: false, reason: "order" }
    if (
      findConflict(this.reservations.values(), {
        ...range.range,
        roomId: input.roomId,
      })
    )
      return { ok: false, reason: "conflict" }
    this.reservationCounter += 1
    const reservation: StoredReservation = {
      id: `rsv-${this.reservationCounter}`,
      roomId: input.roomId,
      startAt: range.range.startAt,
      endAt: range.range.endAt,
      revision: 1,
      cancelled: false,
      title: input.title,
      ...(input.organizerId === undefined
        ? {}
        : { organizerId: input.organizerId }),
      organizerName: input.organizerName,
      ...(input.organizerContact === undefined
        ? {}
        : { organizerContact: input.organizerContact }),
      createdBy: input.createdBy,
      kioskExtensions: 0,
      released: false,
      checkIn: null,
    }
    this.reservations.set(reservation.id, reservation)
    return { ok: true, reservation }
  }

  /**
   * 시간 변경 · 연장 — 같은 시간 규칙 · 겹침 검사 · 수정 순번 올림(한 덩어리).
   * 체크인은 그대로 두되 시작을 지금 뒤로 미루면 지운다(판정 표 09 「사람이 정할 것」 17번 · S-55)
   */
  retimeReservation(
    id: string,
    range: TimeRange,
    now: number,
    extra: Partial<Pick<StoredReservation, "kioskExtensions">> = {}
  ):
    | { ok: true; reservation: StoredReservation }
    | {
        ok: false
        reason: "notFound" | "cancelled" | "released" | "order" | "conflict"
      } {
    const current = this.reservations.get(id)
    if (current === undefined) return { ok: false, reason: "notFound" }
    if (current.cancelled) return { ok: false, reason: "cancelled" }
    if (current.released) return { ok: false, reason: "released" }
    const checked = checkRange(wholeSeconds(range))
    if (!checked.ok) return { ok: false, reason: "order" }
    if (
      findConflict(this.reservations.values(), {
        ...checked.range,
        roomId: current.roomId,
        id,
      })
    )
      return { ok: false, reason: "conflict" }
    const next: StoredReservation = {
      ...current,
      ...extra,
      startAt: checked.range.startAt,
      endAt: checked.range.endAt,
      revision: current.revision + 1,
      checkIn: checked.range.startAt > now ? null : current.checkIn,
    }
    this.reservations.set(id, next)
    return { ok: true, reservation: next }
  }

  cancelReservation(
    id: string
  ):
    | { ok: true; reservation: StoredReservation }
    | { ok: false; reason: "notFound" | "cancelled" | "released" } {
    const current = this.reservations.get(id)
    if (current === undefined) return { ok: false, reason: "notFound" }
    if (current.cancelled) return { ok: false, reason: "cancelled" }
    if (current.released) return { ok: false, reason: "released" }
    const next: StoredReservation = {
      ...current,
      cancelled: true,
      revision: current.revision + 1,
    }
    this.reservations.set(id, next)
    if (this.manualOverride.get(current.roomId) === id)
      this.manualOverride.delete(current.roomId)
    return { ok: true, reservation: next }
  }

  /** 체크인 — 수정 순번을 올리지 않는다(종료 작업이 그대로 돈다 · S-52). 이미 체크인했으면 그대로 */
  checkInReservation(id: string, checkIn: CheckIn): StoredReservation {
    const current = this.reservations.get(id)
    if (current === undefined) throw new Error("없는 예약에 체크인")
    if (current.checkIn !== null) return current
    const next: StoredReservation = { ...current, checkIn }
    this.reservations.set(id, next)
    return next
  }

  /** 체크인이 없어 풂(R5) — 수정 순번 올림(종료 작업 무효) · 겹침 검사에서 빠짐 · 손 조작 풀림(S-54) */
  releaseReservation(id: string): StoredReservation {
    const current = this.reservations.get(id)
    if (current === undefined) throw new Error("없는 예약을 풂")
    const next: StoredReservation = {
      ...current,
      released: true,
      revision: current.revision + 1,
    }
    this.reservations.set(id, next)
    if (this.manualOverride.get(current.roomId) === id)
      this.manualOverride.delete(current.roomId)
    return next
  }

  /** 지금 끝내기 — 종료를 정한 때로 · 수정 순번 올림(S-56). 손 조작은 종료 작업이 푼다 */
  finishReservation(id: string, endAt: number): StoredReservation {
    const current = this.reservations.get(id)
    if (current === undefined) throw new Error("없는 예약을 끝냄")
    const next: StoredReservation = {
      ...current,
      endAt: toWholeSecond(endAt),
      revision: current.revision + 1,
    }
    this.reservations.set(id, next)
    return next
  }

  logAutomation(entry: AutomationEntry): void {
    pushBounded(this.automationLog, entry)
  }

  // ── 자동화 규칙(판정 표 18) ─────────────────────────────────────────

  /** 규칙 만들기 — 켜진 채 · 수정 순번 1 */
  createRule(input: RuleInput, now: number): StoredRule {
    this.ruleCounter += 1
    const rule: StoredRule = {
      id: `rule-${this.ruleCounter}`,
      ...input,
      enabled: true,
      revision: 1,
      countFrom: now,
    }
    this.rules.set(rule.id, rule)
    return rule
  }

  /** 규칙 고치기 — 켜짐 · 셈 시작은 그대로 · 수정 순번 + 1 */
  updateRule(id: string, input: RuleInput): StoredRule {
    const old = this.rules.get(id)
    if (old === undefined) throw new Error(`없는 규칙: ${id}`)
    const rule: StoredRule = { ...old, ...input, revision: old.revision + 1 }
    this.rules.set(id, rule)
    return rule
  }

  /** 켜고 끔 — 같은 값이면 그대로 · 켤 때 그때부터 셈(AR-21) */
  setRuleEnabled(id: string, enabled: boolean, now: number): StoredRule {
    const old = this.rules.get(id)
    if (old === undefined) throw new Error(`없는 규칙: ${id}`)
    if (old.enabled === enabled) return old
    const rule: StoredRule = {
      ...old,
      enabled,
      revision: old.revision + 1,
      ...(enabled ? { countFrom: now } : {}),
    }
    this.rules.set(id, rule)
    return rule
  }

  // ── 승인형 제안(판정 표 19) ─────────────────────────────────────────

  /**
   * 승인 → 적용 한 덩어리(SG-10 · SG-11 · 사람이 정할 것 4번) — 새 규칙(수정 순번 + 1)과 적용된 제안을 먼저 다 만든 뒤 함께 넣는다.
   * fault(시험 전용 실패 주입)가 던지면 아무것도 넣지 않는다 — 규칙도 제안도 그대로
   */
  applySuggestion(
    id: string,
    input: RuleInput,
    by: NonNullable<SuggestionEvent["by"]>,
    now: number,
    fault?: () => void
  ): { suggestion: Suggestion; rule: StoredRule } {
    const s = this.suggestions.get(id)
    if (s === undefined) throw new Error(`없는 제안: ${id}`)
    const old = this.rules.get(s.ruleId)
    if (old === undefined) throw new Error(`없는 규칙: ${s.ruleId}`)
    const rule: StoredRule = { ...old, ...input, revision: old.revision + 1 }
    const suggestion = withEvent(
      s,
      "applied",
      { kind: "approved", at: now, by },
      { kind: "applied", at: now, by }
    )
    fault?.()
    this.rules.set(rule.id, rule)
    this.suggestions.set(id, suggestion)
    return { suggestion, rule }
  }

  /** 거절(SG-12) — 규칙 그대로 */
  rejectSuggestion(
    id: string,
    by: NonNullable<SuggestionEvent["by"]>,
    now: number
  ): Suggestion {
    const s = this.suggestions.get(id)
    if (s === undefined) throw new Error(`없는 제안: ${id}`)
    const next = withEvent(s, "rejected", { kind: "rejected", at: now, by })
    this.suggestions.set(id, next)
    return next
  }

  logRuleRun(ruleId: string, run: RuleRunEntry): void {
    this.ruleRuns.set(ruleId, run)
  }

  logFault(entry: FaultLogEntry): void {
    pushBounded(this.faultLog, entry)
  }

  // ── 단말 ──────────────────────────────────────────────────────────

  addTerminal(
    name: string,
    roomId: string,
    abilities: KioskAbilities
  ): Terminal {
    this.terminalCounter += 1
    const t: Terminal = {
      terminalId: `kiosk-${this.terminalCounter}`,
      name,
      // 관리자가 내주는 단말은 문 앞(계약 1.8.0 `TerminalInput`에 꼴 칸 없음 — D-045)
      kind: "door",
      roomId,
      floorId: this.rooms.get(roomId)?.floorId ?? "",
      trial: false,
      seed: false,
      revoked: false,
      rev: 1,
      abilities: { ...abilities },
      lastRefreshedAt: null,
    }
    this.terminals.set(t.terminalId, t)
    return t
  }

  /** 단말의 등록 코드 · 갱신 자격을 모두 지운다(폐기 · 재발급) */
  dropTerminalSecrets(terminalId: string): void {
    for (const [h, v] of this.codes)
      if (v.terminalId === terminalId) this.codes.delete(h)
    for (const [h, v] of this.refresh)
      if (v.terminalId === terminalId) this.refresh.delete(h)
  }
}

/** 예약 시각을 API 정밀도(초)로 — 저장 값 = 응답 값(core `toWholeSecond` · 판정 표 11 KI-53) */
function wholeSeconds(range: TimeRange): TimeRange {
  return {
    startAt: toWholeSecond(range.startAt),
    endAt: toWholeSecond(range.endAt),
  }
}
