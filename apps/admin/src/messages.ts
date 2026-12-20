// 화면 문구 — 이 앱의 글은 모두 여기에 둔다(합니다체 · 범위는 하이픈 — 판정 표 10 AD-9)
// 린트(appParts)가 이 파일 밖의 한글 글 · JSX 글을 막는다
import type { Role } from "@vso/core"
import type { LocalReason } from "@vso/realtime/browser"

/** 사람 역할 셋(키오스크는 사람 역할이 아님) */
type PersonRole = Exclude<Role, "kiosk">

const roles: Readonly<Record<PersonRole, string>> = {
  admin: "관리자",
  operator: "운영자",
  user: "일반 사용자",
}

/** 로컬 시뮬레이션이 된 까닭(realtime LocalReason) */
const localReasons: Readonly<Record<LocalReason, string>> = {
  timeout: "원인: 서버가 10초 넘게 응답하지 않습니다.",
  network: "원인: 10초 넘게 서버에 연결할 수 없습니다.",
  serverUnavailable: "원인: 서버가 10초 넘게 요청을 처리하지 못합니다.",
}

export const messages = {
  appName: "관리자 웹",
  demoNotice: "지원자 개인 데모",
  /** 방 이름을 아직 모를 때(다시 맞추는 중) — 내부 ID 대신 */
  unknownRoom: "회의실",
  roles,

  // ── 셸(화면 정리 2-0 admin — AdminFrame) ──
  shell: {
    navTitle: "가상 공유오피스 관리",
    navGroup: "관리",
    nav: {
      status: "서버 상태",
      users: "사용자 · 권한",
      terminals: "단말",
    },
    logout: "로그아웃",
  },

  // 「지원자 개인 데모 · 함께 쓰는 데모」 안내(AD-7 — 페이지마다 notice 자리 Alert(info) · ui SharedDemoAlert)
  sharedDemo: {
    // 제목은 짧게 — 본문이 「지원자 개인 데모 · 이 데모는 …」(AD-7 판정 표 글)로 시작해 되풀이하지 않게
    title: "함께 쓰는 데모",
    text: "지원자 개인 데모 · 이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다. 매일 04:00(한국 시간)에 처음 상태로 돌아가고, 관리자는 서버 상태 화면의 처음 상태로 단추로 언제든 되돌릴 수 있습니다",
    // 좁은 폭(부모 640 이하 — kiosk 띠와 같은 기준)의 짧은 글(AD-7 「좁은 폭은 짧은 글」) — 제목이 「함께 쓰는 데모」라 되풀이하지 않는다
    short:
      "지원자 개인 데모 · 방문자가 함께 쓰는 공간이며 매일 04:00(한국 시간)에 처음 상태로 돌아갑니다",
  },

  // ── S-1 데모 로그인(admin 몫 — 판정 표 10 AD-1-AD-5) ──
  login: {
    title: "관리자 웹 데모 로그인",
    description: "역할 단추를 누르면 그 역할로 들어갑니다. 비밀번호는 없습니다",
    top: "가상 공유오피스 관리자 웹 · 지원자 개인 데모",
    enterAs: (label: string) => `${label}로 들어가기`,
    pending: "들어가는 중입니다",
    loadingLabel: "데모 계정을 불러오는 중입니다",
    empty:
      "들어갈 데모 계정이 없습니다. 서버가 처음 상태로 돌아가는 중일 수 있습니다",
    unreachableTitle: "서버에 연결할 수 없습니다",
    unreachable:
      "서버에 연결할 수 없습니다. 무료 서버가 깨어나는 데 1분쯤 걸릴 수 있습니다",
    retry: "다시 시도",
    shared:
      "이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다",
    accountsLabel: "데모 계정",
    // 거절(AD-3) — 관리자 · 운영자가 아닌 토큰
    rejectedTitle: "관리자 웹은 관리자와 운영자만 쓸 수 있습니다",
    rejected:
      "지금 이 탭의 로그인은 관리자 웹을 쓸 수 없는 역할입니다. 관리자나 운영자 데모 계정으로 다시 들어가 주십시오",
    toLogin: "데모 로그인으로",
    restartedTitle: "서버가 방금 재시작되어 데모가 처음 상태입니다",
    restarted:
      "서버가 방금 재시작되어 데모가 처음 상태입니다. 앞서 바꾼 권한 · 등록한 단말은 시드로 돌아갔습니다",
  },

  // ── 연결 모드(화면 정리 2-0-1 — web과 같은 글) ──
  connection: {
    server: "서버 연결",
    localTitle: "로컬 시뮬레이션",
    localReason: localReasons,
    localNote:
      "로컬 시뮬레이션입니다. 이 브라우저 안에서만 계산하므로 다른 화면과 맞춰지지 않습니다",
    offlineTitle: "서버와 연결이 끊겼습니다",
    offlineReason: "값은 마지막으로 받은 그대로입니다.",
    retryIn: (s: number) =>
      s === 0 ? "지금 다시 연결합니다" : `${s}초 뒤 다시 연결합니다`,
    syncing:
      "최신 상태로 동기화하는 중입니다. 완료될 때까지 제어할 수 없습니다",
    signInTitle: "로그인 시간이 끝났습니다",
    signIn: "로그인 시간이 끝났습니다. 데모 계정으로 다시 들어갈 수 있습니다",
    toLogin: "데모 로그인으로",
    stateFailedTitle: "서버 상태를 받지 못했습니다",
    stateFailed:
      "서버가 전체 상태를 보내지 못했습니다. 다시 시도를 누르면 처음부터 다시 받습니다",
    retry: "다시 시도",
    generationTitle: "데모가 처음 상태로 돌아갔습니다",
    generation:
      "데모가 처음 상태로 돌아갔습니다. 끝나지 않은 명령은 『알 수 없음』으로 닫았습니다",
    permissionTitle: "권한이 바뀌었습니다",
    permission:
      "이 계정의 권한이 바뀌어 연결을 다시 맺었습니다. 새 권한대로 보입니다",
  },

  // ── 화면 A-1 서버 상태(판정 표 10 AD-12-AD-31) ──
  status: {
    title: "서버 상태",
    description:
      "현재 초기화 회차 · 시작 시각 · 활성 연결 · 되돌리기와 장애 주입 기록을 확인합니다",
    loading: "서버 상태를 불러오는 중입니다",
    // 플랜 452행 그대로(AD-13)
    restartReverts:
      "서버가 다시 뜨면 여기서 바꾼 권한과 등록한 단말이 시드로 돌아갑니다",
    sharedApplies: "여기서 바꾼 권한은 다른 방문자에게도 걸립니다",
    noticeTitle: "여기서 바꾼 것",
    tiles: {
      label: "서버 수치",
      generation: "초기화 회차",
      startedAt: "시작 시각",
      connections: "활성 연결",
      devices: "기기",
      demoDevices: "시연용 기기",
      unitDevices: "대",
      unitConnections: "개",
    },
    generationShort: (g: string) => `${g.slice(0, 4)}…`,
    meta: (g: string, hms: string) =>
      `초기화 회차 ${g.slice(0, 4)}… · ${hms}에 시작했습니다`,
    generationHint: (g: string) => `초기화 회차 ${g.slice(0, 4)}…`,
    startedAtHint: (hms: string) => `${hms}에 시작했습니다`,
    unconfirmed: "확인 못 함",
    connectionsAdminOnly: "활성 연결 수는 관리자만 볼 수 있습니다",
    connectionsPaused: "연결이 끊겨 연결 수가 멈췄습니다",
    localUnknownTitle: "로컬 시뮬레이션 중에는 서버 상태를 알 수 없습니다",
    localUnknown:
      "로컬 시뮬레이션 중에는 서버 상태를 알 수 없습니다. 서버에 다시 연결되면 서버 값으로 동기화합니다",
    // 「처음 상태로」(AD-15-AD-17)
    reset: "처음 상태로",
    resetAsk: "데모를 처음 상태로 돌리시겠습니까?",
    resetNotes: [
      "새 초기화 회차가 시작되고 권한 · 단말 · 예약 · 명령 기록이 시드로 돌아갑니다",
      "연결되어 있던 다른 방문자의 화면이 끊겼다가 다시 동기화합니다",
    ],
    resetAction: "처음 상태로 돌리기",
    resetPending: "처음 상태로 돌리는 중입니다",
    cancel: "닫기",
    resetDone: (g: string) =>
      `데모를 처음 상태로 돌렸습니다. 새 초기화 회차 ${g.slice(0, 4)}…`,
    resetDoneTitle: "처음 상태로 돌렸습니다",
    resetWarn: (n: number) =>
      `처음 상태로 돌렸습니다. 연결되어 있던 화면 ${n}개가 동기화하고 있습니다`,
    resetFailedTitle: "처음 상태로 돌리지 못했습니다",
    resetFailed:
      "서버가 처음 상태로 돌리기를 받지 못했습니다. 초기화 회차는 그대로입니다. 다시 시도를 누르면 같은 요청으로 다시 보냅니다",
    resetRetry: "다시 시도",
    resetAdminOnly: "처음 상태로 돌리기는 관리자만 할 수 있습니다",
    resetLocked:
      "동기화하는 동안 · 연결이 끊긴 동안은 처음 상태로 돌릴 수 없습니다",
    resetLockedLocal: "로컬 시뮬레이션 중에는 처음 상태로 돌릴 수 없습니다",
    // 패널 「다시 뜨면 돌아가는 것」(AD-14 — 플랜 3장 3번 표 요약)
    revertsTitle: "재시작되면 돌아가는 것",
    revertsLabel: "다시 뜰 때 바뀌는 것",
    revertsSeed: "시드로 돌아감",
    revertsGone: "사라짐",
    reverts: {
      permissions: "권한(역할 · 담당 구역)",
      terminals: "단말 등록",
      reservations: "예약",
      commands: "명령 기록",
      automation: "자동화 기록",
      tokens: "사용자 토큰",
      faults: "장애 주입",
    },
    // 패널 「되돌리기」(AD-18)
    rollbackTitle: "되돌리기",
    nextDaily: "다음 매일 되돌림",
    nextDailyValue: "04:00(한국 시간)",
    lastRollback: "마지막 되돌림",
    // 장애 주입 기록(AD-20)
    faultsTitle: "장애 주입 기록",
    faultsLabel: "장애 주입 기록",
    faultsEmpty: "켜진 장애 주입이 없습니다",
    faultsFailed: "장애 주입 기록을 받지 못했습니다",
    faultCols: {
      at: "켠 시각",
      device: "시연용 기기",
      scenario: "시나리오",
      source: "켠 곳",
    },
    faultSource: {
      scenario: "지정 시나리오",
      random: "무작위",
    },
    faultRandom: (seed: number) => `무작위(시드 ${seed})`,
    faultPending: "켜 둠 · 아직 걸리지 않음",
    faultsRetry: "다시 시도",
  },

  // ── 화면 A-2 사용자 · 권한(판정 표 10 AD-32-AD-41) ──
  users: {
    title: "사용자 · 권한",
    description:
      "사용자를 골라 역할 · 담당 구역 · 권한 표 · 활성 연결을 보고 바꿉니다",
    listLabel: "사용자 목록",
    detailLabel: "사용자 상세",
    loading: "사용자를 불러오는 중입니다",
    empty: "사용자를 고르면 권한을 볼 수 있습니다",
    adminOnlyTitle: "사용자와 단말은 관리자만 볼 수 있습니다",
    adminOnly:
      "운영자는 서버 상태만 볼 수 있습니다. 사용자와 단말을 보려면 관리자 데모 계정으로 들어가 주십시오",
    loadFailedTitle: "사용자를 불러오지 못했습니다",
    loadFailed:
      "서버가 사용자 목록을 보내지 못했습니다. 다시 시도를 누르면 다시 받습니다",
    retry: "다시 시도",
    cols: {
      name: "이름",
      role: "역할",
      zones: "구역",
      connections: "활성 연결",
    },
    zonesAll: "모든 구역",
    zonesNone: "구역 없음",
    connectionsCount: (n: number) => `${n}개`,
    connectionsUnknown: "—",
    roleSection: "역할 · 담당 구역",
    roleField: "역할",
    zonesField: "담당 구역",
    zonesHelp: "운영자에게만 남습니다",
    save: "저장",
    edit: "수정",
    saving: "저장하는 중입니다",
    saveFailed: "권한을 저장하지 못했습니다",
    saveFailedDetail:
      "서버가 저장을 받지 못했습니다. 값은 그대로입니다. 다시 저장을 누르면 같은 요청으로 다시 보냅니다",
    saved: (n: number) =>
      `권한을 바꿨습니다. 이 사용자의 활성 연결 ${n}개를 끊었습니다`,
    savedTitle: "권한을 바꿨습니다",
    savedWarn:
      "권한을 바꿨습니다. 다른 방문자에게도 적용되고, 서버가 재시작되면 시드로 돌아갑니다",
    cannotChange: "이 사용자의 권한을 바꿀 수 없습니다",
    cannotChangeOperator:
      "이 사용자의 권한을 바꿀 수 없습니다. 권한 바꾸기는 관리자만 할 수 있습니다",
    lockedLocal: "로컬 시뮬레이션 중에는 권한을 바꿀 수 없습니다",
    lockedSync: "동기화하는 동안 · 연결이 끊긴 동안은 권한을 바꿀 수 없습니다",
    connectionsPaused: "연결이 끊겨 연결 수가 멈췄습니다",
    revertedTitle: "서버가 재시작되어 권한이 시드로 돌아갔습니다",
    reverted:
      "서버가 재시작되어 권한이 시드로 돌아갔습니다. 목록은 시드 값입니다",
    permTitle: "권한 표",
    permLabel: "되는 일과 안 되는 일",
    permOn: "됨",
    permOff: "안 됨",
    perm: {
      viewAll: "모든 기기 상태 보기",
      viewShared: "공용 기기 상태 보기",
      control: (zone: string) => `${zone} 기기 제어`,
      controlReserved: "예약 중인 방의 기기 제어",
      ack: (zone: string) => `${zone} 이상 확인`,
    },
    openTitle: "활성 연결",
    openLabel: "활성 연결 목록",
    openEmpty: "활성 연결이 없습니다",
    openAt: (hms: string) => `${hms}에 연결됨`,
    openId: "연결 ID",
    openSince: "연결 시각",
  },

  // ── 화면 A-3 단말 등록 · 상태(판정 표 10 AD-42-AD-53) ──
  terminals: {
    title: "단말",
    description:
      "단말마다 지정 방 · 허용 기능 · 상태 · 활성 연결을 보고, 등록 코드를 발급하거나 폐기합니다",
    listLabel: "단말 목록",
    detailLabel: "단말 상세",
    loading: "단말을 불러오는 중입니다",
    empty: "단말을 고르면 지정 방과 허용 기능을 볼 수 있습니다",
    loadFailedTitle: "단말을 불러오지 못했습니다",
    loadFailed:
      "서버가 단말 목록을 보내지 못했습니다. 다시 시도를 누르면 다시 받습니다",
    retry: "다시 시도",
    cols: {
      name: "이름",
      room: "지정 방",
      state: "상태",
      refreshed: "마지막 갱신",
      connections: "활성 연결",
    },
    state: {
      registered: "등록됨",
      revoked: "폐기됨",
    },
    trial: "체험 단말",
    // 층 입구 단말(계약 1.8.0)은 맡은 방 대신 층 전체를 보기만 한다(D-045)
    floorWide: "층 입구 — 층 전체 보기만",
    seedFixed: "시드에 고정 — 넓힐 수 없음",
    refreshedNever: "받은 적 없음",
    refreshedAt: (hms: string) => `${hms}`,
    connectionsCount: (n: number) => `${n}개`,
    abilitiesTitle: "허용 기능",
    abilitiesLabel: "단말 허용 기능",
    abilities: {
      instant: "즉시 예약",
      extend: "연장",
      cancel: "취소",
    },
    room: "지정 방",
    // 코드 내주기(AD-43)
    issue: "등록 코드 발급",
    issueTitle: "등록 코드 발급",
    issueSubmit: "코드 만들기",
    issuePending: "코드를 만드는 중입니다",
    nameField: "단말 이름",
    nameHelp: "40자까지 · 비우면 「새 단말」",
    roomField: "지정 방",
    abilitiesField: "허용 기능",
    abilitiesHelp: "만든 뒤에는 바꿀 수 없습니다",
    issueFailed: "등록 코드를 만들지 못했습니다",
    issueFailedDetail:
      "서버가 코드를 만들지 못했습니다. 다시 누르면 같은 요청으로 다시 보냅니다",
    codeTitle: "등록 코드",
    codeMade: (code: string) =>
      `등록 코드 ${code} 를 만들었습니다. 10분 안에 한 번 쓸 수 있습니다`,
    codeLabel: "등록 코드",
    codeOnce:
      "이 대화상자를 닫으면 코드를 다시 보일 수 없습니다. 키오스크의 등록 화면에 넣어 주십시오",
    copy: "복사",
    copied: "복사했습니다",
    copyFailed: "복사하지 못했습니다",
    copyWhat: "등록 코드 복사",
    due: (min: number, s: number, until: string) =>
      `${min}분 ${s}초 남음 · ${until}까지`,
    dueOver: (until: string) => `만료되었습니다 · ${until}`,
    codeClose: "닫기",
    registeredWarn: "등록했습니다. 서버가 재시작되면 이 단말 등록이 사라집니다",
    // 폐기(AD-46)
    revoke: "폐기",
    revokeAsk: (name: string) => `${name}을(를) 폐기하시겠습니까?`,
    revokeNotes: [
      "이 단말의 인증 정보를 지우고 활성 연결을 곧바로 끊습니다",
      "다시 쓰려면 재발급으로 새 등록 코드를 받아야 합니다",
    ],
    revokeAction: "폐기하기",
    revokePending: "폐기하는 중입니다",
    revoked: (n: number) => `폐기했습니다. 활성 연결 ${n}개를 끊었습니다`,
    revokedTitle: "폐기했습니다",
    revokeFailed: "폐기하지 못했습니다",
    alreadyRevoked:
      "다른 관리자가 이미 폐기한 단말입니다. 폐기됨으로 다시 그렸습니다",
    // 다시 내주기(AD-47)
    reissue: "재발급",
    reissueAsk: (name: string) => `${name}에 새 등록 코드를 발급하시겠습니까?`,
    reissueNotes: [
      "이전 인증 정보를 지우고 활성 연결을 끊습니다",
      "새 등록 코드로 다시 등록하면 같은 단말이 등록됨이 됩니다",
    ],
    reissueAction: "재발급",
    reissuePending: "재발급하는 중입니다",
    reissued: (n: number) =>
      `새 등록 코드를 발급했습니다. 활성 연결 ${n}개를 끊었습니다`,
    reissueFailed: "재발급하지 못했습니다",
    // 잠금(AD-48 · AD-50 · 운영자)
    trialLocked: "체험 단말은 시드에 고정되어 폐기하거나 재발급할 수 없습니다",
    adminOnlyAction: "단말 등록 · 폐기 · 재발급은 관리자만 할 수 있습니다",
    lockedLocal: "로컬 시뮬레이션 중에는 단말을 등록하거나 폐기할 수 없습니다",
    lockedSync:
      "동기화하는 동안 · 연결이 끊긴 동안은 단말을 등록하거나 폐기할 수 없습니다",
    connectionsPaused: "연결이 끊겨 연결 수가 멈췄습니다",
    goneTitle: (n: number) =>
      `서버가 재시작되어 시드에 없는 단말 ${n}개가 사라졌습니다`,
    gone: "목록은 시드 단말입니다",
  },

  // 좁은 폭(부모 800 아래)에서 상세만 보일 때 목록으로 돌아가는 링크(ListDetailPage 예제 꼴)
  back: "목록으로",

  // REST 오류의 공통 글(problem detail이 없을 때)
  errors: {
    network:
      "서버에 연결할 수 없었습니다. 연결을 확인하고 다시 시도해 주십시오",
    timeout: "서버가 10초 안에 응답하지 않았습니다. 다시 시도해 주십시오",
    forbidden: "이 일을 할 권한이 없습니다",
    unexpected: "서버 답을 읽지 못했습니다. 다시 시도해 주십시오",
    server: "서버가 요청을 처리하지 못했습니다. 다시 시도해 주십시오",
  },
} as const

export type Messages = typeof messages
