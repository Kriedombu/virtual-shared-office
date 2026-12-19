// 권한 규칙 — 역할 넷(관리자 · 운영자 · 일반 사용자 · 키오스크 단말) × 기기 범위 × 동작
// 승인: D-010 3번(설계 초안 5-7의 토픽 표 · 역할 × 토픽 표 그대로). REST · MQTT 모두 이 함수를 쓴다
// 화면이 보내온 사용자 ID · 연결 ID는 쓰지 않는다 — Principal은 서버가 검증한 토큰과 서버가 정한 연결 ID로 만든다
import type { Device, Room } from "./domain.ts"

export type Role = "admin" | "operator" | "user" | "kiosk"

/**
 * 키오스크 단말의 꼴(계약 1.8.0 `TerminalKind` · 판정 표 11 「사람이 정할 것」 2번 · 협업 요청 C-11 권고안 — D-045).
 * `door` 회의실 문 앞(화면 K-2 — 맡은 방 하나 · 할 수 있는 일) · `floor` 층 입구(화면 K-4 — 그 층 방 전체를 읽기만)
 */
export type KioskKind = "door" | "floor"
/** 꼴의 차례(계약 `TerminalKind` enum 차례) */
export const KIOSK_KINDS: readonly KioskKind[] = ["door", "floor"]

/**
 * 키오스크 단말이 할 수 있는 일(판정 표 10 「사람이 정할 것」 2번 · AD-49) — 즉시 예약 · 연장 · 취소를 각각 켜고 끈다.
 * 관리자가 등록 코드를 내줄 때 정한다(만든 뒤 바꾸는 연산 없음) · 체험 단말은 시드 고정. 길이 · 횟수 한도는 D-010 5번 그대로
 */
export type KioskAbility = "instant" | "extend" | "cancel"
export type KioskAbilities = { readonly [K in KioskAbility]: boolean }
/** 할 수 있는 일의 차례(계약 `TerminalAbilities` 칸 차례) */
export const KIOSK_ABILITIES: readonly KioskAbility[] = [
  "instant",
  "extend",
  "cancel",
]

export type Principal =
  | { readonly role: "admin"; readonly userId: string }
  | {
      readonly role: "operator"
      readonly userId: string
      readonly zoneIds: readonly string[]
    }
  | { readonly role: "user"; readonly userId: string }
  | {
      readonly role: "kiosk"
      readonly terminalId: string
      /** 단말 꼴 — 문 앞만 예약 · 체크인 · 센서 보기가 있고 층 입구는 읽기만(D-045) */
      readonly kind: KioskKind
      /** 맡은 방 — 문 앞 단말만 · 층 입구는 null */
      readonly roomId: string | null
      /** 재실 · 예약을 볼 수 있는 방 — 서버가 지금 저장소에서 채운다(`kioskRoomIds`) */
      readonly roomIds: readonly string[]
      /** 서버가 지금 저장소의 단말에서 읽은 값 — 토큰 · 화면이 보낸 값이 아님 */
      readonly abilities: KioskAbilities
    }

/**
 * 키오스크가 재실 · 예약을 볼 수 있는 방(D-045) — 문 앞은 맡은 방 하나 · 층 입구는 그 층의 방 모두.
 * 서버(simulator)가 연결 주체를 만들 때 지금 저장소의 방 목록으로 부른다
 */
export function kioskRoomIds(
  t: {
    readonly kind: KioskKind
    readonly roomId: string | null
    readonly floorId: string
  },
  rooms: readonly Room[]
): string[] {
  if (t.kind === "door") return t.roomId === null ? [] : [t.roomId]
  return rooms.filter((r) => r.floorId === t.floorId).map((r) => r.id)
}

/**
 * 주체의 범위 이름 — 사람 계정은 사용자 ID, 키오스크는 단말 ID.
 * 같은 요청 기록(명령 접수 · REST Idempotency-Key)의 범위와 한 사용자의 연결 수 한도가 함께 쓴다(backend `src/idempotency.ts:2` 「범위」)
 */
export function principalScope(p: Principal): string {
  return p.role === "kiosk" ? `terminal:${p.terminalId}` : `user:${p.userId}`
}

/** 판단에 필요한 그때의 사실 — 서버 저장소에서 읽어 넘긴다 */
export type PermissionContext = {
  /** 일반 사용자가 예약한 방(볼 수 있음) */
  readonly reservedRoomIds: ReadonlySet<string>
  /** 일반 사용자가 지금 예약 중인 방(제어할 수 있음) */
  readonly activeRoomIds: ReadonlySet<string>
}

export const NO_ROOMS: PermissionContext = {
  reservedRoomIds: new Set(),
  activeRoomIds: new Set(),
}

const CONTROLLABLE = new Set<Device["kind"]>(["light", "hvac", "outlet"])

/**
 * 기기 상태를 볼 수 있는지(state 토픽 구독 · REST 조회).
 * 키오스크: 문 앞 단말은 맡은 방의 환경 센서 한 대만 본다(제어 없음 — 판정 표 11 「사람이 정할 것」 1번 · D-014를 D-045가 고침) · 층 입구는 기기 없음
 */
export function canViewDevice(
  p: Principal,
  device: Device,
  ctx: PermissionContext
): boolean {
  switch (p.role) {
    case "admin":
    case "operator":
      return true
    case "user":
      return (
        device.shared ||
        (device.roomId !== undefined && ctx.reservedRoomIds.has(device.roomId))
      )
    case "kiosk":
      return (
        p.kind === "door" &&
        device.kind === "envSensor" &&
        !device.shared &&
        device.roomId !== undefined &&
        device.roomId === p.roomId
      )
  }
}

/** 기기를 제어할 수 있는지(cmd 토픽 발행 · 서버의 명령 접수에서 다시 확인) */
export function canControlDevice(
  p: Principal,
  device: Device,
  ctx: PermissionContext
): boolean {
  if (!CONTROLLABLE.has(device.kind)) return false
  switch (p.role) {
    case "admin":
      return true
    case "operator":
      return p.zoneIds.includes(device.zoneId)
    case "user":
      return device.roomId !== undefined && ctx.activeRoomIds.has(device.roomId)
    case "kiosk":
      return false
  }
}

/**
 * 기기의 이상 기록을 확인할 수 있는지(판정 표 07 「사람이 정할 것」 13번 · 판정 표 02 C-13) — 관리자 모두 ·
 * 운영자는 맡은 구역(`zoneIds`)의 기기 · 일반 사용자 · 키오스크 없음. REST(simulator S-63)와 화면이 같은 함수
 */
export function canAckAnomaly(p: Principal, device: Device): boolean {
  switch (p.role) {
    case "admin":
      return true
    case "operator":
      return p.zoneIds.includes(device.zoneId)
    case "user":
    case "kiosk":
      return false
  }
}

/**
 * 키오스크가 그 방의 예약에 이 일을 할 수 있는지(AD-49 · 판정 표 11 KI-16) — 문 앞 단말 · 맡은 방이고 그 일이 켜져 있을 때만.
 * 층 입구 단말은 할 수 있는 일이 켜져 있어도 없다(읽기만 — D-045 · KI-61).
 * 사람 계정은 이 규칙을 쓰지 않는다(false). REST(simulator)가 막고, MQTT에는 예약을 바꾸는 토픽이 없다(키오스크 발행은 모두 거절 — canControlDevice)
 */
export function canKioskAct(
  p: Principal,
  ability: KioskAbility,
  roomId: string
): boolean {
  return (
    p.role === "kiosk" &&
    p.kind === "door" &&
    p.roomId === roomId &&
    p.abilities[ability]
  )
}

/** 예약을 만든 주체(계약 `Reservation.createdBy`) */
export type ReservationMaker = {
  readonly kind: "user" | "terminal"
  readonly id: string
}

/** 이 키오스크 단말이 만든 예약인지(계약 `KioskReservation.mine`) */
export function kioskMade(p: Principal, createdBy: ReservationMaker): boolean {
  return (
    p.role === "kiosk" &&
    createdBy.kind === "terminal" &&
    createdBy.id === p.terminalId
  )
}

/**
 * 키오스크가 이 예약에 체크인할 수 있는지(판정 표 11 KI-76 · D-035 16 · 협업 요청 C-9 권고안) —
 * 문 앞 단말 · 맡은 방의 예약이면 누가 만들었든. 할 수 있는 일 칸은 늘리지 않는다(체크인은 켜고 끄는 일이 아님)
 */
export function canKioskCheckIn(p: Principal, roomId: string): boolean {
  return p.role === "kiosk" && p.kind === "door" && p.roomId === roomId
}

/**
 * 키오스크가 이 예약을 취소 · 지금 끝낼 수 있는지(D-010 5번 · 판정 표 11 KI-56 · KI-77 · 업계 대조 B7 「취소와 같은 범위」) —
 * 그 단말이 만든 예약 · 맡은 방 · 할 수 있는 일 `cancel`이 켜짐. 지금 끝내기도 `cancel` 칸을 쓴다(칸을 늘리지 않음 — C-9)
 */
export function canKioskEnd(
  p: Principal,
  r: { readonly roomId: string; readonly createdBy: ReservationMaker }
): boolean {
  return kioskMade(p, r.createdBy) && canKioskAct(p, "cancel", r.roomId)
}

/** 방의 재실 · 예약을 볼 수 있는지 — 키오스크는 볼 수 있는 방(문 앞은 맡은 방 · 층 입구는 그 층 방 모두)만 */
export function canViewRoom(p: Principal, roomId: string): boolean {
  return p.role === "kiosk" ? p.roomIds.includes(roomId) : true
}

// ── 토픽 ──────────────────────────────────────────────────────────────

export const TOPIC_PREFIX = "vso"

export const topics = {
  generation: `${TOPIC_PREFIX}/gen`,
  state: (floorId: string, deviceId: string) =>
    `${TOPIC_PREFIX}/state/${floorId}/${deviceId}`,
  floorStates: (floorId: string) => `${TOPIC_PREFIX}/state/${floorId}/+`,
  occupancy: (roomId: string) => `${TOPIC_PREFIX}/occupancy/${roomId}`,
  reservation: (roomId: string) => `${TOPIC_PREFIX}/reservation/${roomId}`,
  command: (deviceId: string) => `${TOPIC_PREFIX}/cmd/${deviceId}`,
  response: (connectionId: string) => `${TOPIC_PREFIX}/resp/${connectionId}/#`,
  deviceCommand: (deviceId: string) => `${TOPIC_PREFIX}/dev/cmd/${deviceId}`,
  deviceReport: (deviceId: string) => `${TOPIC_PREFIX}/dev/report/${deviceId}`,
} as const

/** 연결 하나 — 서버가 검증한 주체와 서버(브로커)가 매긴 연결 ID */
export type Connection = {
  readonly principal: Principal
  readonly connectionId: string
}

/** 기기 목록 조회 — 서버 저장소 */
export type DeviceLookup = {
  readonly device: (id: string) => Device | undefined
  readonly hasFloor: (floorId: string) => boolean
}

export type TopicVerdict =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: TopicDenyReason }
export type TopicDenyReason =
  | "wildcard"
  | "scope"
  | "serverOnly"
  | "internal"
  | "retain"
  | "unknownTopic"
  | "unknownDevice"

const OK: TopicVerdict = { ok: true }
const deny = (reason: TopicDenyReason): TopicVerdict => ({ ok: false, reason })

const SEGMENT = /^[A-Za-z0-9_-]+$/

function split(topic: string): string[] | undefined {
  const parts = topic.split("/")
  if (parts[0] !== TOPIC_PREFIX) return undefined
  return parts
}

/**
 * 화면 연결의 구독 — 역할 × 토픽 표
 * - 와일드카드는 관리자 · 운영자의 `vso/state/{층}/+` 한 꼴만. `#` · `vso/#` · `+/…` 와 그 밖의 꼴은 거절
 * - 응답 토픽은 그 연결의 것만(같은 사용자의 다른 연결도 안 됨)
 * - 기기 내부 토픽(`vso/dev/…`) · 명령 토픽 구독은 화면에 없음
 */
export function authorizeSubscribe(
  conn: Connection,
  filter: string,
  devices: DeviceLookup,
  ctx: PermissionContext
): TopicVerdict {
  const p = conn.principal
  const parts = split(filter)
  if (parts === undefined)
    return filter.includes("#") || filter.includes("+")
      ? deny("wildcard")
      : deny("unknownTopic")
  const [, kind, a, b, ...rest] = parts

  if (kind === "resp") {
    // vso/resp/{연결 ID}/# 또는 그 아래 한 토픽 — 자기 연결만
    if (a !== conn.connectionId) return deny("scope")
    const tail = parts.slice(3)
    if (tail.length === 1 && tail[0] === "#") return OK
    if (tail.length >= 1 && tail.every((s) => SEGMENT.test(s))) return OK
    return deny("wildcard")
  }

  if (parts.some((s) => s === "#")) return deny("wildcard")

  if (kind === "gen") return parts.length === 2 ? OK : deny("unknownTopic")

  if (kind === "state") {
    if (a === undefined || b === undefined || rest.length > 0)
      return deny("unknownTopic")
    if (a === "+") return deny("wildcard")
    if (b === "+") {
      if (p.role !== "admin" && p.role !== "operator") return deny("wildcard")
      return devices.hasFloor(a) ? OK : deny("unknownTopic")
    }
    const device = devices.device(b)
    if (device === undefined || device.floorId !== a)
      return deny("unknownDevice")
    return canViewDevice(p, device, ctx) ? OK : deny("scope")
  }

  if (kind === "occupancy" || kind === "reservation") {
    if (a === undefined || b !== undefined) return deny("unknownTopic")
    if (a === "+") return deny("wildcard")
    return canViewRoom(p, a) ? OK : deny("scope")
  }

  if (parts.some((s) => s === "+")) return deny("wildcard")
  if (kind === "cmd") return deny("serverOnly")
  if (kind === "dev") return deny("internal")
  return deny("unknownTopic")
}

/**
 * 화면 연결의 발행 — 명령 토픽만, 그 기기에 제어 권한이 있을 때만. 보관 표시가 붙은 발행은 거절
 * (세대 알림의 보관 발행은 서버 내부 연결만 하고, 화면 연결에는 열지 않는다)
 */
export function authorizePublish(
  conn: Connection,
  topic: string,
  retain: boolean,
  devices: DeviceLookup,
  ctx: PermissionContext
): TopicVerdict {
  const parts = split(topic)
  if (parts === undefined) return deny("unknownTopic")
  if (parts.some((s) => s === "+" || s === "#")) return deny("wildcard")
  const [, kind, a, ...rest] = parts
  if (kind === "dev") return deny("internal")
  if (kind !== "cmd")
    return kind === undefined ? deny("unknownTopic") : deny("serverOnly")
  if (a === undefined || rest.length > 0) return deny("unknownTopic")
  if (retain) return deny("retain")
  const device = devices.device(a)
  if (device === undefined) return deny("unknownDevice")
  return canControlDevice(conn.principal, device, ctx) ? OK : deny("scope")
}
