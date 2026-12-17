import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useApiInfo } from "@vso/api/hooks"
import { createTransport } from "@vso/realtime"
import { FocusPage, PlainFrame } from "kriedombu-ui"
import { messages } from "./messages.ts"

const queryClient = new QueryClient()
// 브라우저 어댑터 — 진입점 경계 검사가 웹 번들에 React Native 어댑터가 없는지 본다
const transport = createTransport()

function Screen() {
  const info = useApiInfo()
  return (
    <PlainFrame
      data-realtime={transport.kind}
      data-api={info.data ? info.data.api : ""}
    >
      <FocusPage
        header={{ title: messages.appName, description: messages.demoNotice }}
      >
        {null}
      </FocusPage>
    </PlainFrame>
  )
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Screen />
    </QueryClientProvider>
  )
}
