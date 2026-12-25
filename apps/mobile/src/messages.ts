// 화면 문구 — 이 앱의 글은 모두 여기에 둔다(합니다체 · 범위는 하이픈 · 판정 표 15 MB-11). 까닭 코드 → 문장 대응도 여기서
import {
  josaGa,
  josaRo,
  type CommandStatus,
  type DeviceKind,
  type Metric,
  type OccupancyView,
} from "@vso/core"
import type { LocalReason } from "@vso/realtime"

/** 조사 「(으)로」 · 「이/가」 — 끝 글자를 읽는 소리의 받침으로(한글 · 숫자 · 영문 — core `josa.ts` · 검증기록 16 §5 · D-091) */
export const ro = josaRo
export const ga = josaGa

const kinds: Readonly<Record<DeviceKind, string>> = {
  light: "조명",
  hvac: "냉난방",
  outlet: "콘센트",
  envSensor: "환경 센서",
  occupancySensor: "재실 센서",
}

const metrics: Readonly<
  Record<Metric, { readonly name: string; readonly unit: string }>
> = {
  pm25: { name: "미세먼지", unit: "㎍/㎥" },
  humidity: { name: "습도", unit: "%" },
  temperature: { name: "온도", unit: "℃" },
  outletWatts: { name: "콘센트 전력", unit: "W" },
}

const localReasons: Readonly<Record<LocalReason, string>> = {
  timeout: "원인: 서버가 10초 넘게 응답하지 않습니다",
  network: "원인: 네트워크에 연결할 수 없습니다",
  serverUnavailable: "원인: 서버가 연결을 받지 않습니다",
}

const status: Readonly<Record<CommandStatus, string>> = {
  sent: "보냄",
  accepted: "접수됨",
  responded: "응답 받음",
  applied: "반영 확인",
  timedOut: "시간 초과",
  failed: "실패",
  unknown: "알 수 없음",
}

const occupancy: Readonly<Record<OccupancyView, string>> = {
  present: "재실 있음",
  absent: "재실 없음",
  unknown: "재실 알 수 없음",
}

export const messages = {
  appName: "가상 공유오피스",
  demoNotice: "지원자 개인 데모",
  // 함께 쓰는 데모(정할 것 5 — 탭 화면 위 줄 밑 작은 한 줄 · 로그인은 패널 끝 `login.shared` — D-082)
  sharedNotice: "다른 사람과 상태를 함께 씁니다 · 매일 04:00 초기화됩니다",
  kinds,
  metrics,
  lounge: "라운지",
  /** 방 이름을 아직 모를 때(동기화하는 중) — 내부 ID 대신 */
  unknownRoom: "회의실",
  deviceName: (place: string, kind: string, no: number | undefined) =>
    no === undefined ? `${place} ${kind}` : `${place} ${kind} ${no}`,

  tabs: { control: "기기", alerts: "알림", rooms: "예약" },

  // ── M-0 데모 로그인 ──
  login: {
    // 어드민 · 웹 S-1과 같은 꼴(D-082) — 위 한 줄 · 패널 제목 · 설명 · 패널 끝 함께 쓰는 데모 한 줄
    top: "가상 공유오피스 모바일 · 지원자 개인 데모",
    title: "모바일 데모 로그인",
    hint: "역할 단추를 누르면 그 역할로 들어갑니다. 비밀번호는 없습니다",
    shared:
      "이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다",
    loading: "데모 계정을 불러오는 중입니다",
    empty: "데모 계정이 없습니다",
    emptyHint: "잠시 뒤 다시 시도해 주십시오",
    error: "서버가 응답하지 않습니다",
    // 깨어나는 동안 다시 묻는 중 — 웹 · 키오스크와 같은 글(D-068)
    waking:
      "서버에 연결할 수 없습니다. 무료 서버가 깨어나는 데 1분쯤 걸릴 수 있습니다",
    retry: "다시 시도",
    failed: "들어가지 못했습니다. 다시 시도해 주십시오",
    expired: "로그인 시간이 끝났습니다. 데모 계정으로 다시 들어갈 수 있습니다",
    restarted:
      "서버가 재시작되어 데모가 초기화되었습니다. 데모 계정으로 다시 들어갈 수 있습니다",
    noServer: "서버 주소가 없습니다. EXPO_PUBLIC_SERVER_URL을 정해야 합니다",
    signingIn: (label: string) => `${label}${ro(label)} 들어가는 중입니다`,
    as: (label: string) => `${label}${ro(label)} 들어가기`,
    signOut: "로그아웃",
    account: (label: string) => `${label}${ro(label)} 들어와 있습니다`,
  },

  // ── 연결 줄(화면 정리 2-0-1) ──
  connection: {
    server: "서버 연결",
    local: (reason: LocalReason) => `오프라인 모드 — ${localReasons[reason]}`,
    localNote:
      "오프라인 모드입니다. 이 휴대폰 안에서만 계산하므로 다른 화면과 맞춰지지 않습니다",
    lost: (seconds: number | null) =>
      seconds === null
        ? "서버와 연결이 끊겼습니다"
        : `서버와 연결이 끊겼습니다. ${seconds}초 뒤 다시 연결합니다`,
    syncing: "동기화하는 중입니다. 완료 후 제어할 수 있습니다",
    released: "앱이 백그라운드로 전환되어 연결이 종료되었습니다",
    lastSeen: (t: string) => `마지막 수신 ${t}`,
    generationChanged:
      "데모가 초기화되었습니다. 끝나지 않은 명령은 『알 수 없음』으로 닫았습니다",
    // 앞서 본 세대와 다른 세대로 다시 들어옴(MB-51 — 서버가 잠들었다 다시 뜸 · 매일 04:00)
    restarted:
      "서버가 재시작되어 데모가 초기화되었습니다. 앞서 한 예약과 바꾼 상태는 남아 있지 않습니다",
    stateFailed: "기기 정보를 받지 못했습니다",
    retry: "다시 시도",
    ack: "확인",
  },

  // ── M-1 기기 제어 ──
  control: {
    title: "기기 제어",
    rooms: "방 고르기",
    loading: "기기를 불러오는 중입니다",
    empty: "제어할 수 있는 기기가 없습니다",
    emptyHint: "회의실을 예약하면 그 방의 기기를 제어할 수 있습니다",
    roomEmpty: "이 방에 제어할 수 있는 기기가 없습니다",
    reported: { on: "켜짐", off: "꺼짐", none: "보고 없음" },
    lastReport: (t: string) => `마지막 보고 ${t}`,
    noReport: "보고 없음",
    fault: "장애 주입 켜짐",
    detail: (name: string) => `${name} 자세히`,
    close: "닫기",
    setpoint: "설정 온도",
    setpointValue: (n: number) => `${n}℃`,
    setpointRange: (min: number, max: number) => `${min}-${max}℃`,
    down: (n: number) => `${n}℃로 내리기`,
    up: (n: number) => `${n}℃로 올리기`,
    progress: "명령 진행",
    noCommand: "이 화면에서 보낸 명령이 없습니다",
    status,
    action: {
      on: "켜기",
      off: "끄기",
      setpoint: (n: number) => `${n}℃로`,
    },
    line: (action: string, state: string, at: string) =>
      `${action} — ${state} ${at}`,
    unknownRestart: (action: string) =>
      `${action} — 알 수 없음(서버가 재시작되었습니다)`,
    timedOut: (reported: string) =>
      `시간 초과 — 지금 기기는 『${reported}』으로 보고합니다`,
    superseded: "다른 명령이 뒤에 반영됐습니다",
    responded: "기기가 받았습니다. 반영 보고를 기다립니다",
    local: "오프라인 모드 — 이 명령은 서버로 보내지 않습니다",
    failed: {
      forbidden: "이 기기를 제어할 권한이 없습니다",
      unknownDevice: "서버가 모르는 기기입니다",
      invalidTarget: "기기가 받을 수 없는 값입니다",
      generation: "서버가 재시작되어 이 명령은 보내지지 않았습니다",
      device: "기기가 명령을 처리하지 못했습니다",
      server: "명령이 실패했습니다",
    },
    retry: "다시 시도",
    notSent: {
      syncing: "동기화하는 중입니다. 완료 후 제어할 수 있습니다",
      error: "연결이 끊겨 보내지 못했습니다",
      unknownDevice: "서버가 모르는 기기입니다",
      stopped: "연결이 끝나 보내지 못했습니다",
    },
    announced: (name: string, line: string) => `${name} · ${line}`,
    // 방 단위 「모두 켜기」 · 「모두 끄기」(I2 — 웹 W-2 방 카드 W2-54 · W2-55와 같은 글)
    room: {
      label: (room: string) => `${room} 방 단위 제어`,
      allOn: "모두 켜기",
      allOff: "모두 끄기",
      summary: (applied: number, failed: number, timedOut: number) =>
        `반영 확인 ${applied} · 실패 ${failed} · 시간 초과 ${timedOut}`,
      summaryUnknown: (n: number) => `알 수 없음 ${n}`,
    },
  },

  // ── M-2 이상 알림 ──
  alerts: {
    title: "이상 알림",
    filters: {
      all: "전체",
      temperature: "온도",
      humidity: "습도",
      pm25: "미세먼지",
      outletWatts: "전력",
      stale: "연결 끊김",
      occupancyUnknown: "재실 알 수 없음",
    },
    filterLabel: "알림 거르기",
    today: "오늘",
    scope: "이 휴대폰이 연결돼 있는 동안 본 알림만 보입니다",
    background: "앱이 백그라운드에 있을 때 발생한 이상은 앱을 열면 보입니다",
    loading: "알림을 불러오는 중입니다",
    empty: "오늘 이상 알림이 없습니다",
    filteredEmpty: "고른 종류의 알림이 오늘 없습니다",
    howTo:
      "웹 관제 화면의 장애 주입이나 서버가 보내는 기준 초과 값으로 알림이 생깁니다",
    open: "이어지는 중",
    waiting: "정상 범위 · 해소 확인 중",
    resolved: "해소됨",
    local: "오프라인 모드에서 생긴 알림입니다",
    severity: { warning: "주의", danger: "위험" },
    metricLine: (name: string, value: string, unit: string) =>
      `${name} ${value}${unit} · 기준 초과`,
    worst: (name: string, value: string, unit: string) =>
      `${name} · 가장 ${value}${unit}`,
    repeats: (n: number) => `${n}번 다시 넘음`,
    // 웹 기준 도움말(apps/web messages help.pm25)과 같은 뜻(MB-34 · D-026)
    pm25Note: "지침은 8시간 평균 기준이고, 이 알림은 지금 값으로 가립니다",
    stale: "연결 끊김 — 보고가 5초 넘게 오지 않습니다",
    occupancyUnknown: "재실 센서가 30초 넘게 보고하지 않습니다",
    lastOk: (t: string) => `마지막 정상 보고 ${t}`,
    lastOkNone: "마지막 정상 보고 없음",
    since: (t: string) => `${t}부터`,
    range: (from: string, to: string) => `${from}-${to}`,
    goDevice: (name: string) => `${name} 제어로 가기`,
    // 센서 · 재실 알림 — M-1에는 제어할 수 있는 기기만 있어 그 방을 연다(MB-32)
    goRoom: (place: string) => `${place} 기기 제어로 가기`,
  },

  // ── M-4 이상 발생 알림(앱이 내는 로컬 알림 · 판정 표 20) ──
  notify: {
    metricTitle: (place: string, metric: string) =>
      `${place} ${metric}${ga(metric)} 기준을 넘었습니다`,
    staleTitle: (where: string) => `${where} 연결이 끊겼습니다`,
    staleBody: "보고가 5초 넘게 오지 않습니다",
    occupancyTitle: (place: string) => `${place} 재실을 알 수 없습니다`,
    occupancyBody: "재실 센서가 30초 넘게 보고하지 않습니다",
    body: (parts: readonly (string | null)[]) =>
      parts.filter((p): p is string => p !== null && p !== "").join(" · "),
    batchTitle: (n: number) => `이상 ${n}건이 생겼습니다`,
    batchBody: "눌러서 이상 알림 목록에서 봅니다",
    /** Android 알림 채널 이름(휴대폰 설정에 보임) */
    channel: "이상 알림",
    // M-2 위 줄
    offer: "알림을 켜면 앱 밖에서도 이상을 알 수 있습니다",
    enable: "알림 켜기",
    denied: "알림이 꺼져 있습니다",
    deniedNote:
      "휴대폰 설정에서 이 앱의 알림을 켜면 앱 밖에서도 알 수 있습니다",
    openSettings: "설정 열기",
    web: "웹에서는 알림을 보내지 않습니다",
    webNote: "휴대폰 앱에서는 이상이 생기면 알림이 뜹니다",
    unavailable: "이 실행 환경에서는 휴대폰 알림을 보낼 수 없습니다",
    unavailableNote:
      "Android Expo Go가 알림 채널을 만들지 못합니다. 이상은 아래 목록에서 봅니다",
    missed: (n: number) => `앱이 백그라운드에 있는 동안 생긴 이상 ${n}건`,
    missedNote: "그때는 알림을 보내지 못했습니다. 아래 목록에서 봅니다",
    ack: "확인",
  },

  // ── M-3 예약과 QR 입장권 ──
  rooms: {
    title: "회의실 예약",
    today: "오늘 내 예약",
    mine: "내 예약",
    loading: "예약을 불러오는 중입니다",
    empty: "예약이 없습니다",
    emptyHint: "회의실을 예약하면 입장권이 여기에 생깁니다",
    error: "예약 목록을 받지 못했습니다",
    retry: "다시 시도",
    ticket: "입장권",
    ticketFor: (room: string, time: string) => `${room} · ${time} 입장권`,
    ticketNo: (id: string) => `예약 번호 ${id}`,
    ticketUntil: (t: string) => `${t}까지 쓸 수 있습니다`,
    ticketDisplayOnly: "안내 전용 · 출입문 연동 없음",
    ticketLocal: "오프라인 — 서버가 모르는 입장권입니다",
    ticketGone:
      "서버가 재시작되어 이 예약이 사라졌습니다. 입장권을 쓸 수 없습니다",
    extend: "15분 연장",
    cancel: "예약 취소",
    book: "예약하기",
    bookTitle: "회의실 예약하기",
    room: "방",
    date: "날짜",
    start: "시작",
    earlier: "15분 앞으로",
    later: "15분 뒤로",
    startValue: (day: string, time: string) => `${day} ${time} 시작`,
    length: "길이",
    minutes: (n: number) => `${n}분`,
    confirm: "예약 확인",
    closeSheet: "닫기",
    busy: "처리하는 중입니다",
    createdWarn:
      "예약했습니다. 서버가 재시작되면 이 예약과 입장권은 사라집니다",
    extended: "15분 연장했습니다",
    cancelled: "예약을 취소했습니다",
    // 체크인 · 자동 해제 · 지금 끝내기(B4 · B6 · B7 · B13 — 웹 W-3 W3-72 - W3-77과 같은 글)
    status: {
      scheduled: "예약됨",
      awaitingCheckIn: (n: number) => `체크인 전 — ${n}분 뒤 자동 해제`,
      inUse: "사용 중",
      released: "자동 해제",
    },
    checkIn: "체크인",
    finish: "지금 끝내기",
    checkedIn: (time: string, room: string) =>
      `${time} ${room}에 체크인했습니다`,
    finishTitle: (range: string, room: string) =>
      `${range} ${room} 예약을 지금 끝냅니까?`,
    finishNote:
      "끝 시각이 지금으로 바뀌고, 다음 예약이 15분 안에 없으면 그 방 조명과 냉난방을 끕니다",
    finished: (range: string, room: string) =>
      `${room} 예약을 ${range}${ro(range)} 끝냈습니다`,
    keepGoing: "계속 쓰기",
    releaseSoon: (time: string, room: string) =>
      `${time} ${room} 예약이 5분 뒤 자동 해제됩니다. 체크인을 눌러 주십시오`,
    releaseAck: "확인",
    localLocked: "오프라인 모드 중에는 예약할 수 없습니다",
    errors: {
      overlap: "같은 시간에 이미 예약이 있습니다",
      forbidden: "이 예약을 바꿀 권한이 없습니다",
      order: "끝나는 시각이 시작보다 늦어야 합니다",
      rule: "예약 규칙에 맞지 않습니다(15분 단위 · 4시간까지 · 7일 안)",
      gone: "이미 끝났거나 취소된 예약입니다",
      released: "체크인이 없어 자동 해제된 예약입니다",
      notStarted: "시작 전이라 체크인할 수 없습니다",
      notStartedFinish:
        "시작 전이라 지금 끝낼 수 없습니다. 예약 취소를 눌러 주십시오",
      auth: "로그인 시간이 끝났습니다",
      network: "서버에 연결할 수 없었습니다. 다시 시도해 주십시오",
      other: "예약하지 못했습니다",
    },
    day: (label: string) => label,
    todayLabel: "오늘",
    time: (from: string, to: string) => `${from}-${to}`,
  },

  // ── 데모 안내 둘러보기(D-081 — 웹 둘러보기 D-077의 모바일 판 · 계산은 model/tour.ts) ──
  tour: {
    open: "데모 안내",
    dialog: "데모 안내 둘러보기",
    introTitle: "데모 안내",
    intro: [
      "다른 사람과 같은 서버를 함께 씁니다. 내가 바꾼 기기 상태와 예약이 다른 사람 화면에도 보입니다",
      "매일 04:00(한국 시간)과 서버가 잠들었다 깨어날 때 초기화됩니다. 관리자는 관리자 웹의 「초기화」 단추로 언제든 되돌릴 수 있습니다",
      "입주자 웹 · 관리자 웹 · 키오스크도 같은 서버를 씁니다",
    ],
    // 첫 안내 끝 줄 — 역할마다 도는 차례(D-092)
    introTabs: {
      admin:
        "기기 · 알림 · 예약 탭을 하나씩 돌며 볼 곳을 밝힙니다. 밝힌 곳은 그대로 눌러 볼 수 있습니다",
      operator:
        "기기 · 알림 · 예약 탭을 하나씩 돌며 볼 곳을 밝힙니다. 밝힌 곳은 그대로 눌러 볼 수 있습니다",
      user: "예약 · 기기 · 알림 탭 차례로 볼 곳을 밝힙니다. 먼저 예약해야 그 방의 기기가 보입니다",
    },
    hideToday: "오늘 하루 보지 않기",
    // 첫 안내 탭 줄 · 단계 카드 「탭 목록」(D-094 · D-095 — 웹 둘러보기와 같은 꼴: 줄 전체를 누름 · 오른쪽 화살표)
    pickHint: "탭 줄을 누르면 그 탭의 첫 단계부터 봅니다",
    list: "탭 목록",
    tabRow: (n: number, tab: string) => `${n + 1}. ${tab} 탭`,
    tabSub: (count: number, done: boolean) =>
      `${count}단계 · ${done ? "모두 봄" : "아직 보지 않음"}`,
    tabRowName: (n: number, tab: string, done: boolean) =>
      `${n + 1}. ${tab} 탭 — ${done ? "모두 봄" : "아직 보지 않음"}`,
    pointerTitle: "데모 안내는 여기서 다시 볼 수 있습니다",
    pointerText:
      "위 줄의 「데모 안내」 단추를 누르면 언제든 둘러보기를 처음부터 다시 볼 수 있습니다",
    pointerOk: "확인",
    later: "나중에",
    start: "둘러보기 시작",
    prev: "이전",
    next: "다음",
    finish: "마치기",
    stop: "그만 보기",
    count: (n: number, total: number) => `${n} / ${total}`,
    missing:
      "지금 화면에서 이 자리를 찾지 못했습니다. 화면이 다 뜨면 밝혀집니다",
    steps: {
      connection: {
        title: "서버 연결",
        body: "서버와 실시간으로 붙어 있는지 보여 줍니다. 끊기면 마지막으로 받은 시각과 다시 연결할 때까지 남은 초가 뜨고, 그동안은 제어를 막습니다",
      },
      "room-chips": {
        title: "방 고르기",
        body: "방을 골라 그 방의 기기만 봅니다",
      },
      power: {
        title: "전원 켜고 끄기",
        body: "스위치를 눌러 기기에 명령을 보냅니다. 스위치는 기기가 보고한 상태만 따르고, 아래 글이 「보냄 → 접수됨 → 반영 확인」으로 바뀝니다. 관리자는 모든 방의 기기를 제어할 수 있습니다",
      },
      "tile-open": {
        title: "기기 자세히",
        body: "카드를 누르면 아래에서 시트가 열립니다. 설정 온도를 바꾸고, 마지막 보고 시각과 명령 진행을 보고, 실패한 명령을 「다시 시도」합니다",
      },
      "alert-filters": {
        title: "이상 알림",
        body: "온도 · 습도 · 미세먼지 · 전력이 기준을 넘거나 기기 보고가 끊기면 실시간으로 쌓입니다. 칩으로 종류를 거릅니다. 입주자 웹 도면 제어의 「장애 주입」으로 알림을 만들어 볼 수 있습니다",
      },
      notify: {
        title: "휴대폰 알림",
        body: "알림을 켜면 앱이 백그라운드에 있어도 이상이 생길 때 휴대폰 알림이 뜹니다. 누르면 이 목록의 그 알림으로 옵니다",
      },
      "book-open": {
        title: "회의실 예약",
        body: "방 · 날짜 · 시작 시각 · 길이를 골라 예약합니다. 같은 시간에 예약이 있으면 서버가 거절합니다",
      },
      mine: {
        title: "내 예약과 입장권",
        body: "오늘 예약은 QR 입장권으로 보입니다(안내 전용 · 출입문 연동 없음). 「15분 연장」과 「예약 취소」도 여기서 합니다",
      },
    },
    // 역할마다 다른 줄만(D-092 — 관리자 글이 바탕)
    roleSteps: {
      admin: {},
      operator: {
        "room-chips": {
          title: "방 고르기",
          body: "맡은 구역의 방을 골라 그 방의 기기만 봅니다",
        },
        power: {
          title: "전원 켜고 끄기",
          body: "스위치를 눌러 기기에 명령을 보냅니다. 스위치는 기기가 보고한 상태만 따르고, 아래 글이 「보냄 → 접수됨 → 반영 확인」으로 바뀝니다. 운영자는 맡은 구역의 기기만 제어할 수 있습니다",
        },
      },
      user: {
        "book-open": {
          title: "먼저 회의실 예약",
          body: "방 · 날짜 · 시작 시각 · 길이를 골라 예약합니다. 일반 사용자는 예약한 방의 기기만 보고, 예약 시간이 시작되면 그 방의 기기를 제어할 수 있습니다",
        },
        mine: {
          title: "내 예약과 입장권",
          body: "오늘 예약은 QR 입장권으로 보입니다(안내 전용 · 출입문 연동 없음). 시작하면 「체크인」 · 「지금 끝내기」, 그 전에는 「15분 연장」과 「예약 취소」를 여기서 합니다",
        },
        "room-chips": {
          title: "예약한 방",
          body: "예약한 방이 칩으로 보이고, 고른 방의 기기만 봅니다. 예약이 없으면 볼 수 있는 기기가 없습니다",
        },
        power: {
          title: "전원 켜고 끄기",
          body: "예약 시간이 시작된 방의 기기를 켜고 끕니다. 시작 전이거나 다른 방의 기기면 서버가 거절하고 그 까닭을 보여 줍니다",
        },
        "alert-filters": {
          title: "이상 알림",
          body: "예약한 방 기기의 온도 · 습도 · 미세먼지 · 전력이 기준을 넘거나 보고가 끊기면 실시간으로 쌓입니다. 칩으로 종류를 거릅니다",
        },
      },
    },
  },

  occupancy,
} as const
