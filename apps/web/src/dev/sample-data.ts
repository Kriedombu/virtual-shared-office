// 견본 자료 — 이름 · 수치는 시드(apps/simulator/src/seed.ts)를 옮겼다. 앱끼리 가져다 쓰지 않으므로 값을 복사했다
// 시드 밖 값은 줄마다 「넘침 견본」 · 「상태 견본」으로 표시했다(5-2 6번 — 긴 문자열 · 큰 수)
import type { StatusTone } from "kriedombu-ui"

/** 견본의 「지금」 — 시드 예약은 뜬 때(t0) + 상대 분이라 t0을 이 시각으로 둔다 */
export const NOW = "2026-12-17T14:03:12+09:00"
/** 회의실 C 재실 센서의 마지막 정상 보고(화면 정리 초안 W-1 문구 예시) */
export const LAST_OK = "2026-12-17T14:01:40+09:00"

/** seed.ts SITE_NAME */
export const SITE_NAME = "모아 워크라운지(가상)"

/** seed.ts ACCOUNTS — 일반 사용자 */
export const ACCOUNT = { name: "김민준", role: "일반 사용자" }

export type Occupancy = "occupied" | "vacant" | "unknown"

export type RoomSample = {
  id: string
  name: string
  zone: string
  occupancy: Occupancy
  /** seed.ts initialValues envSensor — 22 + (i % 4) * 0.5 · 40 + (i % 3) * 2 · 10 + (i % 5) */
  temperature: number
  humidity: number
  pm25: number
  offline: number
  /** seed.ts RESERVATIONS(t0 = NOW) */
  reservation: { title: string; from: string; to: string } | null
}

/** seed.ts ROOMS · ZONES · RESERVATIONS — 회의실 B만 지금 예약 중(입주 상담 -30분 ~ +30분) · 재실 SEED_ATTENDEES 3명 */
export const ROOMS: readonly RoomSample[] = [
  {
    id: "room-a",
    name: "회의실 A",
    zone: "동쪽 구역",
    occupancy: "vacant",
    temperature: 22,
    humidity: 40,
    pm25: 10,
    offline: 1,
    reservation: null,
  },
  {
    id: "room-b",
    name: "회의실 B",
    zone: "동쪽 구역",
    occupancy: "occupied",
    temperature: 22.5,
    humidity: 42,
    pm25: 11,
    offline: 0,
    reservation: {
      title: "입주 상담",
      from: "2026-12-17T13:33:12+09:00",
      to: "2026-12-17T14:33:12+09:00",
    },
  },
  {
    id: "room-c",
    name: "회의실 C",
    zone: "서쪽 구역",
    // 상태 견본 — 재실 센서 끊김(화면 정리 초안 W-1 「성공 + 경고」)
    occupancy: "unknown",
    temperature: 23,
    humidity: 44,
    pm25: 12,
    offline: 1,
    reservation: null,
  },
  {
    id: "room-d",
    // 넘침 견본 — 긴 방 이름(시드 이름은 「회의실 D」)
    name: "회의실 D — 서쪽 구역 끝 창가 대회의실(설비 점검 회의 전용 · 최대 12명)",
    zone: "서쪽 구역",
    occupancy: "vacant",
    temperature: 23.5,
    humidity: 40,
    pm25: 13,
    offline: 0,
    reservation: null,
  },
]

export type DeviceState = "ok" | "warn" | "danger" | "off"

export const STATE_TONE: Record<DeviceState, StatusTone> = {
  ok: "success",
  warn: "warning",
  danger: "danger",
  off: "neutral",
}

export type DeviceSample = {
  id: string
  name: string
  place: string
  state: DeviceState
  value: string
  last: string
}

/** seed.ts DEVICES — 회의실 A의 시연용 기기 넷(DEMO_DEVICE_IDS)에 상태 견본을 걸었다 */
export const DEVICES: readonly DeviceSample[] = [
  {
    id: "room-a-light-1",
    name: "조명 1",
    place: "회의실 A",
    state: "ok",
    value: "꺼짐",
    last: NOW,
  },
  {
    id: "room-a-hvac",
    name: "냉난방",
    place: "회의실 A",
    // 상태 견본 — 장애 주입(D-010 9번 시연용 기기)
    state: "danger",
    value: "응답 없음 · 설정 24℃",
    last: "2026-12-17T14:02:58+09:00",
  },
  {
    id: "room-a-outlet-1",
    name: "콘센트 1",
    place: "회의실 A",
    // 상태 견본 — 반영 확인 늦음
    state: "warn",
    value: "꺼짐 · 반영 확인 기다림",
    last: NOW,
  },
  {
    id: "room-a-occ",
    name: "재실 센서",
    place: "회의실 A",
    state: "off",
    value: "0명",
    last: "2026-12-17T14:01:02+09:00",
  },
  {
    id: "room-b-hvac",
    name: "냉난방",
    place: "회의실 B",
    state: "ok",
    value: "켜짐 · 설정 24℃ · 지금 22.5℃",
    last: NOW,
  },
  {
    id: "room-c-occ",
    name: "재실 센서",
    place: "회의실 C",
    state: "off",
    value: "알 수 없음",
    last: LAST_OK,
  },
  {
    id: "lounge-outlet-12",
    // 넘침 견본 — 긴 기기 이름(시드 id lounge-outlet-12)
    name: "공용 콘센트 12(서쪽 구역 창가 긴 책상 끝 — 노트북 충전 전용 멀티탭)",
    place: "라운지",
    state: "ok",
    value: "켜짐 · 70 W",
    last: NOW,
  },
  {
    id: "lounge-env-1",
    name: "환경 센서 1",
    place: "라운지",
    // 상태 견본 — 미세먼지 기준 넘음(화면 정리 초안 W-1 문구 예시 82㎍/㎥)
    state: "warn",
    value: "미세먼지 82㎍/㎥ · 22℃ · 40%",
    last: NOW,
  },
]

/** 숫자 타일 — 전력 12,345.6은 넘침 견본(화면 정리 초안 W-1 넘침 자료), 미세먼지 82는 상태 견본 */
export const TILES = {
  powerKw: 12345.6,
  connected: 57,
  avgTemp: 22.8,
  avgHumidity: 42,
  pm25: 82,
  occupiedRooms: 1,
}

/** 전력 추이 — 최근 10분(넘침 견본 값 둘레) */
export const POWER_TREND: readonly { at: string; kw: number }[] = [
  { at: "2026-12-17T13:54:00+09:00", kw: 12101.2 },
  { at: "2026-12-17T13:55:00+09:00", kw: 12133.8 },
  { at: "2026-12-17T13:56:00+09:00", kw: 12150.4 },
  { at: "2026-12-17T13:57:00+09:00", kw: 12188.9 },
  { at: "2026-12-17T13:58:00+09:00", kw: 12205.1 },
  { at: "2026-12-17T13:59:00+09:00", kw: 12231.7 },
  { at: "2026-12-17T14:00:00+09:00", kw: 12260.3 },
  { at: "2026-12-17T14:01:00+09:00", kw: 12294.6 },
  { at: "2026-12-17T14:02:00+09:00", kw: 12318.2 },
  { at: "2026-12-17T14:03:00+09:00", kw: 12345.6 },
]

export type FaultSample = {
  id: string
  title: string
  state: DeviceState
  at: string
}

export const FAULTS: readonly FaultSample[] = [
  {
    id: "f1",
    title: "회의실 A 냉난방 응답 없음",
    state: "danger",
    at: "2026-12-17T14:02:58+09:00",
  },
  {
    id: "f2",
    title: "라운지 미세먼지 기준 넘음",
    state: "warn",
    at: "2026-12-17T14:02:40+09:00",
  },
  {
    id: "f3",
    title: "회의실 C 재실 센서 보고 끊김",
    state: "off",
    at: LAST_OK,
  },
  {
    id: "f4",
    title: "회의실 B 조명 2 반영 확인",
    state: "ok",
    at: "2026-12-17T13:59:12+09:00",
  },
]

/** 문 앞 현황판 — 회의실 C(seed.ts RESERVATIONS rsv-seed-3 기획 검토 +120 ~ +180분) */
export const KIOSK = {
  room: "회의실 C",
  zone: "서쪽 구역",
  freeUntil: "2026-12-17T16:03:12+09:00",
  temperature: 23,
  humidity: 44,
  pm25: 12,
  today: [
    {
      id: "rsv-seed-3",
      title: "기획 검토",
      from: "2026-12-17T16:03:12+09:00",
      to: "2026-12-17T17:03:12+09:00",
    },
    {
      // 넘침 견본 — 두 줄을 넘는 예약 제목(시드 밖)
      id: "long",
      title:
        "분기 공간 배치안 확정과 회의실 C · D 냉난방 설정 조정 검토 회의(외부 손님 동석 · 현장 예약)",
      from: "2026-12-17T17:30:00+09:00",
      to: "2026-12-17T18:30:00+09:00",
    },
  ],
}
