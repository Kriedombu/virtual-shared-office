// 서버 주소 · 다른 앱 주소 · 저장 키 — 한 곳(admin `src/config.ts` 꼴을 본뜸 — 앱끼리 가져다 쓰지 않는다)
// 서버: VITE_SERVER_URL(배포 — 다른 출처의 simulator)이 없으면 이 페이지의 출처(개발 · 미리 보기는 vite 프록시가 /api · /mqtt를 simulator로 넘긴다)

const trim = (v: string | undefined) =>
  v === undefined || v === "" ? undefined : v.replace(/\/+$/, "")

const configured = trim(import.meta.env.VITE_SERVER_URL as string | undefined)

/** REST 주소(끝 / 없음) */
export const httpUrl: string =
  configured ?? (typeof location === "undefined" ? "" : location.origin)
/** MQTT over WebSocket 주소 */
export const wsUrl: string = `${httpUrl.replace(/^http/, "ws")}/mqtt`

/** 사용자 웹 · 관리자 웹 주소(데모 안내 Drawer의 링크 — 끝 / 없음) */
export const webUrl: string =
  trim(import.meta.env.VITE_WEB_URL as string | undefined) ??
  "http://localhost:5173"
export const adminUrl: string =
  trim(import.meta.env.VITE_ADMIN_URL as string | undefined) ??
  "http://localhost:5174"
/** 모바일 앱 웹 내보내기 주소 — 데모 안내 마지막 줄 「모바일 앱에서 이어 보기」(D-095 · 로컬에서도 공개 주소) */
export const mobileUrl: string =
  trim(import.meta.env.VITE_MOBILE_URL as string | undefined) ??
  "https://virtual-shared-office-mobile.vercel.app"
/** 데모 허브 — 안내 마지막 고르기 「모바일 앱으로」가 허브의 모바일 칸(QR · 설치 파일)을 엶(D-096 · 로컬에서도 공개 주소) */
export const hubUrl: string =
  trim(import.meta.env.VITE_HUB_URL as string | undefined) ??
  "https://virtual-shared-office.vercel.app"
/** 데스크톱 키오스크 문서의 「빠른 시작」(공개 레포 docs/데스크톱.md — 한글 이름 · 앵커는 퍼센트 꼴 · D-096) */
export const desktopDocUrl =
  "https://github.com/Kriedombu/virtual-shared-office/blob/main/docs/%EB%8D%B0%EC%8A%A4%ED%81%AC%ED%86%B1.md#%EB%B9%A0%EB%A5%B8-%EC%8B%9C%EC%9E%91"

/**
 * 갱신 자격을 두는 sessionStorage 키 — 값은 갱신 자격 글 하나(D-010 5번 · KI-23 · KI-24).
 * 단말 토큰 · 단말 정보는 메모리에만 둔다. 체험 단말은 갱신 자격이 없어 아무것도 두지 않는다
 */
export const REFRESH_KEY = "vso-kiosk-refresh"
