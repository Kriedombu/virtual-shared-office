// 사람이 부르는 REST — 401(15분 토큰이 끝남)이면 같은 데모 계정으로 새 토큰을 받아 한 번 다시 보낸다
// W-3 예약(판정 표 09 W3-51 점검 9) · W-1 이상 기록(판정 표 07 W1-58 · W1-60)이 같은 감싸기를 쓴다(한 곳)
// 다시 보낼 때 인자(Idempotency-Key 포함)는 그대로다 — 앞 요청은 401로 처리되지 않았으므로 같은 키로 보내도 하나만 생긴다(D-020)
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
    listReservations: once(client.listReservations),
    createReservation: once(client.createReservation),
    retimeReservation: once(client.retimeReservation),
    extendReservation: once(client.extendReservation),
    cancelReservation: once(client.cancelReservation),
    checkInReservation: once(client.checkInReservation),
    finishReservation: once(client.finishReservation),
    listAnomalies: once(client.listAnomalies),
    ackAnomaly: once(client.ackAnomaly),
  }
}
