// 아래 탭 막대의 홈 표시줄 몫 — 화면 없는 계산(App.tsx Tabs가 씀)
// iOS: 안전 영역 아래쪽(iPhone 34 · iPad 20)을 통째로 막대 아래에 두면 탭 이름 밑이 빈 흰 띠로 보였다
//   (사용자 「아이폰이나 아이패드 환경에서 끄트머리에 흰색 여백 생긴다」). 홈 표시줄 막대는 아래 끝에서 13pt 안에 있어
//   반만 비워도 탭 칸(누르는 자리)은 그 위에 남는다 — iOS 26의 떠 있는 탭 막대도 안전 영역 안쪽까지 내려와 앉는다
// Android: 3버튼 내비게이션이면 안전 영역이 곧 시스템 단추 자리라 줄이지 않는다
export function tabBarBottom(os: string, inset: number): number {
  return os === "ios" ? Math.round(inset / 2) : inset
}
