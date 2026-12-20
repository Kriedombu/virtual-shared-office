// 모바일 짝 부품 쪽(개발 전용 · 납품 전 지움)의 글 — 이 폴더의 글은 모두 여기에 둔다
// 모바일 앱이 직접 만든 부품(React Native)과 같은 역할의 kriedombu-ui 부품을 같은 글로 그린다(판정 표 15 MB-16 간격 대조)

export const pairs = {
  title: "모바일 짝 부품",
  on: "켜기",
  off: "끄기",
  rooms: "방",
  cardLabel: "회의실 A 냉난방",
  cardState: "꺼짐",
  cardValue: "23.9°C",
  notice: "서버 연결",
  sheetTitle: "회의실 A 냉난방",
  sheetBody: "마지막 보고 21:18:17",
  close: "닫기",
  filters: ["전체", "온도", "미세먼지", "연결 끊김"],
  alertsTitle: "이상 알림",
  alertTitle: "온도 기준 넘음",
  alertWhere: "회의실 C · 환경 센서 29.4°C",
  severity: "주의",
  tabs: { control: "기기", alerts: "알림", rooms: "예약" },
  tabsLabel: "화면",
  emptyTitle: "오늘 이상 알림이 없습니다",
  emptyHint:
    "웹 관제 화면의 장애 주입이나 서버가 보내는 기준 넘음 값으로 알림이 생깁니다",
} as const
