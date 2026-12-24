// 데모 안내 Drawer를 저절로 열어 달라는 요청(D-093) — 들어간 첫 화면에서 한 번
// - 등록 코드로 등록하거나 체험 단말로 시작한 직후(로그인하고 들어간 첫 화면과 같은 자리) — terminal.ts가 요청
// - 입주자 웹 데모 안내의 「키오스크 열기」(주소 `?tour=1`) — App이 요청
// 새로 고침으로 다시 붙을 때(restore)는 요청하지 않는다. 맨 위 줄 Frame이 그려진 뒤 한 번 가져가 연다
let pending = false

export function requestGuide(): void {
  pending = true
}

/** 요청이 있었으면 참을 주고 지운다(한 번만 열림) */
export function takeGuide(): boolean {
  const asked = pending
  pending = false
  return asked
}

/** 주소에서 둘러보기 요청 이름 */
export const TOUR_PARAM = "tour"
