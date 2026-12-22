// 서버 안 전달 — 접수기 · 기기 시뮬레이터 · 상태 저장소가 브로커 토픽으로 주고받는다(네트워크 없이 broker.publish/subscribe)
// 보관(retained)은 세대 알림 토픽 하나에만(D-010 3번). 화면으로 가는 응답은 토픽에 흘리지 않고 그 연결에 직접 넘긴다(방식 ③)
import type { Aedes, AedesPublishPacket, Client } from "aedes"
import { topics } from "@vso/core"

type Handler = (payload: unknown, topic: string) => void

export class Bus {
  /** 아직 끝나지 않은 서버 안 발행 수 — 시험이 「조용해질 때」를 기다리는 데 쓴다 */
  private pending = 0

  /** 지금까지 시작한 서버 안 일(발행 · 구독 · 직접 보냄) 수 — 시험 시계가 「이 시각에 일이 생겼나」를 견준다 */
  private started = 0

  private readonly broker: Aedes

  constructor(broker: Aedes) {
    this.broker = broker
  }

  /** `done`은 aedes가 그 발행을 구독자 모두에게 쓴 뒤(발행 콜백) — 성능 기록(판정 표 17 PF-13)만 쓴다 */
  publish(
    topic: string,
    payload: unknown,
    opts: { qos?: 0 | 1; retain?: boolean } = {},
    done?: () => void
  ): void {
    const retain = opts.retain ?? false
    if (retain && topic !== topics.generation)
      throw new Error("보관 발행은 세대 알림 토픽에만 씁니다")
    this.pending += 1
    this.started += 1
    this.broker.publish(
      {
        cmd: "publish",
        topic,
        payload: Buffer.from(JSON.stringify(payload)),
        qos: opts.qos ?? 0,
        retain,
        dup: false,
      },
      () => {
        this.pending -= 1
        done?.()
      }
    )
  }

  /** 서버 안 구독 — 끊는 함수를 돌려준다 */
  subscribe(topic: string, handler: Handler): () => void {
    const fn = (packet: AedesPublishPacket, cb: () => void) => {
      let payload: unknown
      try {
        payload = JSON.parse(packet.payload.toString())
      } catch {
        payload = undefined
      }
      try {
        handler(payload, packet.topic)
      } finally {
        cb()
      }
    }
    this.pending += 1
    this.started += 1
    this.broker.subscribe(topic, fn, () => {
      this.pending -= 1
    })
    return () => {
      this.pending += 1
      this.started += 1
      this.broker.unsubscribe(topic, fn, () => {
        this.pending -= 1
      })
    }
  }

  /** 그 연결에만 직접 넘긴다(구독 없이 — 첫날 확인 4c) */
  sendTo(client: Client, topic: string, payload: unknown): void {
    this.pending += 1
    this.started += 1
    client.publish(
      {
        cmd: "publish",
        topic,
        payload: Buffer.from(JSON.stringify(payload)),
        qos: 1,
        retain: false,
        dup: false,
      },
      () => {
        this.pending -= 1
      }
    )
  }

  /** 지금까지 시작한 서버 안 일 수(줄지 않음) */
  activity(): number {
    return this.started
  }

  /** 아직 끝나지 않은 서버 안 일이 있는지 */
  busy(): boolean {
    return this.pending > 0
  }

  /** 서버 안 발행이 모두 끝나고 몇 틱 동안 새 일이 없을 때까지 기다린다 */
  async idle(): Promise<void> {
    let quiet = 0
    while (quiet < 3) {
      await new Promise((resolve) => setImmediate(resolve))
      quiet = this.pending === 0 ? quiet + 1 : 0
    }
  }
}
