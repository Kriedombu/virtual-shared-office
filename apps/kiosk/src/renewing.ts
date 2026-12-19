// 단말 토큰을 싣는 REST — 401(15분 토큰이 끝남 · 앞 세대 토큰)이면 단말 자격을 갱신해 같은 인자(같은 Idempotency-Key)로 한 번 다시(admin `renewing.ts` 꼴)
// 앞 요청은 401로 처리되지 않았으므로 같은 키로 보내도 하나만 생긴다(D-020 · KI-55). 갱신마저 401이면 TerminalStore가 K-1로 바꾸고 그 오류를 던진다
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
    getState: once(client.getState),
    listReservations: once(client.listReservations),
    createKioskReservation: once(client.createKioskReservation),
    extendReservation: once(client.extendReservation),
    cancelReservation: once(client.cancelReservation),
    checkInReservation: once(client.checkInReservation),
    finishReservation: once(client.finishReservation),
  }
}
