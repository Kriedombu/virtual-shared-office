// 자리 — 연결 인터페이스 · 다시 붙기 · 구독 관리 · 다시 맞추기는 뒤 순서에서 채운다
import { packageName as corePackageName } from "@vso/core"

export type TransportKind = "browser" | "native" | "sim"

export type Transport = {
  readonly kind: TransportKind
  readonly core: string
}

export function describeTransport(kind: TransportKind): Transport {
  return { kind, core: corePackageName }
}
