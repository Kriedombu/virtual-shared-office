// 주소 `?demo=<역할>`(허브 역할 단추 — 업계 대조 H2 · 화면 정리 H-1 「바뀌는 다른 화면」) — 웹 내보내기에서만 주소가 있다(iOS · Android 앱은 없음)
// 읽으면서 주소에서 지운다 — 로그아웃 뒤 M-0을 다시 그려도 다시 들어가지 않는다. 처음 그릴 때(useState 첫 값) 한 번만 부른다
import { demoRoleOf, withoutDemo } from "@vso/core"
import { Platform } from "react-native"

const ROLES = ["admin", "operator", "user"] as const
export type DemoRole = (typeof ROLES)[number]

export function takeDemoRole(): DemoRole | undefined {
  if (Platform.OS !== "web") return undefined
  const loc = globalThis.location as Location | undefined
  if (loc === undefined) return undefined
  const role = demoRoleOf(loc.search, ROLES)
  const next = withoutDemo(loc.search)
  if (next !== loc.search)
    globalThis.history?.replaceState(
      globalThis.history.state,
      "",
      `${loc.pathname}${next}${loc.hash}`
    )
  return role
}
