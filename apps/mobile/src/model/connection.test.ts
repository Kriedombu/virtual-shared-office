// 판정 표 15 MB-27 · MB-36 · MB-42 · MB-49 · MB-50 · MB-53 — 연결 줄(화면 정리 2-0-1 — 세 화면 같게)
import type { RealtimeSnapshot } from "@vso/realtime"
import { describe, expect, test } from "vitest"
import { messages } from "../messages.ts"
import { T0 } from "../testing/office.ts"
import { connectionLine } from "./connection.ts"

const t = messages.connection
type Snap = Parameters<typeof connectionLine>[0]
const snap = (patch: Partial<Snap>): Snap => ({
  mode: { kind: "server" },
  phase: "live",
  syncing: false,
  controlsLocked: false,
  connection: {} as RealtimeSnapshot["connection"],
  ...patch,
})

describe("연결 줄", () => {
  test("MB-27 서버 연결 — 잠그지 않음", () => {
    expect(connectionLine(snap({}), T0, T0)).toMatchObject({
      kind: "server",
      text: t.server,
      locks: false,
    })
  })

  test("MB-53 로컬 시뮬레이션 — 까닭 · 덧줄 · 잠그지 않음(로컬 명령은 됨)", () => {
    const l = connectionLine(
      snap({ mode: { kind: "local", reason: "timeout" } }),
      T0,
      T0
    )
    expect(l).toMatchObject({
      kind: "local",
      text: t.local("timeout"),
      note: t.localNote,
      locks: false,
    })
  })

  test("MB-53 끊김 — 다음 시도까지 남은 초(올림) · 마지막 수신 · 잠금", () => {
    const l = connectionLine(
      snap({
        phase: "waiting",
        connection: {
          nextRetryAt: T0 + 1500,
        } as RealtimeSnapshot["connection"],
      }),
      T0,
      T0 - 2000
    )
    expect(l).toMatchObject({
      kind: "lost",
      text: t.lost(2),
      locks: true,
      lastSeen: "14:03:10",
    })
  })

  test("MB-49 · MB-50 다시 맞추는 중 — 잠금", () => {
    expect(connectionLine(snap({ syncing: true }), T0, T0)).toMatchObject({
      kind: "syncing",
      locks: true,
    })
    expect(
      connectionLine(snap({ controlsLocked: true }), T0, T0)
    ).toMatchObject({ kind: "syncing", locks: true })
  })

  test("MB-45 뒤에 있어 놓음 — 잠금", () => {
    expect(connectionLine(snap({ phase: "released" }), T0, T0)).toMatchObject({
      kind: "released",
      locks: true,
    })
  })
})
