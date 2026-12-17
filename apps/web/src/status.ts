// 상태 → tone 대응(D-025 — ui toneMap에 core 형을 적는다. 값이 빠지면 형 오류 · 판정 표 06 U-1)
// tone은 kriedombu-ui 역할 이름뿐 — 색 값을 내지 않는다(5-2 1번)
import { toneMap } from "@vso/ui"
import type { OccupancyView } from "./types.ts"

/** 기기 연결 — 마지막 보고가 다른 기기보다 DEVICE_STALE_MS 넘게 늦으면 끊김(판정 표 07 「사람이 정할 것」 4번) */
export type Link = "connected" | "stale"

/**
 * 재실 셋 — 「알 수 없음」은 ui OccupancyStatus가 neutral로 고정해 그린다(U-8).
 * 「재실 없음」은 「알 수 없음」과 다른 tone이어야 한다(W1-21) — 빈 방은 쓸 수 있는 방(success) · 있음은 쓰는 중(info)
 */
export const occupancyTone = toneMap<OccupancyView>({
  present: "info",
  absent: "success",
  unknown: "neutral",
})

/** 기기 연결 — 끊김은 LiveStatTiles의 끊김 배지와 같은 neutral */
export const linkTone = toneMap<Link>({
  connected: "success",
  stale: "neutral",
})
