// 주소 `?tour=`(다른 앱의 「이어 보기」 · 시나리오 줄을 새 탭으로 연 것 — D-095)를 처음 그릴 때 받아 둔다
// - 로그인 전이면 앱이 로그인 화면(`/`)으로 옮기며 주소 뒤쪽을 버리고, 로그인 뒤에는 첫 화면으로 옮긴다 — 그래서 주소가 아니라 여기에 남겨 두고
//   로그인 뒤 그려지는 둘러보기(TourProvider)가 한 번 가져간다. 주소에서는 App이 `demo`와 함께 지운다
import { TOUR_PARAM } from "./tour.ts"

let asked: string | undefined

/** 지금 주소의 `?tour=` 값을 받아 둠(App 첫 그림에서 한 번) */
export function keepTourAsk(search: string): void {
  const v = new URLSearchParams(search).get(TOUR_PARAM)
  if (v !== null && v !== "") asked = v
}

/** 받아 둔 값을 주고 지움(한 번만) */
export function takeTourAsk(): string | undefined {
  const v = asked
  asked = undefined
  return v
}

/** `tour`를 뺀 쿼리(앞 「?」 포함 · 남는 것이 없으면 "") */
export function withoutTour(search: string): string {
  const q = new URLSearchParams(search)
  if (!q.has(TOUR_PARAM)) return search
  q.delete(TOUR_PARAM)
  const rest = q.toString()
  return rest === "" ? "" : `?${rest}`
}
