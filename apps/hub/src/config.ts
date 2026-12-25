// 서버 · 앱 주소 한 곳(앱끼리 가져다 쓰지 않는다 — 주소의 출처는 scripts/deploy/targets.mjs · README 모바일 길)
// 허브는 공개 입구라 기본값이 공개 주소다. 로컬에서 띄울 때만 VITE_* 로 바꾼다

const trim = (v: string | undefined) =>
  v === undefined || v === "" ? undefined : v.replace(/\/+$/, "")
const env = (key: string, fallback: string): string =>
  trim(import.meta.env[key] as string | undefined) ?? fallback

/** 모의 기기 서버 — 개발 · 미리 보기는 이 페이지 출처(vite가 /api를 넘김) */
export const serverUrl: string =
  trim(import.meta.env.VITE_SERVER_URL as string | undefined) ??
  (typeof location === "undefined" ? "" : location.origin)

export const urls = {
  web: env("VITE_WEB_URL", "https://virtual-shared-office-web.vercel.app"),
  admin: env(
    "VITE_ADMIN_URL",
    "https://virtual-shared-office-admin.vercel.app"
  ),
  kiosk: env(
    "VITE_KIOSK_URL",
    "https://virtual-shared-office-kiosk.vercel.app"
  ),
  mobile: env(
    "VITE_MOBILE_URL",
    "https://virtual-shared-office-mobile.vercel.app"
  ),
  expoGo:
    "exps://virtual-shared-office-simulator.onrender.com/go/virtual-shared-office-mobile.vercel.app",
  apk: "https://expo.dev/artifacts/eas/ZVfkDd6jtPFt55zbRFxf3YPHsoZmipxSgLavPTigiwY.apk",
  iosSim:
    "https://expo.dev/artifacts/eas/IcW-3UpmjFDFgWbPny4jm1VonaQTfg788Oh7KdAGUq8.tar.gz",
  repo: "https://github.com/Kriedombu/virtual-shared-office",
} as const

/** 레포 문서 주소(공개 레포 main) */
export const doc = (path: string): string => `${urls.repo}/blob/main/${path}`

/** 역할 단추가 여는 주소 — 앱이 ?demo=<역할>을 받아 같은 데모 로그인을 바로 한다(업계 대조 H2) */
export const demoLink = (base: string, role: string): string =>
  `${base}/?demo=${role}`

/** 데스크톱 문서 docs/데스크톱.md의 「빠른 시작」(README 시안 A — 주제별 파일 · 한글 이름 · 앵커는 퍼센트 꼴 · D-096) */
export const desktopDoc = doc(
  "docs/%EB%8D%B0%EC%8A%A4%ED%81%AC%ED%86%B1.md#%EB%B9%A0%EB%A5%B8-%EC%8B%9C%EC%9E%91"
)

/** 데스크톱 키오스크 빠른 시작 — 붙여 넣기만으로(docs/데스크톱.md 「빠른 시작」과 같은 줄 · D-096) */
export const desktopQuickStart = [
  "npm install -g pnpm@11.29.1",
  `git clone ${urls.repo}.git`,
  "cd virtual-shared-office",
  "pnpm install --frozen-lockfile",
  "pnpm desktop:kiosk",
].join("\n")
