// 진입점 ./browser — 브라우저 어댑터(웹 · 관리자 웹 · 키오스크)
// 전송: 브라우저 전역 WebSocket(하위 프로토콜 mqtt · binaryType arraybuffer) 위의 MQTT 5 — 연결 인터페이스는 client.ts를 함께 쓴다
// 한살이: document.visibilityState — 숨긴 채 2분이면 연결을 놓고 다시 보이면 1단계부터(D-010 2번). 키오스크는 끈다(늘 보이는 화면)
import { HIDDEN_TAB_RELEASE_MS } from "@vso/core"
import {
  httpGet,
  socketFactory,
  type FetchLike,
  type WebSocketCtor,
} from "./adapter.ts"
import { RealtimeClient, type RealtimeOptions } from "./client.ts"
import type { LifecycleSource } from "./env.ts"

export * from "./client.ts"
export * from "./paint.ts"
export type * from "./env.ts"
export type * from "./protocol.ts"
export type { LinkClose } from "./mqtt/link.ts"
export type { FetchLike, WebSocketCtor } from "./adapter.ts"

export const adapterKind = "browser" as const

/** document 가운데 쓰는 것만 */
export type DocumentLike = {
  readonly visibilityState: string
  addEventListener(type: "visibilitychange", listener: () => void): void
  removeEventListener(type: "visibilitychange", listener: () => void): void
}

export function visibilityLifecycle(
  doc: DocumentLike | undefined
): LifecycleSource {
  const current = () =>
    doc !== undefined && doc.visibilityState === "hidden"
      ? ("background" as const)
      : ("foreground" as const)
  return {
    current,
    subscribe: (listener) => {
      if (doc === undefined) return () => {}
      const fn = () => listener(current())
      doc.addEventListener("visibilitychange", fn)
      return () => doc.removeEventListener("visibilitychange", fn)
    },
  }
}

export type BrowserRealtimeOptions = Omit<
  RealtimeOptions,
  "socket" | "http" | "lifecycle" | "lifecyclePolicy"
> & {
  /** 숨긴 탭 규칙 — 기본 켬. 키오스크는 false(늘 보이는 화면 — 플랜 3장 4번) */
  readonly releaseWhenHidden?: boolean
  /** 주입(시험) — 없으면 전역 */
  readonly WebSocket?: WebSocketCtor
  readonly fetch?: FetchLike
  readonly document?: DocumentLike
}

export function createBrowserRealtime(
  options: BrowserRealtimeOptions
): RealtimeClient {
  const {
    releaseWhenHidden = true,
    WebSocket,
    fetch,
    document,
    ...rest
  } = options
  const doc = document ?? (globalThis as { document?: DocumentLike }).document
  return new RealtimeClient({
    ...rest,
    socket: socketFactory(WebSocket),
    http: httpGet(fetch),
    lifecycle: visibilityLifecycle(doc),
    lifecyclePolicy: {
      ...(releaseWhenHidden ? { releaseAfterMs: HIDDEN_TAB_RELEASE_MS } : {}),
      stopRetriesInBackground: false,
    },
  })
}
