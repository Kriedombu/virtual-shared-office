// 주소 — History API 하나(화면 셋 + 데모 로그인). kriedombu-ui AriaRouter · NavLocation이 이 이동과 지금 주소를 쓴다
// 도면 제어(W-2)는 고른 기기를 주소 `?device=<기기 ID>`에 둔다 — 새로고침 · 뒤로 가기 뒤에도 고른 기기가 남는다(판정 표 08 사람이 정할 것 4번)
// 회의실 예약(W-3)은 고른 날짜 · 방 · 탭 · 구역을 주소 `?date=YYYY-MM-DD&room=<방 ID>&view=plan&zone=<구역 ID>`에 둔다(판정 표 09 W3-51 점검 1 · 2)
import { useSyncExternalStore } from "react"

export const paths = {
  login: "/",
  dashboard: "/dashboard",
  control: "/control",
  rooms: "/rooms",
} as const

const EVENT = "vso:navigate"

export function navigate(
  href: string,
  opts?: { readonly replace?: boolean }
): void {
  if (opts?.replace) history.replaceState(null, "", href)
  else history.pushState(null, "", href)
  dispatchEvent(new Event(EVENT))
}

/** 주소가 옮겨질 때마다(앱 안 이동 · 뒤로 가기) — 같은 주소로 다시 가도 알린다. 데모 안내 서랍이 앱 안 이동에 닫힐 때 쓴다(W1-11 · D-037) */
export function subscribeNavigation(fn: () => void): () => void {
  return subscribe(fn)
}

function subscribe(fn: () => void): () => void {
  addEventListener("popstate", fn)
  addEventListener(EVENT, fn)
  return () => {
    removeEventListener("popstate", fn)
    removeEventListener(EVENT, fn)
  }
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, () => location.pathname)
}

/** 지금 주소의 쿼리(「?device=…」) */
export function useSearch(): string {
  return useSyncExternalStore(subscribe, () => location.search)
}

/** W-2 도면 제어 주소 — 기기를 고르면 `?device=` */
export function controlHref(deviceId?: string): string {
  return deviceId === undefined
    ? paths.control
    : `${paths.control}?device=${encodeURIComponent(deviceId)}`
}

/** 주소 쿼리에서 고른 기기 ID */
export function selectedDevice(search: string): string | undefined {
  const id = new URLSearchParams(search).get("device")
  return id === null || id === "" ? undefined : id
}

/** W-3 주소에 남기는 것 — 날짜 · 방 상세 · 탭(도면이면 `view=plan`) · 구역 필터(판정 표 09 W3-51 점검 2 · W3-65-W3-68) */
export type RoomsPick = {
  readonly date?: string | undefined
  readonly room?: string | undefined
  readonly view?: "plan" | undefined
  readonly zone?: string | undefined
}

/** W-3 회의실 예약 주소 — 고른 날짜 · 방 · 탭 · 구역 */
export function roomsHref(pick: RoomsPick): string {
  const q = new URLSearchParams()
  if (pick.date !== undefined) q.set("date", pick.date)
  if (pick.room !== undefined) q.set("room", pick.room)
  if (pick.view !== undefined) q.set("view", pick.view)
  if (pick.zone !== undefined) q.set("zone", pick.zone)
  const text = q.toString()
  return text === "" ? paths.rooms : `${paths.rooms}?${text}`
}

/** 주소 쿼리에서 고른 날짜 · 방 · 탭 · 구역(빈 값 · 모르는 탭은 없음으로) */
export function roomsPick(search: string): {
  readonly date: string | undefined
  readonly room: string | undefined
  readonly view: "plan" | undefined
  readonly zone: string | undefined
} {
  const q = new URLSearchParams(search)
  const get = (k: string) => {
    const v = q.get(k)
    return v === null || v === "" ? undefined : v
  }
  return {
    date: get("date"),
    room: get("room"),
    view: get("view") === "plan" ? "plan" : undefined,
    zone: get("zone"),
  }
}
