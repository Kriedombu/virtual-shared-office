// 콘텐츠 보안 정책(CSP) — 모바일 웹 내보내기의 배포 응답 머리글(`vercel.json` · 판정 표 16 MS-9)
// 꼴의 출처: apps/web `src/csp.ts`(앱끼리 가져다 쓰지 않아 옮겨 둠 — 정책 글이 같은지는 루트 `scripts/deploy/vercel-config.test.mjs`가 견줌)
// - Expo 웹 내보내기에는 인라인 스크립트가 없다(배포 스크립트가 셈) · react-native-web이 실행 중 스타일을 넣어 style-src 'unsafe-inline'
// - connect-src 'self' + EXPO_PUBLIC_SERVER_URL 출처(https면 https · wss · 로컬 게이트는 loopback http · ws)
// - 앱 번들에는 들어가지 않는다(배포 설정 · 검사만 부름). 이 파일은 아무것도 가져오지 않는다

export type CspOptions = {
  /** 다른 출처의 simulator(배포 — VITE_SERVER_URL). 출처만 쓴다 */
  readonly serverUrl?: string | undefined
  /** 'sha256-…' 꼴(따옴표 없이) — 빌드 결과의 인라인 스크립트 */
  readonly scriptHashes?: readonly string[]
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"])

/** 연결 출처 — https면 https · wss / 이 기계(loopback)의 http면 http · ws(로컬 게이트) / 그 밖은 넣지 않음(정책 글을 깨지 않게) */
export function serverSources(serverUrl: string | undefined): string[] {
  if (serverUrl === undefined || serverUrl === "") return []
  let u: URL
  try {
    u = new URL(serverUrl)
  } catch {
    return []
  }
  if (u.protocol === "https:") return [u.origin, `wss://${u.host}`]
  if (u.protocol === "http:" && LOOPBACK.has(u.hostname))
    return [u.origin, `ws://${u.host}`]
  return []
}

export function contentSecurityPolicy(o: CspOptions = {}): string {
  const directives: [string, ...string[]][] = [
    ["default-src", "'self'"],
    ["script-src", "'self'", ...(o.scriptHashes ?? []).map((h) => `'${h}'`)],
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", "'self'", "data:"],
    ["font-src", "'self'"],
    ["connect-src", "'self'", ...serverSources(o.serverUrl)],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
  ]
  return directives.map((d) => d.join(" ")).join("; ")
}
