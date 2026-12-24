// 서버 상태 훅 — 앱 안에서 만든다(api ./hooks를 쓰지 않음 · 판정 표 15 MB-6 · 정할 것 1 — TanStack Query).
// 키는 api `.`의 queryKeys 그대로(웹과 같은 이름 · scope = 「user:<id>」) · 바꾸는 요청 뒤(성공 · 실패 모두) 예약 목록을 무효로 한다
// 다시 받는 주기를 두지 않는다(DR-7 — 서버를 주기로 깨우지 않음 · refetchInterval 없음)
import {
  QueryClient,
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import {
  createApiClient,
  isApiError,
  newIdempotencyKey,
  queryKeys,
  type ApiClient,
  type ApiError,
  type FetchLike,
  type ReservationInput,
} from "@vso/api"
import { useCallback, useRef } from "react"
import { wakeDelay, wakeRetry } from "./model/login.ts"
import { once } from "./model/once.ts"
import type { Session, SessionStore } from "./session.ts"

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      // 인증 · 권한 거절은 다시 묻지 않는다(MB-21 — 로그인 화면으로) · 그 밖은 한 번
      queries: {
        retry: (n, e) =>
          !(
            isApiError(e) &&
            (e.failure.kind === "auth" || e.failure.kind === "forbidden")
          ) && n < 1,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: false },
    },
  })
}

/** 로그인 전 — 인증 없는 클라이언트(데모 계정 · 로그인) */
export const anonymousApi = (baseUrl: string, fetch?: FetchLike): ApiClient =>
  createApiClient({ baseUrl, ...(fetch === undefined ? {} : { fetch }) })

/** 로그인 뒤 — 토큰은 세션 메모리에서(MB-20) · REST 401이면 로그인 화면으로(MB-21) */
export function sessionApi(
  baseUrl: string,
  session: Session,
  sessions: SessionStore,
  fetch?: FetchLike
): ApiClient {
  const base: FetchLike =
    fetch ?? ((url, init) => globalThis.fetch(url, init as RequestInit))
  const watched: FetchLike = (url, init) =>
    base(url, init).then((res) => {
      if (res.status === 401) sessions.signOut("expired")
      return res
    })
  return createApiClient({
    baseUrl,
    fetch: watched,
    token: () => session.token,
    scope: () => `user:${session.account.userId}`,
  })
}

/** 데모 계정 질의 — 무료 서버가 깨어나는 동안 약 1분 남짓 다시 묻는다(D-068 · model/login.ts `wakeRetry`) */
export const demoAccountsQuery = (api: ApiClient | null) =>
  queryOptions({
    queryKey: queryKeys.demoAccounts(),
    queryFn: ({ signal }) => {
      if (api === null) throw new Error("no server")
      return api.listDemoAccounts({ signal })
    },
    enabled: api !== null,
    retry: wakeRetry,
    retryDelay: wakeDelay,
  })

export const useDemoAccounts = (api: ApiClient | null) =>
  useQuery(demoAccountsQuery(api))

export const useReservations = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.reservations(api.scope()),
    queryFn: ({ signal }) => api.listReservations({ signal }),
  })

type Attempt<I> = { readonly input: I; readonly key: string }

/** 명령 하나 — 새 시도는 새 키 · 처리 중이면 다시 누름을 받지 않음(MB-44) */
function useCommand<I, R>(
  api: ApiClient,
  run: (input: I, key: string) => Promise<R>
) {
  const client = useQueryClient()
  const busy = useRef(false)
  const mutation = useMutation<R, ApiError, Attempt<I>>({
    mutationFn: (a) => run(a.input, a.key),
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({
          queryKey: queryKeys.reservations(api.scope()),
        }),
      ]),
  })
  const { mutateAsync } = mutation
  const submit = useCallback(
    (input: I): Promise<R | undefined> =>
      once(busy, () => mutateAsync({ input, key: newIdempotencyKey() })),
    [mutateAsync]
  )
  return { ...mutation, submit }
}

export const useCreateReservation = (api: ApiClient) =>
  useCommand(api, (input: ReservationInput, key) =>
    api.createReservation(input, key)
  )

export const useExtendReservation = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly id: string; readonly minutes: number }, key) =>
      api.extendReservation(input.id, { minutes: input.minutes }, key)
  )

export const useCancelReservation = (api: ApiClient) =>
  useCommand(api, (input: { readonly id: string }, key) =>
    api.cancelReservation(input.id, key)
  )

/** 체크인(B4 — 계약 1.5.0 · 수정 순번은 그대로) */
export const useCheckInReservation = (api: ApiClient) =>
  useCommand(api, (input: { readonly id: string }, key) =>
    api.checkInReservation(input.id, key)
  )

/** 지금 끝내기(B7 — 종료 = 서버 지금 · 종료 자동화가 바로 돎) */
export const useFinishReservation = (api: ApiClient) =>
  useCommand(api, (input: { readonly id: string }, key) =>
    api.finishReservation(input.id, key)
  )
