// 판정 표 09 W3-76 — 풀리기 전 웹 토스트의 대상 · 때(사람이 정할 것 10번 — 내가 만든 체크인 전 예약 · 풀리기 5분 전)
// 시각은 모두 `+09:00` 글(브라우저 시간대와 무관 — W3-5)
import { expect, test } from "vitest"
import {
  RELEASE_NOTICE_MS,
  inNoticeWindow,
  releaseCandidates,
  releaseNoticeKey,
} from "./release-notice.tsx"
import type { RoomReservation } from "./rooms/model.ts"

const at = (s: string) => Date.parse(s)

const rsv = (
  id: string,
  over: Partial<RoomReservation> & Record<string, unknown> = {}
): RoomReservation =>
  ({
    id,
    roomId: "room-a",
    startAt: "2026-12-18T10:00:00+09:00",
    endAt: "2026-12-18T11:00:00+09:00",
    title: "주간 회의",
    revision: 1,
    cancelled: false,
    organizer: { name: "데모 사용자" },
    createdBy: { kind: "user", id: "demo-user" },
    kioskExtensions: 0,
    automation: [],
    manualOverride: false,
    status: "awaitingCheckIn",
    releaseAt: "2026-12-18T10:10:00+09:00",
    checkIn: null,
    ...over,
  }) as RoomReservation

test("W3-76 대상 — 내가 만든 · 체크인 없음 · 취소 · 풀림 · 끝남이 아님 · 풀릴 시각이 있음", () => {
  const list = [
    rsv("mine"),
    rsv("other", { createdBy: { kind: "user", id: "demo-operator" } }),
    rsv("kiosk", { createdBy: { kind: "terminal", id: "demo-user" } }),
    rsv("checked", {
      status: "inUse",
      checkIn: { at: "2026-12-18T10:01:00+09:00", by: "user" },
    }),
    rsv("cancelled", { cancelled: true }),
    rsv("released", { status: "released" }),
    rsv("ended", { status: "ended" }),
    rsv("no-release", { releaseAt: undefined }),
    // 키오스크 꼴(automation · createdBy가 없음)은 대상이 아님
    { id: "view", roomId: "room-a", startAt: "x", endAt: "y" },
    null,
  ]
  const c = releaseCandidates(list, "demo-user")
  expect(c.map((x) => x.id)).toEqual(["mine"])
  expect(c[0]).toEqual({
    id: "mine",
    roomId: "room-a",
    startAt: at("2026-12-18T10:00:00+09:00"),
    releaseAt: at("2026-12-18T10:10:00+09:00"),
  })
})

test("W3-76 때 — 풀릴 시각 − 5분 ≤ 서버 지금 < 풀릴 시각 · 열쇠는 세대마다", () => {
  const [c] = releaseCandidates([rsv("mine")], "demo-user")
  expect(RELEASE_NOTICE_MS).toBe(5 * 60_000)
  expect(inNoticeWindow(c!, at("2026-12-18T10:04:59+09:00"))).toBe(false)
  expect(inNoticeWindow(c!, at("2026-12-18T10:05:00+09:00"))).toBe(true)
  expect(inNoticeWindow(c!, at("2026-12-18T10:09:59+09:00"))).toBe(true)
  expect(inNoticeWindow(c!, at("2026-12-18T10:10:00+09:00"))).toBe(false)
  expect(releaseNoticeKey("g1", "rsv-1")).not.toBe(
    releaseNoticeKey("g2", "rsv-1")
  )
})
