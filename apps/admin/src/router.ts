// 주소 — History API 하나(데모 로그인 + 화면 셋). kriedombu-ui AriaRouter · NavLocation이 이 이동과 지금 주소를 쓴다(web `router.ts` 꼴)
// 화면 A-2 · A-3은 고른 사용자 · 단말을 주소 `?user=` · `?terminal=`에 둔다 — 새로고침 · 뒤로 가기 뒤에도 고른 것이 남는다(AD-41 점검 2)
// 화면 A-5는 만들기 `/rules/new` · 고치기 `/rules/edit?rule=` — 고치던 규칙이 주소에 남는다(판정 표 18 AR-40 점검 2)
// 화면 A-6은 상태 탭 `?tab=done`(처리됨) · 고른 제안 `?suggestion=` — 새로고침 뒤에도 고른 제안이 남는다(판정 표 19 SG-25 점검 2)
import { useSyncExternalStore } from "react"

export const paths = {
  login: "/",
  status: "/status",
  users: "/users",
  terminals: "/terminals",
  rules: "/rules",
  ruleNew: "/rules/new",
  ruleEdit: "/rules/edit",
  suggestions: "/suggestions",
} as const

const EVENT = "vso:navigate"

export function navigate(
  href: string,
  opts?: { readonly replace?: boolean }
): void {
  if (opts?.replace) history.replaceState(null, "", href)
  else history.pushState(null, "", href)
  dispatchEvent(new Event(EVENT))
}

function subscribe(fn: () => void): () => void {
  addEventListener("popstate", fn)
  addEventListener(EVENT, fn)
  return () => {
    removeEventListener("popstate", fn)
    removeEventListener(EVENT, fn)
  }
}

export function usePathname(): string {
  return useSyncExternalStore(subscribe, () => location.pathname)
}

/** 지금 주소의 쿼리 */
export function useSearch(): string {
  return useSyncExternalStore(subscribe, () => location.search)
}

/** 쿼리의 한 칸(빈 값은 없음으로) */
export function pickOf(search: string, key: string): string | undefined {
  const v = new URLSearchParams(search).get(key)
  return v === null || v === "" ? undefined : v
}

/** 화면 A-2 주소 — 사용자를 고르면 `?user=` */
export function usersHref(userId?: string): string {
  return userId === undefined
    ? paths.users
    : `${paths.users}?user=${encodeURIComponent(userId)}`
}

/** 화면 A-3 주소 — 단말을 고르면 `?terminal=` */
export function terminalsHref(terminalId?: string): string {
  return terminalId === undefined
    ? paths.terminals
    : `${paths.terminals}?terminal=${encodeURIComponent(terminalId)}`
}

/** 화면 A-5 주소 — 규칙 ID가 없으면 만들기 */
export function ruleHref(ruleId?: string): string {
  return ruleId === undefined
    ? paths.ruleNew
    : `${paths.ruleEdit}?rule=${encodeURIComponent(ruleId)}`
}

/** 화면 A-6 상태 탭 — 새 제안(기본) · 처리됨 */
export type SuggestionTab = "new" | "done"

/** 화면 A-6 주소 — 처리됨 탭이면 `?tab=done` · 제안을 고르면 `?suggestion=` */
export function suggestionsHref(
  tab: SuggestionTab = "new",
  suggestionId?: string
): string {
  const q = new URLSearchParams()
  if (tab === "done") q.set("tab", "done")
  if (suggestionId !== undefined) q.set("suggestion", suggestionId)
  const qs = q.toString()
  return qs === "" ? paths.suggestions : `${paths.suggestions}?${qs}`
}
