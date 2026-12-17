// 진입점 ./sim — 브라우저 안 시뮬레이터 어댑터(자리)
import { describeTransport, type Transport } from "./transport.ts"

export type { Transport, TransportKind } from "./transport.ts"

export function createTransport(): Transport {
  return describeTransport("sim")
}
