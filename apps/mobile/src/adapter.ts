// 실시간 어댑터 — 웹 내보내기(브라우저). 탭을 2분 숨기면 놓는 브라우저 규칙(정할 것 10 — ios · android는 adapter.native.ts)
import {
  createBrowserRealtime,
  createPaintScheduler,
  globalPaintEnv,
  type RealtimeClient,
} from "@vso/realtime/browser"
import type { AdapterOptions } from "./adapter-types.ts"

export const adapterKind = "browser" as const
export { createPaintScheduler, globalPaintEnv }

export function createRealtime(opts: AdapterOptions): RealtimeClient {
  return createBrowserRealtime(opts)
}
