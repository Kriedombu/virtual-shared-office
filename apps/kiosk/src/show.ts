// 값 → 화면 글 · 꼴(K-2 · K-4가 함께 씀) — 컴포넌트 파일과 나눠 둔다(react-refresh: 컴포넌트 파일은 컴포넌트만 내보냄)
import type { OccupancyShow } from "@vso/ui"
import { messages } from "./messages.ts"
import { hm, hms, range, type Band, type RoomNow } from "./model.ts"
import { bandTone, occupancyTone } from "./status.ts"
import type { DeviceEntry, RoomEntry } from "./types.ts"

const t = messages.door

export function bandText(b: Band): string {
  return b.kind === "awaiting" ? t.band.awaiting(b.minutes) : t.band[b.kind]
}

/** 띠 Alert의 tone — Alert에는 neutral이 없어 info(띠 넷은 neutral을 쓰지 않음) */
export function bandAlertTone(
  b: Band
): "info" | "success" | "warning" | "danger" {
  const tone = bandTone(b.kind)
  return tone === "neutral" ? "info" : tone
}

/** 재실 표시 — 알 수 없음 글은 자리마다(K-2는 「재실」 칸 아래 「알 수 없음」 · K-4 방 목록은 「재실 알 수 없음」) */
export function occupancyShow(
  room: RoomEntry,
  unknownText: string = t.occupancy.unknown
): OccupancyShow {
  const o = room.occupancy
  if (o.view === "unknown") {
    const at = o.lastOkAt === null ? Number.NaN : Date.parse(o.lastOkAt)
    return {
      known: false,
      text: unknownText,
      lastOk: Number.isNaN(at) ? t.neverOk : t.lastOk(hms(at)),
    }
  }
  return { known: true, tone: occupancyTone(o.view), text: t.occupancy[o.view] }
}

export function sensorValues(sensor: DeviceEntry | undefined): {
  readonly temperature: string | undefined
  readonly humidity: string | undefined
} {
  const v = sensor?.state?.values
  if (v?.kind !== "envSensor")
    return { temperature: undefined, humidity: undefined }
  return {
    temperature: v.temperature.toFixed(1),
    humidity: v.humidity.toFixed(0),
  }
}

/** 지금 예약 글 — 진행 중 예약 · 「hh:mm까지 비어 있음」 · 남은 예약 없음(문 앞과 층 입구가 마지막 글만 다름) */
export function nowText(rn: RoomNow, empty: string): string {
  const cur = rn.current
  if (cur !== undefined)
    return t.reservation(
      cur.title,
      range(cur.startAt, cur.endAt),
      cur.organizer
    )
  if (rn.freeUntil !== undefined) return t.freeUntil(hm(rn.freeUntil))
  return empty
}
