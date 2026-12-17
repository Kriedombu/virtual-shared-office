// 앱 — 주소마다 화면 하나. 세션(데모 로그인 토큰)이 있으면 실시간 연결 하나를 세션 동안 살린다(화면을 옮겨도 다시 붙지 않음)
// - 「/」 데모 로그인(S-1) · 「/dashboard」 관제(W-1) · 「/control」 · 「/rooms」 자리(먼저 순서 8 · 9)
// - 세션 없이 안쪽 주소면 「/」로(로그아웃 뒤 뒤로 가기로 W-1이 보이지 않음 — W1-10) · 세션이 있는데 「/」면 W-1로(새로고침 — W1-9 2번)
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createApiClient } from "@vso/api"
import { useEffect, useState, useSyncExternalStore } from "react"
import { httpUrl, wsUrl } from "./config.ts"
import { Dashboard } from "./dashboard/Dashboard.tsx"
import { Live } from "./live.ts"
import { Login } from "./login/Login.tsx"
import { messages } from "./messages.ts"
import { navigate, paths, usePathname } from "./router.ts"
import {
  browserSessionStore,
  type Session,
  type SessionStore,
} from "./session.ts"
import { Pending } from "./shell/Pending.tsx"
import { Shell } from "./shell/Shell.tsx"

// 데모 계정 목록은 다시 시도 단추로 다시 받는다 — 저절로 되풀이하지 않는다(오류를 바로 보인다 — W1-4)
const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
})
const api = createApiClient({ baseUrl: httpUrl })

/** 세션 하나에 연결 하나 — 세션(사용자)이 바뀌면 새로. 토큰만 바뀐 것(다시 로그인)은 그대로 */
function useLive(
  sessions: SessionStore,
  session: Session | undefined
): Live | undefined {
  const userId = session?.account.userId
  const [live, setLive] = useState<Live | undefined>(undefined)
  useEffect(() => {
    if (userId === undefined) return
    const l = new Live({ httpUrl, wsUrl, sessions })
    l.start()
    setLive(l)
    return () => {
      l.stop()
      setLive(undefined)
    }
  }, [sessions, userId])
  return userId === undefined ? undefined : live
}

export function App({ sessions }: { readonly sessions?: SessionStore }) {
  const [store] = useState(() => sessions ?? browserSessionStore())
  const session = useSyncExternalStore(store.subscribe, store.get)
  const pathname = usePathname()
  const live = useLive(store, session)

  const inside = pathname !== paths.login
  useEffect(() => {
    if (session === undefined && inside)
      navigate(paths.login, { replace: true })
    if (session !== undefined && !inside)
      navigate(paths.dashboard, { replace: true })
  }, [session, inside])

  if (session === undefined || !inside)
    return (
      <QueryClientProvider client={queryClient}>
        {session === undefined ? <Login api={api} sessions={store} /> : null}
      </QueryClientProvider>
    )

  const signOut = () => {
    live?.stop()
    store.signOut()
    navigate(paths.login, { replace: true })
  }
  return (
    <Shell account={session.account} onSignOut={signOut}>
      {pathname === paths.control ? (
        <Pending title={messages.pending.control} />
      ) : pathname === paths.rooms ? (
        <Pending title={messages.pending.rooms} />
      ) : live === undefined ? null : (
        <Dashboard live={live} sessions={store} />
      )}
    </Shell>
  )
}
