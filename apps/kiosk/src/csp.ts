// 콘텐츠 보안 정책(CSP) 한 곳 — 판정 표 12 DT-19a · 사람이 정할 것 5번(D-029 권고대로)
// 꼴의 출처: B2B web `lib/csp.ts` contentSecurityPolicy(한 함수 · 지시어 목록 · object-src · base-uri · form-action · frame-ancestors)
// 쓰는 곳: vite.config.ts(vite preview 응답 머리글 — 게이트 · 화면 흐름 E2E · desktop 개발 실행) · 배포 응답 머리글(먼저 순서 13)
// Electron(apps/desktop)은 이 머리글을 덮지 않고, kiosk 문서 응답에 CSP 머리글이 없으면 띄우지 않는다 — 정책 글이 두 곳에서 갈라지지 않게
// - script-src 'self': 빌드 결과의 인라인 스크립트는 해시로만(지금 빌드에는 없음 — vite.config.ts가 dist/index.html에서 센다)
// - style-src 'unsafe-inline': 부품(HeroUI · react-aria)이 style 속성을 쓴다(B2B 까닭 그대로 — 속성에는 nonce · 해시를 붙일 수 없음)
// - connect-src 'self'(미리 보기 · 개발은 /api · /mqtt를 같은 출처 프록시로) + VITE_SERVER_URL 출처(https면 https · wss — 체크리스트 1 · DT-23)
// - frame-ancestors는 <meta>로 걸리지 않아 머리글이어야 한다
// 이 파일은 아무것도 가져오지 않는다(vite.config.ts가 Node에서 · 시험이 곧바로 부름)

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
