// 진입점 ./native — React Native 어댑터(자리)
import { describeTransport, type Transport } from "./transport.ts"

export type { Transport, TransportKind } from "./transport.ts"

export function createTransport(): Transport {
  return describeTransport("native")
}
