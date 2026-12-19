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

/** 사용자 웹 · 관리자 웹 주소(데모 안내 서랍의 링크 — 끝 / 없음) */
export const webUrl: string =
  trim(import.meta.env.VITE_WEB_URL as string | undefined) ??
  "http://localhost:5173"
export const adminUrl: string =
  trim(import.meta.env.VITE_ADMIN_URL as string | undefined) ??
  "http://localhost:5174"

/** 판정 표 줄 링크의 밑 — 공개 레포의 docs/judgement(web과 같은 환경 변수) */
const judgementBase: string =
  trim(import.meta.env.VITE_JUDGEMENT_BASE as string | undefined) ??
  "https://github.com/Kriedombu/virtual-shared-office/blob/main/docs/judgement"

/** 판정 표 줄 링크 — 파일 주소 + 그 줄 ID로 가는 글 조각 */
export function judgementHref(file: string, id: string): string {
  return `${judgementBase}/${encodeURIComponent(file)}#:~:text=${encodeURIComponent(id)}`
}

/**
 * 갱신 자격을 두는 sessionStorage 키 — 값은 갱신 자격 글 하나(D-010 5번 · KI-23 · KI-24).
 * 단말 토큰 · 단말 정보는 메모리에만 둔다. 체험 단말은 갱신 자격이 없어 아무것도 두지 않는다
 */
export const REFRESH_KEY = "vso-kiosk-refresh"
