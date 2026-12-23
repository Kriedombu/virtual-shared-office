// 데모 허브(H-1) 문구 한 곳 — 합니다체 · 범위는 하이픈
export const messages = {
  appName: "가상 공유오피스 데모",
  shared:
    "다른 방문자와 함께 쓰는 데모입니다. 매일 04:00(한국 시간)과 서버가 잠들었다 깨어날 때 초기화됩니다.",
  source: "소스 코드(GitHub)",
  hero: {
    eyebrow: "지원자 개인 데모",
    title: ["가상 공유오피스", "IoT 기기 관제 데모"],
    text: "회의실 · 조명 · 냉난방 기기를 실시간으로 보고 제어하는 앱 다섯을 만들었습니다. 보고 싶은 앱을 골라 역할 단추로 바로 들어갑니다.",
  },
  server: {
    checking: "서버 상태를 확인하는 중입니다",
    wakingTitle: "서버를 깨우는 중입니다",
    waking: (s: number) =>
      `무료 서버라 15분 넘게 쓰지 않으면 잠듭니다. 깨우는 데 약 50초 걸립니다(${s}초 지남). 앱은 지금 열어도 됩니다.`,
    unreachableTitle: "서버에 닿지 않습니다",
    unreachable:
      "잠시 뒤 다시 시도해 주세요. 앱 화면은 열리지만 기기 상태가 보이지 않을 수 있습니다.",
    retry: "다시 시도",
  },
  apps: {
    heading: "앱 다섯",
    web: {
      title: "입주자 웹",
      who: "입주자 · 운영자 · 관리자 — PC · 휴대폰 브라우저",
      what: "관제 대시보드 · 도면에서 기기 켜고 끄기 · 회의실 예약",
    },
    admin: {
      title: "관리자 웹",
      who: "관리자 · 운영자 — PC",
      what: "서버 상태 · 사용자 권한 · 단말 · 자동화 규칙 · 승인형 제안 · 제어 기록",
    },
    kiosk: {
      title: "회의실 키오스크",
      who: "회의실 문 앞 태블릿(가로)",
      what: "지금 예약 · 다음 예약 · 그 자리에서 예약 · 연장 · 체크인",
    },
    mobile: {
      title: "모바일 앱",
      who: "입주자 — 휴대폰",
      what: "기기 제어 · 이상 알림 · 회의실 예약과 QR 입장권",
      qrAlt: "Expo Go로 여는 QR 코드",
      qrCaption:
        "휴대폰 카메라로 찍으면 Expo Go에서 열립니다(Expo Go 앱이 필요합니다).",
      address: "QR이 안 되면 Expo Go에 아래 주소를 넣습니다.",
      addressLang: "Expo Go 주소",
      copy: "Expo Go 주소 복사",
      browser: "브라우저로 열기",
      expoGo: "Expo Go로 열기",
      apk: "Android 설치 파일",
      iosSim: "iOS 시뮬레이터 빌드(맥 · Xcode)",
    },
    desktop: {
      title: "데스크톱 키오스크",
      who: "회의실 앞 PC · 무인 단말",
      what: "키오스크 화면을 Electron 창으로 띄운 앱입니다. 공개 설치 파일은 없어 레포에서 띄웁니다.",
      open: "키오스크 웹으로 열기",
      local: "로컬에서 띄우는 법",
      traits: [
        "화면 전체를 잠급니다. 창 닫기와 다른 주소로 가기를 막습니다.",
        "단말 등록 정보를 운영체제 보안 저장소(macOS 키체인)에 둡니다.",
        "서버가 끊기면 안내 쪽을 띄우고 몇 초 뒤 스스로 다시 엽니다.",
      ],
      runText:
        "맥 터미널에 붙여 넣으면 앱을 묶어 엽니다. 닫기는 Option+Cmd+Esc입니다.",
      runLang: "맥 터미널",
      runCopy: "실행 명령 복사",
      shotsText:
        "왼쪽은 처음 켤 때의 단말 등록, 오른쪽은 등록 뒤 문 앞 현황판입니다.",
      shotRegister: "데스크톱 앱 첫 화면 — 키오스크 단말 등록",
      shotDoor: "데스크톱 앱 문 앞 현황판 — 회의실 사용 중 · 오늘 일정",
    },
  },
  roles: {
    user: "일반 사용자로",
    operator: "운영자로",
    admin: "관리자로",
    trial: "체험 단말로 시작",
  },
  footer: {
    readme: "README",
    judgement: "판정 표",
    decisions: "결정 기록",
    line: "지원자 개인 데모입니다. 실제 서비스와 관계없습니다.",
  },
} as const
