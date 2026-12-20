// 방 이름 풀이(client.ts roomNameOf) — 모르면 내부 ID가 아니라 앱이 넘긴 문구
import { expect, test } from "vitest"
import { roomNameOf } from "./client.ts"

const rooms = new Map([["room-a", { id: "room-a", name: "회의실 A" }]]) as never

test("아는 방은 이름 · 모르는 방과 데이터 없음은 넘긴 문구(ID를 돌리지 않음)", () => {
  expect(roomNameOf({ rooms }, "room-a", "회의실")).toBe("회의실 A")
  expect(roomNameOf({ rooms }, "room-z", "회의실")).toBe("회의실")
  expect(roomNameOf(undefined, "room-a", "회의실")).toBe("회의실")
})
