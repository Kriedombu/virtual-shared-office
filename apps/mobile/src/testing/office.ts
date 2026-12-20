// 시험 견본 — 방 둘 · 라운지 기기 둘(OfficeData 꼴). 이름은 영문(화면 문구 검사 밖 · 서버가 주는 이름의 자리)
// 시각은 epoch ms · 한국 시간 글은 core toSeoulIso(pnpm test는 시간대 셋에서 돈다)
import {
  toSeoulIso,
  type DeviceKind,
  type DeviceValues,
  type OccupancyView,
} from "@vso/core"
import type { DeviceEntry, OfficeData, RoomEntry } from "@vso/realtime"

/** 2026-12-18 14:03:12 한국 시간 */
export const T0 = Date.parse("2026-12-18T14:03:12+09:00")

export const VALUES: Readonly<Record<DeviceKind, DeviceValues>> = {
  light: { kind: "light", power: "off" },
  hvac: { kind: "hvac", power: "off", setpoint: 22, temperature: 23.4 },
  outlet: { kind: "outlet", power: "off", watts: 0 },
  envSensor: { kind: "envSensor", temperature: 23.4, humidity: 45, pm25: 12 },
  occupancySensor: { kind: "occupancySensor", count: 0 },
}

const SPEC: readonly (readonly [string, DeviceKind, string | undefined])[] = [
  ["room-a-light-1", "light", "room-a"],
  ["room-a-hvac", "hvac", "room-a"],
  ["room-a-env", "envSensor", "room-a"],
  ["room-a-occ", "occupancySensor", "room-a"],
  ["room-b-light-1", "light", "room-b"],
  ["lounge-light-1", "light", undefined],
  ["lounge-outlet-1", "outlet", undefined],
]

export type OfficeInput = {
  readonly generation?: string
  /** 기기마다 값(null — 보고 없음) */
  readonly values?: Readonly<Record<string, DeviceValues | null>>
  /** 기기마다 보고 시각(없으면 T0) */
  readonly reportAt?: Readonly<Record<string, number>>
  readonly faults?: readonly string[]
  readonly occupancy?: Readonly<
    Record<
      string,
      { readonly view: OccupancyView; readonly lastOkAt: number | null }
    >
  >
  /** 이 기기만 둔다 */
  readonly only?: readonly string[]
}

export function office(input: OfficeInput = {}): OfficeData {
  const devices = new Map<string, DeviceEntry>()
  for (const [id, kind, roomId] of SPEC) {
    if (input.only !== undefined && !input.only.includes(id)) continue
    const values =
      input.values?.[id] === undefined ? VALUES[kind] : input.values[id]
    devices.set(id, {
      id,
      kind,
      floorId: "f3",
      zoneId: "z-east",
      ...(roomId === undefined ? {} : { roomId }),
      shared: roomId === undefined,
      demo: false,
      fault: input.faults?.includes(id) === true ? { kind: "delay" } : null,
      state:
        values === null
          ? null
          : {
              values,
              stateVersion: 1,
              reportSeq: 1,
              appliedSeq: 0,
              lastReportAt: toSeoulIso(input.reportAt?.[id] ?? T0),
            },
    })
  }
  const room = (id: string, name: string): RoomEntry => {
    const o = input.occupancy?.[id]
    return {
      id,
      floorId: "f3",
      zoneId: "z-east",
      name,
      occupancy: {
        view: o?.view ?? "absent",
        count:
          o === undefined || o.view === "absent"
            ? 0
            : o.view === "present"
              ? 1
              : null,
        lastOkAt:
          o === undefined || o.lastOkAt === null
            ? null
            : toSeoulIso(o.lastOkAt),
      },
    }
  }
  return {
    generation: input.generation ?? "g1",
    startedAt: toSeoulIso(T0),
    seedVersion: 1,
    site: null,
    floor: null,
    zones: null,
    devices,
    rooms: new Map([
      ["room-b", room("room-b", "Room B")],
      ["room-a", room("room-a", "Room A")],
    ]),
    reservations: new Map(),
  }
}
