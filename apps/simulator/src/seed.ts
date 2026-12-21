// 시드 — 플랜 3장 「시나리오」: 가상 공유오피스 「모아 워크라운지(가상)」 1개 층 · 회의실 4개 · 기기 약 60대(조명 · 냉난방 · 전원 · 센서)
// 서버가 뜰 때마다(처음 상태로 · 매일 04:00 포함) 여기서 처음 상태를 만든다. 디스크에 남기지 않는다
// 시드를 바꾸면 SEED_VERSION을 올린다(README 재현 환경의 「시드 판」)
import {
  EMPTY_OFF_AFTER_MS,
  type AutomationRule,
  type Device,
  type DeviceValues,
  type KioskAbilities,
  type KioskKind,
  type Room,
} from "@vso/core"

export const SEED_VERSION = "2026-12-21.1"

/** 기기 시뮬레이터의 센서 값 변화에 쓰는 고정 시드(장애 주입 시드와 다름) */
export const SEED_RNG = 20261217

export const SITE_NAME = "모아 워크라운지(가상)"

export const FLOOR = { id: "f3", name: "3층" } as const

export const ZONES = [
  { id: "z-east", name: "동쪽 구역" },
  { id: "z-west", name: "서쪽 구역" },
] as const

export const ROOMS: readonly Room[] = [
  { id: "room-a", floorId: FLOOR.id, zoneId: "z-east", name: "회의실 A" },
  { id: "room-b", floorId: FLOOR.id, zoneId: "z-east", name: "회의실 B" },
  { id: "room-c", floorId: FLOOR.id, zoneId: "z-west", name: "회의실 C" },
  { id: "room-d", floorId: FLOOR.id, zoneId: "z-west", name: "회의실 D" },
]

/** 장애 주입을 걸 수 있는 「시연용」 기기 넷(D-010 9번) — 회의실 A에 모았다 */
export const DEMO_DEVICE_IDS: readonly string[] = [
  "room-a-light-1",
  "room-a-hvac",
  "room-a-outlet-1",
  "room-a-occ",
]

function roomDevices(room: Room): Device[] {
  const base = {
    floorId: room.floorId,
    zoneId: room.zoneId,
    roomId: room.id,
    shared: false,
  }
  const ids: [string, Device["kind"]][] = [
    [`${room.id}-light-1`, "light"],
    [`${room.id}-light-2`, "light"],
    [`${room.id}-hvac`, "hvac"],
    [`${room.id}-outlet-1`, "outlet"],
    [`${room.id}-outlet-2`, "outlet"],
    [`${room.id}-env`, "envSensor"],
    [`${room.id}-occ`, "occupancySensor"],
  ]
  return ids.map(([id, kind]) => ({
    ...base,
    id,
    kind,
    demo: DEMO_DEVICE_IDS.includes(id),
  }))
}

function loungeDevices(): Device[] {
  const out: Device[] = []
  const add = (prefix: string, kind: Device["kind"], count: number) => {
    for (let i = 1; i <= count; i += 1) {
      out.push({
        id: `lounge-${prefix}-${i}`,
        kind,
        floorId: FLOOR.id,
        // 앞 절반은 동쪽 · 뒤 절반은 서쪽
        zoneId: i <= count / 2 ? "z-east" : "z-west",
        shared: true,
        demo: false,
      })
    }
  }
  add("light", "light", 12)
  add("hvac", "hvac", 4)
  add("outlet", "outlet", 12)
  add("env", "envSensor", 4)
  return out
}

/** 기기 60대 — 회의실 넷 × 7대(28) + 라운지 · 업무 공간 공용 32대 */
export const DEVICES: readonly Device[] = [
  ...ROOMS.flatMap(roomDevices),
  ...loungeDevices(),
]

/** 성능 시드(판정 표 17 PF-5)에서 시드 60대에 더하는 합성 기기 수 — 합쳐 1,000대 */
export const PERF_EXTRA_DEVICES = 1000 - 60

/**
 * 성능 시드의 합성 기기 — 환경 센서 · 콘센트를 번갈아 방 넷에 차례로 나눈다(판정 표 17 「사람이 정할 것」 2번 · D-029).
 * 시드 60대의 동작(시연용 넷 · 재실 · 자동화)은 그대로 두려고 재실 센서 · 조명 · 냉난방은 만들지 않고, 시연용으로도 두지 않는다.
 * 콘센트는 방 기기처럼 꺼진 채로 시작한다(예약 · 0명 끄기 자동화가 측정 동안 명령을 내지 않게)
 */
export function perfDevices(count: number): Device[] {
  const out: Device[] = []
  for (let i = 1; i <= count; i += 1) {
    const room = ROOMS[(i - 1) % ROOMS.length]!
    const kind: Device["kind"] = i % 2 === 1 ? "envSensor" : "outlet"
    out.push({
      id: `perf-${kind === "envSensor" ? "env" : "outlet"}-${String(i).padStart(4, "0")}`,
      kind,
      floorId: room.floorId,
      zoneId: room.zoneId,
      roomId: room.id,
      shared: false,
      demo: false,
    })
  }
  return out
}

/** 처음 값 — 기기 종류와 자리마다 정해 둔다 */
export function initialValues(device: Device, index: number): DeviceValues {
  switch (device.kind) {
    case "light":
      return { kind: "light", power: device.shared ? "on" : "off" }
    case "hvac":
      return {
        kind: "hvac",
        power: device.shared ? "on" : "off",
        setpoint: 24,
        temperature: 22.5 + (index % 3) * 0.5,
      }
    case "outlet":
      return device.shared
        ? { kind: "outlet", power: "on", watts: 40 + (index % 5) * 15 }
        : { kind: "outlet", power: "off", watts: 0 }
    case "envSensor":
      return {
        kind: "envSensor",
        temperature: 22 + (index % 4) * 0.5,
        humidity: 44 + (index % 3) * 2,
        pm25: 10 + (index % 5),
      }
    case "occupancySensor":
      return { kind: "occupancySensor", count: 0 }
  }
}

export type SeedAccount = {
  readonly userId: string
  readonly role: "admin" | "operator" | "user"
  /** 운영자가 맡는 구역 */
  readonly zoneIds: readonly string[]
  /** 로그인 단추에 보일 말 */
  readonly label: string
  /** 지어낸 이름 · 내선 — 키오스크 자격에는 이름 원문 · 연락처를 내지 않는다(D-010 5번) */
  readonly name: string
  readonly contact: string
}

/** 데모 계정 — 비밀번호 없이 역할 단추로 토큰을 받는다 */
export const ACCOUNTS: readonly SeedAccount[] = [
  {
    userId: "demo-admin",
    role: "admin",
    zoneIds: [],
    label: "관리자",
    name: "정하늘",
    contact: "내선 2101",
  },
  {
    userId: "demo-operator",
    role: "operator",
    zoneIds: ["z-east"],
    label: "운영자",
    name: "윤서진",
    contact: "내선 2102",
  },
  {
    userId: "demo-user",
    role: "user",
    zoneIds: [],
    label: "일반 사용자",
    name: "김민준",
    contact: "내선 2103",
  },
]

export type SeedTerminal = {
  readonly terminalId: string
  readonly name: string
  /** 단말 꼴(계약 1.8.0 `TerminalKind` — D-045) — 문 앞 `door` · 층 입구 `floor` */
  readonly kind: KioskKind
  /** 맡은 방 — 문 앞만 · 층 입구는 null */
  readonly roomId: string | null
  /** 단말이 선 층 */
  readonly floorId: string
  /** 체험 단말 — 「체험 단말로 시작」 단추로 15분 토큰만 받는다 · 방과 범위는 시드에 고정 */
  readonly trial: boolean
  /** 허용 기능(계약 1.7.0 · 판정 표 10 「사람이 정할 것」 2번) — 시드 단말은 시드에 고정(바꾸는 연산 없음) */
  readonly abilities: KioskAbilities
}

/** 시드 문 앞 단말의 허용 기능 — 즉시 예약 · 연장 · 취소 모두(D-010 5번의 키오스크 동작 그대로) */
const DOOR_ABILITIES: KioskAbilities = {
  instant: true,
  extend: true,
  cancel: true,
}

/** 층 입구 단말의 허용 기능 — 모두 꺼짐(읽기만 — D-045 · 판정 표 11 「사람이 정할 것」 2번) */
const FLOOR_ABILITIES: KioskAbilities = {
  instant: false,
  extend: false,
  cancel: false,
}

/** 시드 단말 셋 — 문 앞 둘(회의실 A · 체험 회의실 B) + 체험 층 입구 하나(계약 1.8.0 · 협업 요청 C-11 권고안) */
export const TERMINALS: readonly SeedTerminal[] = [
  {
    terminalId: "kiosk-room-a",
    name: "회의실 A 입구",
    kind: "door",
    roomId: "room-a",
    floorId: FLOOR.id,
    trial: false,
    abilities: DOOR_ABILITIES,
  },
  {
    terminalId: "kiosk-trial",
    name: "체험 단말(회의실 B 입구)",
    kind: "door",
    roomId: "room-b",
    floorId: FLOOR.id,
    trial: true,
    abilities: DOOR_ABILITIES,
  },
  {
    terminalId: "kiosk-trial-floor",
    name: "체험 단말(3층 입구)",
    kind: "floor",
    roomId: null,
    floorId: FLOOR.id,
    trial: true,
    abilities: FLOOR_ABILITIES,
  },
]

export type SeedReservation = {
  readonly id: string
  readonly roomId: string
  readonly organizerId: string
  readonly title: string
  /** 뜬 때(올림 없음)에서 몇 분 뒤 */
  readonly startMin: number
  readonly endMin: number
}

/** 시드 예약 — 시각은 뜬 때(t0) + 상대 시각으로 다시 계산한다(플랜 3장 3번 표 · backend `src/seed.ts:2` · 판정 표 B-5) */
export const RESERVATIONS: readonly SeedReservation[] = [
  {
    id: "rsv-seed-1",
    roomId: "room-a",
    organizerId: "demo-user",
    title: "주간 회의",
    startMin: 20,
    endMin: 80,
  },
  {
    // 뜨기 전에 시작한 예약 — 시작 자동화는 돌지 않았다(D-010 4번 안 나)
    id: "rsv-seed-2",
    roomId: "room-b",
    organizerId: "demo-operator",
    title: "입주 상담",
    startMin: -30,
    endMin: 30,
  },
  {
    id: "rsv-seed-3",
    roomId: "room-c",
    organizerId: "demo-user",
    title: "기획 검토",
    startMin: 120,
    endMin: 180,
  },
  {
    id: "rsv-seed-4",
    roomId: "room-d",
    organizerId: "demo-admin",
    title: "설비 점검 회의",
    startMin: 240,
    endMin: 300,
  },
]

/**
 * 시드 자동화 규칙 둘(판정 표 18 AR-12 · AR-13 · 플랜 515행 · 사람이 정할 것 1 · 2 · 11번 — D-059).
 * 「재실 0명 10분 → 전원 차단」은 지금까지 코드에 박혀 있던 0명 끄기(D-010 4번 ③)를 그대로 옮긴 것이다 — 대상 조명 · 냉난방 · 방 넷.
 * 「영업 시작 시간」은 09:00 · 매일 · 방 넷 · 조명 · 냉난방
 */
export const RULES: readonly AutomationRule[] = [
  {
    id: "rule-opening",
    name: "영업 시작 — 조명 · 냉난방 켜기",
    condition: { kind: "openingTime", time: "09:00" },
    roomIds: ROOMS.map((r) => r.id),
    kinds: ["light", "hvac"],
    enabled: true,
    revision: 1,
  },
  {
    id: "rule-empty",
    name: "재실 0명 10분 — 전원 차단",
    condition: { kind: "emptyFor", minutes: EMPTY_OFF_AFTER_MS / 60_000 },
    roomIds: ROOMS.map((r) => r.id),
    kinds: ["light", "hvac"],
    enabled: true,
    revision: 1,
  },
]

/** 예약 중인 방의 사람 수(기기 시뮬레이터의 재실 센서 값) */
export const SEED_ATTENDEES = 3
