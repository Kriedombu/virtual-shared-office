// 화면 문구 — 이 앱의 글은 모두 여기에 둔다(합니다체 · 범위는 하이픈 — 판정 표 11 KI-2)
// 린트(appParts)가 이 파일 밖의 한글 글 · JSX 글을 막는다
import type { LocalReason } from "@vso/realtime/browser"

/** 로컬 시뮬레이션이 된 까닭(realtime LocalReason) */
const localReasons: Readonly<Record<LocalReason, string>> = {
  timeout: "원인: 서버가 10초 넘게 응답하지 않습니다.",
  network: "원인: 10초 넘게 서버에 연결할 수 없습니다.",
  serverUnavailable: "원인: 서버가 10초 넘게 요청을 처리하지 못합니다.",
}

export const messages = {
  appName: "키오스크",
  demoNotice: "지원자 개인 데모",

  // ── 맨 아래 줄 · 데모 안내(KI-1 · KI-30 · 업계 대조 D2) ──
  shared: {
    label: "함께 쓰는 데모",
    text: "이 데모는 방문자가 함께 쓰는 한 공간입니다. 매일 04:00(한국 시간)에 초기화됩니다",
    shortText: "이 데모는 방문자가 함께 쓰는 한 공간입니다",
    trial: "체험 단말은 데모용 입구입니다",
  },
  guide: {
    open: "데모 안내",
    title: "데모 안내",
    text: "지원자 개인 데모 · 이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다",
    reset:
      "되돌리는 법: 매일 04:00(한국 시간)과 서버가 잠들었다 깨어날 때 초기화됩니다. 관리자는 관리자 웹의 「초기화」 단추로 언제든 되돌릴 수 있습니다",
    // 화면마다 시나리오(frame/guide.ts — 문 앞 현황판 · 층 입구 안내 · D-094)
    scenarios: {
      "door-now": "① 지금 상태 보기",
      "door-onsite": "② 현장 예약 · 체크인",
      "door-flow": "③ 입주자 웹 예약 반영",
      "floor-now": "① 층 전체 보기",
      "floor-find": "② 빈 방 찾기",
      "floor-flow": "③ 입주자 웹 예약 반영",
      // 다음 앱으로 이어 보기(D-095)
      "door-more": "④ 다른 기기에서 이어 보기",
      "floor-more": "④ 다른 기기에서 이어 보기",
    },
    steps: {
      "door-band": {
        text: "상태 띠와 방 이름에서 이 방의 지금 상태를 봅니다",
        check:
          "「예약 가능」 · 「사용 중」 · 「곧 시작」 · 「체크인 전」을 멀리서도 읽게 크게 보이고, 그 아래에 지금 예약이나 비어 있는 시각이 보입니다",
      },
      "door-facts": {
        text: "재실과 방 환경(온도 · 습도)을 봅니다",
        check:
          "센서가 응답하지 않으면 「재실 없음」이 아니라 「알 수 없음」과 마지막 정상 보고 시각이 보입니다",
      },
      "door-actions": {
        text: "예약 단추로 이 방을 현장에서 예약합니다",
        check:
          "비어 있으면 「지금 예약」, 예약 중이면 「체크인」 · 「30분 연장」 · 「지금 끝내기」가 나옵니다. 만든 예약은 입주자 웹의 회의실 예약에 「현장 예약」으로 보입니다",
      },
      "door-schedule": {
        text: "입주자 웹에서 이 방을 예약하고 「오늘 일정」을 봅니다",
        check:
          "웹에서 만든 예약이 주최자의 성만 보이게 곧 나타납니다. 아래 단추는 입주자 웹 회의실 예약을 새 탭에서 관리자로 바로 엽니다",
      },
      "floor-plan": {
        text: "층 도면에서 방마다 지금 상태를 봅니다",
        check: "방마다 지금 상태가 색과 글로 함께 보입니다",
      },
      "floor-list": {
        text: "방 목록에서 지금 비어 있는 방을 찾습니다",
        check:
          "방마다 상태와 오늘 예약이 한 줄로 보이고, 재실 센서가 응답하지 않으면 「재실 알 수 없음」으로 보입니다",
      },
      "floor-flow": {
        text: "입주자 웹에서 회의실을 예약하고 방 목록을 봅니다",
        check:
          "웹에서 만든 예약이 그 방 줄에 곧 나타납니다. 아래 단추는 입주자 웹 회의실 예약을 새 탭에서 관리자로 바로 엽니다",
      },
      "more-choose": {
        text: "다른 기기에서 이어 볼지 고릅니다",
        check:
          "웹 데모는 여기까지입니다. 이어 볼 기기를 고릅니다(새 탭). 휴대폰 화면은 설치 없이 열리고 둘러보기가 이어집니다. 모바일 앱은 Expo Go · Android 설치 파일로, 데스크톱 키오스크(이 화면을 층 입구에 띄우는 설치형 앱)는 레포를 받아 명령을 붙여 넣어 엽니다",
      },
    },
  },
  // 데모 안내 둘러보기(frame/Tour.tsx — 입주자 웹과 같은 꼴 · D-094)
  tour: {
    introLead:
      "단계마다 볼 곳을 밝히고 옆에 설명합니다. 밝힌 곳은 그대로 눌러 해 볼 수 있습니다",
    start: "둘러보기 시작",
    skip: "나중에",
    prev: "이전",
    next: "다음",
    done: "마치기",
    close: "그만 보기",
    count: (n: number, total: number) => `${n} / ${total}`,
    pointerTitle: "데모 안내는 여기서 다시 볼 수 있습니다",
    pointerText:
      "화면 아래의 「데모 안내」 단추를 누르면 언제든 둘러보기를 처음부터 다시 볼 수 있습니다",
    pointerOk: "확인",
    missing:
      "이 화면에서 볼 곳을 찾지 못했습니다. 화면이 다 그려지면 다시 밝힙니다",
    pickHint: "시나리오를 누르면 그 시나리오의 첫 단계부터 봅니다",
    seen: "모두 봄",
    unseen: "아직 보지 않음",
    pickLabel: "시나리오",
    stepCount: (n: number) => `${n}단계`,
    list: "시나리오 목록",
    openWeb: "입주자 웹 회의실 예약 열기",
    // 다른 기기에서 이어 보기 — 고르기 셋(D-096)
    chooseLabel: "이어 볼 기기",
    openMobileWeb: "휴대폰 화면(웹)에서 이어 보기",
    openMobileApp: "모바일 앱 — QR · 설치 파일",
    openDesktop: "데스크톱 키오스크 빠른 시작",
  },

  // ── 연결 모드(화면 정리 2-0-1 · K-2 · K-4) ──
  connection: {
    server: "서버 연결",
    localTitle: "오프라인 모드",
    localReason: localReasons,
    localNote: "이 화면의 예약 정보는 실제와 다를 수 있습니다",
    offlineTitle: "네트워크가 끊겼습니다",
    offlineReason: "",
    retryIn: (s: number) =>
      s === 0 ? "지금 다시 연결합니다" : `다시 연결하는 중입니다(${s}초 뒤)`,
    syncing: "동기화하는 중입니다",
    generation: "데모가 초기화되었습니다",
    // 끊김 얼럿 설명의 앞 — 뒤에 「다시 연결하는 중입니다(n초 뒤)」가 이어진다
    lastReceived: (hms: string) => `마지막 수신 ${hms} ·`,
  },

  // ── 화면 K-1 단말 등록(KI-10 · KI-11 · KI-28 · KI-33 · KI-34) ──
  start: {
    title: "키오스크 시작",
    // D3 — 제목 아래 「이 화면은 무엇인가」 한 줄(협업 요청 C-10 권고안)
    description:
      "이 기기를 키오스크로 등록합니다. 체험 단말로 바로 시작하거나 관리자 웹에서 발급한 등록 코드를 입력합니다",
    trialDoor: "문 앞 현황판으로 시작",
    trialFloor: "층 입구 안내로 시작",
    trialGroup: "체험 단말로 시작",
    codeLabel: "등록 코드",
    codeHelp: "관리자 웹 단말 화면에서 발급한 8글자 코드입니다",
    codeRequired: "등록 코드를 넣습니다",
    register: "등록",
    pending: "단말을 등록하는 중입니다",
    tabNote: "탭을 닫으면 다시 등록해야 합니다",
    // Electron(apps/desktop) 안 — 갱신 자격을 운영체제 보안 저장소에 둔다(판정 표 12 DT-30 · DT-33 · 쓸 수 없으면 메모리에만)
    desktopNote:
      "기기 보안 영역에 등록 정보를 저장합니다. 저장할 수 없으면 다시 실행할 때 등록해 주십시오",
    trialNote:
      "체험 단말은 데모용 입구입니다. 실제 단말은 관리자 웹에서 발급한 등록 코드로 등록합니다",
    // 무료 서버가 깨어나는 동안 저절로 다시 묻는 중(R-5 · D-123 — 연결 안 됨 · 시간 초과만 · 약 1분까지)
    wakingTitle: "서버를 깨우는 중입니다",
    waking:
      "무료 서버가 깨어나는 데 1분쯤 걸릴 수 있습니다. 깨어나면 저절로 이어집니다",
    unreachableTitle: "서버에 연결할 수 없습니다",
    unreachable:
      "서버에 연결할 수 없습니다. 무료 서버가 깨어나는 데 1분쯤 걸릴 수 있습니다",
    badCode: "이 등록 코드는 쓸 수 없습니다",
    failedTitle: "단말을 등록하지 못했습니다",
    // 거절 — 화면 정리 K-1 · KI-14 · KI-17 · KI-18
    notRegistered: "단말 등록이 없습니다",
    revoked:
      "이 단말의 등록이 폐기되었습니다. 관리자 웹에서 새 등록 코드를 받아야 합니다",
    seedReset:
      "서버가 초기화되어 이 단말을 다시 등록해야 합니다. 관리자 웹의 『재발급』으로 코드를 받습니다",
  },

  // ── 화면 K-2 문 앞 현황판(KI-37-KI-47) ──
  door: {
    // 보이지 않는 페이지 제목(h1) — 화면 제목은 두지 않는다(와이어프레임 K-2)
    pageTitle: (room: string) => `${room} 문 앞 현황판`,
    pageTitleLoading: "문 앞 현황판",
    trialStarted: (room: string) =>
      `체험 단말로 시작했습니다. ${room}만 예약할 수 있습니다`,
    band: {
      free: "예약 가능",
      busy: "사용 중",
      soon: "곧 시작",
      // B6 — 「체크인 전 — n분 뒤 자동 해제」(색과 글로)
      awaiting: (min: number) => `체크인 전 — ${min}분 뒤 자동 해제`,
    },
    freeUntil: (hm: string) => `${hm}까지 비어 있음`,
    freeRest: "오늘 남은 예약 없이 비어 있음",
    nowLabel: "지금 예약",
    nextLabel: "다음 예약",
    reservation: (title: string, range: string, organizer: string) =>
      `${title} · ${range} · ${organizer}`,
    occupancyLabel: "재실",
    occupancy: {
      present: "재실 있음",
      absent: "재실 없음",
      unknown: "알 수 없음",
    },
    lastOk: (hms: string) => `마지막 정상 보고 ${hms}`,
    neverOk: "정상 보고가 아직 없습니다",
    sensorLabel: "방 환경",
    temperature: "온도",
    humidity: "습도",
    celsius: (n: string) => `${n}°C`,
    percent: (n: string) => `${n}%`,
    noSensor: "센서 값이 아직 없습니다",
    actionsLabel: "예약 단추",
    book: (min: number) => `지금 예약 ${min}분`,
    extend: "30분 연장",
    cancel: "취소",
    checkIn: "체크인",
    end: "지금 끝내기",
    schedule: "오늘 일정",
    scheduleEmpty: "오늘 예약이 없습니다",
    scheduleMore: (n: number) => `그 뒤 오늘 예약 ${n}건이 더 있습니다`,
    scheduleItem: (range: string, title: string) => `${range} ${title}`,
    nowMark: "지금",
    loading: "현황을 불러오는 중입니다",
    pollFailed: (s: number) =>
      `예약 정보를 받지 못했습니다. ${s}초 뒤 다시 받습니다`,
    lockedOffline: "연결이 끊겨 예약할 수 없습니다",
    lockedSyncing: "동기화하는 중이라 예약할 수 없습니다",
    lockedLocal:
      "오프라인 모드에서는 예약할 수 없습니다. 서버에 다시 연결되면 예약할 수 있습니다",
    noRoomTitle: "이 단말의 지정 방을 찾지 못했습니다",
    noRoom: "단말 정보와 서버 상태가 맞지 않습니다. 다시 등록해야 합니다",
  },

  // ── 화면 K-3 대화상자(KI-48-KI-60 · KI-76 · KI-77) ──
  dialog: {
    bookTitle: "지금 예약",
    // D3 — 대화상자 제목 아래 설명 한 줄(협업 요청 C-10 권고안 — FormDialog에 설명 칸이 없어 본문 첫 줄)
    bookDescription: "이 회의실을 지금부터 바로 씁니다. 길이와 제목을 고릅니다",
    lengthLabel: "길이",
    length: (min: number, range: string) => `${min}분 · ${range}`,
    lengthBlocked: (hm: string) => `${hm}에 다음 예약이 있어 고를 수 없습니다`,
    titleLabel: "예약 제목",
    titleDefault: "현장 예약",
    titleHelp: "40자까지 씁니다",
    submit: "예약",
    pending: "예약하는 중입니다",
    cancel: "닫기",
    empty: (hm: string) => `다음 예약이 ${hm}에 시작해 지금 예약할 수 없습니다`,
    failed: "예약하지 못했습니다",
    failedDetail: "서버가 예약을 받지 못했습니다. 잠시 뒤 다시 누릅니다",
    conflict: "방금 다른 화면에서 같은 시간을 예약했습니다",
    conflictDetail: "새로 바뀐 일정을 보고 다시 고릅니다",
    denied: "이 단말에서는 할 수 없는 일입니다",
    booked: (range: string) => `${range} 예약했습니다`,
    bookedNoSensor:
      "예약했습니다. 재실 센서가 응답하지 않아 자동으로 끄지 않습니다",
    automationNote: "자동 켜기와 끄기는 서버가 깨어 있을 때만 돕니다",
    extendTitle: "연장",
    extendDescription: "지금 예약을 30분 늘립니다",
    extendRange: (from: string, to: string) => `끝 시각 ${from} → ${to}`,
    extendSubmit: "30분 연장",
    extendPending: "연장하는 중입니다",
    extended: "연장했습니다",
    extendedWarn: (hm: string) => `연장했습니다. ${hm}에 다음 예약이 있습니다`,
    extendLimit: "이 예약은 더 연장할 수 없습니다(2번까지)",
    extendConflict: "다음 예약이 이어져 연장할 수 없습니다",
    extendFailed: "연장하지 못했습니다",
    cancelTitle: "이 예약을 취소합니까?",
    cancelAction: "예약 취소",
    cancelPending: "취소하는 중입니다",
    cancelNote: "취소하면 되돌릴 수 없습니다",
    cancelled: "예약을 취소했습니다",
    cancelFailed: "취소하지 못했습니다",
    checkInTitle: "지금 체크인합니까?",
    checkInAction: "체크인",
    checkInPending: "체크인하는 중입니다",
    checkInNote: "체크인하지 않으면 시작 10분 뒤 예약이 자동 해제됩니다",
    checkedIn: "체크인했습니다",
    checkInFailed: "체크인하지 못했습니다",
    endTitle: "이 예약을 지금 끝냅니까?",
    endAction: "지금 끝내기",
    endPending: "끝내는 중입니다",
    endNote: "끝 시각을 지금으로 당기고 방 기기는 끝날 때 규칙대로 꺼집니다",
    ended: "예약을 끝냈습니다",
    endFailed: "끝내지 못했습니다",
    alreadyEnded: "이미 끝난 예약입니다",
    alreadyCancelled: "이미 취소된 예약입니다",
    released: "체크인이 없어 풀린 예약입니다",
    target: (title: string, range: string) => `${title} · ${range}`,
  },

  // ── 화면 K-4 층 입구 안내(KI-61-KI-66) ──
  floor: {
    // 보이지 않는 페이지 제목(h1) — 화면 제목은 두지 않는다(와이어프레임 K-4)
    pageTitle: (floor: string) => `${floor} 입구 안내`,
    pageTitleLoading: "층 입구 안내",
    planLabel: (floor: string) => `${floor} 도면`,
    listLabel: "방 목록",
    loading: "층 현황을 불러오는 중입니다",
    failed: "층 현황을 받지 못했습니다",
    noReservations: "오늘 예약 없음",
    offlineAsOf: (hm: string) =>
      `네트워크가 끊겼습니다 · ${hm} 기준 현황입니다`,
    localUnknown: "서버가 답하지 않아 현황을 확인할 수 없습니다",
    // 방 목록 줄의 재실 알 수 없음(KI-64 「회의실 A · 재실 알 수 없음 · 마지막 정상 보고 hh:mm:ss」 — 마지막 보고 글은 door.lastOk)
    unknownOccupancy: "재실 알 수 없음",
    direction: "방향",
  },
} as const
