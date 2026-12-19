// 판정 표 07 W1-25 · W1-43 — 화면이 구독하는 토픽: 관리자 · 운영자는 층 와일드카드, 일반 사용자는 보이는 기기마다(범위 밖 기기 토픽은 구독하지 않음) · 방마다 재실
import { expect, test } from "vitest"
import { topicsFor } from "./live.ts"
import type { DeviceEntry, OfficeData } from "./types.ts"

const dev = (id: string): DeviceEntry => ({
  id,
  kind: "light",
  floorId: "f3",
  zoneId: "z-east",
  shared: true,
  demo: false,
  fault: null,
  state: null,
})

const data: OfficeData = {
  generation: "g",
  startedAt: "",
  seedVersion: "",
  site: "",
  floor: {},
  zones: [],
  devices: new Map([["lounge-light-1", dev("lounge-light-1")]]),
  rooms: new Map([
    [
      "room-a",
      {
        id: "room-a",
        floorId: "f3",
        zoneId: "z-east",
        name: "A",
        occupancy: { view: "absent", count: 0, lastOkAt: null },
      },
    ],
  ]),
  reservations: new Map(),
}

test("W1-25 · W1-43 · W3-2 역할마다 구독 — 일반 사용자는 받은 기기만 · 와일드카드 없음 · 방마다 예약", () => {
  expect(topicsFor("admin", data)).toEqual([
    "vso/state/f3/+",
    "vso/occupancy/room-a",
    "vso/reservation/room-a",
  ])
  expect(topicsFor("operator", data)).toEqual([
    "vso/state/f3/+",
    "vso/occupancy/room-a",
    "vso/reservation/room-a",
  ])
  expect(topicsFor("user", data)).toEqual([
    "vso/state/f3/lounge-light-1",
    "vso/occupancy/room-a",
    "vso/reservation/room-a",
  ])
  expect(topicsFor("user", undefined)).toEqual([])
})
