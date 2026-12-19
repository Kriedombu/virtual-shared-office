// 들어간 계정 — 셸(Shell.tsx)이 넣고 데모 안내 서랍(DemoPage.tsx)이 읽는다(역할이 할 수 없는 줄 안내 · W1-52)
// W-2 · W-3은 `<DemoPage>`에 계정을 넘기지 않으므로 역할을 문맥으로 넘긴다
import { createContext } from "react"
import type { SessionAccount } from "../session.ts"

export const AccountContext = createContext<SessionAccount | undefined>(
  undefined
)
