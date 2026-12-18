// 시안 화면 하나 — 시안 고르기 쪽 · 팔레트 판정 쪽이 함께 쓴다(<html> 속성은 부르는 쪽이 건다)
import type { ReactNode } from "react"
import type { Choice, ScreenId } from "../axes.ts"
import { DoorPanel, FloorGuide } from "./Kiosk.tsx"
import { MobileBook, MobileControl } from "./Mobile.tsx"
import { AdminList, Control, Dashboard, Rooms, WebShell } from "./Web.tsx"

export function Screen({
  screen,
  choice,
  hrefOf,
}: {
  readonly screen: ScreenId
  readonly choice: Choice
  readonly hrefOf: (s: ScreenId) => string
}): ReactNode {
  const plan = choice.plan === "line" ? "line" : "fill"
  switch (screen) {
    case "k2":
      return <DoorPanel />
    case "k4":
      return <FloorGuide plan={plan} />
    case "m1":
      return <MobileControl />
    case "m3":
      return <MobileBook />
    default:
      return (
        <WebShell
          screen={screen}
          isRail={choice.side === "rail"}
          hrefOf={hrefOf}
        >
          {screen === "w1" && <Dashboard />}
          {screen === "w2" && <Control plan={plan} />}
          {screen === "w3" && <Rooms plan={plan} />}
          {screen === "a1" && <AdminList />}
        </WebShell>
      )
  }
}
