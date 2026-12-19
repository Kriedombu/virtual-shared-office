// 토큰 · 등록 코드 · 갱신 자격 — 플랜 3장 3번 「인증과 권한」 · 11번 · D-010 5번
// - 서명 키는 서버가 뜰 때마다(처음 상태로 포함) 무작위로 만든다. 비밀 파일 · 환경 변수에 두지 않는다
// - 토큰에는 역할 · 닿을 수 있는 범위 · 낸 세대가 들어 있다. 세대가 다른 토큰은 받지 않는다
// - 등록 코드 · 갱신 자격은 원문을 저장하지 않고 해시만 둔다. 로그에 찍지 않는다
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto"

export type TokenClaims = {
  readonly typ: "user" | "terminal"
  /** 사용자 ID 또는 단말 ID */
  readonly sub: string
  readonly role: "admin" | "operator" | "user" | "kiosk"
  /** 닿을 수 있는 범위 — 관리자: 층 전체 · 운영자: 맡은 구역 · 일반 사용자: 공용 기기와 예약한 방 · 키오스크: 문 앞은 맡은 방 · 층 입구는 층(D-045) */
  readonly scope: {
    readonly zoneIds?: readonly string[]
    readonly roomId?: string
    readonly floorId?: string
  }
  /** 낸 서버 세대 */
  readonly gen: string
  /** 권한 판 — 관리자가 역할 · 구역을 바꾸거나 단말을 폐기 · 다시 내주면 오른다. 옛 판의 토큰은 받지 않는다 */
  readonly rev: number
  readonly iat: number
  readonly exp: number
}

const b64u = (b: Buffer | string) => Buffer.from(b).toString("base64url")

export class TokenSigner {
  private readonly key = randomBytes(32)

  sign(claims: TokenClaims): string {
    const body = b64u(JSON.stringify(claims))
    const sig = b64u(createHmac("sha256", this.key).update(body).digest())
    return `${body}.${sig}`
  }

  /** 서명만 본다 — 만료 · 세대 · 권한 판은 부르는 쪽이 지금 상태와 견준다 */
  verify(token: string | undefined): TokenClaims | undefined {
    if (typeof token !== "string") return undefined
    const parts = token.split(".")
    if (parts.length !== 2) return undefined
    const [body, sig] = parts as [string, string]
    const want = createHmac("sha256", this.key).update(body).digest()
    const got = Buffer.from(sig, "base64url")
    if (got.length !== want.length || !timingSafeEqual(got, want))
      return undefined
    try {
      const claims: unknown = JSON.parse(
        Buffer.from(body, "base64url").toString("utf8")
      )
      return isClaims(claims) ? claims : undefined
    } catch {
      return undefined
    }
  }
}

function isClaims(x: unknown): x is TokenClaims {
  if (typeof x !== "object" || x === null) return false
  const c = x as Record<string, unknown>
  return (
    (c.typ === "user" || c.typ === "terminal") &&
    typeof c.sub === "string" &&
    typeof c.role === "string" &&
    typeof c.gen === "string" &&
    typeof c.rev === "number" &&
    typeof c.exp === "number" &&
    typeof c.scope === "object"
  )
}

/** 일회용 등록 코드 — 사람이 키오스크 화면에 옮겨 넣는 짧은 글자(헷갈리는 글자 0 · O · 1 · I 뺌) */
export function newRegistrationCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  const bytes = randomBytes(8)
  let out = ""
  for (const b of bytes) out += alphabet[b % alphabet.length]
  return out
}

/** 갱신 자격 — 긴 무작위 값 */
export function newRefreshCredential(): string {
  return randomBytes(32).toString("base64url")
}

export function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

const MINUTE = 60 * 1000

/** 단말 토큰 15분(D-010 5번). 사용자 토큰은 승인 값이 없어 같은 15분으로 둔다 [추가] */
export const TOKEN_TTL_MS = 15 * MINUTE
/** 일회용 등록 코드 10분(D-010 5번) */
export const REGISTRATION_CODE_TTL_MS = 10 * MINUTE
/** 단말 갱신 자격 30일(D-010 5번) */
export const REFRESH_TTL_MS = 30 * 24 * 60 * MINUTE
