// 시험 전용 작은 사무실 — 층 하나 · 구역 둘 · 방 둘 · 기기 여섯(시드가 아니다 — 시드는 apps/simulator 항목에서 만든다)
import type { Device } from "../domain.ts"
import type { DeviceLookup } from "../permission.ts"

export const F1 = "f1"

export const devices: readonly Device[] = [
  {
    id: "r1-light",
    kind: "light",
    floorId: F1,
    zoneId: "z1",
    roomId: "r1",
    shared: false,
    demo: true,
  },
  {
    id: "r1-occ",
    kind: "occupancySensor",
    floorId: F1,
    zoneId: "z1",
    roomId: "r1",
    shared: false,
    demo: false,
  },
  {
    id: "r2-hvac",
    kind: "hvac",
    floorId: F1,
    zoneId: "z2",
    roomId: "r2",
    shared: false,
    demo: true,
  },
  {
    id: "lounge-light",
    kind: "light",
    floorId: F1,
    zoneId: "z1",
    shared: true,
    demo: false,
  },
  {
    id: "lounge-outlet",
    kind: "outlet",
    floorId: F1,
    zoneId: "z2",
    shared: true,
    demo: false,
  },
  {
    id: "lounge-env",
    kind: "envSensor",
    floorId: F1,
    zoneId: "z2",
    shared: true,
    demo: false,
  },
]

const byId = new Map(devices.map((d) => [d.id, d]))

export const lookup: DeviceLookup = {
  device: (id) => byId.get(id),
  hasFloor: (floorId) => floorId === F1,
}
