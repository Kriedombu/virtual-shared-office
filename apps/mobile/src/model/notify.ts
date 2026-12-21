// M-4 이상 발생 알림 — 어느 이상에 운영체제 알림(앱이 내는 로컬 알림)을 낼지 고르는 화면 없는 함수(판정 표 20 NT-1-NT-7 · NT-12-NT-14 · D-061)
// 알림 줄은 core AlertBook이 만든 것 그대로(웹 관제 · M-2와 같은 이상 — NT-1). 앱이 받은 값만 보므로 보기 범위 밖 기기는 줄이 없다(NT-2)
// - 열쇠(기기 · 방 · 종류 · 지표)마다 한 번 — 이어지는 동안 다시 울리지 않음 · 풀리면 열쇠를 지움(NT-3 · 사람이 정할 것 2)
// - 풀린 뒤 FLAP_MS 안에 같은 열쇠가 다시 생기면 울리지 않음(M-2에는 보임 — NT-4 · 3)
// - 한 번에 BATCH_OVER를 넘게 생기면 한 장으로 묶음(NT-5 · 4)
// - 맞춤 전(live가 아님)에는 고르지 않음 · 세대가 바뀌면 열쇠를 모두 지움(NT-13)
// - 뒤로 가 연결을 놓았다(released) 돌아오면, 돌아와 맞춘 첫 상태의 새 이상은 울리지 않고 건수만 센다(NT-12 · 6)
// - 앱을 연 첫 맞춤도 울리지 않는다 — 이미 있던 이상은 M-2에 보인다([추가] D-061)
// - 로컬 시뮬레이션에서 생긴 이상은 울리지 않음(M-2 카드에만 「로컬」 — NT-14 · 7)
// 시각은 서버 시각(가장 늦은 기기 보고 — AlertFeed)으로 센다
import type { Alert } from "@vso/core"
import type { OfficeData, Phase } from "@vso/realtime"
import { messages } from "../messages.ts"
import { deviceName, metricValueText, msClock, placeName } from "./format.ts"

const t = messages.notify

/** 풀린 뒤 이 시간 안에 다시 생기면 새로 울리지 않음(서버 시각 ms — 사람이 정할 것 3번) */
export const FLAP_MS = 60_000
/** 한 번에 이보다 많이 생기면 한 장으로 묶음(사람이 정할 것 4번) */
export const BATCH_OVER = 3

/** 운영체제 알림 한 장 — 누르면 M-2의 그 알림(alertId) · 묶음이면 M-2 */
export type Note = {
  readonly title: string
  readonly body: string
  readonly alertId: string | null
}

export type NotifyInput = {
  readonly alerts: readonly Alert[]
  readonly data: OfficeData | undefined
  readonly phase: Phase
  /** 지금 로컬 시뮬레이션인가 */
  readonly local: boolean
  /** 서버 시각(ms) — 없으면 null */
  readonly serverNow: number | null
}

export type NotifyStep = {
  readonly notes: readonly Note[]
  /** 뒤에 있다 돌아와 맞춘 때 새로 보인 이상 수(그 뒤 돌아올 때까지 그대로) */
  readonly missed: number
}

/** 같은 이상을 가리는 열쇠 — 기기 · 방 · 종류 · 지표(사람이 정할 것 2번) */
export function keyOf(a: Alert): string {
  return [a.kind, a.metric ?? "", a.deviceId ?? "", a.roomId ?? ""].join("|")
}

/** 알림 한 장의 글 — 방 · 기기 · 값 · 시각(한국 시간 — NT-6) */
export function noteOf(a: Alert, data: OfficeData): Note {
  const device = a.deviceId === null ? undefined : data.devices.get(a.deviceId)
  const place = placeName(a.roomId ?? device?.roomId, data)
  const where = device === undefined ? place : deviceName(device, data)
  const at = msClock(a.startedAt)
  if (a.kind === "metric" && a.metric !== null) {
    const m = messages.metrics[a.metric]
    const value =
      a.worstValue === null
        ? null
        : `${metricValueText(a.metric, a.worstValue)}${m.unit}`
    return {
      title: t.metricTitle(place, m.name),
      body: t.body([where, value, at]),
      alertId: a.id,
    }
  }
  if (a.kind === "stale")
    return {
      title: t.staleTitle(where),
      body: t.body([t.staleBody, at]),
      alertId: a.id,
    }
  return {
    title: t.occupancyTitle(place),
    body: t.body([t.occupancyBody, at]),
    alertId: a.id,
  }
}

type Disarm = "start" | "background" | null

export class NotifyPicker {
  /** 울렸거나(또는 조용히 받아 둔) 지금 열린 열쇠 → 알림 ID */
  private readonly open = new Map<string, string>()
  /** 풀린 열쇠 → 풀린 서버 시각 */
  private readonly resolved = new Map<string, number>()
  private generation: string | undefined
  /** 다음 맞춤을 조용히 받는 까닭 — 앱을 연 첫 맞춤 · 뒤에서 돌아옴 */
  private quiet: Disarm = "start"
  private missed = 0

  /** M-2의 「뒤에 있는 동안 생긴 이상 n건」을 읽음 */
  ackMissed(): void {
    this.missed = 0
  }

  step(input: NotifyInput): NotifyStep {
    const { data } = input
    if (input.phase === "released") this.quiet = "background"
    if (input.phase !== "live" || data === undefined)
      return { notes: [], missed: this.missed }
    if (data.generation !== this.generation) {
      // 세대가 바뀜 — 앞 세대의 열쇠를 버리고 새 세대 전체 상태로 다시 고른다(NT-13)
      if (this.generation !== undefined) {
        this.open.clear()
        this.resolved.clear()
      }
      this.generation = data.generation
    }
    const now = input.serverNow ?? Number.NEGATIVE_INFINITY
    const seen = new Set<string>()
    const fresh: Alert[] = []
    let quietNew = 0
    for (const a of input.alerts) {
      if (a.resolvedAt !== null) continue
      const key = keyOf(a)
      seen.add(key)
      if (this.open.get(key) === a.id) continue
      this.open.set(key, a.id)
      const flapAt = this.resolved.get(key)
      this.resolved.delete(key)
      if (a.local || input.local) continue
      if (this.quiet !== null) {
        quietNew += 1
        continue
      }
      if (flapAt !== undefined && now - flapAt < FLAP_MS) continue
      fresh.push(a)
    }
    for (const [key] of this.open)
      if (!seen.has(key)) {
        this.open.delete(key)
        const a = input.alerts.find((x) => keyOf(x) === key)
        this.resolved.set(key, a?.resolvedAt ?? now)
      }
    if (this.quiet === "background") this.missed = quietNew
    const wasQuiet = this.quiet
    this.quiet = null
    if (wasQuiet !== null) return { notes: [], missed: this.missed }
    const notes =
      fresh.length > BATCH_OVER
        ? [
            {
              title: t.batchTitle(fresh.length),
              body: t.batchBody,
              alertId: null,
            },
          ]
        : fresh.map((a) => noteOf(a, data))
    return { notes, missed: this.missed }
  }
}
