// 주입할 수 있는 바깥 — 시계 · 타이머 · 난수 · 전송(WebSocket) · REST · 화면 한살이
// realtime은 DOM · Node 형에 기대지 않는다(tsconfig lib ES2022 · types 없음) — 쓰는 만큼만 꼴을 적는다

export type TimerId = number

/** 시계와 타이머 — 시험은 가짜 시계를 넘긴다(apps/simulator 시험의 FakeClock과 같은 꼴) */
export type Clock = {
  readonly now: () => number
  readonly setTimeout: (fn: () => void, ms: number) => TimerId
  readonly clearTimeout: (id: TimerId) => void
}

/** WebSocket 표준 API 가운데 쓰는 것만 — 브라우저 · React Native · Node 26 전역 WebSocket이 모두 따른다 */
export type SocketLike = {
  binaryType: string
  send(data: Uint8Array): void
  close(code?: number, reason?: string): void
  onopen: ((ev: unknown) => void) | null
  onmessage: ((ev: { readonly data: unknown }) => void) | null
  onclose: ((ev: unknown) => void) | null
  onerror: ((ev: unknown) => void) | null
}

/** 소켓을 연다 — 하위 프로토콜은 늘 `mqtt`(MQTT over WebSocket 표준) */
export type SocketFactory = (url: string, protocols: string[]) => SocketLike

export type HttpResponse = {
  readonly status: number
  json(): Promise<unknown>
}

/** REST GET — 캐시 없이(no-store). 응답 머리글이 아니라 본문의 세대 · 버전으로 옛 응답을 거른다 */
export type HttpGet = (
  url: string,
  init: {
    readonly headers: Readonly<Record<string, string>>
    readonly cache: "no-store"
    /**
     * 한도를 넘긴 요청을 끊는 신호(있는 환경만 — AbortSignal · D-114). 이 패키지는 DOM 형을 쓰지 않으므로 형은 never로 둔다 —
     * 그래야 이 init을 브라우저 · Node · React Native의 fetch(RequestInit)에 그대로 넘길 수 있다. 값은 실행할 때만 싣는다
     */
    readonly signal?: never
  }
) => Promise<HttpResponse>

/**
 * 화면 한살이 — 앞(보임 · active) · 뒤(숨김 · background) · 잠깐 가림(inactive — 놓지 않음)
 * 브라우저는 visibilityState, React Native는 AppState를 어댑터가 이 꼴로 바꾼다
 */
export type LifecycleState = "foreground" | "background" | "inactive"

export type LifecycleSource = {
  readonly current: () => LifecycleState
  /** 바뀔 때마다 부른다 — 끊는 함수를 돌려준다 */
  readonly subscribe: (listener: (state: LifecycleState) => void) => () => void
}

/** 뒤로 갔을 때의 규칙 — 어댑터가 정한다(브라우저 탭 2분 · 앱 30초 · 키오스크는 놓지 않음) */
export type LifecyclePolicy = {
  /** 뒤에 이만큼 있으면 연결을 놓는다. 없으면 놓지 않는다 */
  readonly releaseAfterMs?: number
  /** 뒤에 있는 동안 다시 붙기를 멈춘다(앱 — 플랜 3장 15번) */
  readonly stopRetriesInBackground: boolean
}

type TimerHandle = unknown
type GlobalTimers = {
  setTimeout(fn: () => void, ms: number): TimerHandle
  clearTimeout(h: TimerHandle): void
}

/** 실제 시계 — 전역 Date.now와 setTimeout(Node는 객체를 돌려주므로 번호로 바꿔 든다) */
export function systemClock(): Clock {
  const g = globalThis as unknown as GlobalTimers
  const handles = new Map<TimerId, TimerHandle>()
  let next = 1
  return {
    now: () => Date.now(),
    setTimeout: (fn, ms) => {
      const id = next++
      handles.set(
        id,
        g.setTimeout(() => {
          handles.delete(id)
          fn()
        }, ms)
      )
      return id
    },
    clearTimeout: (id) => {
      const h = handles.get(id)
      if (h !== undefined) g.clearTimeout(h)
      handles.delete(id)
    },
  }
}

/** 늘 앞에 있는 화면(키오스크 · 한살이를 모르는 환경) */
export const ALWAYS_FOREGROUND: LifecycleSource = {
  current: () => "foreground",
  subscribe: () => () => {},
}
