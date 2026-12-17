// 진입점 ./hooks — TanStack Query 훅(웹 앱 셋만 씀 · 모바일은 가져다 쓰지 않는다)
// React와 TanStack Query는 peer로만 선언한다(D-002)
import { useQuery } from "@tanstack/react-query"
import { apiKeys, describeApi } from "./index.ts"

/** 자리 — 네트워크 없이 도는 조회 하나(번들 경계 검사의 대상). REST 훅으로 바꾼다 */
export function useApiInfo() {
  return useQuery({
    queryKey: apiKeys.info,
    queryFn: describeApi,
    staleTime: Infinity,
  })
}
