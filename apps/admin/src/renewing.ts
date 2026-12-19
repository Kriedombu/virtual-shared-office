// 사람이 부르는 관리자 REST — 401(15분 토큰이 끝남 · 처음 상태로 뒤 앞 세대 토큰)이면 같은 데모 계정으로 새 토큰을 받아 한 번 다시 보낸다(web `renewing.ts` 꼴)
// 다시 보낼 때 인자(Idempotency-Key 포함)는 그대로다 — 앞 요청은 401로 처리되지 않았으므로 같은 키로 보내도 하나만 생긴다(D-020 · AD-40 · AD-52)
// 「처음 상태로」(adminReset)는 감싸지 않는다 — 401이 「앞 요청이 이미 처리돼 세대가 바뀜」일 수 있어 세대를 먼저 본다(screens/reset.ts · D-021 · AD-16)
import { isApiError, type ApiClient } from "@vso/api"

export function renewing(
  client: ApiClient,
  renew: () => Promise<unknown>
): ApiClient {
  const once =
    <A extends unknown[], R>(f: (...a: A) => Promise<R>) =>
    async (...a: A): Promise<R> => {
      try {
        return await f(...a)
      } catch (e) {
        if (!isApiError(e) || e.failure.kind !== "auth") throw e
        await renew()
        return f(...a)
      }
    }
  return {
    ...client,
    adminGetStatus: once(client.adminGetStatus),
    adminListAccounts: once(client.adminListAccounts),
    adminUpdateAccount: once(client.adminUpdateAccount),
    adminListTerminals: once(client.adminListTerminals),
    adminCreateTerminal: once(client.adminCreateTerminal),
    adminRevokeTerminal: once(client.adminRevokeTerminal),
    adminReissueTerminal: once(client.adminReissueTerminal),
    listFaults: once(client.listFaults),
  }
}
