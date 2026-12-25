// 서버 주소 · 테마 설정 · 배포 꼴 — 한 곳(web `src/config.ts` 꼴을 본뜸 — 앱끼리 가져다 쓰지 않는다)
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

/** 키오스크 주소(끝 / 없음) — 데모 안내 마지막 줄 「키오스크에서 이어 보기」(D-095 · 배포는 scripts/deploy/targets.mjs crossLinks) */
export const kioskUrl: string =
  (import.meta.env.VITE_KIOSK_URL as string | undefined)?.replace(/\/+$/, "") ||
  "http://localhost:5175"

/**
 * 공개 데모 배포(simulator `DEMO_MODE=1`)를 가리키는 빌드인가 — `vite build --mode demo`(빌드 결과 `dist-demo`).
 * 서버는 데모 모드를 알려 주지 않으므로(계약에 칸 없음) 화면이 미리 잠글 것(체험 단말의 폐기 · 재발급 — 판정 표 10 AD-48 · D-021
 * 「화면은 데모 모드일 때만 잠금」)은 배포 꼴로 가른다. 서버는 꼴과 관계없이 403 `DEMO_LOCKED`로 막는다(AD-57 — 화면 잠금은 권한이 아님)
 */
export const demoDeploy: boolean = import.meta.env.MODE === "demo"

/**
 * 모드 버튼 설정(kriedombu-ui ThemeConfigProvider) — 저장 키는 이 앱 것(web과 따로 고름). colors는 주소창 색 meta에만 쓰이는데
 * index.html에 그 meta를 두지 않는다 — 색 값을 코드에 쓰지 않으려고(5-2 4번) 테마 역할 이름을 넣는다
 */
export const THEME: ThemeConfig = {
  storageKey: "vso-admin-theme",
  colors: { light: "var(--surface)", dark: "var(--surface)" },
}

/** 처음 모드는 라이트(D-024 — admin 라이트 기본 + 모드 버튼). 고른 적이 없으면 라이트로 적어 둔다(시스템 모드를 따르지 않음) */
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
