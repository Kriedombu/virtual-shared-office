// 화면 문구 — 이 앱의 글은 모두 여기에 둔다(합니다체 · 범위는 하이픈 · 판정 표 07 W1-14)
// 출처: 화면 정리 S-1 · W-1 · 2-0 · 2-0-1절의 문구 예(docs/화면-정리.md) · 판정 표 07의 기대 글
import { josaEul, josaRo } from "@vso/core"
import type {
  CommandStatus,
  DeviceKind,
  LocalReason,
  Metric,
  OccupancyView,
} from "./types.ts"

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
  timeout: "원인: 서버가 10초 넘게 응답하지 않습니다.",
  network: "원인: 10초 넘게 서버에 연결할 수 없습니다.",
  serverUnavailable: "원인: 서버가 10초 넘게 요청을 처리하지 못합니다.",
}

/** 명령 진행 일곱의 글(화면 정리 W-2) */
const commandStatus: Readonly<Record<CommandStatus, string>> = {
  sent: "보냄",
  accepted: "접수됨",
  responded: "응답 받음",
  applied: "반영 확인",
  failed: "실패",
  timedOut: "시간 초과",
  unknown: "알 수 없음",
}

/** 장애 시나리오 이름 → 화면 글(simulator faults.ts의 이름 — 모르는 이름은 서버가 준 글을 그대로) */
const scenarios: Readonly<Record<string, string>> = {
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

const occupancy: Readonly<Record<OccupancyView, string>> = {
  present: "재실 있음",
  absent: "재실 없음",
  unknown: "알 수 없음",
}

export const messages = {
  appName: "가상 공유오피스 관제",
  demoNotice: "지원자 개인 데모",

  // ── 셸(AdminFrame — 와이어프레임 1 · D-033) ──
  shell: {
    navTitle: "가상 공유오피스 관제",
    navGroup: "관제",
    nav: {
      dashboard: "관제 대시보드",
      control: "도면 제어",
      rooms: "회의실 예약",
    },
    // 「함께 쓰는 데모」 안내(W1-11 · D-037) — 화면마다 페이지 머리의 배지 + 「데모 안내」 단추 → 둘러보기(D-077 — 첫 안내 카드 · 단계마다 볼 곳을 밝힘)
    sharedDemo: {
      badge: "함께 쓰는 데모",
      open: "데모 안내",
      title: "데모 안내",
      text: "지원자 개인 데모 · 이 데모는 방문자가 함께 쓰는 한 공간입니다. 다른 사람의 예약과 제어가 보일 수 있습니다",
    },
    // 데모 시나리오 안내(W1-52 · G-1 — 「데모 안내」 둘러보기 · D-077). 줄의 차례 · 가는 곳은 shell/guide.ts
    guide: {
      reset:
        "되돌리는 법: 매일 04:00(한국 시간)과 서버가 잠들었다 깨어날 때 초기화됩니다. 관리자는 관리자 웹의 「초기화」 단추로 언제든 되돌릴 수 있습니다",
      // 줄 아래 「예시 보기」 대화상자(D-071) — 멈춤은 WCAG 2.2.2(5초 넘게 저절로 움직이는 것은 멈출 수 있게)
      example: {
        open: "예시 보기",
        pause: "멈춤",
        play: "재생",
        // 예시를 닫고 그 단계 카드로 돌아감(D-093)
        done: "확인",
        steps: {
          "flow-book": {
            title: "예시: 회의실 예약",
            text: "시간표의 빈 칸을 눌러 제목을 넣고 예약하면, 시간표와 완료 알림에 바로 나타납니다. 18초 동안 되풀이합니다",
            alt: "회의실 예약 시연: 옆 메뉴에서 회의실 예약으로 가서 회의실 B 11시 빈 칸을 누르고, 제목 팀 주간 회의를 넣어 예약하면 시간표에 새 예약이 생깁니다",
            posterAlt:
              "회의실 예약 시연의 마지막 장면: 시간표에 새 예약이 생긴 화면",
          },
        },
      },
      // 역할마다 시나리오(D-092) — 관리자 · 운영자는 scenarios, 일반 사용자는 userScenarios(예약부터)
      scenarios: {
        live: "① 실시간 관제",
        command: "② 명령 · 끊김과 실제 상태",
        flow: "③ 입주자 웹 → 관리자 웹 → 키오스크 반영",
        book: "회의실 예약부터",
      },
      userScenarios: {
        book: "① 회의실 예약부터",
        live: "② 예약한 방의 실시간 관제",
        command: "③ 예약한 방의 기기 제어",
        flow: "④ 키오스크 반영",
      },
      steps: {
        "live-refresh": {
          text: "관제 대시보드의 수치 카드와 마지막 갱신 시각을 봅니다",
          check:
            "1초마다 갱신되고, 연결이 끊기면 「갱신 멈춤」과 마지막 갱신 시각이 보입니다",
        },
        "live-anomaly": {
          text: "관제 대시보드의 이상 목록을 펼쳐 기준을 넘은 값을 봅니다",
          check:
            "값이 정상 범위로 돌아와도 줄을 지우지 않고 「오늘 해소됨」으로 옮깁니다. 기준을 넘은 값이 없으면 목록이 비어 있습니다",
        },
        "live-ack": {
          text: "이상 줄의 「확인」 단추를 누릅니다",
          check:
            "다른 브라우저의 관제 대시보드에도 확인한 사람과 시각이 보입니다. 이상 줄이 없으면 누를 단추도 없습니다",
        },
        "live-drop": {
          text: "도면 제어의 시연용 조명 「장애 주입」에서 「10초 끊겼다 돌아옴」을 겁니다",
          check:
            "걸자마자 끊기고, 끊긴 10초 동안 스위치가 켜져 있습니다. 건 뒤 바로 「다음」을 누르면 관제 대시보드에서 끊긴 모습을 봅니다. 10초 뒤에 저절로 돌아오고 스위치도 꺼집니다. 스위치를 끄면 그 자리에서 돌아옵니다",
        },
        "live-drop-see": {
          text: "관제 대시보드에서 장애를 건 회의실 A 조명 1 줄을 봅니다",
          check:
            "건 뒤 5초쯤 지나면 「끊김」으로 바뀌고 「마지막 수신」 시각이 멈춥니다. 건 때부터 10초가 지나면 「연결됨」으로 돌아옵니다. 위 「연결된 기기」 수도 함께 줄었다가 돌아옵니다",
        },
        "command-on": {
          text: "도면 제어에서 회의실 A 조명을 켜 봅니다",
          check:
            "명령 진행은 「보냄 → 접수됨 → 반영 확인」으로 바뀌고 기기 표시는 기기가 보고할 때 바뀝니다",
        },
        "command-timeout": {
          text: "시연용 조명 상세의 「장애 주입」에서 「아주 늦은 응답(8초 — 시간 초과)」을 켠 뒤 조명을 꺼 봅니다",
          check:
            "기기가 5초 안에 응답하지 않으면 「시간 초과」로 끝납니다(아주 늦은 응답은 8초 뒤에 응답합니다). 기기 표시는 기기 보고를 따릅니다",
        },
        "command-retry": {
          text: "「시간 초과」로 끝난 명령의 「다시 시도」를 누릅니다",
          check: "다시 시도하면 새 명령으로 보내고 기록에 두 줄이 남습니다",
        },
        "flow-book": {
          text: "회의실 예약에서 회의실 B의 빈 칸을 눌러 예약합니다(좁은 화면은 아래 「예약하기」를 누르고 방을 회의실 B로 고릅니다)",
          check:
            "같은 날짜를 보는 다른 탭과 키오스크 체험 단말(회의실 B 문 앞)에도 곧 나타납니다. 이미 예약이 있는 시간과 겹치면 서버가 거절합니다",
        },
        "flow-admin": {
          text: "관리자 웹에서 이어 봅니다",
          check:
            "방금 보낸 명령은 관리자 웹 「제어 기록」에, 방금 만든 예약은 「오늘 회의실 사용」에 보입니다. 아래 단추를 누르면 관리자 웹이 새 탭에서 같은 역할로 열리고 둘러보기가 이어집니다",
        },
        "flow-kiosk": {
          text: "키오스크 문 앞 현황판(체험 단말 — 회의실 B)에서 방금 만든 예약을 봅니다",
          check:
            "웹에서 만든 예약이 주최자의 성만 보이게 나타납니다. 아래 단추를 누르면 키오스크가 새 탭에서 체험 단말로 열리고 둘러보기가 이어집니다",
        },
        "user-control": {
          text: "도면 제어에서 기기를 눌러 켜고 끕니다",
          check:
            "명령 진행은 「보냄 → 접수됨 → 반영 확인」으로 바뀌고 기기 표시는 기기가 보고할 때 바뀝니다",
        },
      },
      // 운영자 — 다른 줄만(맡은 구역)
      operatorSteps: {
        "flow-admin": {
          text: "관리자 웹에서 이어 봅니다",
          check:
            "방금 만든 예약은 관리자 웹 「오늘 회의실 사용」에 보이고, 자동화 규칙과 승인형 제안도 봅니다. 아래 단추를 누르면 관리자 웹이 새 탭에서 운영자로 열리고 둘러보기가 이어집니다",
        },
        "command-on": {
          text: "도면 제어에서 회의실 A 조명을 켜 봅니다",
          check:
            "운영자는 담당 구역의 기기만 제어합니다(처음 담당 구역은 회의실 A · B). 명령 진행은 「보냄 → 접수됨 → 반영 확인」으로 바뀌고 기기 표시는 기기가 보고할 때 바뀝니다",
        },
      },
      // 일반 사용자 — 예약한 방의 기기만 보이고 예약 시간에만 제어(D-014)
      userSteps: {
        "flow-book": {
          text: "회의실 예약에서 회의실 B의 시작이 가장 가까운 빈 칸을 예약합니다(좁은 화면은 아래 「예약하기」를 누르고 방을 회의실 B로 고릅니다)",
          check:
            "예약은 15분 단위로 시작하고 지난 시각은 고를 수 없습니다. 일반 사용자는 예약한 방의 기기만 보고, 예약 시간이 시작되면 그 방의 기기를 제어할 수 있습니다",
        },
        "live-refresh": {
          text: "관제 대시보드에서 예약한 방의 수치를 봅니다",
          check:
            "예약한 방의 기기만 수치에 들어가고 1초마다 갱신됩니다. 예약이 없으면 볼 수 있는 기기가 없다고 나옵니다",
        },
        "live-anomaly": {
          text: "예약한 방 기기의 이상 목록을 봅니다",
          check:
            "기준을 넘은 값이 쌓이고, 정상 범위로 돌아와도 지우지 않고 「오늘 해소됨」으로 옮깁니다. 「확인」 단추는 관리자와 운영자가 누릅니다",
        },
        "user-control": {
          text: "예약 시간이 시작되면 도면 제어에서 예약한 방의 기기를 눌러 켜고 끕니다",
          check:
            "예약 시간이 시작되기 전이거나 다른 방의 기기면 서버가 거절하고 그 이유를 보여 줍니다",
        },
      },
    },
    // 데모 안내 둘러보기(D-077 — 볼 곳을 밝히고 옆에 설명). 단계 글은 위 guide.steps 그대로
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
      hideToday: "오늘 하루 보지 않기",
      pointerTitle: "데모 안내는 여기서 다시 볼 수 있습니다",
      pointerText:
        "페이지 위의 「데모 안내」 단추를 누르면 언제든 둘러보기를 처음부터 다시 볼 수 있습니다",
      pointerOk: "확인",
      // 다음 앱으로 이어 보기(D-095 — 같은 역할로 바로 들어가 그 앱 둘러보기 첫 단계부터)
      openAdmin: "관리자 웹에서 이어 보기",
      openKiosk: "키오스크에서 이어 보기",
      missing:
        "이 화면에서 볼 곳을 찾지 못했습니다. 그 화면으로 가면 다시 밝힙니다",
      goThere: "그 화면으로 가기",
      // 밝힌 곳 안 링크로 다른 화면에 갔을 때(규칙 이름 → 규칙 고치기) — 오류처럼 읽히지 않게(사용자 2026-12-26 「하이라이트가 아예없어. 정상인가?」 · D-104)
      away: "이 단계는 다른 화면에서 봅니다. 그 화면으로 돌아가면 다시 밝힙니다",
      goBack: "그 화면으로 돌아가기",
      // 첫 안내 시나리오 줄 · 단계 카드 「시나리오 목록」(D-094 · D-095 — 줄 전체를 누름 · 오른쪽 화살표)
      pickHint: "시나리오를 누르면 그 시나리오의 첫 단계부터 봅니다",
      pickLabel: "시나리오",
      stepCount: (n: number) => `${n}단계`,
      seen: "모두 봄",
      unseen: "아직 보지 않음",
      list: "시나리오 목록",
      // 이 단계 준비(shell/prep.ts — 시연용 조명만 바꿈 · D-094)
      prep: {
        label: "이 단계 준비",
        done: "준비했습니다. 이제 위 글대로 해 봅니다",
        failed: "준비하지 못했습니다. 잠시 뒤 다시 눌러 주십시오",
        what: {
          "command-on":
            "「이 단계 준비」를 누르면 시연용 조명의 장애 주입을 풀고 조명을 꺼 둡니다",
          "command-timeout":
            "「이 단계 준비」를 누르면 시연용 조명의 장애 주입을 풀고 조명을 켜 둡니다",
          "command-retry":
            "「이 단계 준비」를 누르면 「아주 늦은 응답」을 걸고 조명 명령을 하나 보내, 5초 뒤 「시간 초과」로 끝난 명령을 만듭니다(끝날 때까지 기다립니다)",
          "live-drop":
            "「이 단계 준비」를 누르면 시연용 조명에 걸려 있는 장애 주입을 풉니다. 걸려 있으면 새로 걸 수 없습니다",
        },
      },
    },
    logout: "로그아웃",
    roles: { admin: "관리자", operator: "운영자", user: "일반 사용자" },
  },

  // ── S-1 데모 로그인(화면 정리 S-1) ──
  login: {
    title: "데모 로그인",
    description:
      "역할 단추를 누르면 그 역할로 들어갑니다. 비밀번호는 없습니다.",
    top: "가상 공유오피스 관제 · 지원자 개인 데모",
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
  },

  // ── W-1 관제 대시보드(화면 정리 W-1) ──
  dashboard: {
    title: "관제 대시보드",
    // 제목 아래 설명 한 줄(W1-53 · D3) — 역할마다 볼 수 있는 기기 수가 달라 수를 박지 않는다
    description:
      "볼 수 있는 기기의 지금 상태 · 전력 · 공기질 · 재실을 1초마다 봅니다. 기준을 넘은 값은 이상 목록에 모입니다",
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
    over: "기준 초과",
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
      // 접힌 머리 — 「지금」 묶음의 줄 수(W1-23 · W1-56)
      head: (n: number) => `기준을 넘은 값 ${n}건`,
      label: "기준을 넘은 값",
      empty: "기준을 넘은 값이 없습니다",
      line: (metric: string, value: string, unit: string) =>
        `${metric} ${value}${unit} · 기준 초과`,
      // 서버 이상 기록(W1-56-W1-60)
      region: "이상 목록과 기준",
      now: "지금",
      nowLabel: "지금 기준을 넘은 값",
      nowEmpty: "지금 기준을 넘은 값이 없습니다",
      resolved: "오늘 해소됨",
      resolvedLabel: "오늘 해소된 값",
      resolvedEmpty: "오늘 해소된 값이 없습니다",
      since: (t: string) => `${t}부터`,
      waiting: "정상 범위 · 해소 확인 중",
      over: "기준 초과",
      done: "해소됨",
      range: (from: string, to: string) => `${from}-${to}`,
      worstHigh: (v: string) => `가장 높음 ${v}`,
      worstLow: (v: string) => `가장 낮음 ${v}`,
      repeats: (n: number) => `${n}번 다시 넘음`,
      ack: "확인",
      ackPending: "처리 중",
      acked: (name: string, role: string, t: string) =>
        `확인 · ${name}(${role}) · ${t}`,
      ackNetwork:
        "서버에 연결할 수 없어 확인했는지 알 수 없습니다. 다시 시도를 누르면 같은 요청을 다시 보냅니다",
      ackServer:
        "서버가 확인을 처리하지 못했습니다. 다시 시도를 누르면 같은 요청을 다시 보냅니다",
      ackForbidden: "이 기기의 이상을 확인할 권한이 없습니다",
      ackNotFound:
        "이 이상 기록을 찾을 수 없습니다. 데모가 초기화되었을 수 있습니다",
      ackAuth: "로그인 시간이 끝났습니다. 데모 계정으로 다시 들어가 주십시오",
      retry: "다시 시도",
      loading: "이상 기록을 불러오는 중입니다",
      failedTitle: "이상 기록을 받지 못했습니다",
      failed:
        "서버가 이상 기록을 보내지 못했습니다. 다시 시도를 누르면 다시 받습니다",
      localResolved: "서버에 다시 연결되면 보입니다",
    },
    help: {
      title: "기준",
      pm25: "미세먼지(PM2.5) 50㎍/㎥를 넘으면 경고합니다. 출처: 고용노동부고시 「사무실 공기관리 지침」 오염물질 관리기준. 지침은 8시간 평균 기준이고, 이 화면은 지금 값으로 가립니다",
      humidity:
        "습도 40-60% 밖이면 경고합니다. 출처: 정책브리핑 「쾌적하고 건강한 습도 40-60%」",
      temperature:
        "온도 18-28℃ 밖이면 경고합니다. 하한 출처: 정책뉴스 겨울 권장 18-20℃. 상한 28℃는 데모 기준 값입니다",
      outletWatts:
        "콘센트 한 대 150W를 넘으면 경고합니다. 공식 기준이 없어 데모 기준 값입니다",
      stale:
        "기기 보고가 다른 기기보다 5초 넘게 늦으면 「끊김」으로 봅니다. 재실 센서는 30초가 지나면 「알 수 없음」입니다",
      resolve:
        "정상 범위로 돌아온 뒤 30초 동안 다시 넘지 않으면 「오늘 해소됨」으로 옮깁니다. 그동안은 「정상 범위 · 해소 확인 중」입니다",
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
      // 「기기 n대 · 끊김 m대」(W1-61 — 앞 「끊긴 기기 m대」를 합침)
      devices: "기기",
      deviceCount: (n: number, stale: number) => `${n}대 · 끊김 ${stale}대`,
      reservation: "지금 예약",
      reservationNone: "지금 예약 없음",
      reservationUntil: (title: string, end: string) => `${title} · ${end}까지`,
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
    generationTitle: "데모가 초기화되었습니다",
    generation:
      "데모가 초기화되었습니다. 끝나지 않은 명령은 『알 수 없음』으로 닫았습니다",
    permissionTitle: "권한이 바뀌어 연결을 다시 맺었습니다",
    permission: "새 권한으로 보이는 기기가 바뀌었을 수 있습니다",
    restartedTitle: "서버가 방금 재시작되어 데모가 초기화되었습니다",
    restarted: "앞서 이 탭에서 본 데모와 다른 초기화 회차입니다",
    signInTitle: "로그인 시간이 끝났습니다",
    signIn: "로그인 시간이 끝났습니다. 데모 계정으로 다시 들어갈 수 있습니다",
    toLogin: "데모 로그인으로",
    panelFailed: "이 패널을 불러오지 못했습니다",
  },

  // ── W-2 도면 제어(화면 정리 W-2 · 판정 표 08) ──
  control: {
    // 제목(판정 표 08 사람이 정할 것 15번) · 제목 아래 설명 한 줄(W2-56 · D3)
    title: "도면 제어",
    description:
      "도면에서 기기를 누르면 그 자리에서 켜고 끕니다. 방 이름을 누르면 그 방 기기를 한꺼번에 켜고 끕니다",
    floorFallback: "층",
    floor: "층",
    loading: "도면을 불러오는 중입니다",
    planTitle: (floor: string) => `${floor} 도면`,
    planLabel: (floor: string) => `${floor} 도면 — 기기 표시`,
    view: { label: "보기", plan: "도면", table: "표" },
    // 공간 표시 레이어(W2-46 · W2-47 · 사람이 정할 것 10번 — 「보기」와 겹치지 않는 이름)
    layer: { label: "공간 표시", status: "상태", occupancy: "재실" },
    zoomIn: "도면 확대",
    zoomOut: "도면 축소",
    zoomFit: "도면 맞춤",
    zoomLevel: (n: number) => `배율 ${n}배`,
    legend: {
      label: "범례",
      kinds: "기기 종류",
      states: "보고한 상태",
      fault: "장애 주입이 켜진 시연용 기기",
      fill: "공간 표시",
      fillNone: "색 없음",
    },
    // 공간 표시 글(방 이름 옆 — 색만으로 말하지 않음)
    paint: {
      over: (n: number) => `기준 초과 ${n}`,
      stale: (n: number) => `끊김 ${n}`,
      normal: "정상",
      noOccupancy: "재실 센서 없음",
      unknown: (time: string) => `알 수 없음 · 마지막 정상 보고 ${time}`,
      unknownNone: "알 수 없음 · 마지막 정상 보고 없음",
      // 범례의 tone 글
      legendOver: "기준 초과",
      legendStale: "끊김 · 보고 없음",
    },
    // 기기 카드(폭과 관계없이 비모달 팝오버 — W2-50 · D-038)
    card: {
      close: "닫기",
      kind: "종류",
    },
    // 방 카드 — 방 단위 「모두 켜기」 · 「모두 끄기」(I2 · W2-54 · W2-55)
    room: {
      open: (name: string) => `${name} — 방 단위 제어`,
      allOn: "모두 켜기",
      allOff: "모두 끄기",
      rowsLabel: "기기마다 명령 진행",
      noTargets: "이 구역에는 켜고 끌 기기가 없습니다",
      summary: (applied: number, failed: number, timedOut: number) =>
        `반영 확인 ${applied} · 실패 ${failed} · 시간 초과 ${timedOut}`,
      summaryUnknown: (n: number) => `알 수 없음 ${n}`,
    },
    emptyTitle: "제어할 수 있는 기기가 없습니다",
    empty:
      "제어할 수 있는 기기가 없습니다. 회의실을 예약하면 그 방의 기기가 보입니다",
    notFoundTitle: "이 기기를 찾을 수 없습니다",
    notFound:
      "주소의 기기가 지금 도면에 없습니다. 도면에서 다른 기기를 골라 주십시오",
    stateFailedTitle: "도면 정보를 받지 못했습니다",
    stateFailed:
      "서버가 전체 상태를 보내지 못했습니다. 다시 시도를 누르면 처음부터 다시 받습니다",
    backToPlan: "도면으로",
    // 기기 표시 — 기기가 보고한 상태(명령 결과가 아님)
    reported: {
      on: "켜짐",
      off: "꺼짐",
      none: "보고 없음",
    },
    detail: {
      reported: "보고한 상태",
      lastReport: "마지막 보고",
      place: "자리",
      kind: "종류",
      setpoint: "설정 온도",
      temperature: "실내 온도",
      values: "보고한 값",
      fault: "장애 주입",
      faultOff: "꺼짐",
    },
    line: (name: string, state: string, at: string) =>
      `${name} · ${state} · 마지막 보고 ${at}`,
    table: {
      label: "기기 표",
      name: "기기",
      kind: "종류",
      reported: "보고한 상태",
      lastReport: "마지막 보고",
      fault: "장애 주입",
      none: "—",
    },
    // 제어 — 전원은 Switch(기기 이름 · 보고한 상태 — D-068) · 보내는 명령은 목표 상태(뒤집는 명령 없음 · 플랜 3장 8번)
    controlsLabel: "제어",
    setpointLabel: "설정 온도(℃)",
    setpointHelp: "16-30도 정수로 넣습니다",
    setpointInvalid: "설정 온도는 16-30도 정수로 넣습니다",
    setpointApply: "설정",
    // 명령 진행 — 기기 표시와 따로(W2-2)
    status: commandStatus,
    action: {
      on: "켜기",
      off: "끄기",
      setpoint: (n: number) => `${n}도로`,
    },
    progress: (action: string, status: string, at: string) =>
      `${action} — ${status} ${at}`,
    unknownRestart: (action: string) =>
      `${action} — 알 수 없음(서버가 재시작되었습니다)`,
    progressLabel: "명령 진행",
    noCommand: "아직 낸 명령이 없습니다",
    // 성공 + 경고 · 실패 · 잠금
    respondedTitle: "응답 받음 — 아직 반영을 확인하지 못했습니다",
    responded:
      "기기가 명령을 받았다고 답했습니다. 기기 표시는 기기가 바뀐 상태를 보고할 때 바뀝니다",
    timedOutTitle: "시간 초과 — 기기가 바뀌지 않았다는 뜻은 아닙니다",
    timedOut: (state: string) =>
      `시간 초과 — 기기가 바뀌지 않았다는 뜻은 아닙니다. 지금 기기는 『${state}』으로 보고합니다`,
    supersededTitle: "반영 확인 — 나중 명령이 적용됨",
    superseded:
      "이 명령을 반영했다고 확인했을 때 이미 나중 명령이 적용돼 있었습니다. 기기 표시는 지금 보고한 상태입니다",
    failedTitle: "명령이 실패했습니다",
    failedDevice: "명령이 실패했습니다 — 기기가 실패로 답했습니다",
    failedServer: "명령이 실패했습니다 — 서버가 명령을 받지 않았습니다",
    forbidden: "이 기기를 제어할 권한이 없습니다",
    forbiddenNote:
      "서버가 거절했습니다. 기기 상태는 바뀌지 않았고 서버 연결은 그대로입니다",
    unknownDevice: "이 기기를 찾을 수 없습니다",
    invalidTarget:
      "서버가 이 목표 값을 받지 않았습니다. 16-30도 정수로 넣습니다",
    staleGeneration:
      "서버가 재시작되어 이 명령을 받지 않았습니다. 다시 시도를 누르면 새 명령으로 보냅니다",
    retry: "다시 시도",
    offlineLock: "연결이 끊겨 제어할 수 없습니다",
    syncingLock:
      "최신 상태로 동기화하는 중입니다. 완료될 때까지 제어할 수 없습니다",
    localTitle: "오프라인 모드 — 이 명령은 서버로 보내지 않습니다",
    local:
      "이 브라우저 안에서만 계산합니다. 서버에 다시 연결되면 오프라인 모드에서 바꾼 것은 모두 버립니다",
    localTag: "오프라인",
    // 최근 명령 기록
    historyTitle: "최근 명령 기록",
    historyLabel: "이 기기에 낸 최근 명령",
    historyEmpty: "이 화면에서 이 기기에 낸 명령이 없습니다",
    lateResponse: "늦은 응답 받음",
    resent: "같은 명령 ID로 한 번 다시 보냄",
    // 장애 주입(시연용 기기 넷의 상세 칸에만 — 화면 정리 7절 5번)
    fault: {
      title: "장애 주입",
      description:
        "시연용 기기에만 적용됩니다. 켜 두면 다른 사람의 화면에도 이 기기 옆에 보입니다",
      scenario: "시나리오",
      random: "무작위(시연용 기기 넷)",
      switchLabel: "장애 주입 켜기",
      on: (label: string) => `장애 주입 켜짐 — ${label}`,
      onShort: "장애 주입 켜짐",
      randomLabel: (seed: string) => `무작위(시드 ${seed})`,
      failed: "장애 주입을 바꾸지 못했습니다. 다시 시도해 주십시오",
      // 시간으로 도는 장애는 끝나면 스위치가 저절로 꺼진다 — 화면에 알리지 않아 「몇 초 뒤 내려갔다」로 보였다(사용자 2026-12-26 · D-099)
      endsBy: (duration: string) =>
        `${duration} 동안 돌고 저절로 끝납니다. 끝나면 스위치도 꺼집니다`,
      // 명령으로 도는 장애(늦은 응답 · 실패 등)는 다음 명령에 쓰이면 풀리고 스위치가 꺼진다(D-099)
      endsByCommand: (remaining: number) =>
        `다음에 보내는 명령에 걸리고 끝납니다(남은 단계 ${remaining}개). 끝나면 스위치도 꺼집니다`,
      // 장애 기록에는 끈 때가 남지 않아 「저절로 끝났다」고 단정하지 않는다 — 손으로 껐을 수도 있음
      lastRun: (label: string, at: string, duration: string) =>
        `마지막으로 건 장애: ${label} — ${at}에 걸었습니다(${duration}짜리 · 끝나면 스위치가 저절로 꺼짐)`,
      // 시간 단계의 길이(simulator faults.ts SCENARIOS와 같은 값)
      durations: {
        disconnect: (ms: number) => `${ms / 1000}초`,
        sensorSilence: (ms: number) =>
          ms >= 60_000 && ms % 60_000 === 0 && ms > 60_000
            ? `${ms / 60_000}분`
            : `${ms / 1000}초`,
        lateOldReport: (ms: number) => `${ms / 1000}초`,
        lateZero: (ms: number) => `${ms / 1000}초`,
      } as Readonly<Record<string, (ms: number) => string>>,
    },
    scenarios,
  },

  // ── 연결 모드(화면 정리 2-0-1) ──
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
  },

  // ── W-3 회의실 예약 · 재실(화면 정리 W-3 · 판정 표 09) ──
  rooms: {
    title: "회의실 예약",
    // 제목 아래 한 줄(D3 — W3-71)
    lead: "방 × 시간 격자에서 빈 칸을 눌러 예약합니다",
    listLabel: "회의실과 예약",
    detailLabel: "고른 방의 하루",
    loading: "예약을 불러오는 중입니다",
    loadFailedTitle: "예약을 불러오지 못했습니다",
    loadFailed:
      "서버가 예약 목록을 보내지 못했습니다. 다시 시도를 누르면 다시 받습니다",
    retry: "다시 시도",
    sleepTitle: "서버가 잠들면 예약 자동화가 실행되지 않을 수 있습니다",
    sleepNote:
      "무료 서버는 들어오는 요청이 없으면 잠들고, 재시작되면 예약과 기기 상태가 초기화됩니다",
    dateLabel: "날짜",
    book: "예약하기",
    today: "오늘",
    // 날짜 줄 · 구역 · 탭(W3-66-W3-68)
    prevDay: "이전 날",
    nextDay: "다음 날",
    dayNav: "날짜 옮기기",
    datePick: (text: string) => `날짜 고르기 — ${text}`,
    datePickTitle: "날짜 고르기",
    zoneLabel: "구역",
    allZones: "모든 구역",
    tabsLabel: "보기",
    tabGrid: "시간표",
    tabPlan: "도면",
    // 시간표 격자(W3-60-W3-63)
    grid: {
      label: (day: string) => `${day} 회의실 시간표`,
      room: "방",
      now: (time: string) => `지금 ${time}`,
      free: (time: string, room: string) => `${time} ${room} 빈 시간`,
      selected: (range: string, room: string) =>
        `${range} ${room} 고름 — Enter를 누르면 예약합니다`,
      blocked: (time: string, room: string, why: string) =>
        `${time} ${room} — ${why}`,
      past: "지난 시각입니다",
      range: "오늘부터 7일 안만 예약할 수 있습니다",
      dayEmpty: (day: string) => `${day}에는 예약이 없습니다`,
      keys: "화살표로 칸을 옮기고, 빈 칸에서 Enter를 누르면 예약합니다. Shift와 화살표로 칸을 늘립니다",
    },
    bar: (range: string, title: string, status: string) =>
      `${range} ${title} · ${status}`,
    // 상태 글(서버 status — W3-62 · W3-75)
    status: {
      scheduled: "예약됨",
      awaitingCheckIn: (n: number) => `체크인 전 — ${n}분 뒤 자동 해제`,
      inUse: "사용 중",
      ended: "끝남",
      released: "자동 해제",
      cancelled: "취소됨",
      free: "빈 시간",
      vacant: "비어 있음",
    },
    // 좁은 폭 방 카드(W3-69)
    cardsLabel: "회의실 카드",
    bookRoom: "이 방 예약",
    bookRoomLabel: (room: string) => `이 방 예약 · ${room}`,
    availability: (room: string) => `${room} 그날 예약 막대`,
    nextLabel: "다음 예약",
    autoLabel: "자동 제어 상태",
    // 도면 탭(W3-68)
    planLabel: (floor: string) => `${floor} 예약 도면`,
    planRoom: (room: string, status: string) => `${room} · ${status}`,
    // 내 예약(W3-70)
    myTitle: "오늘 내 예약",
    myEmpty: "오늘 내 예약이 없습니다",
    // 예약 상세 · 방 상세(W3-64 · W3-65)
    detailTitle: (range: string, title: string) => `${range} ${title}`,
    roomDetailTitle: (room: string, day: string) => `${room} · ${day}`,
    dayListLabel: (day: string) => `${day} 예약`,
    statusLabel: "상태",
    timeLabel: "시각",
    titleLabel: "제목",
    revisionLabel: "버전",
    back: "뒤로",
    checkIn: "체크인",
    finish: "지금 끝내기",
    checkedIn: (time: string, room: string) =>
      `${time} ${room}에 체크인했습니다`,
    finishConfirm: (range: string, title: string) =>
      `${range} ${title}${josaEul(title)} 지금 끝냅니까?`,
    finishNote:
      "끝 시각이 지금으로 바뀌고, 다음 예약이 15분 안에 없으면 그 방 조명과 냉난방을 끕니다",
    finished: (range: string, room: string) =>
      `${room} 예약을 ${range}${josaRo(range)} 끝냈습니다`,
    keepGoing: "계속 쓰기",
    // 풀리기 전 토스트(B13 — W3-76)
    releaseSoon: (time: string, room: string) =>
      `${time} ${room} 예약이 5분 뒤 자동 해제됩니다. 체크인을 눌러 주십시오`,
    range: (s: string, e: string) => `${s}-${e}`,
    rangeNextDay: (s: string, e: string) => `${s}-다음 날 ${e}`,
    joiner: " · ",
    table: {
      label: "회의실 표",
      room: "방",
      occupancy: "재실",
      current: "지금 예약",
      next: "다음 예약",
      auto: "자동 제어 상태",
      none: "—",
      slot: (range: string, title: string) => `${range} ${title}`,
      slotOnDay: (day: string, range: string, title: string) =>
        `${day} ${range} ${title}`,
    },
    // 재실 칸 — 「알 수 없음」은 「0명」 · 「재실 없음」으로 보이지 않는다(W3-23)
    lastOk: (time: string) => `마지막 정상 보고 ${time}`,
    lastOkNone: "마지막 정상 보고 없음",
    people: (n: number) => `${n}명`,
    unknownHold: "알 수 없음인 동안에는 재실 0명 자동 끄기가 실행되지 않습니다",
    frozen: (time: string) =>
      `연결이 끊겨 재실 정보가 멈췄습니다 · 마지막 수신 ${time}`,
    frozenNone: "연결이 끊겨 재실 정보가 멈췄습니다 · 받은 정보 없음",
    autoState: {
      manual: "수동 제어 우선 — 이 예약이 끝날 때까지 자동 제어를 중지합니다",
      missed: "자동화가 실행되지 않았습니다",
      active: "예약 자동 제어 중",
      idle: "진행 중인 예약 없음",
    },
    // 고른 방의 하루
    noneSelectedTitle: "고른 방이 없습니다",
    noneSelected: "방 표에서 방을 고르면 그 방의 하루가 보입니다",
    notFoundTitle: "이 방을 찾을 수 없습니다",
    notFound:
      "주소의 방이 지금 표에 없습니다. 방 표에서 다른 방을 골라 주십시오",
    backToRooms: "방 표로",
    dayTitle: (room: string, day: string) => `${room} · ${day}`,
    dayEmpty: (day: string, room: string) =>
      `${day} ${room}에는 예약이 없습니다`,
    sensorTitle: "재실 센서",
    peopleLabel: "인원",
    organizer: "주최",
    onSite: "현장 예약",
    cancelled: "취소됨",
    localTag: "오프라인",
    revision: (n: number) => `버전 ${n}`,
    automationTitle: "자동화 실행 기록",
    automationLabel: (title: string) => `${title} 자동화 실행 기록`,
    automationEmpty: "서버가 남긴 실행 기록이 없습니다",
    missed: (time: string) =>
      `서버가 재시작되어 ${time} 예약의 자동화가 실행되지 않았습니다`,
    manualNote:
      "사람이 이 방 기기를 조작해 이 예약이 끝날 때까지 수동 제어가 우선 적용됩니다. 재실 0명 10분 자동 끄기도 중지합니다",
    auto: {
      on: (at: string) => `자동으로 켰습니다 ${at}`,
      off: (at: string) => `자동으로 껐습니다 ${at}`,
      emptyOff: (at: string) => `재실 0명 10분이라 껐습니다 ${at}`,
      release: (at: string) => `체크인이 없어 예약을 자동 해제했습니다 ${at}`,
      releaseKeptForNext: "다음 예약이 이어져 기기는 그대로 두었습니다",
      keptForNext: (at: string) => `다음 예약이 이어져 그대로 두었습니다 ${at}`,
      allKeptOn: (at: string) =>
        `이미 켜져 있던 기기는 그대로 두었습니다 ${at}`,
      allKeptOff: (at: string) =>
        `이미 꺼져 있던 기기는 그대로 두었습니다 ${at}`,
      keptOn: (names: string) =>
        `이미 켜져 있던 기기는 그대로 두었습니다 · ${names}`,
      keptOff: (names: string) =>
        `이미 꺼져 있던 기기는 그대로 두었습니다 · ${names}`,
    },
    // 단추 · 대화상자
    retime: "시간 변경",
    extend: "연장",
    cancel: "취소",
    form: {
      createTitle: "회의실 예약",
      retimeTitle: "예약 시간 변경",
      extendTitle: "예약 연장",
      room: "방",
      titleLabel: "제목",
      titleHelp: "40자까지 넣습니다. 비우면 「회의」로 적습니다",
      defaultTitle: "회의",
      startDate: "시작 날짜",
      startTime: "시작 시각",
      endDate: "끝 날짜",
      endTime: "끝 시각",
      minutes: "늘릴 시간",
      minutesOption: (n: number) => `${n}분`,
      submit: "예약",
      retimeSubmit: "변경",
      extendSubmit: "연장",
      pending: "보내는 중입니다",
      dateMissing: "날짜를 넣어 주십시오",
      timeMissing: "시각을 넣어 주십시오",
      order: "끝나는 시각이 시작보다 늦어야 합니다",
      titleTooLong: "제목은 40자까지 넣습니다",
      // R1-R4(W3-78 · W3-79)
      step: "15분 단위로 넣어 주십시오",
      past: "지난 시각은 예약할 수 없습니다",
      range: "오늘부터 7일 안만 예약할 수 있습니다",
      length: "한 번에 4시간까지 예약합니다",
      roomMissing: "방을 골라 주십시오",
    },
    cancelConfirm: (title: string, range: string) =>
      `${range} ${title} 예약을 취소합니까?`,
    cancelNote: "취소하면 이 예약의 자동화도 실행되지 않습니다",
    cancelAction: "예약 취소",
    keep: "그대로 두기",
    // 결과(토스트) — 성공 · 성공 + 경고(W3-2 · W3-47)
    booked: (range: string, room: string) =>
      `${range} ${room}${josaEul(room)} 예약했습니다`,
    bookedWarning:
      "예약했습니다. 서버가 잠들어 있으면 시작 시각에 자동으로 켜지지 않을 수 있습니다",
    retimed: (range: string, room: string) =>
      `${room} 예약을 ${range}${josaRo(range)} 바꿨습니다`,
    extended: (range: string, room: string) =>
      `${room} 예약을 ${range}${josaRo(range)} 늘렸습니다`,
    cancelledDone: (range: string, room: string) =>
      `${range} ${room} 예약을 취소했습니다`,
    localBookedTitle: "오프라인 모드 — 여기서 만든 예약은 저장되지 않습니다",
    localBooked:
      "이 브라우저 안에만 있습니다. 서버에 다시 연결되면 오프라인 모드에서 만든 예약은 버립니다",
    localLocked: "오프라인 모드 중에는 서버 예약을 바꿀 수 없습니다",
    // 거절 · 오류(대화상자 안 — W3-6 · W3-8 · W3-9)
    errors: {
      conflict:
        "같은 시간에 이미 예약이 있습니다. 방금 다른 화면에서 예약했을 수 있습니다",
      ended: "이미 끝난 예약이라 바꿀 수 없습니다",
      cancelled: "취소된 예약이라 바꿀 수 없습니다",
      released: "체크인이 없어 풀린 예약이라 바꿀 수 없습니다",
      notStarted: "시작 전이라 체크인할 수 없습니다",
      notStartedFinish:
        "시작 전이라 지금 끝낼 수 없습니다. 취소를 눌러 주십시오",
      forbidden: "이 예약을 바꿀 권한이 없습니다",
      forbiddenNote:
        "서버가 거절했습니다. 일반 사용자는 자기 예약만 바꿀 수 있습니다",
      notFound: "예약을 찾을 수 없습니다. 다른 화면에서 지웠을 수 있습니다",
      network: "서버에 연결할 수 없어 결과를 알 수 없습니다",
      networkNote:
        "서버가 이미 처리했을 수 있습니다. 다시 시도를 누르면 같은 요청을 다시 보내고, 서버는 한 번만 처리합니다",
      auth: "로그인 시간이 끝났습니다. 데모 계정으로 다시 들어가 주십시오",
      badInput: "서버가 이 값을 받지 않았습니다",
      failed: "요청을 처리하지 못했습니다",
    },
  },

  // ── 이름 ──
  kinds,
  metrics,
  occupancy,
  lounge: "라운지",
  /** 방 이름을 아직 모를 때(동기화하는 중) — 내부 ID 대신 */
  unknownRoom: "회의실",
  deviceName: (place: string, kind: string, no?: number) =>
    no === undefined ? `${place} ${kind}` : `${place} ${kind} ${no}`,
} as const
