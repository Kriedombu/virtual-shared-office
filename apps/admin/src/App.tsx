// 앱 — 주소마다 화면 하나(web `App.tsx` 꼴). 세션(데모 로그인 토큰)이 있으면 실시간 연결 하나를 세션 동안 살린다(화면을 옮겨도 다시 붙지 않음)
// - 「/」 데모 로그인(S-1) · 「/status」 서버 상태(A-1) · 「/users」 사용자 · 권한(A-2) · 「/terminals」 단말(A-3)
// - 「/rules」 자동화 규칙(A-4) · 「/rules/new」 · 「/rules/edit?rule=」 규칙 만들기 · 고치기(A-5 — 판정 표 18)
// - 「/usage」 오늘 회의실 사용(A-7) · 「/control-log」 제어 기록(A-8 — 고른 줄 `?entry=` · 기간 `?period=` · 쪽 `?page=` · D-083)
// - 「/suggestions」 승인형 제안(A-6 — 판정 표 19 · 처리됨 탭 `?tab=done` · 고른 제안 `?suggestion=`)
// - 세션 없이 안쪽 주소면 「/」로(로그아웃 뒤 뒤로 가기로 A-1이 보이지 않음 — AD-5) · 세션이 있는데 「/」면 A-1로(새로고침 — AD-5)
// - 저장소에 관리자 · 운영자가 아닌 토큰이 있으면(다른 앱의 세션 · 단말 세션) 거절 — 화면 A-1 - A-3를 그리지 않고 실시간에 붙지 않는다(AD-3)
// - 주소 `?demo=<역할>`(허브 역할 단추 — 업계 대조 H2 · web `App.tsx`와 같은 꼴)이면 S-1의 같은 데모 로그인을 바로 한다. 다른 역할 세션이 있으면 S-1을 그려
//   그 역할로 다시 들어간다(로그아웃은 다른 탭에도 알리므로 부르지 않는다) · 같은 역할이면 그대로 · 매개변수는 처음 그릴 때 주소에서 지운다
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createApiClient } from "@vso/api"
import { demoRoleOf, withoutDemo } from "@vso/core"
import { keepTourAsk, withoutTour } from "./shell/tour-ask.ts"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { httpUrl, wsUrl } from "./config.ts"
import { Live, renewToken } from "./live.ts"
import { Login } from "./login/Login.tsx"
import { renewing } from "./renewing.ts"
import { navigate, paths, pickOf, usePathname, useSearch } from "./router.ts"
import { ControlLog } from "./screens/ControlLog.tsx"
import { RuleForm } from "./screens/RuleForm.tsx"
import { Rules } from "./screens/Rules.tsx"
import { Suggestions } from "./screens/Suggestions.tsx"
import { Status } from "./screens/Status.tsx"
import { Terminals } from "./screens/Terminals.tsx"
import { Usage } from "./screens/Usage.tsx"
import { Users } from "./screens/Users.tsx"
import {
  browserSessionStore,
  type Session,
  type SessionStore,
} from "./session.ts"
import { Shell } from "./shell/Shell.tsx"

// 데모 계정 목록은 다시 시도 단추로 다시 받는다 — 저절로 되풀이하지 않는다(오류를 바로 보인다 — AD-2)
// 관리자 명령은 브라우저가 오프라인이라고 해도 보낸다(networkMode "always") — 끊김을 오류 + 「다시 시도」(같은 키)로 보인다
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
    mutations: { networkMode: "always" },
  },
})
const api = createApiClient({ baseUrl: httpUrl })

/** 주소로 받는 역할 — S-1 단추 둘 */
const DEMO_ROLES = ["admin", "operator"] as const

const INSIDE: readonly string[] = [
  paths.status,
  paths.users,
  paths.terminals,
  paths.rules,
  paths.ruleNew,
  paths.ruleEdit,
  paths.suggestions,
  paths.usage,
  paths.controlLog,
]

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
  const rejected = useSyncExternalStore(store.subscribe, store.rejected)
  const pathname = usePathname()
  const search = useSearch()
  const live = useLive(store, session)
  // 주소의 역할(처음 그릴 때 한 번 읽음 — 지우는 것은 effect에서)
  const [wanted, setWanted] = useState(() => {
    // 주소의 둘러보기 요청(`?tour=` — 다른 앱의 「이어 보기」 · D-095)도 처음 그릴 때 받아 둔다 — 로그인 화면으로 옮기며 주소 뒤쪽이 사라지므로
    keepTourAsk(location.search)
    return demoRoleOf(location.search, DEMO_ROLES)
  })
  useEffect(() => {
    const next = withoutTour(withoutDemo(location.search))
    if (next !== location.search)
      navigate(`${location.pathname}${next}${location.hash}`, {
        replace: true,
      })
  }, [])
  useEffect(() => {
    if (wanted !== undefined && session?.account.role === wanted)
      setWanted(undefined)
  }, [wanted, session])
  const switching =
    wanted !== undefined &&
    session !== undefined &&
    session.account.role !== wanted
  // 로그인한 주체의 REST — 토큰은 부를 때마다 세션에서(다시 로그인하면 새 토큰)
  const authed = useMemo(
    () =>
      createApiClient({
        baseUrl: httpUrl,
        token: () => store.get()?.token,
        scope: () => store.get()?.account.userId ?? "anon",
      }),
    [store]
  )
  const renew = useMemo(() => () => renewToken(api, store), [store])
  // 관리자 REST — 401이면 같은 데모 계정으로 새 토큰을 받아 한 번 다시(AD-5 점검 9 · AD-41 점검 9)
  const renewedApi = useMemo(() => renewing(authed, renew), [authed, renew])

  const inside = INSIDE.includes(pathname)
  useEffect(() => {
    if (session === undefined && pathname !== paths.login)
      navigate(paths.login, { replace: true })
    if (session !== undefined && !inside)
      navigate(paths.status, { replace: true })
  }, [session, inside, pathname])

  if (session === undefined || !inside || switching)
    return (
      <QueryClientProvider client={queryClient}>
        {session === undefined || switching ? (
          <Login
            api={api}
            sessions={store}
            rejected={rejected}
            demoRole={wanted}
            onDemoDone={() => setWanted(undefined)}
          />
        ) : null}
      </QueryClientProvider>
    )

  const signOut = () => {
    live?.stop()
    store.signOut()
    navigate(paths.login, { replace: true })
  }
  const screen =
    live === undefined ? null : pathname === paths.users ? (
      <Users live={live} sessions={store} api={renewedApi} />
    ) : pathname === paths.terminals ? (
      <Terminals live={live} sessions={store} api={renewedApi} />
    ) : pathname === paths.rules ? (
      <Rules live={live} sessions={store} api={renewedApi} />
    ) : pathname === paths.usage ? (
      <Usage live={live} sessions={store} api={renewedApi} />
    ) : pathname === paths.controlLog ? (
      <ControlLog live={live} sessions={store} api={renewedApi} />
    ) : pathname === paths.suggestions ? (
      <Suggestions live={live} sessions={store} api={renewedApi} />
    ) : pathname === paths.ruleNew || pathname === paths.ruleEdit ? (
      <RuleForm
        key={pathname + search}
        live={live}
        sessions={store}
        api={renewedApi}
        ruleId={
          pathname === paths.ruleEdit
            ? (pickOf(search, "rule") ?? "")
            : undefined
        }
      />
    ) : (
      <Status
        live={live}
        sessions={store}
        api={renewedApi}
        raw={authed}
        renew={renew}
      />
    )
  return (
    <Shell account={session.account} onSignOut={signOut}>
      <QueryClientProvider client={queryClient}>{screen}</QueryClientProvider>
    </Shell>
  )
}
