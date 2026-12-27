// 화면 문구 — 이 앱의 글은 모두 여기에 둔다(합니다체 · 범위는 하이픈 — 판정 표 10 AD-9)
// 린트(appParts)가 이 파일 밖의 한글 글 · JSX 글을 막는다
import { josaRo, type Role } from "@vso/core"
import type { LocalReason } from "@vso/realtime/browser"

/** 사람 역할 셋(키오스크는 사람 역할이 아님) */
type PersonRole = Exclude<Role, "kiosk">

const roles: Readonly<Record<PersonRole, string>> = {
  admin: "관리자",
  operator: "운영자",
  user: "일반 사용자",
}

/** 장애 시나리오 이름 → 화면 글(simulator faults.ts의 이름 — web과 같은 글 · 모르는 이름은 서버가 준 글을 그대로 · D-065) */
const faultScenarios: Readonly<Record<string, string>> = {
  "slow-response": "늦은 응답(3초)",
  "very-slow-response": "아주 늦은 응답(8초 — 시간 초과)",
  "double-response": "응답 두 번",
  reorder: "다음 명령 둘의 순서 바꿈",
  "drop-and-return": "10초 끊겼다 돌아옴",
  "late-old-report": "옛 보고가 5초 뒤 다시 옴",
  "sensor-silence": "센서 60초 침묵",
  "long-sensor-silence": "센서 15분 침묵",
  "double-delivery": "기기에 두 번 전달",
  "ack-no-apply": "응답만 하고 적용 · 보고를 8초 미룸",
  "fail-response": "기기가 실패로 답함",
  "late-zero": "0명 보고를 35초 늦춰 보냄",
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
  /** 방 이름을 아직 모를 때(동기화하는 중) — 내부 ID 대신 */
  unknownRoom: "회의실",
  roles,

  // ── 셸(화면 정리 2-0 admin — AdminFrame) ──
  shell: {
    navTitle: "가상 공유오피스 관리",
    navGroup: "관리",
    nav: {
      status: "서버 상태",
      usage: "오늘 회의실 사용",
      users: "사용자 · 권한",
      terminals: "단말",
      controlLog: "제어 기록",
      rules: "자동화 규칙",
      suggestions: "제안",
    },
    ruleNew: "규칙 만들기",
    ruleEdit: "규칙 고치기",
    logout: "로그아웃",
  },

  // 「지원자 개인 데모 · 함께 쓰는 데모」 안내(AD-7 — 페이지마다 notice 자리 Alert(info) · ui SharedDemoAlert)
  sharedDemo: {
    // 제목은 짧게 — 본문이 「지원자 개인 데모 · 이 데모는 …」(AD-7 판정 표 글)로 시작해 되풀이하지 않게
    title: "함께 쓰는 데모",
    text: "지원자 개인 데모 · 이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다. 매일 04:00(한국 시간)에 초기화되고, 관리자는 서버 상태 화면의 초기화 단추로 언제든 되돌릴 수 있습니다",
    // 좁은 폭(부모 640 이하 — kiosk 띠와 같은 기준)의 짧은 글(AD-7 「좁은 폭은 짧은 글」) — 제목이 「함께 쓰는 데모」라 되풀이하지 않는다
    short:
      "지원자 개인 데모 · 방문자가 함께 쓰는 공간이며 매일 04:00(한국 시간)에 초기화됩니다",
    // 페이지 머리 배지 + 보조 단추 「데모 안내」 → 둘러보기(사용자 웹 D-077과 같은 꼴 · D-083)
    badge: "함께 쓰는 데모",
    open: "데모 안내",
    guideTitle: "데모 안내",
  },

  // 데모 안내 둘러보기(D-083 — 사용자 웹 D-077과 같은 꼴: 첫 안내 카드 → 단계마다 볼 곳을 밝혀 옆 카드에 설명). 줄의 순서 · 가는 곳은 shell/guide.ts
  guide: {
    reset:
      "되돌리는 법: 매일 04:00(한국 시간)과 서버가 잠들었다 깨어날 때 초기화됩니다. 관리자는 서버 상태 화면의 「초기화」 단추로 언제든 되돌릴 수 있습니다",
    // 역할마다 시나리오(D-092) — 운영자는 관리자만 하는 줄을 뺀 넷이라 이름도 그 줄에 맞춤
    scenarios: {
      server: "① 함께 쓰는 서버 상태",
      control: "② 명령과 실제 상태 · 자동화",
      flow: "③ 입주자 웹 → 관리자 웹 → 키오스크 반영",
    },
    operatorScenarios: {
      server: "① 함께 쓰는 서버 상태",
      control: "② 자동화 규칙과 제안",
      flow: "③ 오늘 회의실 사용 → 키오스크",
    },
    // 운영자 — 다른 줄만(활성 연결 수는 관리자만 봄)
    operatorSteps: {
      "server-tiles": {
        text: "서버 상태의 수치 카드에서 「초기화 회차」와 기기 수를 봅니다",
        check:
          "관리자가 초기화하면 초기화 회차가 바뀝니다. 활성 연결 수는 관리자만 볼 수 있습니다",
      },
    } as Partial<Record<string, { text: string; check: string }>>,
    steps: {
      "server-tiles": {
        text: "서버 상태의 수치 카드에서 「초기화 회차」와 「활성 연결」을 봅니다",
        check:
          "다른 브라우저가 데모에 들어오면 활성 연결이 늘고, 초기화하면 초기화 회차가 바뀝니다",
      },
      "server-reset": {
        text: "「초기화」 단추를 눌러 확인 창을 엽니다",
        check:
          "확인 창에 끊길 연결 수가 보이고, 초기화하면 모든 화면이 새 초기화 회차로 동기화됩니다",
      },
      "control-log": {
        text: "제어 기록에서 최근 명령을 봅니다",
        check:
          "사람이 보낸 명령과 자동화가 보낸 명령이 「누가」 칸으로 나뉘고, 결과는 기기 응답에 따라 「접수됨 → 반영 확인 · 실패 · 시간 초과」로 바뀝니다. 줄의 시각을 누르면 상세의 「이유」 칸에 자동화 규칙 이름이 보입니다",
      },
      "control-rules": {
        text: "자동화 규칙 목록에서 규칙의 마지막 실행을 봅니다",
        check:
          "규칙이 돈 때는 「마지막 실행」 칸에 시각이 보입니다. 규칙이 켜고 끈 기기는 제어 기록에 「자동화」로 남습니다. 어느 규칙이 보냈는지는 관리자가 제어 기록 상세에서 봅니다",
      },
      "control-suggestions": {
        text: "제안 목록에서 모의 분석 결과로 만든 규칙 수정 제안을 봅니다",
        check:
          "승인하기 전에는 규칙이 바뀌지 않고, 승인하면 규칙 목록에 바로 나타납니다",
      },
      "flow-usage": {
        text: "오늘 회의실 사용에서 방마다 「지난 예약 시간」과 「재실 있음 시간」을 봅니다",
        check:
          "입주자 웹에서 만든 예약과 자동 해제된 예약이 방마다 「지난 예약 시간」 · 「자동 해제」 칸에 더해집니다(예약 시간은 시작한 뒤 지난 몫만 셉니다)",
      },
      "flow-users": {
        text: "사용자 · 권한에서 운영자의 담당 구역을 바꿔 봅니다",
        check:
          "그 사용자의 연결이 끊겼다가 새 권한으로 다시 연결되어, 입주자 웹에서 보이는 기기가 바뀝니다",
      },
      "flow-terminal": {
        text: "단말에서 「등록 코드 발급」을 눌러 키오스크 등록 코드를 만듭니다",
        check:
          "키오스크가 그 코드로 등록되면 이 목록에 「등록됨」으로 보입니다",
      },
      // 다음 앱으로 이어 보기(D-095)
      "flow-kiosk": {
        text: "키오스크에서 이어 봅니다",
        check:
          "입주자 웹에서 만든 회의실 B 예약이 키오스크 문 앞 현황판(체험 단말 — 회의실 B)에 보입니다. 아래 단추를 누르면 키오스크가 새 탭에서 체험 단말로 열리고 둘러보기가 이어집니다",
      },
    },
  },

  // 데모 안내 둘러보기 단추 · 카드(사용자 웹과 같은 글)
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
    // 들어올 때 뜨는 첫 안내 · 닫은 뒤 「데모 안내」 단추 자리 안내(D-092)
    // 첫 안내 본문 — 초기화 안내는 아래 끝 줄(guide.reset)에 있어 되풀이하지 않음(머리 Alert의 sharedDemo.text와 따로)
    introText:
      "지원자 개인 데모 · 이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다",
    hideToday: "오늘 하루 보지 않기",
    pointerTitle: "데모 안내는 여기서 다시 볼 수 있습니다",
    pointerText:
      "페이지 위의 「데모 안내」 단추를 누르면 언제든 둘러보기를 처음부터 다시 볼 수 있습니다",
    pointerOk: "확인",
    missing:
      "이 화면에서 볼 곳을 찾지 못했습니다. 그 화면으로 가면 다시 밝힙니다",
    goThere: "그 화면으로 가기",
    // 밝힌 곳 안 링크로 다른 화면에 갔을 때(규칙 이름 → 규칙 고치기) — 오류처럼 읽히지 않게(사용자 2026-12-26 「하이라이트가 아예없어. 정상인가?」 · D-104)
    away: "이 단계는 다른 화면에서 봅니다. 그 화면으로 돌아가면 다시 밝힙니다",
    goBack: "그 화면으로 돌아가기",
    // 첫 안내 시나리오 줄 · 단계 카드 「시나리오 목록」(D-094 · D-095 — 사용자 웹과 같은 글)
    pickHint: "시나리오를 누르면 그 시나리오의 첫 단계부터 봅니다",
    pickLabel: "시나리오",
    stepCount: (n: number) => `${n}단계`,
    seen: "모두 봄",
    unseen: "아직 보지 않음",
    list: "시나리오 목록",
    // 다음 앱으로 이어 보기(D-095 — 체험 단말로 바로 들어가 그 앱 둘러보기 첫 단계부터)
    openKiosk: "키오스크에서 이어 보기",
  },

  // ── S-1 데모 로그인(admin 몫 — 판정 표 10 AD-1-AD-5) ──
  login: {
    title: "관리자 웹 데모 로그인",
    description: "역할 단추를 누르면 그 역할로 들어갑니다. 비밀번호는 없습니다",
    top: "가상 공유오피스 관리자 웹 · 지원자 개인 데모",
    enterAs: (label: string) => `${label}${josaRo(label)} 들어가기`,
    pending: "들어가는 중입니다",
    loadingLabel: "데모 계정을 불러오는 중입니다",
    empty: "들어갈 데모 계정이 없습니다. 서버가 초기화되는 중일 수 있습니다",
    // 무료 서버가 깨어나는 동안 저절로 다시 묻는 중(R-5 · D-123 — 연결 안 됨 · 시간 초과만 · 약 1분까지)
    wakingTitle: "서버를 깨우는 중입니다",
    waking:
      "무료 서버가 깨어나는 데 1분쯤 걸릴 수 있습니다. 깨어나면 저절로 이어집니다",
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
    restartedTitle: "서버가 방금 재시작되어 데모가 초기화되었습니다",
    restarted:
      "서버가 방금 재시작되어 데모가 초기화되었습니다. 앞서 바꾼 권한 · 등록한 단말은 초기 데이터로 되돌아갔습니다",
  },

  // ── 연결 모드(화면 정리 2-0-1 — web과 같은 글) ──
  connection: {
    server: "서버 연결",
    localTitle: "오프라인 모드",
    localReason: localReasons,
    localNote:
      "오프라인 모드입니다. 이 브라우저 안에서만 계산하므로 다른 화면과 맞춰지지 않습니다",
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
    generationTitle: "데모가 초기화되었습니다",
    generation:
      "데모가 초기화되었습니다. 끝나지 않은 명령은 『알 수 없음』으로 닫았습니다",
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
      "서버가 재시작되면 여기서 바꾼 권한과 등록한 단말이 초기 데이터로 되돌아갑니다",
    sharedApplies: "여기서 바꾼 권한은 다른 방문자에게도 적용됩니다",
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
    localUnknownTitle: "오프라인 모드 중에는 서버 상태를 알 수 없습니다",
    localUnknown:
      "오프라인 모드 중에는 서버 상태를 알 수 없습니다. 서버에 다시 연결되면 서버 값으로 동기화합니다",
    // 「초기화」(AD-15-AD-17)
    reset: "초기화",
    resetAsk: "데모를 초기화하시겠습니까?",
    resetNotes: [
      "새 초기화 회차가 시작되고 권한 · 단말 · 예약 · 명령 기록이 초기 데이터로 되돌아갑니다",
      "연결되어 있던 다른 방문자의 화면이 끊겼다가 다시 동기화합니다",
    ],
    resetAction: "초기화하기",
    resetPending: "초기화하는 중입니다",
    cancel: "닫기",
    resetDone: (g: string) =>
      `데모를 초기화했습니다. 새 초기화 회차 ${g.slice(0, 4)}…`,
    resetDoneTitle: "초기화했습니다",
    resetWarn: (n: number) =>
      `초기화했습니다. 연결되어 있던 화면 ${n}개가 동기화하고 있습니다`,
    resetFailedTitle: "초기화하지 못했습니다",
    resetFailed:
      "서버가 초기화 요청을 받지 못했습니다. 초기화 회차는 그대로입니다. 다시 시도를 누르면 같은 요청으로 다시 보냅니다",
    resetRetry: "다시 시도",
    resetAdminOnly: "초기화는 관리자만 할 수 있습니다",
    resetLocked: "동기화하는 동안 · 연결이 끊긴 동안은 초기화할 수 없습니다",
    resetLockedLocal: "오프라인 모드 중에는 초기화할 수 없습니다",
    // 패널 「재시작되면 돌아가는 것」(AD-14 — 플랜 3장 3번 표 요약)
    revertsTitle: "재시작되면 돌아가는 것",
    revertsLabel: "재시작될 때 바뀌는 것",
    revertsSeed: "초기 데이터로 복구",
    revertsGone: "삭제됨",
    reverts: {
      permissions: "권한(역할 · 담당 구역)",
      terminals: "단말 등록",
      reservations: "예약",
      rules: "자동화 규칙",
      suggestions: "승인형 제안",
      commands: "명령 기록",
      controlLog: "제어 기록",
      usage: "오늘 회의실 사용 집계",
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
    faultScenarios,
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
      "권한을 바꿨습니다. 다른 방문자에게도 적용되고, 서버가 재시작되면 초기 데이터로 되돌아갑니다",
    cannotChange: "이 사용자의 권한을 바꿀 수 없습니다",
    cannotChangeOperator:
      "이 사용자의 권한을 바꿀 수 없습니다. 권한 바꾸기는 관리자만 할 수 있습니다",
    lockedLocal: "오프라인 모드 중에는 권한을 바꿀 수 없습니다",
    lockedSync: "동기화하는 동안 · 연결이 끊긴 동안은 권한을 바꿀 수 없습니다",
    connectionsPaused: "연결이 끊겨 연결 수가 멈췄습니다",
    revertedTitle: "서버가 재시작되어 권한이 초기 데이터로 되돌아갔습니다",
    reverted:
      "서버가 재시작되어 권한이 초기 데이터로 되돌아갔습니다. 목록은 초기 데이터의 값입니다",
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

  // ── 화면 A-4 · A-5 자동화 규칙(판정 표 18 AR-1 · AR-26 · AR-28-AR-41) ──
  rules: {
    title: "자동화 규칙",
    description:
      "정한 시각이나 재실 조건이 되면 서버가 방의 조명 · 냉난방 · 콘센트를 켜고 끕니다",
    listLabel: "자동화 규칙 목록",
    create: "규칙 만들기",
    searchLabel: "규칙 이름 검색",
    searchPlaceholder: "규칙 이름",
    count: (n: number) => `규칙 ${n}개`,
    loading: "규칙을 불러오는 중입니다",
    empty: "자동화 규칙이 없습니다",
    emptyHint:
      "규칙을 만들면 정한 시각이나 재실 조건에 서버가 기기를 켜고 끕니다",
    noMatch: "검색한 이름의 규칙이 없습니다",
    loadFailedTitle: "규칙을 받지 못했습니다",
    loadFailed:
      "서버가 규칙 목록을 보내지 못했습니다. 다시 시도를 누르면 다시 받습니다",
    retry: "다시 시도",
    forbiddenTitle: "자동화 규칙은 관리자와 운영자만 바꿀 수 있습니다",
    forbidden:
      "이 계정은 자동화 규칙을 보거나 바꿀 수 없습니다. 관리자나 운영자 데모 계정으로 들어가 주십시오",
    // 함께 쓰는 상태(AR-26) · 서버가 잠들면 · 다시 뜨면(플랜 440행 · 사람이 정할 것 10번)
    noticeTitle: "규칙은 서버가 깨어 있을 때만 돕니다",
    shared: "여기서 바꾼 규칙은 다른 방문자에게도 적용됩니다",
    sleeps:
      "서버가 잠든 동안에는 규칙이 돌지 않고, 깨어난 뒤에 지난 시각을 돌리지 않습니다",
    reverts:
      "서버가 재시작되면 규칙이 초기 데이터의 규칙 2종(영업 시작 09:00 · 재실 0명 10분)으로 복구됩니다",
    revertedTitle: "서버가 재시작되어 규칙이 초기 데이터로 되돌아갔습니다",
    reverted:
      "만든 규칙 · 바꾼 조건 · 켜고 끈 것 · 마지막 실행이 사라지고 초기 데이터의 규칙 2종으로 복구되었습니다",
    lastRunPaused: "연결이 끊겨 마지막 실행이 멈췄습니다",
    cols: {
      name: "이름",
      condition: "조건",
      action: "동작",
      target: "대상",
      enabled: "켜짐",
      lastRun: "마지막 실행",
    },
    conditionOpening: (time: string) => `영업 시작 매일 ${time}`,
    conditionEmpty: (minutes: string) => `재실 0명 ${minutes}분`,
    actionOn: (kinds: string) => `${kinds} 켜기`,
    actionOff: (kinds: string) => `${kinds} 끄기`,
    kinds: {
      light: "조명",
      hvac: "냉난방",
      outlet: "콘센트",
    },
    neverRan: "아직 돌지 않았습니다",
    ranRooms: (n: string, on: string) =>
      on === "on" ? `방 ${n}곳 켬` : `방 ${n}곳 끔`,
    ranNothing: "바꾼 기기 없음",
    // 켜고 끔(AR-32)
    switchName: (name: string) => `${name} 켜짐`,
    turnedOn: "규칙을 켰습니다",
    turnedOnWarn: "서버가 잠든 동안에는 돌지 않습니다",
    turnedOff: "규칙을 껐습니다",
    toggleFailed: "규칙을 켜고 끄지 못했습니다",
    toggleFailedDetail:
      "서버가 켜고 끄기를 처리하지 못했습니다. 규칙은 그대로입니다. 다시 눌러 주십시오",
    changedTitle: "다른 사람이 먼저 고쳤습니다",
    changed:
      "다른 사람이 먼저 이 규칙을 고쳤습니다. 서버의 지금 값으로 다시 그렸습니다. 확인한 뒤 다시 바꿔 주십시오",
    lockedLocal: "오프라인 모드 중에는 규칙을 켜고 끌 수 없습니다",
    // 화면 A-5(AR-34-AR-39)
    newTitle: "규칙 만들기",
    editTitle: "규칙 고치기",
    formDescription:
      "조건 하나와 켜고 끌 방 · 기기 종류를 정합니다. 조건이 켜기 · 끄기를 정합니다",
    revision: (n: string) => `버전 ${n}`,
    formLoading: "규칙을 불러오는 중입니다",
    nameField: "규칙 이름",
    nameHelp: "1-40자",
    whenTitle: "언제",
    conditionField: "조건",
    conditionOpeningLabel: "영업 시작 시간",
    conditionOpeningHelp: "매일 이 시각(한국 시간)에 켭니다",
    conditionEmptyLabel: "재실 0명이 이어지면",
    conditionEmptyHelp: "방에 아무도 없는 시간이 이만큼 이어지면 끕니다",
    timeField: "시각",
    timeHelp: "매일 · 한국 시간 · 지난 시각으로 고치면 다음 날부터 돕니다",
    minutesField: "재실 0명 시간",
    minutesUnit: "분",
    minutesHelp: "1-240분",
    whatTitle: "무엇을",
    actionField: "동작",
    actionOnText: "켜기 — 영업 시작 시간은 켜는 조건입니다",
    actionOffText: "끄기 — 재실 0명은 끄는 조건입니다",
    roomsField: "대상 방",
    roomsHelp: "하나 이상 고릅니다",
    roomsLoading: "방 목록을 받는 중입니다",
    kindsField: "기기 종류",
    kindsHelp: "하나 이상 고릅니다. 센서는 켜고 끄는 대상이 아닙니다",
    save: "저장",
    saving: "저장하는 중입니다",
    cancel: "취소",
    errorTitle: "고칠 칸이 있습니다",
    saveFailed: "규칙을 저장하지 못했습니다",
    saveFailedDetail:
      "서버가 저장을 처리하지 못했습니다. 저장을 다시 누르면 같은 요청으로 다시 보냅니다",
    created: "규칙을 저장했습니다",
    createdWarn: "서버가 재시작되면 만든 규칙은 사라집니다",
    saved: "저장했습니다",
    savedWarn: "서버가 재시작되면 이 규칙은 초기 데이터로 되돌아갑니다",
    formReverted:
      "서버가 재시작되어 저장 전 규칙이 초기 데이터로 되돌아갔습니다",
    formRevertedDetail:
      "고치던 값은 그대로 두었습니다. 저장하면 지금 서버의 규칙에 맞춰 다시 확인합니다",
    notFoundTitle: "그 규칙이 없습니다",
    notFound:
      "서버가 재시작되어 만든 규칙이 사라졌거나 주소가 틀렸습니다. 규칙 목록에서 다시 골라 주십시오",
    toList: "규칙 목록으로",
    lockedLocalSave: "오프라인 모드 중에는 규칙을 저장할 수 없습니다",
    // 칸 오류 — 서버(core checkRuleInput 까닭 코드)와 같은 문장(AR-4 · AR-35)
    fieldErrors: {
      required: {
        name: "규칙 이름이 비었습니다. 1-40자로 넣어 주십시오",
        roomIds: "대상 방이 없습니다. 방을 하나 이상 골라 주십시오",
        kinds: "켜고 끌 기기 종류가 없습니다. 하나 이상 골라 주십시오",
      },
      tooLong: { name: "규칙 이름이 40자를 넘습니다. 줄여 주십시오" },
      badKind: {
        condition:
          "모르는 조건입니다. 영업 시작 시간이나 재실 0명 가운데 하나를 골라 주십시오",
      },
      badTime: {
        "condition.time":
          "시각 형식이 올바르지 않습니다. 00:00-23:59의 HH:MM으로 넣어 주십시오",
      },
      badMinutes: {
        "condition.minutes":
          "재실 0명 시간은 1분 이상이어야 합니다. 1-240분으로 넣어 주십시오",
      },
      unknownRoom: {
        roomIds: "없는 방이 있습니다. 방 목록을 새로 불러 다시 골라 주십시오",
      },
      badDeviceKind: {
        kinds:
          "고를 수 없는 기기 종류입니다. 조명 · 냉난방 · 콘센트 가운데 골라 주십시오",
      },
    },
  },

  // ── 화면 A-3 단말 등록 · 상태(판정 표 10 AD-42-AD-53) ──
  // ── 화면 A-6 승인형 제안(판정 표 19 · 화면 정리 A-6 · 와이어프레임 고를 것 7A 오른쪽 서랍 · 8A 상태 탭) ──
  // 「AI」라고 쓰지 않는다 — 데모에는 분석이 없고 시드에 고정한 모의 분석 결과다(SG-2 · 사람이 정할 것 2번)
  suggestions: {
    title: "제안",
    description:
      "모의 분석 결과가 자동화 규칙을 바꾸자고 제안합니다. 관리자가 승인하면 규칙에 적용합니다",
    listLabel: "제안 목록",
    tabsLabel: "제안 상태",
    tabNew: "새 제안",
    tabDone: "처리됨",
    loading: "제안을 불러오는 중입니다",
    empty: "새 제안이 없습니다",
    emptyHint: "모의 분석 결과가 새로 생기면 여기에 보입니다",
    emptyDone: "처리한 제안이 없습니다",
    emptyDoneHint: "승인하거나 거절한 제안이 여기에 보입니다",
    loadFailedTitle: "제안을 받지 못했습니다",
    loadFailed:
      "서버가 제안 목록을 보내지 못했습니다. 다시 시도를 누르면 다시 받습니다",
    retry: "다시 시도",
    forbiddenTitle: "제안은 관리자와 운영자만 볼 수 있습니다",
    forbidden:
      "이 계정은 제안을 볼 수 없습니다. 관리자나 운영자 데모 계정으로 들어가 주십시오",
    // 「모의」임을 밝힘(SG-2) · 함께 쓰는 상태(SG-19) · 다시 뜨면(SG-18)
    mock: "모의 분석 결과",
    noticeTitle: "모의 분석 결과입니다",
    mockNote:
      "근거 수치는 가상 운영 데이터입니다. 실제 운영 데이터를 분석하지 않았습니다",
    shared: "여기서 승인한 제안은 다른 방문자에게도 적용됩니다",
    reverts:
      "서버가 재시작되면 제안이 초기 데이터의 제안 3종으로 복구되고 승인 · 거절 이력은 사라집니다",
    // 셸 공통 안내 「데모가 초기화되었습니다」와 겹치지 않게 — 이 화면에서 바뀐 것만(A-4 규칙 화면과 같은 꼴)
    revertedTitle: "서버가 재시작되어 제안이 초기 데이터로 되돌아갔습니다",
    reverted: "규칙도 초기 데이터로 되돌아갔고 승인 · 거절 이력은 사라졌습니다",
    adminOnly: "제안은 관리자만 승인할 수 있습니다",
    adminOnlyHint: "운영자는 제안을 볼 수만 있습니다",
    lockedLocal: "오프라인 모드 중에는 승인할 수 없습니다",
    lockedSync: "동기화하는 동안 · 연결이 끊긴 동안은 승인할 수 없습니다",
    listPaused: "연결이 끊겨 제안 목록이 멈췄습니다",
    cols: {
      title: "제안",
      period: "근거 기간",
      rule: "바꿀 규칙",
      status: "상태",
      result: "결과",
      who: "처리한 사람",
      when: "처리한 때",
    },
    period: (days: string) => `지난 ${days}일(가상)`,
    status: {
      proposed: "제안됨",
      applied: "적용됨",
      rejected: "거절됨",
    },
    stale: "규칙이 바뀜",
    // 상세 서랍(A-6.2)
    detailTitle: "제안 상세",
    close: "닫기",
    evidenceLabel: "근거 수치",
    evidenceNote: "가상 운영 데이터",
    evidenceValue: (value: string, unit: string) => `${value}${unit}`,
    // 계산 방식(판정 표 19 SG-32 · D-097) — 데모는 계산하지 않는다. 실제 운영 데이터가 있을 때 이 제안이 어떻게 나오는지만 밝힌다
    // 꼴: 관찰 기간 · 쓰는 지표 · 문턱값 · 최소 데이터를 밝힌다(AWS Compute Optimizer · Google Cloud Recommender 꼴)
    methodLabel: "이렇게 계산합니다",
    methodNote: "실제 운영 데이터가 있을 때 · 이 데모는 계산하지 않습니다",
    methodRows: {
      input: "쓰는 데이터",
      calc: "계산",
      threshold: "제안하는 기준",
      output: "제안 값",
      common: "공통 조건",
    },
    method: {
      "condition.minutes": {
        input:
          "방마다 재실 센서가 0명이 된 시각 · 조명과 냉난방이 꺼진 시각 · 다시 사람이 들어온 시각",
        calc: "재실 0명이 된 뒤 꺼질 때까지 켜져 있던 분을 방 · 날마다 더해 평균을 냅니다. 0명이 된 뒤 5-10분 사이에 다시 들어온 횟수의 비율을 셉니다",
        threshold:
          "켜져 있던 시간이 하루 30분 이상이고, 5-10분 사이에 다시 들어온 비율이 5% 미만일 때",
        output:
          "지금 값에서 5분씩 줄여 다시 들어온 비율이 5%를 넘기 직전 값을 제안합니다",
      },
      "condition.time": {
        input: "날마다 그 층의 첫 입실 시각 · 냉난방이 켜진 시각",
        calc: "첫 입실 시각을 날마다 모아 분포를 봅니다. 영업 시작 전 첫 입실 건수와 첫 입실 뒤 냉난방이 켜질 때까지 걸린 분을 셉니다",
        threshold:
          "영업 시작 전 첫 입실이 하루 평균 3건 이상이고, 냉난방까지 평균 10분 넘게 걸릴 때",
        output:
          "첫 입실 시각의 앞쪽 20%가 들어오는 시각을 30분 단위로 내려 제안합니다",
      },
      roomIds: {
        input: "방마다 재실 기록 · 기기 켜짐 기록",
        calc: "규칙이 덮지 않는 방에서 재실 0명인데 켜져 있던 시간을 방마다 셉니다",
        threshold: "그 시간이 하루 30분 이상인 방이 있을 때",
        output: "그 방을 규칙의 대상 방에 더하자고 제안합니다",
      },
      kinds: {
        input: "방마다 재실 기록 · 콘센트 전력량(kWh) · 콘센트 켜짐 기록",
        calc: "재실 0명인 동안 콘센트가 쓴 전력량을 방 · 날마다 더하고, 그동안 콘센트가 켜져 있던 비율을 셉니다",
        threshold:
          "빈 방 콘센트 전력이 방 하나 하루 0.2kWh 이상이고, 켜져 있던 비율이 50% 이상일 때",
        output: "재실 0명 끄기 규칙의 기기에 콘센트를 더하자고 제안합니다",
      },
    },
    methodCommon:
      "지난 7일 가운데 3일 이상 기록이 있는 방(영업 시작 시각은 층)만 셉니다. 같은 규칙에 열린 제안이 있으면 새로 만들지 않습니다. 승인하면 다음 7일 동안 같은 수치를 다시 재어 효과를 봅니다",
    compareLabel: "바뀔 규칙",
    compareNow: "지금",
    compareProposed: "제안",
    compareBefore: "적용 전",
    compareAfter: "적용 뒤",
    // 거절한 제안 — 적용한 적이 없으므로 「적용 전 · 뒤」가 아니라 제안할 때의 값과 제안 값
    compareAtProposal: "제안 때",
    ruleName: "규칙",
    unknownRule: "없어진 규칙",
    fields: {
      "condition.minutes": "재실 0명 시간",
      "condition.time": "영업 시작 시각",
      roomIds: "대상 방",
      kinds: "켜고 끌 기기",
    },
    minutes: (n: string) => `${n}분`,
    staleTitle: "규칙이 이 제안 뒤에 바뀌었습니다",
    staleHint: "승인할 수 없습니다. 거절할 수 있습니다",
    doneBy: (result: string, who: string, when: string) =>
      `${result} · ${who} · ${when}`,
    ranApplied: (when: string) => `적용한 규칙으로 돌았습니다 · ${when}`,
    notRanYet: "적용한 규칙은 아직 돌지 않았습니다",
    ranLabel: "적용 뒤 실행",
    // 승인 · 거절(A-6.3)
    approve: "승인",
    reject: "거절",
    approveAsk: "이 제안을 승인하고 규칙에 적용할까요?",
    approveNotes: [
      "승인하면 곧바로 규칙에 적용합니다. 규칙의 버전이 하나 오릅니다",
      "여기서 승인한 제안은 다른 방문자에게도 적용됩니다",
    ],
    approveAction: "승인하고 적용",
    approvePending: "적용하는 중입니다",
    rejectAsk: "이 제안을 거절할까요?",
    rejectNotes: [
      "거절해도 규칙은 그대로입니다. 거절한 제안은 되살리지 않습니다",
    ],
    rejectAction: "거절하기",
    rejectPending: "거절하는 중입니다",
    cancel: "취소",
    applied: "승인했습니다. 규칙에 적용했습니다",
    appliedOverlap: (rooms: string) =>
      `적용했습니다. ${rooms}의 다른 규칙과 시간이 겹칩니다`,
    appliedOverlapHint:
      "같은 방에 같은 동작을 하는 다른 켜진 규칙이 있습니다. 자동화 규칙에서 확인해 주십시오",
    rejected: "제안을 거절했습니다. 규칙은 그대로입니다",
    applyFailed: "규칙을 적용하지 못했습니다",
    applyFailedDetail:
      "서버가 적용을 마치지 못했습니다. 규칙과 제안은 그대로입니다. 다시 눌러 주십시오",
    rejectFailed: "제안을 거절하지 못했습니다",
    rejectFailedDetail:
      "서버가 거절을 마치지 못했습니다. 제안은 그대로입니다. 다시 눌러 주십시오",
    finishedTitle: "다른 관리자가 이미 처리했습니다",
    finished: "서버의 지금 상태로 다시 그렸습니다",
    changedTitle: "규칙이 이 제안 뒤에 바뀌었습니다",
    changed:
      "다른 사람이 먼저 규칙을 고쳐 이 제안을 적용하지 않았습니다. 지금 규칙을 확인하고 이 제안은 거절할 수 있습니다",
  },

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
    seedFixed: "초기 데이터 고정 · 변경 불가",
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
    trialLocked:
      "체험 단말은 초기 데이터에 고정되어 폐기하거나 재발급할 수 없습니다",
    adminOnlyAction: "단말 등록 · 폐기 · 재발급은 관리자만 할 수 있습니다",
    lockedLocal: "오프라인 모드 중에는 단말을 등록하거나 폐기할 수 없습니다",
    lockedSync:
      "동기화하는 동안 · 연결이 끊긴 동안은 단말을 등록하거나 폐기할 수 없습니다",
    connectionsPaused: "연결이 끊겨 연결 수가 멈췄습니다",
    goneTitle: (n: number) =>
      `서버가 재시작되어 초기 데이터에 없는 단말 ${n}개가 사라졌습니다`,
    gone: "목록은 초기 데이터의 단말입니다",
  },

  // ── 화면 A-7 오늘 회의실 사용(업계 대조 B12 · D-083) ──
  usage: {
    title: "오늘 회의실 사용",
    description:
      "오늘 00:00부터 지금까지 방마다 예약 시간 · 재실 있음 시간 · 자동 해제된 예약을 셉니다. 서버가 재시작되면 그때부터 다시 셉니다",
    meta: (date: string, since: string, until: string) =>
      `${date} · ${since}부터 ${until}까지`,
    loading: "오늘 회의실 사용을 불러오는 중입니다",
    tilesLabel: "오늘 합계",
    tiles: {
      // 지금까지 지난 몫만 셈 — 「예약 시간」만 적으면 하루 예약 길이로 읽혀 「1건인데 0분?」이 됐다(사용자 2026-12-26 · D-104)
      reserved: "지난 예약 시간 합",
      present: "재실 있음 시간 합",
      released: "자동 해제된 예약",
      updated: "갱신 시각",
      unitCount: "건",
    },
    minutes: (m: number) => {
      const h = Math.floor(m / 60)
      const r = m % 60
      return h === 0 ? `${r}분` : r === 0 ? `${h}시간` : `${h}시간 ${r}분`
    },
    tableLabel: "방마다 오늘 사용",
    cols: {
      room: "방",
      reservations: "오늘 예약",
      reserved: "지난 예약 시간",
      present: "재실 있음 시간",
      released: "자동 해제",
      ratio: "예약 대비 재실",
    },
    count: (n: number) => `${n}건`,
    ratioName: (room: string) => `${room} 예약 대비 재실`,
    ratioValue: (pct: number) => `${pct}%`,
    noReservation: "지난 예약 시간 없음",
    noteTitle: "세는 방법",
    notes: [
      "예약 시간은 지금까지 지난 몫만 셉니다. 자동 해제된 예약은 해제된 때까지 셉니다",
      "재실 있음 시간은 재실 센서가 사람이 있다고 본 시간입니다",
      "서버가 재시작되거나 초기화되면 새 초기화 회차의 시작 시각부터 다시 셉니다",
    ],
    revertedTitle: "집계를 처음부터 다시 셉니다",
    reverted: "데모가 초기화되어 새 초기화 회차의 시작 시각부터 다시 셉니다",
    paused: "연결이 끊겨 집계 갱신이 멈췄습니다. 마지막으로 받은 값입니다",
    localTitle: "오프라인 모드 중에는 서버 집계를 받지 못합니다",
    local:
      "마지막으로 받은 값입니다. 서버에 다시 연결되면 서버 값으로 동기화합니다",
    empty: "오늘 셀 회의실이 없습니다",
    emptyHint: "초기 데이터에 회의실이 있으면 여기에 방마다 줄이 생깁니다",
    loadFailedTitle: "오늘 회의실 사용을 받지 못했습니다",
    loadFailed:
      "서버가 집계 요청에 응답하지 않았습니다. 다시 시도를 누르면 다시 받습니다",
    forbiddenTitle: "관리자와 운영자만 볼 수 있습니다",
    forbidden: "오늘 회의실 사용은 관리자와 운영자만 볼 수 있습니다",
    retry: "다시 시도",
  },

  // ── 화면 A-8 제어 기록(업계 대조 I7 · D-083) ──
  controlLog: {
    title: "제어 기록",
    description:
      "서버가 받은 기기 명령 최근 100건입니다. 누가 어떤 기기에 무엇을 보냈고 결과가 어땠는지 봅니다",
    meta: (n: number, limit: number) => `${n}건 · 최근 ${limit}건까지`,
    loading: "제어 기록을 불러오는 중입니다",
    listLabel: "제어 기록",
    filterLabel: "제어 기록 거르기",
    searchLabel: "기기 · 사람 검색",
    searchPlaceholder: "기기나 사람 이름",
    periodLabel: "기간",
    period: {
      all: "전체",
      hour: "최근 1시간",
      tenMinutes: "최근 10분",
    },
    actorLabel: "누가",
    actorAll: "모두",
    resultCount: (n: number) => `${n}건`,
    pageLabel: "제어 기록 쪽",
    cols: {
      at: "시각",
      actor: "누가",
      device: "기기",
      target: "목표",
      result: "결과",
      kind: "구분",
    },
    kinds: {
      person: "사람",
      automation: "자동화",
      terminal: "단말",
    },
    automationName: "자동화",
    terminalName: "단말",
    lounge: "라운지",
    deviceKinds: {
      light: "조명",
      hvac: "냉난방",
      outlet: "콘센트",
      envSensor: "환경 센서",
      occupancySensor: "재실 센서",
    },
    deviceName: (place: string, kind: string, no?: number) =>
      no === undefined ? `${place} ${kind}` : `${place} ${kind} ${no}`,
    personName: (name: string, role: string) => `${name} · ${role}`,
    results: {
      accepted: "접수됨",
      responded: "응답 받음",
      applied: "반영 확인",
      failed: "실패",
      timedOut: "시간 초과",
      rejected: "거절됨",
    },
    reasons: {
      FORBIDDEN: "권한이 없어 서버가 받지 않았습니다",
      fault: "기기가 실패로 답했습니다",
      unsupported: "기기가 받을 수 없는 목표입니다",
    } as Readonly<Record<string, string>>,
    reasonOther: "기기가 실패로 답했습니다",
    targets: {
      on: "켜기",
      off: "끄기",
      setpoint: (n: string) => `설정 온도 ${n}°C`,
    },
    causes: {
      start: (title: string) => `예약 시작 · ${title}`,
      end: (title: string) => `예약 종료 · ${title}`,
      release: (title: string) => `예약 자동 해제 · ${title}`,
      emptyOff: (rule: string) => `재실 0명 끄기 · ${rule}`,
      openingTime: (rule: string) => `영업 시작 · ${rule}`,
    },
    unknownName: "이름 없음",
    detailTitle: "제어 기록 상세",
    close: "닫기",
    detail: {
      at: "시각",
      actor: "누가",
      kind: "구분",
      cause: "이유",
      device: "기기",
      room: "방",
      target: "목표",
      result: "결과",
      resultAt: "결과 시각",
      reason: "실패 이유",
      commandId: "명령 ID",
      seq: "명령 순번",
    },
    none: "없음",
    noteTitle: "제어 기록",
    notes: [
      "사람과 자동화가 보낸 명령 최근 100건을 새것부터 보입니다. 권한이 없어 거절된 명령도 남습니다",
      "결과는 기기 응답에 따라 바뀝니다. 시간 초과 뒤에 늦게 온 응답은 결과를 바꾸지 않습니다",
      "서버가 재시작되거나 초기화되면 기록이 비워집니다",
    ],
    revertedTitle: "제어 기록을 비웠습니다",
    reverted: "데모가 초기화되어 새 초기화 회차의 기록부터 보입니다",
    paused: "연결이 끊겨 기록 갱신이 멈췄습니다. 마지막으로 받은 기록입니다",
    localTitle: "오프라인 모드 중에는 서버 기록을 받지 못합니다",
    local:
      "마지막으로 받은 기록입니다. 서버에 다시 연결되면 서버 값으로 동기화합니다",
    empty: "아직 제어 기록이 없습니다",
    emptyHint:
      "사용자 웹이나 자동화가 기기에 명령을 보내면 여기에 한 줄씩 남습니다",
    noMatch: "조건에 맞는 기록이 없습니다",
    loadFailedTitle: "제어 기록을 받지 못했습니다",
    loadFailed:
      "서버가 기록 요청에 응답하지 않았습니다. 다시 시도를 누르면 다시 받습니다",
    forbiddenTitle: "관리자만 볼 수 있습니다",
    forbidden: "제어 기록은 관리자만 볼 수 있습니다",
    retry: "다시 시도",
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
