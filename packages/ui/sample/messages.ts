// 견본 쪽 글 — 이 쪽의 글은 모두 여기에 둔다(합니다체 · 범위는 하이픈). 앱이 넘길 글을 흉내 낸 것이고 넘침 자료(5-2 6번)를 섞었다
export const messages = {
  title: "관제 부품 견본",
  description:
    "개발 전용 쪽입니다. packages/ui 부품을 한 쪽에 모아 폭 · 접근성 · 간격을 잽니다. 어느 앱 번들에도 들어가지 않습니다.",

  connectionHead: "연결 모드 표시",
  server: "서버 연결",
  localTitle: "로컬 시뮬레이션",
  localReason: "서버가 10초 넘게 답하지 않습니다.",
  localNote: "이 브라우저 안에서만 계산하므로 다른 화면과 맞춰지지 않습니다.",
  offlineTitle: "연결 끊김",
  offlineReason: "서버와 연결이 끊겼습니다.",
  retry: (s: number) => `${s}초 뒤 다시 연결합니다.`,

  syncHead: "다시 맞추는 중 표시",
  syncTitle: "다시 맞추는 중입니다. 끝날 때까지 제어할 수 없습니다.",
  syncNote: "전체 상태를 받는 중입니다.",
  turnOn: "켜기",

  statsHead: "실시간 수치 카드",
  statsLabel: "관제 값",
  pairStatsLabel: "견줄 숫자 타일",
  power: "전력 사용량",
  pm: "미세먼지",
  longStat:
    "회의실 D 북쪽 창가 냉난방 실외기 옆 환경 센서가 잰 평균 온도(길게 쓴 이름)",
  overLimit: "기준 넘음",
  disconnected: "끊김",
  lastSeen: "마지막 수신 오후 2:03:12",
  lastSeenOld: "마지막 수신 오후 2:01:40",

  planHead: "도면 위 기기 표시",
  plan: "3층 도면",
  light: "회의실 A 조명 1",
  hvac: "회의실 B 냉난방",
  outlet:
    "회의실 D 북쪽 창가 회의 탁자 아래 두 번째 콘센트(아주 긴 기기 이름의 넘침 자료)",
  on: "켜짐",
  off: "꺼짐",
  noReport: "보고 없음",
  fault: "장애 주입 중",
  capHead: "도면 칸 높이 상한",
  capPlan: "3층 도면(칸 높이 상한 — 칸 안에서 세로 스크롤)",
  picked: (name: string) => `고른 기기: ${name}`,
  pickNone: "도면에서 기기를 고르면 여기에 이름이 나옵니다.",

  pairHead: "간격 대조(직접 만든 부품과 kriedombu-ui 짝)",
  pairIcon: "조명 켜기",
  pairBadge: "켜짐",
  pairExtraHead: "덧표시 있음 · 없음의 표시 폭",

  commandHead: "명령 진행 표시",
  sent: "켜기 — 보냄",
  accepted: "켜기 — 접수됨",
  responded: "켜기 — 응답 성공, 반영을 기다립니다",
  applied: "켜기 — 반영 확인 오후 2:03:15",
  failed: "켜기 — 실패했습니다. 기기가 실패로 답했습니다",
  timedOut:
    "켜기 — 시간 초과입니다. 기기가 바뀌지 않았다는 뜻은 아닙니다. 지금 기기는 「켜짐」으로 보고합니다",
  unknown: "켜기 — 알 수 없음(서버가 다시 떴습니다)",

  errorHead: "인증 · 권한 오류 표시",
  signInTitle: "로그인 시간이 끝났습니다",
  signInBody: "데모 계정으로 다시 들어갈 수 있습니다.",
  signInAction: "데모 로그인으로 가기",
  deniedTitle: "이 기기를 제어할 권한이 없습니다",
  deniedBody: "다른 제어와 연결은 그대로입니다.",

  occupancyHead: "재실 표시",
  present: "재실 있음",
  absent: "재실 없음",
  occupancyUnknown: "알 수 없음",
  lastOk: "마지막 정상 보고 오후 2:01:40",

  sharedHead: "함께 쓰는 데모 안내",
  sharedLabel: "데모 안내",
  sharedText:
    "이 데모는 방문자가 함께 쓰는 한 공간입니다. 매일 04:00(한국 시간)에 처음 상태로 돌아가고, 관리자는 「처음 상태로」 단추로 되돌릴 수 있습니다.",
  sharedShort: "함께 쓰는 데모 · 매일 04:00 처음 상태로",
  sharedReset:
    "되돌리는 법: 매일 04:00(한국 시간)에 처음 상태로 돌아갑니다. 관리자는 처음 상태로 단추로 되돌릴 수 있습니다.",
  sharedGuide: "시나리오 안내 자리입니다. 앱이 해 볼 것 줄을 넣습니다.",
  sharedAlertTitle: "함께 쓰는 데모입니다",
} as const
