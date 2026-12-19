// 상태 → tone — 한 곳(ui toneMap · D-025). 색 값이 아니라 kriedombu-ui 상태 역할 이름만
import { toneMap } from "@vso/ui"
import type { Band } from "./model.ts"
import type { OccupancyView } from "./types.ts"

/** 방 띠(K-2) · 도면 칠하기 · 방 목록(K-4) — 쓸 수 있음 · 쓰는 중 · 곧 시작 · 체크인 전 */
export const bandTone = toneMap<Band["kind"]>({
  free: "success",
  busy: "danger",
  soon: "warning",
  awaiting: "warning",
})

/**
 * 재실 — 알 수 없음은 ui OccupancyStatus가 neutral로 고정(여기 값은 쓰지 않음).
 * 「재실 없음」은 「알 수 없음」과 다른 tone이어야 한다(KI-40 — web W1-21과 같은 대응: 빈 방 success · 있음 info)
 */
export const occupancyTone = toneMap<OccupancyView>({
  present: "info",
  absent: "success",
  unknown: "neutral",
})
