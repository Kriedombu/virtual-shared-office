// 두 어댑터 파일(adapter.ts · adapter.native.ts)이 받는 같은 선택
import type { FetchLike, RealtimeOptions } from "@vso/realtime"

export type AdapterOptions = Pick<
  RealtimeOptions,
  "wsUrl" | "httpUrl" | "credentials" | "topics" | "local" | "onStateFailure"
> & { readonly fetch?: FetchLike }
