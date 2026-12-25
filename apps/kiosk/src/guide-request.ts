// 데모 안내 Drawer를 저절로 열어 달라는 요청(D-093) — 들어간 첫 화면에서 한 번
// - 등록 코드로 등록하거나 체험 단말로 시작한 직후(로그인하고 들어간 첫 화면과 같은 자리) — terminal.ts가 요청
// - 입주자 웹 데모 안내의 「키오스크 열기」(주소 `?tour=1`) — App이 요청
// 새로 고침으로 다시 붙을 때(restore)는 요청하지 않는다. 맨 위 줄 Frame이 그려진 뒤 한 번 가져가 연다
// - 다른 앱의 「키오스크에서 이어 보기」(주소 `?demo=trial&tour=1` — D-095)는 첫 안내를 건너 첫 단계부터(at 1). 체험 시작이 뒤이어 at 0으로 다시 불러도 큰 쪽이 남는다
let pending: number | undefined

export function requestGuide(at = 0): void {
  pending = Math.max(pending ?? 0, at)
}

/** 요청이 있었으면 열 단계(0 = 첫 안내 · 1 = 첫 단계)를 주고 지운다(한 번만 열림) */
export function takeGuide(): number | undefined {
  const asked = pending
  pending = undefined
  return asked
}

/** 주소에서 둘러보기 요청 이름 */
export const TOUR_PARAM = "tour"
