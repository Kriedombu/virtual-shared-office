// 앱 — 단말 자격 하나에 화면 하나(주소 이동 없음 — 키오스크는 한 화면을 띄워 둔다)
// - 자격이 없으면 K-1(시작 · 등록) · 문 앞 단말이면 K-2 · 층 입구 단말이면 K-4
// - 새로고침: sessionStorage의 갱신 자격으로 새 토큰을 받아 이어 간다(KI-36 2) · 탭을 닫으면 사라진다(KI-25)
//   Electron(apps/desktop) 안이면 운영체제 보안 저장소의 갱신 자격으로 — 앱을 다시 띄워도 이어 간다(판정 표 12 DT-30a · terminal.ts credentialStore)
// - 실시간 연결은 단말 하나에 하나 — 토큰만 바뀐 갱신은 같은 연결이 새 토큰으로 다시 붙는다(live.ts)
// - 주소 `?demo=trial`(허브 역할 단추 — 업계 대조 H2)이면 K-1 「문 앞 단말 체험 시작」(첫째 단추)을 누른 것과 같은 길로 바로 시작한다
//   — 단추처럼 저장된 갱신 자격을 지우고 체험 단말로(그래서 이어 가기 restore는 부르지 않음) · 매개변수는 처음 그릴 때 주소에서 지운다
import { createApiClient, type ApiClient } from "@vso/api"
import { demoRoleOf, withoutDemo } from "@vso/core"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { httpUrl, wsUrl } from "./config.ts"
import { requestGuide, TOUR_PARAM } from "./guide-request.ts"
import { Door } from "./door/Door.tsx"
import { Floor } from "./floor/Floor.tsx"
import { Live } from "./live.ts"
import { renewing } from "./renewing.ts"
import { Start } from "./start/Start.tsx"
import { TerminalStore } from "./terminal.ts"

/** 단말 하나에 연결 하나 — 단말(ID)이 바뀌면 새로 */
function useLive(
  terminals: TerminalStore,
  api: ApiClient,
  terminalId: string | undefined
): Live | undefined {
  const [live, setLive] = useState<Live | undefined>(undefined)
  useEffect(() => {
    if (terminalId === undefined) return
    const l = new Live({ httpUrl, wsUrl, terminals, api })
    l.start()
    setLive(l)
    return () => {
      l.stop()
      setLive(undefined)
    }
  }, [terminals, api, terminalId])
  return terminalId === undefined ? undefined : live
}

export function App({ terminals }: { readonly terminals?: TerminalStore }) {
  const [store] = useState(
    () =>
      terminals ??
      new TerminalStore({ api: createApiClient({ baseUrl: httpUrl }) })
  )
  const state = useSyncExternalStore(store.subscribe, store.get)
  // 단말 토큰을 싣는 REST — 401이면 갱신해 같은 키로 한 번 다시(KI-12 · KI-55)
  const api = useMemo(
    () =>
      renewing(
        createApiClient({
          baseUrl: httpUrl,
          token: store.token,
          scope: () => {
            const s = store.get()
            return s.kind === "ready" ? s.session.terminal.terminalId : "anon"
          },
        }),
        () => store.renew()
      ),
    [store]
  )
  // 주소의 체험 요청(처음 그릴 때 한 번 읽음 — StrictMode 두 번 effect에도 같은 값이라 startTrial의 「두 번 눌러도 요청 하나」가 막음)
  const [trial] = useState(
    () => demoRoleOf(location.search, ["trial"] as const) !== undefined
  )
  // 입주자 웹 데모 안내의 「키오스크 열기」(`?tour=1` — 처음 그릴 때 한 번 읽음 · D-093)
  const [tourAsked] = useState(() =>
    new URLSearchParams(location.search).has(TOUR_PARAM)
  )
  useEffect(() => {
    const params = new URLSearchParams(withoutDemo(location.search))
    params.delete(TOUR_PARAM)
    const query = params.toString()
    const next = query === "" ? "" : `?${query}`
    if (tourAsked) requestGuide(1)
    if (next !== location.search)
      history.replaceState(
        history.state,
        "",
        `${location.pathname}${next}${location.hash}`
      )
    if (trial) void store.startTrial("door")
    else void store.restore()
  }, [store, trial, tourAsked])

  const session = state.kind === "ready" ? state.session : undefined
  const live = useLive(store, api, session?.terminal.terminalId)

  if (state.kind !== "ready" || session === undefined || live === undefined)
    return <Start terminals={store} />
  if (session.terminal.kind === "floor")
    return <Floor live={live} session={session} />
  return (
    <Door
      live={live}
      api={api}
      terminals={store}
      session={session}
      trialStarted={state.trialStarted}
    />
  )
}
