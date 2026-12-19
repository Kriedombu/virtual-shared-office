// 서버 주소 · 테마 설정 — 한 곳
// 서버: VITE_SERVER_URL(배포 — 다른 출처의 simulator)이 없으면 이 페이지의 출처(개발 · 미리 보기는 vite 프록시가 /api · /mqtt를 simulator로 넘긴다)
import type { ThemeConfig } from "kriedombu-ui"

const configured = (
  import.meta.env.VITE_SERVER_URL as string | undefined
)?.replace(/\/+$/, "")

/** REST 주소(끝 / 없음) */
export const httpUrl: string =
  configured ?? (typeof location === "undefined" ? "" : location.origin)
/** MQTT over WebSocket 주소 */
export const wsUrl: string = `${httpUrl.replace(/^http/, "ws")}/mqtt`

// 데모 안내(W1-52)가 가리키는 바깥 주소 — 한 곳(판정 표 07 「사람이 정할 것」 16번 · D-035)
// 판정 표 줄 링크: 공개 레포의 docs/judgement 파일 · 관리자 웹 · 키오스크: 배포 주소(VITE_ADMIN_URL · VITE_KIOSK_URL)가 정해지기 전에는 로컬 개발 주소
const trim = (v: string | undefined): string | undefined =>
  v?.replace(/\/+$/, "") || undefined

/** 판정 표 파일이 있는 폴더(공개 레포 · 끝 / 없음) */
export const judgementBase: string =
  trim(import.meta.env.VITE_JUDGEMENT_BASE as string | undefined) ??
  "https://github.com/Kriedombu/virtual-shared-office/blob/main/docs/judgement"
/** 관리자 웹 주소(끝 / 없음) — 로컬 기본은 web(5173) 다음 vite 포트 */
export const adminUrl: string =
  trim(import.meta.env.VITE_ADMIN_URL as string | undefined) ??
  "http://localhost:5174"
/** 키오스크 주소(끝 / 없음) */
export const kioskUrl: string =
  trim(import.meta.env.VITE_KIOSK_URL as string | undefined) ??
  "http://localhost:5175"

/** 판정 표 줄 링크 — 파일 주소 + 그 줄 ID로 가는 글 조각(#:~:text= — 받지 않는 브라우저는 파일 맨 위) */
export function judgementHref(file: string, id: string): string {
  return `${judgementBase}/${encodeURIComponent(file)}#:~:text=${encodeURIComponent(id)}`
}

/**
 * 모드 버튼 설정(kriedombu-ui ThemeConfigProvider). colors는 주소창 색 meta에만 쓰이는데 index.html에 그 meta를 두지 않는다 —
 * 색 값을 코드에 쓰지 않으려고(5-2 4번) 테마 역할 이름을 넣는다
 */
export const THEME: ThemeConfig = {
  storageKey: "vso-web-theme",
  colors: { light: "var(--surface)", dark: "var(--surface)" },
}

/** 처음 모드는 라이트(D-024 — web 라이트 기본 + 모드 버튼). 고른 적이 없으면 라이트로 적어 둔다(시스템 모드를 따르지 않음) */
export function defaultToLight(
  storage: Pick<Storage, "getItem" | "setItem">
): void {
  try {
    if (storage.getItem(THEME.storageKey) === null)
      storage.setItem(THEME.storageKey, "light")
  } catch {
    // 저장이 막힌 브라우저 — 그 탭에서만 시스템 모드
  }
}
