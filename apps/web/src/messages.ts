// 화면 문구 — 이 앱의 글은 모두 여기에 둔다(합니다체 · 범위는 하이픈 · 판정 표 07 W1-14)
// 출처: 화면 정리 S-1 · W-1 · 2-0 · 2-0-1절의 문구 예(docs/화면-정리.md) · 판정 표 07의 기대 글
import type { DeviceKind, LocalReason, Metric, OccupancyView } from "./types.ts"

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
  timeout: "까닭: 서버가 10초 넘게 답하지 않습니다.",
  network: "까닭: 서버에 10초 넘게 닿지 않습니다.",
  serverUnavailable: "까닭: 서버가 10초 넘게 응답하지 못합니다.",
}

const occupancy: Readonly<Record<OccupancyView, string>> = {
  present: "재실 있음",
  absent: "재실 없음",
  unknown: "알 수 없음",
}

export const messages = {
  appName: "가상 공유오피스 관제",
  demoNotice: "지원자 개인 데모",

  // ── 셸(SiteFrame — 화면 정리 2-0) ──
  shell: {
    navTitle: "가상 공유오피스 관제",
    nav: {
      dashboard: "관제 대시보드",
      control: "도면 제어",
      rooms: "회의실 예약",
    },
    sharedDemo: {
      label: "지원자 개인 데모",
      text: "지원자 개인 데모 · 이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다. 매일 04:00(한국 시간)에 처음 상태로 돌아가고, 관리자는 처음 상태로 단추로 언제든 되돌릴 수 있습니다",
      shortText: "지원자 개인 데모 · 함께 쓰는 공간",
    },
    footer: ["지원자 개인 데모 · 가상 공유오피스 IoT 기기 관제"],
    logout: "로그아웃",
    /** 계정 메뉴 단추 글 — 역할 이름이 늘 보이게(W1-6) */
    account: (name: string, role: string) => `${name} · ${role}`,
    roles: { admin: "관리자", operator: "운영자", user: "일반 사용자" },
  },

  // ── S-1 데모 로그인(화면 정리 S-1) ──
  login: {
    title: "데모 로그인",
    description:
      "역할 단추를 누르면 그 역할로 들어갑니다. 비밀번호는 없습니다.",
    top: "가상 공유오피스 관제 · 지원자 개인 데모",
    enterAs: (label: string) => `${label}로 들어가기`,
    pending: "들어가는 중입니다",
    loadingLabel: "데모 계정을 불러오는 중입니다",
    empty:
      "들어갈 데모 계정이 없습니다. 서버가 처음 상태로 돌아가는 중일 수 있습니다",
    unreachableTitle: "서버에 닿지 않습니다",
    unreachable:
      "서버에 닿지 않습니다. 무료 서버가 깨어나는 데 1분쯤 걸릴 수 있습니다",
    retry: "다시 시도",
    shared:
      "이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다",
    accountsLabel: "데모 계정",
  },

  // ── W-1 관제 대시보드(화면 정리 W-1) ──
  dashboard: {
    title: "관제 대시보드",
    refreshing: (t: string) => `1초마다 갱신 · 마지막 갱신 ${t}`,
    stopped: (t: string) => `갱신 멈춤 · 마지막 갱신 ${t}`,
    waitingFirst: "1초마다 갱신",
    loading: "관제 정보를 불러오는 중입니다",
    emptyTitle: "볼 수 있는 기기가 없습니다",
    empty:
      "볼 수 있는 기기가 없습니다. 회의실을 예약하면 그 방의 기기가 보입니다",
    stateFailedTitle: "관제 정보를 받지 못했습니다",
    stateFailed:
      "서버가 전체 상태를 보내지 못했습니다. 다시 시도를 누르면 처음부터 다시 받습니다",
    retry: "다시 시도",
    tiles: {
      label: "관제 수치",
      power: "전력 사용량",
      connected: "연결된 기기",
      temperature: "평균 온도",
      humidity: "평균 습도",
      pm25: "평균 미세먼지",
      occupied: "재실 있는 방",
    },
    units: { kw: "kW", of: (total: number) => `/ ${total}` },
    lastSeen: (t: string) => `마지막 수신 ${t}`,
    noReport: "보고 없음",
    over: "기준 넘음",
    disconnected: "끊김",
    chart: {
      title: "전력 추이",
      name: "전력 사용량",
      summary: (n: number, now: string) =>
        `최근 ${n}번 갱신의 전력 사용량입니다. 지금 ${now} kW입니다`,
      empty: "아직 받은 값이 없습니다",
    },
    anomalies: {
      title: "이상 목록",
      label: "기준을 넘은 값",
      empty: "기준을 넘은 값이 없습니다",
      line: (metric: string, value: string, unit: string) =>
        `${metric} ${value}${unit} · 기준 넘음`,
    },
    help: {
      title: "기준",
      pm25: "미세먼지(PM2.5) 50㎍/㎥를 넘으면 경고합니다. 출처: 고용노동부고시 「사무실 공기관리 지침」 오염물질 관리기준. 지침은 8시간 평균 기준이고, 이 화면은 지금 값으로 가립니다",
      humidity:
        "습도 40-60% 밖이면 경고합니다. 출처: 정책브리핑 「쾌적하고 건강한 습도 40-60%」",
      temperature:
        "온도 18-28℃ 밖이면 경고합니다. 하한 출처: 정책뉴스 겨울 권장 18-20℃. 상한 28℃는 데모가 정한 값입니다",
      outletWatts:
        "콘센트 한 대 150W를 넘으면 경고합니다. 공식 기준이 없어 데모가 정한 값입니다(시드 최대 100W의 1.5배)",
      stale:
        "기기 보고가 다른 기기보다 5초 넘게 늦으면 「끊김」으로 봅니다. 재실 센서는 30초가 지나면 「알 수 없음」입니다",
    },
    roomsTitle: "회의실",
    room: {
      occupancy: "재실",
      people: (n: number) => `${n}명`,
      lastOk: (t: string) => `마지막 정상 보고 ${t}`,
      lastOkNone: "마지막 정상 보고 없음",
      temperature: "온도",
      humidity: "습도",
      pm25: "미세먼지",
      offline: "끊긴 기기",
      offlineCount: (n: number) => `${n}대`,
      noSensor: "볼 수 없음",
    },
    devices: {
      title: "기기",
      label: "기기 목록",
      name: "기기",
      kind: "종류",
      value: "값",
      link: "연결",
      lastReport: "마지막 수신",
      alert: "이상",
      connected: "연결됨",
      on: "켜짐",
      off: "꺼짐",
      none: "—",
      setpoint: (n: string) => `설정 ${n}℃`,
    },
    // notice 자리
    exceedSummary: (n: number, first: string) =>
      n === 1
        ? `기준을 넘은 값이 있습니다 · ${first}`
        : `기준을 넘은 값 ${n}개 · ${first} 외`,
    exceedTitle: "기준을 넘은 값이 있습니다",
    warnTitle: "일부 보고가 끊겼습니다",
    warnStale: (total: number, n: number) =>
      `${total}대 가운데 ${n}대의 보고가 끊겼습니다`,
    warnRoom: (room: string, last: string) =>
      `${room} 재실 알 수 없음 · ${last}`,
    generationTitle: "데모가 처음 상태로 돌아갔습니다",
    generation:
      "데모가 처음 상태로 돌아갔습니다. 끝나지 않은 명령은 『알 수 없음』으로 닫았습니다",
    permissionTitle: "권한이 바뀌어 연결을 다시 맺었습니다",
    permission: "새 권한으로 보이는 기기가 바뀌었을 수 있습니다",
    restartedTitle: "서버가 방금 다시 떠 데모가 처음 상태입니다",
    restarted: "앞서 이 탭에서 본 데모와 다른 처음 상태입니다",
    signInTitle: "로그인 시간이 끝났습니다",
    signIn: "로그인 시간이 끝났습니다. 데모 계정으로 다시 들어갈 수 있습니다",
    toLogin: "데모 로그인으로",
    panelFailed: "이 패널을 불러오지 못했습니다",
  },

  // ── 연결 모드(화면 정리 2-0-1) ──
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
    syncing: "다시 맞추는 중입니다. 끝날 때까지 제어할 수 없습니다",
  },

  // ── 자리(먼저 순서 8 · 9에서 화면을 만든다) ──
  pending: {
    control: "도면 제어",
    rooms: "회의실 예약",
    title: "이 화면은 아직 만들고 있습니다",
    description:
      "메뉴 자리만 있습니다. 관제 대시보드에서 기기 상태를 볼 수 있습니다",
    toDashboard: "관제 대시보드로",
  },

  // ── 이름 ──
  kinds,
  metrics,
  occupancy,
  lounge: "라운지",
  deviceName: (place: string, kind: string, no?: number) =>
    no === undefined ? `${place} ${kind}` : `${place} ${kind} ${no}`,
} as const
