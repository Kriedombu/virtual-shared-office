// 공개 데모 채움(DEMO_MODE · 바깥 검토 R-4 · D-122) — 언제 들어와도 회의실 예약 · 재실 · 이상 목록이 비어 보이지 않게
// - 시드는 그대로 둔다(뜬 때 + 상대 시각 — 판정 표 B-5). 매일 04:00에 다시 뜨면 시드 예약은 아침 9시 전에 모두 끝나므로
//   그 위에 지금 시각 기준으로 채운다: 진행 중 예약 하나 · 다가올 예약 하나(회의실 A · C · D) · 기준을 넘은 기기 한 대
// - 회의실 B는 채우지 않는다 — 앱 안 안내 · README 「3분 보는 길」이 방문자에게 회의실 B의 빈 칸을 예약하게 한다
// - 예약 규칙 그대로: 겹침(저장소 createReservation) · 15분 칸 · 최대 길이 · 7일 창. 진행 중 예약만 지난 칸에서 시작한다(시드 rsv-seed-2 ·
//   키오스크 현장 예약처럼). 진행 중 예약은 방에 사람이 있으므로(재실 센서 = 진행 중 예약의 인원) 재실 체크인을 함께 적는다
// - 다시 채움: 뜬 직후 한 번 + FILL_CHECK_MS마다 — 끝나거나 방문자가 취소 · 지금 끝내기 · 풀림으로 빈 자리를 다시 채운다
import {
  BOOKING_STEP_MS,
  checkBookingRules,
  exceedOf,
  type TimeRange,
} from "@vso/core"

import type { TimerGroup, Clock } from "./clock.ts"
import type { Automation } from "./automation.ts"
import type { DeviceSim } from "./devices.ts"
import type { Store, StoredReservation } from "./store.ts"

const MINUTE = 60 * 1000

/** 채우는 방 — 회의실 B(체험 칸)는 뺀다. 앞 방부터 고른다(회의실 A는 운영자 구역이라 운영자 화면에도 보임) */
export const FILL_ROOM_IDS: readonly string[] = ["room-a", "room-c", "room-d"]
/** 채우는 예약의 길이 */
export const FILL_LENGTH_MS = 60 * MINUTE
/** 이 안에 시작하는 예약이 있으면 「다가올 예약」이 있는 것 */
export const UPCOMING_WITHIN_MS = 3 * 60 * MINUTE
/** 다가올 예약을 새로 채울 때 지금부터 띄우는 시간(그 뒤 첫 15분 칸) */
export const UPCOMING_LEAD_MS = 30 * MINUTE
/** 다시 채우는 주기 */
export const FILL_CHECK_MS = 30 * 1000
/** 기준을 넘겨 두는 기기 — 라운지 환경 센서(동쪽 구역 · 공용 — 관리자 · 운영자 화면 모두에 보임) */
export const FILL_ANOMALY_DEVICE_ID = "lounge-env-1"
/** 그 기기에 넣는 값 — 초미세먼지 기준 50㎍/㎥ 넘음. 기준 밖 값은 주기 보고에서 저절로 돌아오지 않는다(core evolveValues) */
export const FILL_ANOMALY_VALUES = { pm25: 68 } as const

const FILL = {
  ongoing: { title: "팀 정기 회의", organizerId: "demo-operator" },
  upcoming: { title: "고객 미팅", organizerId: "demo-admin" },
} as const

export type DemoFillDeps = {
  readonly store: Store
  readonly sim: DeviceSim
  readonly automation: Automation
  readonly clock: Clock
  readonly timers: TimerGroup
  /** 새 예약 알림(예약 이벤트 발행) */
  readonly notify: (r: StoredReservation) => void
}

const floorStep = (t: number) =>
  Math.floor(t / BOOKING_STEP_MS) * BOOKING_STEP_MS
const ceilStep = (t: number) => Math.ceil(t / BOOKING_STEP_MS) * BOOKING_STEP_MS
const isLive = (r: StoredReservation) => !r.cancelled && !r.released

export class DemoFill {
  private readonly deps: DemoFillDeps
  private readonly rooms = new Set(FILL_ROOM_IDS)

  constructor(deps: DemoFillDeps) {
    this.deps = deps
  }

  start(): void {
    this.ensure()
    this.deps.timers.every(FILL_CHECK_MS, () => this.ensure())
  }

  /** 지금 진행 중 · 다가올 예약 · 기준 넘은 기기가 없으면 채운다. 채운 것을 돌려준다(시험) */
  ensure(): {
    ongoing?: StoredReservation
    upcoming?: StoredReservation
    anomaly: boolean
  } {
    const now = this.deps.clock.now()
    const out: {
      ongoing?: StoredReservation
      upcoming?: StoredReservation
      anomaly: boolean
    } = { anomaly: false }
    if (!this.has((r) => r.startAt <= now && now < r.endAt)) {
      const r = this.bookOngoing(now)
      if (r !== undefined) out.ongoing = r
    }
    if (
      !this.has((r) => r.startAt > now && r.startAt <= now + UPCOMING_WITHIN_MS)
    ) {
      const r = this.bookUpcoming(now)
      if (r !== undefined) out.upcoming = r
    }
    out.anomaly = this.ensureAnomaly()
    return out
  }

  private has(pred: (r: StoredReservation) => boolean): boolean {
    for (const r of this.deps.store.reservations.values())
      if (isLive(r) && this.rooms.has(r.roomId) && pred(r)) return true
    return false
  }

  /** 진행 중 — 지금이 든 15분 칸에서 시작 · 한 시간(겹치면 15분씩 줄임 · 지금 뒤에 끝나야 함) */
  private bookOngoing(now: number): StoredReservation | undefined {
    const startAt = floorStep(now)
    for (let len = FILL_LENGTH_MS; startAt + len > now; len -= BOOKING_STEP_MS)
      for (const roomId of FILL_ROOM_IDS) {
        const range = { startAt, endAt: startAt + len }
        // 지난 칸 시작은 진행 중 예약의 몫(시드 · 현장 예약과 같음) — 나머지 규칙(칸 · 길이 · 창)은 그대로
        if (this.violates(range, now, { pastOk: true })) continue
        const r = this.create(roomId, range, "ongoing")
        if (r === undefined) continue
        const checked = this.deps.store.checkInReservation(r.id, {
          at: now,
          by: "occupancy",
        })
        // 지난 칸에서 시작해 시작 작업이 걸리지 않으므로 지금 돌린다 — 방 기기를 켜고 시작 기록을 남김
        // (기록이 없으면 화면이 「자동화가 실행되지 않았습니다」로 보임 — 다시 뜬 뒤 안 나 · D-010 4번은 시드 예약만의 몫)
        this.deps.automation.schedule(checked)
        this.deps.automation.run({
          reservationId: checked.id,
          revision: checked.revision,
          generation: this.deps.store.generation,
          kind: "start",
        })
        this.deps.notify(checked)
        // 그 방 재실 센서가 곧바로 사람 수를 보고 — 재실 표시가 예약과 맞게(다음 주기 보고를 기다리지 않음)
        this.deps.sim.reportOccupancyNow(roomId)
        return checked
      }
    return undefined
  }

  /** 다가올 — 지금부터 30분 뒤 첫 15분 칸에서 한 시간(겹치면 15분씩 뒤로 · 다가올 범위 안에서) */
  private bookUpcoming(now: number): StoredReservation | undefined {
    for (
      let startAt = ceilStep(now + UPCOMING_LEAD_MS);
      startAt <= now + UPCOMING_WITHIN_MS;
      startAt += BOOKING_STEP_MS
    )
      for (const roomId of FILL_ROOM_IDS) {
        const range = { startAt, endAt: startAt + FILL_LENGTH_MS }
        if (this.violates(range, now, { pastOk: false })) continue
        const r = this.create(roomId, range, "upcoming")
        if (r !== undefined) return this.publish(r)
      }
    return undefined
  }

  private violates(
    range: TimeRange,
    now: number,
    o: { pastOk: boolean }
  ): boolean {
    return checkBookingRules({ range, now }).some(
      (v) => !(o.pastOk && v.code === "BAD_PAST")
    )
  }

  private create(
    roomId: string,
    range: TimeRange,
    kind: keyof typeof FILL
  ): StoredReservation | undefined {
    const { store } = this.deps
    const a = store.accounts.get(FILL[kind].organizerId)
    const result = store.createReservation({
      roomId,
      range,
      title: FILL[kind].title,
      ...(a === undefined
        ? { organizerName: "" }
        : {
            organizerId: a.userId,
            organizerName: a.name,
            organizerContact: a.contact,
          }),
      createdBy: { kind: "user", id: FILL[kind].organizerId },
    })
    return result.ok ? result.reservation : undefined
  }

  private publish(r: StoredReservation): StoredReservation {
    this.deps.automation.schedule(r)
    this.deps.notify(r)
    return r
  }

  /** 기준 넘은 기기 — 그 값이 기준 안이면 다시 넣는다. 넣었으면 true */
  private ensureAnomaly(): boolean {
    const values = this.deps.sim.sim(FILL_ANOMALY_DEVICE_ID)?.values
    if (values?.kind !== "envSensor") return false
    if (exceedOf("pm25", values.pm25) !== undefined) return false
    return (
      this.deps.sim.setValues(FILL_ANOMALY_DEVICE_ID, FILL_ANOMALY_VALUES) !==
      undefined
    )
  }
}
