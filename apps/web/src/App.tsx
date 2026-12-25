// 앱 — 주소마다 화면 하나. 세션(데모 로그인 토큰)이 있으면 실시간 연결 하나를 세션 동안 살린다(화면을 옮겨도 다시 붙지 않음)
// - 「/」 데모 로그인(S-1) · 「/dashboard」 관제(W-1) · 「/control」 도면 제어(W-2) · 「/rooms」 회의실 예약 · 재실(W-3)
// - 세션 없이 안쪽 주소면 「/」로(로그아웃 뒤 뒤로 가기로 W-1이 보이지 않음 — W1-10) · 세션이 있는데 「/」면 W-1로(새로고침 — W1-9 2번)
// - 주소 `?demo=<역할>`(허브 역할 단추 — 업계 대조 H2)이면 S-1의 같은 데모 로그인을 바로 한다. 이 탭에 다른 역할 세션이 있으면 S-1을 그려 그 역할로 다시 들어간다
//   (로그아웃은 다른 탭에도 알리므로 부르지 않는다) · 같은 역할이면 그대로 · 매개변수는 처음 그릴 때 주소에서 지운다
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { createApiClient } from "@vso/api"
import { demoRoleOf, withoutDemo } from "@vso/core"
import { keepTourAsk, withoutTour } from "./shell/tour-ask.ts"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { httpUrl, wsUrl } from "./config.ts"
import { Control } from "./control/Control.tsx"
import { Dashboard } from "./dashboard/Dashboard.tsx"
import { Live, renewToken } from "./live.ts"
import { Login } from "./login/Login.tsx"
import { navigate, paths, usePathname } from "./router.ts"
import {
  browserSessionStore,
  type Session,
  type SessionStore,
} from "./session.ts"
import { ReleaseNotice } from "./release-notice.tsx"
import { renewing } from "./renewing.ts"
import { Rooms } from "./rooms/Rooms.tsx"
import { makePrepare } from "./shell/prep.ts"
import { Shell } from "./shell/Shell.tsx"

// 데모 계정 목록은 다시 시도 단추로 다시 받는다 — 저절로 되풀이하지 않는다(오류를 바로 보인다 — W1-4)
// 예약 명령(mutation)은 브라우저가 오프라인이라고 해도 보낸다(networkMode "always") — 기본값 "online"은 오프라인이면 멈춰
// 「보내는 중」으로만 남고 다시 붙으면 저절로 보낸다. W-3은 끊김을 오류 + 「다시 시도」(같은 키)로 보이므로 곧바로 실패하게 한다(판정 표 09 W3-51 점검 11 · [추가])
const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
    mutations: { networkMode: "always" },
  },
})
const api = createApiClient({ baseUrl: httpUrl })

/** 주소로 받는 역할 — S-1 단추 셋 */
const DEMO_ROLES = ["user", "operator", "admin"] as const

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
  // 로그인한 주체의 REST(장애 주입 — W2-10). 토큰은 부를 때마다 세션에서(다시 로그인하면 새 토큰)
  const authed = useMemo(
    () =>
      createApiClient({
        baseUrl: httpUrl,
        token: () => store.get()?.token,
        scope: () => store.get()?.account.userId ?? "anon",
      }),
    [store]
  )
  // 예약 · 이상 기록 REST — 401(15분 토큰이 끝남)이면 같은 데모 계정으로 새 토큰을 받아 한 번 다시 보냄(W3-51 점검 9 · W1-58 · W1-60)
  const renewedApi = useMemo(
    () => renewing(authed, () => renewToken(api, store)),
    [authed, store]
  )

  const inside = pathname !== paths.login
  useEffect(() => {
    if (session === undefined && inside)
      navigate(paths.login, { replace: true })
    if (session !== undefined && !inside)
      navigate(paths.dashboard, { replace: true })
  }, [session, inside])

  if (session === undefined || !inside || switching)
    return (
      <QueryClientProvider client={queryClient}>
        {session === undefined || switching ? (
          <Login
            api={api}
            sessions={store}
            demoRole={wanted}
            onDemoDone={() => setWanted(undefined)}
          />
        ) : null}
      </QueryClientProvider>
    )

  // 데모 안내 단계 준비(D-094) — 관리자 · 운영자만(일반 사용자 단계에는 시연용 조명 준비가 없음)
  const prepare =
    live === undefined || session.account.role === "user"
      ? undefined
      : makePrepare(live, authed, () => void queryClient.invalidateQueries())
  const signOut = () => {
    live?.stop()
    store.signOut()
    navigate(paths.login, { replace: true })
  }
  return (
    <Shell account={session.account} onSignOut={signOut} prepare={prepare}>
      {/* 풀리기 전 토스트(W3-76) — 화면마다가 아니라 세션에 하나(W-1 · W-2 · W-3 어디서나) */}
      {live !== undefined && (
        <QueryClientProvider client={queryClient}>
          <ReleaseNotice live={live} sessions={store} api={renewedApi} />
        </QueryClientProvider>
      )}
      {pathname === paths.control ? (
        live === undefined ? null : (
          <QueryClientProvider client={queryClient}>
            <Control live={live} sessions={store} api={authed} />
          </QueryClientProvider>
        )
      ) : pathname === paths.rooms ? (
        live === undefined ? null : (
          <QueryClientProvider client={queryClient}>
            <Rooms live={live} sessions={store} api={renewedApi} />
          </QueryClientProvider>
        )
      ) : live === undefined ? null : (
        <QueryClientProvider client={queryClient}>
          <Dashboard live={live} sessions={store} api={renewedApi} />
        </QueryClientProvider>
      )}
    </Shell>
  )
}
