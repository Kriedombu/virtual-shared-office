import { FocusPage, PlainFrame } from "kriedombu-ui"
import { messages } from "./messages.ts"

export function App() {
  return (
    <PlainFrame>
      <FocusPage
        header={{ title: messages.appName, description: messages.demoNotice }}
      >
        {null}
      </FocusPage>
    </PlainFrame>
  )
}
