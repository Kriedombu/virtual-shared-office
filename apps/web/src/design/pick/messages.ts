// 시안 고르기 쪽(S5 · 개발 전용 · 납품 전 지움)의 글 — 이 폴더의 글은 모두 여기에 둔다(앱 src/messages.ts와 같은 규칙)
// 축 · 선택지 · 근거 시안 번호의 출처: docs/시안-대장.md 2절(선택지 폭) · docs/와이어프레임.md 2절(화면마다 과반) · 지난 판정(사이클 워크플로 S6)
// 화면 글은 앱 문구(src/messages.ts)를 먼저 쓰고, 아직 없는 화면(관리자 · 키오스크 · 모바일)만 여기 임시 원고로 둔다

export const pick = {
  title: "시안 고르기",
  description:
    "같은 화면 · 같은 글에서 한 번에 한 가지만 바꿔 봅니다. 권고를 미리 골라 두었습니다. 고른 줄을 그대로 보내거나 「권고대로」라고 답하면 됩니다.",
  decideTitle: "정할 것 — 일곱",
  decideLabel: "정할 것",
  columns: {
    axis: "축",
    chosen: "지금 고른 것",
    recommended: "권고",
    why: "권고 까닭",
  },
  fixedTitle: "정해 둔 것(고르지 않음)",
  fixed: [
    "글꼴은 Pretendard 하나 · 큰 히어로 없음 · 좁고 굵은 표시용 제목 글꼴 없음(지난 판정)",
    "테마 시드는 브랜드 청록 하나(packages/config/theme.json) — 팔레트는 다음 단계(팔레트 판정)에서 고릅니다",
    "배치는 와이어프레임 판정(여섯 모두 A)대로 — 왼쪽 사이드 셸 · 도면 팝오버 · 방 × 시간 격자 · 패널 위 띠 · 층 도면 칠하기 · 첫 화면 맨 위 데모 안내",
    "키오스크는 터치 단말이라 밀도를 넉넉으로 둡니다 · 모바일 앱은 React Native라 여기 그림은 같은 토큰을 쓴 웹 근사입니다",
    "도면의 떠 있는 카드(D2)는 와이어프레임 2번(팝오버)으로 이미 들어 있습니다",
  ],
  answerLabel: "보낼 줄",
  answer: (line: string) => `시안 판정: ${line}`,
  reset: "모두 권고로",
  screenLabel: "화면",
  widthLabel: "폭",
  widths: { wide: "1280", narrow: "360" },
  frameLabel: (screen: string, width: string) => `${screen} · ${width}`,
  refs: (refs: string) => `근거 시안 ${refs}`,
  recommendedMark: "권고",
  offPast: "지난 판정과 어긋남",
} as const

export type AxisText = {
  readonly title: string
  readonly why: string
  readonly options: Readonly<Record<string, { label: string; refs: string }>>
}

export const axes = {
  bg: {
    title: "1. 바탕 · 면 나누기",
    why: "관제 대시보드 과반이 회색 바탕 위 흰 카드(8/12 · 와이어프레임 W-1) · D1 · W3",
    options: {
      card: { label: "① 회색 위 흰 카드", refs: "D1 · W3 · S3" },
      line: { label: "② 흰 + 선", refs: "D3 · S4 · W1 · W2" },
      grayline: { label: "③ 회색 면 + 선", refs: "S1 · S5" },
      dark: { label: "④ 어두움", refs: "D4 · S2 · W5" },
    },
  },
  density: {
    title: "2. 밀도(웹 · 관리자 · 모바일)",
    why: "대장 15건 중 보통이 가장 많음(6) · 관리자 목록 행 높이 과반 ≈51",
    options: {
      compact: { label: "① 빽빽", refs: "D2 · S2 · W1" },
      regular: { label: "② 보통", refs: "D3 · S3 · S4 · S5 · W2 · W3" },
      roomy: { label: "③ 넉넉", refs: "D1 · D4 · D5 · S1 · W5" },
    },
  },
  color: {
    title: "3. 색 쓰는 양",
    why: "강조에만이 10/15 · 지난 판정이 진한 색면을 싫어함",
    options: {
      accent: {
        label: "① 강조에만",
        refs: "D1-D4 · S1 · S2 · S4 · W1 · W3 · W4",
      },
      status: { label: "② 상태 색에만(무채)", refs: "S5 · W2 · W5" },
      fill: { label: "③ 색면", refs: "D5 · S3" },
    },
  },
  side: {
    title: "4. 사이드(처음 모양)",
    why: "글자 펼침 7/15 · 관리자 목록 사이드 16/16 — 접기 단추로 레일도 됩니다",
    options: {
      full: { label: "① 글자 펼침", refs: "D1 · D3 · S3 · S4 · W1 · W2 · W4" },
      rail: { label: "② 아이콘 레일", refs: "D2 · W3" },
    },
  },
  plan: {
    title: "5. 도면 표현",
    why: "도면 화면 구역 칠 7/14 · 층 입구 안내는 「도면 칠하기」로 판정됨",
    options: {
      fill: { label: "① 칠한 구역", refs: "D2 · S4 · S5" },
      line: { label: "② 선 도면 + 기기 표시(지금 앱)", refs: "D1" },
    },
  },
  kiosk: {
    title: "6. 키오스크 바탕",
    why: "지난 판정이 어두운 화면 · 진한 색면을 싫어함 — 앱과 같은 바탕",
    options: {
      same: { label: "① 앱과 같음", refs: "S5" },
      dark: { label: "② 어두움", refs: "D4 · W5" },
    },
  },
  radius: {
    title: "7. 모서리",
    why: "지난 판정 「모서리 작게」 — 지금 앱은 한 단계 큰 값",
    options: {
      base: { label: "① 작게", refs: "지난 판정" },
      up: { label: "② 한 단계 크게(지금 앱)", refs: "W3 · D5" },
    },
  },
} as const satisfies Record<string, AxisText>

export const screens = {
  w1: "W-1 관제 대시보드",
  w2: "W-2 도면 제어",
  w3: "W-3 회의실 예약",
  a1: "관리자 목록(A-2 · A-3 · A-8)",
  k2: "K-2 문 앞 패널",
  k4: "K-4 층 입구 안내",
  m1: "M-1 · M-2 모바일 제어 · 알림",
  m3: "M-3 모바일 예약 · QR",
} as const

// ── 화면 임시 원고(앱에 아직 없는 글) ──
export const copy = {
  brand: "가상 공유오피스 관제",
  nav: {
    main: "관제",
    dashboard: "관제 대시보드",
    control: "도면 제어",
    rooms: "회의실 예약",
    admin: "관리",
    accounts: "사용자",
    terminals: "단말",
    log: "장애 기록",
  },
  account: { name: "정하늘", role: "관리자", logout: "로그아웃" },
  guide: {
    title: "이 데모에서 해 볼 것",
    items: [
      "도면 제어에서 회의실 A 조명을 켜 봅니다 — 명령 진행이 보냄 → 접수 → 반영 확인으로 바뀝니다",
      "장애 주입으로 응답을 늦춰 시간 초과와 다시 시도를 봅니다",
      "회의실 예약을 만들면 시작 시각에 기기가 저절로 켜집니다",
    ],
    reset: "매일 04:00(한국 시간)에 처음 상태로 돌아갑니다",
  },
  dashboard: {
    description: "3층 기기 60대의 지금 상태를 1초마다 봅니다",
    period: "오늘",
    anomalies: "이상 목록",
    anomaliesCount: (n: number) => `기준을 넘은 값 ${n}건`,
    powerTitle: "전력 추이",
    powerName: "전력 사용량",
    rooms: "방별 상태",
  },
  plan: {
    description: "도면에서 기기를 누르면 그 자리에서 켜고 끕니다",
    floor: "층",
    layer: "보기",
    layers: { device: "기기", occupancy: "재실" },
    zoomIn: "확대",
    zoomOut: "축소",
    popTitle: (name: string) => name,
    on: "켜기",
    off: "끄기",
    progress: "명령 진행",
    lounge: "라운지",
  },
  rooms: {
    description: "방 × 시간 격자에서 빈 칸을 눌러 예약합니다",
    today: "오늘",
    prev: "이전 날",
    next: "다음 날",
    tabGrid: "시간표",
    tabPlan: "도면",
    filter: "구역",
    allZones: "모든 구역",
    newReservation: "예약 만들기",
    gridLabel: "회의실 시간표",
    free: "빈 시간",
    beforeCheckIn: "체크인 전",
    inUse: "사용 중",
    room: "회의실",
  },
  admin: {
    title: "사용자",
    description: "데모 계정과 볼 수 있는 구역을 관리합니다",
    add: "사용자 추가",
    search: "이름 검색",
    filter: "역할",
    columns: {
      name: "이름",
      role: "역할",
      zones: "구역",
      state: "상태",
      last: "마지막 접속",
    },
    allZones: "모든 구역",
    active: "사용 중",
    terminalsTitle: "단말",
    logTitle: "장애 기록",
    pageInfo: "1-3 / 3",
  },
  kiosk: {
    free: "지금 비어 있습니다",
    busy: (title: string) => `사용 중 · ${title}`,
    until: (t: string) => `${t}까지`,
    book: "지금 30분 예약",
    extend: "30분 연장",
    todayTitle: "오늘 일정",
    floorTitle: "3층 회의실 안내",
    legend: "방 목록",
    legendItems: { free: "비어 있음", busy: "사용 중", soon: "곧 시작" },
    touch: "방을 누르면 그 방 패널로 예약합니다",
    clockLabel: "지금 시각",
    nowTitle: "지금",
    state: "상태",
    next: "다음 예약",
    organizer: "예약한 사람",
    people: "재실",
    peopleCount: (n: number) => `${n}명`,
    none: "없음",
  },
  mobile: {
    space: "공간",
    spaceValue: "3층 · 회의실 A",
    tabs: { control: "기기", alerts: "알림", rooms: "예약", me: "내 정보" },
    alertsTitle: "이상 알림",
    today: "오늘",
    earlier: "어제",
    filter: "모두",
    myBooking: "내 예약",
    qr: "입장 QR 보기",
    book: "이 방 예약",
    pickTime: "시간 고르기",
    confirm: "예약 확정",
    duration: "30분",
  },
} as const
