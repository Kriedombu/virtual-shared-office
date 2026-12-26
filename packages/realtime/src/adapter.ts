// 어댑터가 함께 쓰는 것 — 전역 WebSocket · fetch를 연결 인터페이스의 꼴(SocketFactory · HttpGet)로 감싼다
import type { HttpGet, SocketFactory, SocketLike } from "./env.ts"

/** WebSocket 생성자 — 브라우저 · React Native · Node 26 전역이 같은 꼴(url, protocols) */
export type WebSocketCtor = new (
  url: string,
  protocols?: string | string[]
) => SocketLike

/** fetch — 쓰는 칸만 */
export type FetchLike = (
  url: string,
  init: { headers: Record<string, string>; cache: "no-store"; signal?: never }
) => Promise<{ readonly status: number; json(): Promise<unknown> }>

type Globals = { WebSocket?: WebSocketCtor; fetch?: FetchLike }

export function socketFactory(ctor?: WebSocketCtor): SocketFactory {
  return (url, protocols) => {
    const C = ctor ?? (globalThis as Globals).WebSocket
    if (C === undefined) throw new Error("WebSocket이 없는 환경입니다")
    return new C(url, protocols)
  }
}

export function httpGet(fetchFn?: FetchLike): HttpGet {
  return (url, init) => {
    const f = fetchFn ?? (globalThis as Globals).fetch
    if (f === undefined)
      return Promise.reject(new Error("fetch가 없는 환경입니다"))
    return f(url, {
      headers: { ...init.headers },
      cache: init.cache,
      ...(init.signal === undefined ? {} : { signal: init.signal }),
    })
  }
}
