// 실시간 어댑터 — ios · android(Metro가 .native.ts를 고름). AppState를 넘겨 background 30초면 놓고 뒤에서는 다시 붙지 않는다
// (판정 표 15 MB-45-MB-49 · MB-54 — 브라우저 숨긴 탭 규칙을 보지 않음)
import {
  createNativeRealtime,
  createPaintScheduler,
  globalPaintEnv,
  type RealtimeClient,
} from "@vso/realtime/native"
import { AppState } from "react-native"
import type { AdapterOptions } from "./adapter-types.ts"

export const adapterKind = "native" as const
export { createPaintScheduler, globalPaintEnv }

export function createRealtime(opts: AdapterOptions): RealtimeClient {
  return createNativeRealtime({ ...opts, appState: AppState })
}
