// 판정 표 11 — 화면 없는 계산(같은 입력 같은 결과): 한국 시간 글(KI-47 10 · KI-66 10) · 띠 넷(B6) · 단추 · 길이 칸(KI-50) ·
// 연장 막힘(KI-51 · KI-52) · 연장 경고(KI-53 · 사람이 정할 것 8번) · 취소 대상(KI-56 — 시작 전이나 진행 중) · 체크인(KI-76) · 지금 끝내기(KI-77)
import { expect, test } from "vitest"
import {
  bookInput,
  doorActions,
  extendWarning,
  hm,
  hms,
  range,
  roomNow,
  scheduleWindow,
  type Booking,
} from "./model.ts"
import type { RoomEntry, Terminal } from "./types.ts"

const MIN = 60_000
// 2026-12-20 14:00:00 한국 시간
const NOW = Date.parse("2026-12-20T14:00:00+09:00")

const room = {
  id: "room-c",
  name: "회의실 C",
  zoneId: "zone-e",
  occupancy: { view: "absent", count: 0, lastOkAt: null },
} as unknown as RoomEntry

function booking(p: Partial<Booking> & { id: string }): Booking {
  return {
    roomId: "room-c",
    startAt: NOW,
    endAt: NOW + 30 * MIN,
    title: "회의",
    organizer: "김○○",
    revision: 1,
    kioskExtensions: 0,
    mine: false,
    checkedIn: true,
    status: "inUse",
    releaseAt: undefined,
    ...p,
  }
}

const door: Pick<Terminal, "kind" | "abilities"> = {
  kind: "door",
  abilities: { instant: true, extend: true, cancel: true },
}

test("KI-47 10 · KI-66 10 시각 글은 브라우저 시간대와 상관없이 한국 시간 · 범위는 하이픈(KI-2)", () => {
  const at = Date.parse("2026-12-20T05:07:09Z")
  expect(hm(at)).toBe("14:07")
  expect(hms(at)).toBe("14:07:09")
  expect(range(at, at + 30 * MIN)).toBe("14:07-14:37")
})

test("B6 띠 넷 — 쓸 수 있음 · 곧 시작(15분 안) · 쓰는 중 · 체크인 전 n분 뒤 풀림", () => {
  expect(roomNow(room, [], NOW).band.kind).toBe("free")
  const soon = booking({
    id: "s",
    startAt: NOW + 10 * MIN,
    endAt: NOW + 40 * MIN,
    status: "scheduled",
  })
  expect(roomNow(room, [soon], NOW).band.kind).toBe("soon")
  const far = { ...soon, startAt: NOW + 16 * MIN }
  expect(roomNow(room, [far], NOW).band.kind).toBe("free")
  expect(roomNow(room, [booking({ id: "b" })], NOW).band.kind).toBe("busy")
  const awaiting = booking({
    id: "a",
    startAt: NOW - 3 * MIN,
    checkedIn: false,
    status: "awaitingCheckIn",
    releaseAt: NOW + 7 * MIN,
  })
  expect(roomNow(room, [awaiting], NOW).band).toEqual({
    kind: "awaiting",
    minutes: 7,
  })
})

test("KI-50 즉시 예약 길이 칸 — 다음 예약이 30-60분 사이면 60분만 꺼 둠 · 30분 안이면 둘 다(빈 상태)", () => {
  const in45 = booking({
    id: "n",
    startAt: NOW + 45 * MIN,
    endAt: NOW + 60 * MIN,
    status: "scheduled",
  })
  const a = doorActions(roomNow(room, [in45], NOW), door, NOW)
  expect(a.book).toBe(true)
  expect(a.lengths.map((l) => l.blockedBy)).toEqual([undefined, in45.startAt])
  expect(a.bookEmptyAt).toBeUndefined()
  const in20 = { ...in45, startAt: NOW + 20 * MIN }
  const b = doorActions(roomNow(room, [in20], NOW), door, NOW)
  expect(b.lengths.every((l) => l.blockedBy !== undefined)).toBe(true)
  expect(b.bookEmptyAt).toBe(in20.startAt)
  // 끝이 다음 시작과 같으면 겹치지 않음
  const at30 = { ...in45, startAt: NOW + 30 * MIN }
  expect(
    doorActions(roomNow(room, [at30], NOW), door, NOW).lengths[0]!.blockedBy
  ).toBeUndefined()
})

test("KI-55 응답만 끊긴 뒤 다시 누름은 그때 보낸 본문 그대로 — 화면의 길이가 모두 막혀도(끊긴 요청의 예약이 다음 예약으로 보일 때)", () => {
  // 끊긴 요청이 서버에 만든 예약이 어림 시각보다 1초 뒤에 시작 — 화면에는 「다음 예약」이라 길이가 모두 막힘
  const made = booking({
    id: "made",
    startAt: NOW + 1000,
    endAt: NOW + 1000 + 30 * MIN,
    status: "scheduled",
    mine: true,
  })
  const a = doorActions(roomNow(room, [made], NOW), door, NOW)
  expect(a.lengths.every((l) => l.blockedBy !== undefined)).toBe(true)
  const chosen = a.lengths.find((l) => l.blockedBy === undefined)
  expect(chosen).toBeUndefined()
  const kept = { minutes: 30 as const, title: "현장 예약" }
  // 남은 시도가 있으면 길이 검사 없이 그 본문
  expect(bookInput(kept, chosen, "다른 제목", "현장 예약")).toEqual(kept)
  // 남은 시도가 없으면 길이 검사 — 고를 길이가 없으면 보내지 않음(빈 시간 글)
  expect(bookInput(undefined, chosen, "", "현장 예약")).toBeUndefined()
  // 새 시도 — 고른 길이 · 빈 제목은 기본 글 · 40자까지
  const free = doorActions(roomNow(room, [], NOW), door, NOW).lengths[1]!
  expect(bookInput(undefined, free, "  ", "현장 예약")).toEqual({
    minutes: 60,
    title: "현장 예약",
  })
  expect(bookInput(undefined, free, "가".repeat(50), "현장 예약")?.title).toBe(
    "가".repeat(40)
  )
})

test("KI-51 · KI-52 연장 — 2번이면 limit · 다음 예약이 30분 안이면 conflict", () => {
  const cur = booking({ id: "c", mine: true })
  expect(doorActions(roomNow(room, [cur], NOW), door, NOW).extendBlocked).toBe(
    undefined
  )
  const twice = { ...cur, kioskExtensions: 2 }
  expect(
    doorActions(roomNow(room, [twice], NOW), door, NOW).extendBlocked
  ).toBe("limit")
  const next = booking({
    id: "n",
    startAt: NOW + 45 * MIN,
    endAt: NOW + 60 * MIN,
    status: "scheduled",
  })
  expect(
    doorActions(roomNow(room, [cur, next], NOW), door, NOW).extendBlocked
  ).toBe("conflict")
})

test("KI-53 연장 성공 + 경고 — 새 끝에서 다음 예약까지 15분 안(경계 포함)이면 그 시작", () => {
  const end = NOW + 60 * MIN
  const at = (m: number) =>
    booking({ id: "n", startAt: end + m * MIN, status: "scheduled" })
  expect(extendWarning(end, at(0))).toBe(end)
  expect(extendWarning(end, at(15))).toBe(end + 15 * MIN)
  expect(extendWarning(end, at(16))).toBeUndefined()
  expect(extendWarning(end, undefined)).toBeUndefined()
})

test("KI-56 · KI-77 취소는 이 단말이 만든 예약 — 진행 중이면 그것 · 없으면 다음(시작 전) · 지금 끝내기는 진행 중만", () => {
  const mineNow = booking({ id: "m", mine: true })
  const a = doorActions(roomNow(room, [mineNow], NOW), door, NOW)
  expect([a.cancel, a.cancelTarget?.id, a.end]).toEqual([true, "m", true])
  const othersNow = booking({ id: "o" })
  const b = doorActions(roomNow(room, [othersNow], NOW), door, NOW)
  expect([b.cancel, b.end]).toEqual([false, false])
  const mineLater = booking({
    id: "l",
    mine: true,
    startAt: NOW + 5 * MIN,
    endAt: NOW + 35 * MIN,
    status: "scheduled",
  })
  const c = doorActions(roomNow(room, [mineLater], NOW), door, NOW)
  expect([c.cancel, c.cancelTarget?.id, c.end]).toEqual([true, "l", false])
  // 남이 쓰는 중이면 내 다음 예약이 있어도 진행 중 예약을 기준으로(취소 없음)
  const d = doorActions(roomNow(room, [othersNow, mineLater], NOW), door, NOW)
  expect(d.cancel).toBe(false)
  // 할 수 있는 일 cancel이 꺼지면 둘 다 없음
  const off = { ...door, abilities: { ...door.abilities, cancel: false } }
  const e = doorActions(roomNow(room, [mineNow], NOW), off, NOW)
  expect([e.cancel, e.end]).toEqual([false, false])
})

test("KI-76 체크인은 누가 만들었든 진행 중 · 체크인 전 · 할 수 있는 일과 무관 · 층 입구는 없음", () => {
  const awaiting = booking({
    id: "a",
    checkedIn: false,
    status: "awaitingCheckIn",
    releaseAt: NOW + 10 * MIN,
  })
  const none = {
    kind: "door" as const,
    abilities: { instant: false, extend: false, cancel: false },
  }
  const rn = roomNow(room, [awaiting], NOW)
  expect(doorActions(rn, none, NOW).checkIn).toBe(true)
  expect(doorActions(rn, { ...none, kind: "floor" }, NOW).checkIn).toBe(false)
  expect(
    doorActions(roomNow(room, [booking({ id: "b" })], NOW), none, NOW).checkIn
  ).toBe(false)
})

test("KI-47 오늘 일정 칸 — 끝나지 않은 첫 예약부터 넷 · 남은 수 · 모두 끝났으면 마지막 넷", () => {
  const day = Array.from({ length: 10 }, (_, i) =>
    booking({
      id: `d${i}`,
      startAt: NOW + (i - 2) * 15 * MIN,
      endAt: NOW + (i - 1) * 15 * MIN,
    })
  )
  // d0 · d1 끝남 · d2 진행 중
  const w = scheduleWindow(day, NOW + MIN, 4)
  expect(w.shown.map((b) => b.id)).toEqual(["d2", "d3", "d4", "d5"])
  expect(w.more).toBe(4)
  const end = scheduleWindow(day, NOW + 9 * 15 * MIN, 4)
  expect(end.shown.map((b) => b.id)).toEqual(["d6", "d7", "d8", "d9"])
  expect(end.more).toBe(0)
  expect(scheduleWindow(day.slice(0, 3), NOW - 31 * MIN, 4)).toEqual({
    shown: day.slice(0, 3),
    more: 0,
  })
  expect(scheduleWindow([], NOW, 4)).toEqual({ shown: [], more: 0 })
})
