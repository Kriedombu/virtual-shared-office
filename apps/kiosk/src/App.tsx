// 앱 — 단말 자격 하나에 화면 하나(주소 이동 없음 — 키오스크는 한 화면을 띄워 둔다)
// - 자격이 없으면 K-1(시작 · 등록) · 문 앞 단말이면 K-2 · 층 입구 단말이면 K-4
// - 새로고침: sessionStorage의 갱신 자격으로 새 토큰을 받아 이어 간다(KI-36 2) · 탭을 닫으면 사라진다(KI-25)
//   Electron(apps/desktop) 안이면 운영체제 보안 저장소의 갱신 자격으로 — 앱을 다시 띄워도 이어 간다(판정 표 12 DT-30a · terminal.ts credentialStore)
// - 실시간 연결은 단말 하나에 하나 — 토큰만 바뀐 갱신은 같은 연결이 새 토큰으로 다시 붙는다(live.ts)
import { createApiClient, type ApiClient } from "@vso/api"
import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import { httpUrl, wsUrl } from "./config.ts"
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
  useEffect(() => {
    void store.restore()
  }, [store])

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
