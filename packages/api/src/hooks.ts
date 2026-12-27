// 진입점 ./hooks — TanStack Query 훅(웹 앱 셋만 씀 · 모바일은 가져다 쓰지 않는다 — 플랜 2장 3번 · 판정 표 05 A-10)
// React와 TanStack Query는 peer로만 선언한다(D-002 · A-9). 불러오기 · 키는 React 없는 진입점(.)의 것을 그대로 쓴다
// 바꾸는 요청 뒤(성공이든 실패든 — 서버가 처리했을 수 있다) 그 조회 키를 무효로 해 목록이 다시 불린다(A-11)
// 명령 훅은 submit(새 시도 — 새 키) · retry(마지막 시도 그대로 — 같은 키)를 낸다(A-18)
import { useCallback, useRef } from "react"
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query"
import {
  apiKeys,
  describeApi,
  newIdempotencyKey,
  queryKeys,
  wakeDelay,
  wakeRetry,
  type ApiClient,
  type ApiError,
} from "./index.ts"
import type {
  AccountPatch,
  ExtendInput,
  FaultInput,
  KioskReservationInput,
  ReservationInput,
  ReservationTimes,
  RuleEnabledInput,
  RuleInput,
  RuleUpdate,
  TerminalInput,
} from "./types.ts"

/** 뼈대 자리 — 네트워크 없이 도는 조회 하나(번들 경계 검사의 대상 · 웹 앱이 아직 부름) */
export function useApiInfo() {
  return useQuery({
    queryKey: apiKeys.info,
    queryFn: describeApi,
    staleTime: Infinity,
  })
}

// ── 조회 ──────────────────────────────────────────────────────────

/** 데모 계정(로그인 화면) — 무료 서버가 깨어나는 동안 연결 안 됨 · 시간 초과만 저절로 다시(wake.ts — R-5 · D-123). 앱의 기본 retry(false)보다 앞선다 */
export const useDemoAccounts = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.demoAccounts(),
    queryFn: ({ signal }) => api.listDemoAccounts({ signal }),
    retry: (n, e) => wakeRetry(n, e),
    retryDelay: wakeDelay,
  })

/** 전체 상태 — 캐시 없이 요청(클라이언트가 cache: no-store · A-6) */
export const useFullState = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.state(api.scope()),
    queryFn: ({ signal }) => api.getState({ signal }),
  })

export const useReservations = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.reservations(api.scope()),
    queryFn: ({ signal }) => api.listReservations({ signal }),
  })

export const useAdminAccounts = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.adminAccounts(api.scope()),
    queryFn: ({ signal }) => api.adminListAccounts({ signal }),
  })

export const useAdminTerminals = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.adminTerminals(api.scope()),
    queryFn: ({ signal }) => api.adminListTerminals({ signal }),
  })

/** 서버 상태(계약 1.7.0 · 관리자만) — 열린 연결 수 · 목록. 다시 받는 간격은 앱이 정한다 */
export const useAdminStatus = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.adminStatus(api.scope()),
    queryFn: ({ signal }) => api.adminGetStatus({ signal }),
  })

export const useFaults = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.faults(api.scope()),
    queryFn: ({ signal }) => api.listFaults({ signal }),
  })

/** 이상 기록(계약 1.6.0) — 다시 받는 간격(2초)은 앱이 정한다(판정 표 07 「사람이 정할 것」 14번) */
export const useAnomalies = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.anomalies(api.scope()),
    queryFn: ({ signal }) => api.listAnomalies({ signal }),
  })

/** 자동화 규칙(계약 1.9.0) — 다시 받는 간격은 앱이 정한다(MQTT 토픽 없음 · 판정 표 18 AR-26) */
export const useRules = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.rules(api.scope()),
    queryFn: ({ signal }) => api.listRules({ signal }),
  })

/** 승인형 제안(계약 1.10.0) — 다시 받는 간격은 앱이 정한다(MQTT 토픽 없음 · 판정 표 19 SG-27) */
export const useSuggestions = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.suggestions(api.scope()),
    queryFn: ({ signal }) => api.listSuggestions({ signal }),
  })

/** 오늘 회의실 사용(계약 1.11.0 · 관리자 · 운영자) — 다시 받는 간격은 앱이 정한다(MQTT 토픽 없음) */
export const useTodayUsage = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.todayUsage(api.scope()),
    queryFn: ({ signal }) => api.getTodayUsage({ signal }),
  })

/** 제어 기록(계약 1.11.0 · 관리자만) — 다시 받는 간격은 앱이 정한다(MQTT 토픽 없음) */
export const useControlLog = (api: ApiClient) =>
  useQuery({
    queryKey: queryKeys.controlLog(api.scope()),
    queryFn: ({ signal }) => api.adminListControlLog({ signal }),
  })

// ── 명령 ──────────────────────────────────────────────────────────

type Attempt<I> = { readonly input: I; readonly key: string }

/**
 * 명령 훅 한 벌 — useMutation + 키 한 시도 · 다시 시도 · 끝나면 무효로 할 조회 키.
 * submit(input): 새 키로 보낸다 · retry(): 마지막 시도의 입력 · 키 그대로 다시 보낸다
 */
function useCommand<I, R>(
  api: ApiClient,
  run: (input: I, key: string) => Promise<R>,
  invalidates: (scope: string) => readonly QueryKey[]
) {
  const client = useQueryClient()
  const last = useRef<Attempt<I> | undefined>(undefined)
  const mutation = useMutation<R, ApiError, Attempt<I>>({
    mutationFn: (a) => run(a.input, a.key),
    onSettled: () =>
      Promise.all(
        invalidates(api.scope()).map((queryKey) =>
          client.invalidateQueries({ queryKey })
        )
      ),
  })
  const { mutateAsync } = mutation
  const submit = useCallback(
    (input: I) => {
      last.current = { input, key: newIdempotencyKey() }
      return mutateAsync(last.current)
    },
    [mutateAsync]
  )
  const retry = useCallback(() => {
    if (last.current === undefined)
      return Promise.reject(new Error("다시 시도할 앞 시도가 없습니다"))
    return mutateAsync(last.current)
  }, [mutateAsync])
  return { ...mutation, submit, retry }
}

// 예약이 바뀌면 오늘 회의실 사용(예약 분 · 풀린 수)도 다시 받음(A-27)
const reservationKeys = (scope: string) => [
  queryKeys.reservations(scope),
  queryKeys.state(scope),
  queryKeys.todayUsage(scope),
]

export const useCreateReservation = (api: ApiClient) =>
  useCommand(
    api,
    (input: ReservationInput, key) => api.createReservation(input, key),
    reservationKeys
  )

export const useRetimeReservation = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly id: string; readonly times: ReservationTimes }, key) =>
      api.retimeReservation(input.id, input.times, key),
    reservationKeys
  )

export const useExtendReservation = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly id: string } & ExtendInput, key) =>
      api.extendReservation(
        input.id,
        input.minutes === undefined ? {} : { minutes: input.minutes },
        key
      ),
    reservationKeys
  )

export const useCancelReservation = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly id: string }, key) =>
      api.cancelReservation(input.id, key),
    reservationKeys
  )

export const useCheckInReservation = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly id: string }, key) =>
      api.checkInReservation(input.id, key),
    reservationKeys
  )

export const useFinishReservation = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly id: string }, key) =>
      api.finishReservation(input.id, key),
    reservationKeys
  )

export const useCreateKioskReservation = (api: ApiClient) =>
  useCommand(
    api,
    (input: KioskReservationInput, key) =>
      api.createKioskReservation(input, key),
    reservationKeys
  )

export const useAdminUpdateAccount = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly userId: string; readonly patch: AccountPatch }, key) =>
      api.adminUpdateAccount(input.userId, input.patch, key),
    // 권한을 바꾸면 그 사용자의 열린 연결이 끊긴다 — 서버 상태(열린 연결)도 다시 받는다(계약 1.7.0)
    (scope) => [
      queryKeys.adminAccounts(scope),
      queryKeys.demoAccounts(),
      queryKeys.adminStatus(scope),
    ]
  )

/** 단말 명령 뒤 — 단말 목록 · 서버 상태(폐기 · 재발급은 열린 연결을 끊고 · 만들면 단말 줄이 는다 — 계약 1.7.0) */
const terminalKeys = (scope: string) => [
  queryKeys.adminTerminals(scope),
  queryKeys.adminStatus(scope),
]

export const useAdminCreateTerminal = (api: ApiClient) =>
  useCommand(
    api,
    (input: TerminalInput, key) => api.adminCreateTerminal(input, key),
    terminalKeys
  )

export const useAdminRevokeTerminal = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly terminalId: string }, key) =>
      api.adminRevokeTerminal(input.terminalId, key),
    terminalKeys
  )

export const useAdminReissueTerminal = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly terminalId: string }, key) =>
      api.adminReissueTerminal(input.terminalId, key),
    terminalKeys
  )

/** 처음 상태로 — 그 주체의 조회 모두 · 데모 계정 */
export const useAdminReset = (api: ApiClient) =>
  useCommand(
    api,
    (_: void, key) => api.adminReset(key),
    (scope) => [queryKeys.all(scope), queryKeys.demoAccounts()]
  )

/** 이상 확인 — 끝나면(성공 · 실패 모두) 이상 기록 키 무효(A-25) */
export const useAckAnomaly = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly id: string }, key) => api.ackAnomaly(input.id, key),
    (scope) => [queryKeys.anomalies(scope)]
  )

/** 자동화 규칙 만들기 · 고치기 · 켜고 끔 — 끝나면(성공 · 실패 모두) 규칙 키 무효(409면 서버 값으로 다시 받음 — AR-10) */
const ruleKeys = (scope: string) => [queryKeys.rules(scope)]

export const useCreateRule = (api: ApiClient) =>
  useCommand(
    api,
    (input: RuleInput, key) => api.createRule(input, key),
    ruleKeys
  )

export const useUpdateRule = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly id: string; readonly rule: RuleUpdate }, key) =>
      api.updateRule(input.id, input.rule, key),
    ruleKeys
  )

export const useSetRuleEnabled = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly id: string; readonly body: RuleEnabledInput }, key) =>
      api.setRuleEnabled(input.id, input.body, key),
    ruleKeys
  )

/** 제안 승인 · 거절 — 끝나면(성공 · 실패 모두) 제안 · 규칙 키 무효(승인은 규칙을 바꾼다 · 409면 서버 값으로 다시 받음 — SG-15 · SG-16) */
const suggestionKeys = (scope: string) => [
  queryKeys.suggestions(scope),
  queryKeys.rules(scope),
]

export const useApproveSuggestion = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly id: string }, key) =>
      api.approveSuggestion(input.id, key),
    suggestionKeys
  )

export const useRejectSuggestion = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly id: string }, key) =>
      api.rejectSuggestion(input.id, key),
    suggestionKeys
  )

const faultKeys = (scope: string) => [
  queryKeys.faults(scope),
  queryKeys.state(scope),
]

export const useInjectFault = (api: ApiClient) =>
  useCommand(
    api,
    (input: FaultInput, key) => api.injectFault(input, key),
    faultKeys
  )

export const useClearFaults = (api: ApiClient) =>
  useCommand(
    api,
    (input: { readonly deviceId?: string }, key) =>
      api.clearFaults(input.deviceId, key),
    faultKeys
  )
