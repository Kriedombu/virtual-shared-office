// 진입점 ./native — React Native 어댑터(모바일 앱)
// 전송: React Native 전역 WebSocket 위의 MQTT 5 — 브라우저용 MQTT 라이브러리를 들이지 않는다.
//   근거: React Native 공식 문서 Networking(WebSocket 지원) · RN WebSocket 구현의 protocols 인자 · binaryType 'arraybuffer' · ArrayBuffer 보내기.
//   브라우저 MQTT 라이브러리(mqtt.js)의 RN 실행은 첫날 확인에서 재지 못했고 RN 관련 이슈가 열려 있다(mqttjs/MQTT.js #2074 · #2090)
// 한살이: AppState를 앱이 넘긴다(react-native를 이 패키지가 가져오지 않는다). background 30초면 연결을 놓고, 뒤에 있는 동안 다시 붙기를 멈춘다.
//   inactive(잠깐 가림)는 놓지 않는다. active로 돌아오면 붙어 1단계부터(플랜 3장 15번 · 설계 초안 5-12)
import { BACKGROUND_APP_RELEASE_MS } from "@vso/core"
import {
  httpGet,
  socketFactory,
  type FetchLike,
  type WebSocketCtor,
} from "./adapter.ts"
import { RealtimeClient, type RealtimeOptions } from "./client.ts"
import type { LifecycleSource, LifecycleState } from "./env.ts"

export * from "./client.ts"
export * from "./paint.ts"
export type * from "./env.ts"
export type * from "./protocol.ts"
export type { LinkClose } from "./mqtt/link.ts"
export type { FetchLike, WebSocketCtor } from "./adapter.ts"

export const adapterKind = "native" as const

/** React Native AppState 가운데 쓰는 것만 — currentState는 앱이 막 뜰 때 비어 있을 수 있다(RN 0.88 타입: undefined까지) */
export type AppStateLike = {
  readonly currentState: string | null | undefined
  addEventListener(
    type: "change",
    listener: (state: string) => void
  ): { remove(): void }
}

function toLifecycle(state: string | null | undefined): LifecycleState {
  if (state === "active") return "foreground"
  if (state === "background") return "background"
  return "inactive"
}

export function appStateLifecycle(
  appState: AppStateLike | undefined
): LifecycleSource {
  return {
    current: () =>
      appState === undefined
        ? "foreground"
        : toLifecycle(appState.currentState),
    subscribe: (listener) => {
      if (appState === undefined) return () => {}
      const sub = appState.addEventListener("change", (s) =>
        listener(toLifecycle(s))
      )
      return () => sub.remove()
    },
  }
}

export type NativeRealtimeOptions = Omit<
  RealtimeOptions,
  "socket" | "http" | "lifecycle" | "lifecyclePolicy"
> & {
  /** react-native의 AppState */
  readonly appState?: AppStateLike
  readonly WebSocket?: WebSocketCtor
  readonly fetch?: FetchLike
}

export function createNativeRealtime(
  options: NativeRealtimeOptions
): RealtimeClient {
  const { appState, WebSocket, fetch, ...rest } = options
  return new RealtimeClient({
    ...rest,
    socket: socketFactory(WebSocket),
    http: httpGet(fetch),
    lifecycle: appStateLifecycle(appState),
    lifecyclePolicy: {
      releaseAfterMs: BACKGROUND_APP_RELEASE_MS,
      stopRetriesInBackground: true,
    },
  })
}
