// 주소 — History API 하나(화면 셋 + 데모 로그인). kriedombu-ui AriaRouter · NavLocation이 이 이동과 지금 주소를 쓴다
import { useSyncExternalStore } from "react"

export const paths = {
  login: "/",
  dashboard: "/dashboard",
  control: "/control",
  rooms: "/rooms",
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
