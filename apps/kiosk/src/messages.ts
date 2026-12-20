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
    text: "이 데모는 방문자가 함께 쓰는 한 공간입니다. 매일 04:00(한국 시간)에 처음 상태로 돌아갑니다",
    shortText: "이 데모는 방문자가 함께 쓰는 한 공간입니다",
    trial: "체험 단말은 데모용 입구입니다",
  },
  guide: {
    open: "데모 안내",
    title: "데모 안내",
    text: "지원자 개인 데모 · 이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다",
    reset:
      "되돌리는 법: 매일 04:00(한국 시간)에 처음 상태로 돌아갑니다. 관리자는 관리자 웹의 처음 상태로 단추로 언제든 되돌릴 수 있습니다",
    heading: "이 데모에서 해 볼 것",
    checkLabel: "확인할 것",
    judgement: (table: string, id: string) => `판정 표 ${table} ${id}`,
    // 판정 표 파일 이름(공개 레포 docs/judgement — 링크 주소에 들어감)
    files: {
      web1: "07-web-관제.md",
      web2: "08-web-제어.md",
      web3: "09-web-예약.md",
      admin: "10-admin.md",
      kiosk: "11-kiosk.md",
    },
    scenarios: {
      live: "① 실시간 관제",
      command: "② 명령과 실제 상태",
      flow: "③ 사용자 웹 → 관리자 웹 → 키오스크 반영",
    },
    steps: {
      "live-dashboard": {
        text: "사용자 웹의 관제 대시보드에서 수치 카드와 마지막 갱신 시각을 봅니다",
        check:
          "1초마다 갱신되고, 연결이 끊기면 갱신 멈춤과 마지막 수신 시각이 보입니다",
      },
      "live-occupancy": {
        text: "이 화면의 재실 표시를 봅니다",
        check:
          "센서가 응답하지 않으면 없음이 아니라 알 수 없음과 마지막 정상 보고 시각이 보입니다",
      },
      "command-on": {
        text: "사용자 웹의 도면 제어에서 회의실 A 조명을 켜 봅니다",
        check:
          "명령 진행은 보냄, 접수됨, 반영 확인으로 바뀌고 기기 표시는 기기가 보고할 때 바뀝니다",
      },
      "command-timeout": {
        text: "장애 주입으로 응답을 늦춰 시간 초과를 봅니다",
        check: "시간 초과여도 기기 표시는 기기 보고를 따릅니다",
      },
      "flow-book": {
        text: "사용자 웹의 회의실 예약에서 회의실을 예약합니다",
        check: "이 화면에 주최자의 성만 보이게 나타납니다",
      },
      "flow-admin": {
        text: "관리자 웹에서 키오스크 등록 코드를 내줍니다",
        check:
          "이 화면이 그 코드로 등록되면 관리자 웹 목록에 등록됨으로 보입니다",
      },
      "flow-kiosk": {
        text: "이 화면에서 지금 예약을 눌러 현장 예약을 만듭니다",
        check: "사용자 웹의 회의실 예약에 현장 예약으로 보입니다",
      },
    },
  },

  // ── 연결 모드(화면 정리 2-0-1 · K-2 · K-4) ──
  connection: {
    server: "서버 연결",
    localTitle: "로컬 시뮬레이션",
    localReason: localReasons,
    localNote: "이 화면의 예약 정보는 실제와 다를 수 있습니다",
    offlineTitle: "네트워크가 끊겼습니다",
    offlineReason: "",
    retryIn: (s: number) =>
      s === 0 ? "지금 다시 연결합니다" : `다시 연결하는 중입니다(${s}초 뒤)`,
    syncing: "다시 맞추는 중입니다",
    generation: "데모가 처음 상태로 돌아갔습니다",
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
      "등록은 이 기계의 보안 저장소에 둡니다. 저장소를 쓸 수 없으면 앱을 다시 띄울 때 다시 등록해야 합니다",
    trialNote:
      "체험 단말은 데모용 입구입니다. 실제 단말은 관리자 웹에서 발급한 등록 코드로 등록합니다",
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
      "서버가 처음 상태로 돌아가 이 단말을 다시 등록해야 합니다. 관리자 웹의 『재발급』으로 코드를 받습니다",
  },

  // ── 화면 K-2 문 앞 현황판(KI-37-KI-47) ──
  door: {
    // 보이지 않는 페이지 제목(h1) — 화면 제목은 두지 않는다(와이어프레임 K-2)
    pageTitle: (room: string) => `${room} 문 앞 현황판`,
    pageTitleLoading: "문 앞 현황판",
    trialStarted: (room: string) =>
      `체험 단말로 시작했습니다. ${room}만 예약할 수 있습니다`,
    band: {
      free: "쓸 수 있음",
      busy: "쓰는 중",
      soon: "곧 시작",
      // B6 — 「체크인 전 — n분 뒤 풀림」(색과 글로)
      awaiting: (min: number) => `체크인 전 — ${min}분 뒤 풀림`,
    },
    bandLabel: "방 상태",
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
    lockedSyncing: "다시 맞추는 중이라 예약할 수 없습니다",
    lockedLocal:
      "로컬 시뮬레이션에서는 예약할 수 없습니다. 서버에 다시 연결되면 예약할 수 있습니다",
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
    checkInNote: "체크인하지 않으면 시작 10분 뒤 예약이 풀립니다",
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
