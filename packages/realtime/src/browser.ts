// 진입점 ./browser — 브라우저 어댑터(자리)
import { describeTransport, type Transport } from "./transport.ts"

export type { Transport, TransportKind } from "./transport.ts"

export function createTransport(): Transport {
  return describeTransport("browser")
}
