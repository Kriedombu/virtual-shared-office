// 데스크톱 껍데기의 글 — 이 앱의 글은 모두 여기에 둔다(합니다체 · 범위는 하이픈 — 레포 CLAUDE.md 「디자인」)
// 안내 쪽(DT-11 — K-1 「서버에 닿지 않음」 상태의 데스크톱 판) · 앱 메뉴 이름

export const messages = {
  /** 앱 이름(메뉴 · 안내 쪽 제목) — apps/kiosk src/messages.ts appName과 같은 글 */
  appName: "키오스크",
  /** 맨 위 줄 — apps/kiosk src/messages.ts demoNotice와 같은 글(K-1 top) */
  demoNotice: "지원자 개인 데모",
  menu: {
    edit: "편집",
  },
  notice: {
    /** 키오스크 문서를 받지 못함(did-fail-load) — 판정 표 12 DT-11a */
    unreachableTitle: "네트워크에 연결할 수 없습니다",
    /** 키오스크 문서 응답에 CSP 머리글이 없음 — DT-19a(정할 것 5번) */
    policyTitle: "키오스크 화면을 열지 않았습니다",
    policyText: "서버 응답에 보안 정책(CSP)이 포함되어 있지 않습니다",
    /** 허용 주소가 정해지지 않음(뜰 때 한 번 — 정할 것 2번) — 다시 열지 않는다 */
    configTitle: "키오스크 주소가 정해지지 않았습니다",
    configText: "이 앱에 정한 키오스크 주소가 없거나 쓸 수 없는 주소입니다",
    /** 다시 열기까지 — {n}을 남은 초로 바꾼다(안내 쪽 스크립트) */
    retryIn: "{n}초 뒤 다시 엽니다",
    retryNow: "지금 다시 엽니다",
  },
}
