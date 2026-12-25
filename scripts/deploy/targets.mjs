// 공개 배포의 이름 · 주소 한 곳(판정 표 13 DR-1 · DR-3 · DR-4 · 사람이 정할 것 1 · 2번 — D-029 권고대로)
// - Vercel 프로젝트 셋은 앱마다 하나(전달문의 이름 앞머리 `virtual-shared-office-`) · Render 서비스는 render.yaml의 name과 같다
// - 주소는 이름에서 나온 기본 주소(`<프로젝트>.vercel.app` · `<서비스>.onrender.com`)다. 이름이 이미 쓰여 다른 주소가 붙으면
//   첫 배포 뒤 여기 · 세 vercel.json의 CSP · render.yaml ALLOWED_ORIGINS를 함께 고친다(scripts/deploy/vercel-config.test.mjs가 셋이 같은지 본다)
// - 계정: 배포 명령 직전마다 `vercel whoami`가 이 값이어야 한다(다르면 멈춤 · --scope로 돌려 배포하지 않음 — DR-1)

export const VERCEL_ACCOUNT = "kriedombu"

export const RENDER_SERVICE = "virtual-shared-office-simulator"
/** 모의 기기 서버의 공개 주소(https 출처) — 세 앱 빌드의 VITE_SERVER_URL · CSP connect-src */
export const SERVER_URL = `https://${RENDER_SERVICE}.onrender.com`

/**
 * EAS — Expo 계정 · 프로젝트 ID(2026-12-21 `eas init` · 첫 배포 승인) · CLI 판(그날 잰 판으로 고정) · 업데이트 채널
 * (판정 표 16 MS-5 · MS-6 · MS-14 · 사람이 정할 것 1 · 2 · 4 — 권고대로). `apps/mobile/app.config.ts` · `eas.json`이 같은 값인지 `eas.test.mjs`가 본다
 */
export const EAS = {
  account: "kriedombu",
  projectId: "913f285d-dd24-40bb-bbd7-94067986ec90",
  cli: "28.5.0",
  channel: "preview",
  /** Android 패키지 · iOS 번들 식별자(EAS 빌드가 요구 — 계정 이름 + 레포 이름) */
  appId: "com.kriedombu.virtualsharedoffice",
}

/**
 * 앱마다: 폴더 · 워크스페이스 이름 · Vercel 프로젝트 · 공개 주소 · 빌드 모드(admin은 공개 데모 배포 꼴 `--mode demo` — AD-48)
 * @type {Record<"web" | "admin" | "kiosk", { dir: string, pkg: string, project: string, url: string, mode: string | undefined }>}
 */
export const APPS = {
  web: {
    dir: "apps/web",
    pkg: "@vso/web",
    project: "virtual-shared-office-web",
    url: "https://virtual-shared-office-web.vercel.app",
    mode: undefined,
  },
  admin: {
    dir: "apps/admin",
    pkg: "@vso/admin",
    project: "virtual-shared-office-admin",
    url: "https://virtual-shared-office-admin.vercel.app",
    mode: "demo",
  },
  kiosk: {
    dir: "apps/kiosk",
    pkg: "@vso/kiosk",
    project: "virtual-shared-office-kiosk",
    url: "https://virtual-shared-office-kiosk.vercel.app",
    mode: undefined,
  },
}

/**
 * 모바일 앱의 웹 내보내기(판정 표 16 길 1 · MS-9 — 첫 배포 승인 2026-12-21) — 빌드가 vite가 아니라 `expo export -p web`이라
 * APPS(vite 앱 셋 — 로컬 공개 꼴 · 머리글 검사가 도는 목록)와 따로 둔다. 배포 · vercel.json 꼴 · 허용 출처는 DEPLOY를 본다
 */
export const MOBILE = {
  dir: "apps/mobile",
  pkg: "@vso/mobile",
  project: "virtual-shared-office-mobile",
  url: "https://virtual-shared-office-mobile.vercel.app",
  mode: undefined,
  // .mts — 모바일 package.json에 "type"이 없어(Expo · Metro) .ts를 Node가 읽으면 모듈 꼴 경고가 남
  csp: "src/csp.mts",
}

/**
 * 데모 허브(H-1 · 앱 다섯을 여는 입구 한 쪽) — 화면 흐름 E2E · 로컬 공개 꼴이 도는 앱 셋(APPS)과 따로 둔다(로그인 · 실시간이 없는 정적 쪽).
 * 프로젝트 이름은 레포 이름 그대로 — 기본 주소가 레포 이름 주소가 되게(협업 요청 C-89 첫 배포 승인 뒤 `pnpm deploy:hub --create`)
 */
export const HUB = {
  dir: "apps/hub",
  pkg: "@vso/hub",
  project: "virtual-shared-office",
  url: "https://virtual-shared-office.vercel.app",
  mode: undefined,
}

/** Vercel에 올리는 것 모두 — 앱 셋 + 모바일 웹 내보내기 + 허브 */
export const DEPLOY = { ...APPS, mobile: MOBILE, hub: HUB }

/** simulator가 REST CORS를 허용할 출처 — render.yaml ALLOWED_ORIGINS와 같아야 한다(vercel-config 시험) */
export const ORIGINS = Object.values(DEPLOY).map((a) => a.url)

/**
 * 앱 빌드에 넣는 다른 앱 주소(데모 안내 둘러보기의 「이어 보기」 — 입주자 웹 → 관리자 웹 → 키오스크 → 모바일 앱 · D-095) — config.ts가 읽는 이름 그대로.
 * 모바일은 로컬 공개 꼴에서도 공개 주소(웹 내보내기를 로컬에서 띄우지 않음)
 */
export function crossLinks(
  urls = { web: APPS.web.url, admin: APPS.admin.url, kiosk: APPS.kiosk.url }
) {
  return {
    VITE_WEB_URL: urls.web,
    VITE_ADMIN_URL: urls.admin,
    VITE_KIOSK_URL: urls.kiosk,
    VITE_MOBILE_URL: MOBILE.url,
    VITE_HUB_URL: HUB.url,
  }
}
