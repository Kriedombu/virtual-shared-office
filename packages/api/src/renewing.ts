// 사람 · 단말 토큰을 싣는 REST — 401(15분 토큰이 끝남 · 처음 상태로 뒤 앞 세대 토큰)이면 새 토큰을 받아(renew) 같은 인자로 한 번 다시 보낸다
// 다시 보낼 때 인자(Idempotency-Key 포함)는 그대로다 — 앞 요청은 401로 처리되지 않았으므로 같은 키로 보내도 하나만 생긴다(D-020)
// 감싸는 연산은 손으로 적지 않는다 — 클라이언트의 연산 모두에서 아래 NOT_RENEWED만 뺀다. 앱마다 손으로 적은 목록이 뒤에 생긴 연산(규칙 · 제안 · 사용량 ·
// 제어 기록)을 빠뜨려, 토큰이 끝난 뒤 규칙 저장이 다시 보내지 않고 실패했다(판정 표 18 AR-37 · D-113)
import { isApiError, type ApiClient } from "./client.ts"

/**
 * 다시 보내지 않는 것 — 토큰을 받는 연산(받기가 401이면 다시 받을 것이 없음 · renew가 이것을 부름) · 인증 없는 조회 · 연산이 아닌 것(scope) ·
 * 「초기화」(adminReset — 401이 「앞 요청이 이미 처리돼 세대가 바뀜」일 수 있어 세대를 먼저 본다 · admin screens/reset.ts · D-021 · AD-16)
 */
export const NOT_RENEWED = [
  "scope",
  "listDemoAccounts",
  "login",
  "registerTerminal",
  "refreshTerminal",
  "startTrialTerminal",
  "adminReset",
] as const satisfies readonly (keyof ApiClient)[]

export function renewing(
  client: ApiClient,
  renew: () => Promise<unknown>
): ApiClient {
  const skip = new Set<string>(NOT_RENEWED)
  const out: Record<string, unknown> = { ...client }
  for (const [name, f] of Object.entries(client)) {
    if (skip.has(name) || typeof f !== "function") continue
    const call = f as (...a: unknown[]) => Promise<unknown>
    out[name] = async (...a: unknown[]) => {
      try {
        return await call(...a)
      } catch (e) {
        if (!isApiError(e) || e.failure.kind !== "auth") throw e
        await renew()
        return call(...a)
      }
    }
  }
  return out as ApiClient
}
