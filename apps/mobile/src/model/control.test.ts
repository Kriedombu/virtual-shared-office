// 판정 표 15 MB-22-MB-28 — M-1 기기 제어 계산(화면 없이). 명령 기록은 core 전이 함수로 만든다(손으로 상태를 적지 않음)
import {
  SETPOINT_MAX,
  SETPOINT_MIN,
  sendCommand,
  stepCommand,
  type CommandEvent,
  type CommandRecord,
  type Target,
} from "@vso/core"
import { describe, expect, test } from "vitest"
import { messages } from "../messages.ts"
import { T0, office } from "../testing/office.ts"
import {
  SHARED,
  batchSummary,
  byName,
  commandView,
  sameTarget,
  summaryLine,
  failureOf,
  latestCommand,
  reportedOf,
  roomChoices,
  setpointSteps,
  tilesFor,
} from "./control.ts"

const t = messages.control

function command(
  id: string,
  target: Target,
  events: readonly CommandEvent[],
  at = T0,
  deviceId = "room-a-light-1"
): CommandRecord {
  let rec = sendCommand({
    commandId: id,
    deviceId,
    target,
    generation: "g1",
    at,
  })
  for (const e of events) rec = stepCommand(rec, e)
  return rec
}
const accepted = (seq: number, at = T0 + 100): CommandEvent => ({
  type: "accepted",
  at,
  generation: "g1",
  seq,
})
const report = (appliedSeq: number, at = T0 + 300): CommandEvent => ({
  type: "report",
  at,
  generation: "g1",
  appliedSeq,
})

describe("MB-22 방 고르기 · 타일", () => {
  test("MB-22 방 칩은 제어 기기가 있는 방(이름 차례) + 라운지", () => {
    expect(roomChoices(office())).toEqual([
      { key: "room-a", name: "Room A" },
      { key: "room-b", name: "Room B" },
      { key: SHARED, name: messages.lounge },
    ])
  })

  test("MB-22 센서는 타일이 없다 — 켜고 끄는 기기만(이름 차례)", () => {
    const tiles = tilesFor(office(), "room-a")
    expect(tiles.map((x) => x.kind)).toEqual(["hvac", "light"])
    expect(tilesFor(office(), SHARED).map((x) => x.id)).toEqual([
      "lounge-light-1",
      "lounge-outlet-1",
    ])
  })

  test("R-12 이름 차례는 숫자를 값으로 — 「조명 2」가 「조명 10」 앞", () => {
    const names = ["조명 10", "조명 2", "조명 1", "냉난방"]
    expect(
      names
        .map((name) => ({ name }))
        .sort(byName)
        .map((x) => x.name)
    ).toEqual(["냉난방", "조명 1", "조명 2", "조명 10"])
  })

  test("MB-27 제어 기기가 없으면 방 칩이 없다(빈 상태 문구는 화면)", () => {
    expect(roomChoices(office({ only: ["room-a-env", "room-a-occ"] }))).toEqual(
      []
    )
  })

  test("MB-28 장애 주입이 켜진 기기만 fault", () => {
    const tiles = tilesFor(office({ faults: ["room-a-hvac"] }), "room-a")
    expect(tiles.find((x) => x.id === "room-a-hvac")?.fault).toBe(true)
    expect(tiles.find((x) => x.id === "room-a-light-1")?.fault).toBe(false)
  })
})

describe("MB-23 보고 상태", () => {
  test("MB-23 보고가 없으면 「보고 없음」 · 마지막 보고 없음", () => {
    const d = office({ values: { "room-a-light-1": null } }).devices.get(
      "room-a-light-1"
    )!
    expect(reportedOf(d)).toMatchObject({
      extra: null,
      power: "none",
      short: t.reported.none,
      lastReport: null,
    })
  })

  test("MB-22 냉난방은 켜짐 · 방 온도 · 설정 온도", () => {
    const d = office({
      values: {
        "room-a-hvac": {
          kind: "hvac",
          power: "on",
          setpoint: 24,
          temperature: 25.25,
        },
      },
    }).devices.get("room-a-hvac")!
    const r = reportedOf(d)
    expect(r.short).toBe(t.reported.on)
    expect(r.setpoint).toBe(24)
    expect(r.values).toContain(messages.metrics.temperature.unit)
    // 큰 글 「켜짐」 아래는 나머지 값만(같은 글을 두 번 쓰지 않음)
    expect(r.extra).toBe(`25.3${messages.metrics.temperature.unit}`)
    expect(r.lastReport).toBe("14:03:12")
  })
})

describe("MB-23 · MB-24 · MB-26 · MB-27 명령 진행", () => {
  const off = reportedOf(office().devices.get("room-a-light-1")!)

  test("MB-23 보냄 · 접수됨은 진행 중 — 보고 상태를 바꾸지 않는다", () => {
    const v = commandView(
      command("c1", { power: "on" }, [accepted(1)]),
      off,
      false
    )
    expect(v.busy).toBe(true)
    expect(v.tone).toBe("neutral")
    expect(v.line.startsWith(t.action.on)).toBe(true)
  })

  test("MB-23 반영 확인은 기기 보고로만 — 성공", () => {
    const v = commandView(
      command("c1", { power: "on" }, [accepted(1), report(1)]),
      off,
      false
    )
    expect(v.status).toBe("applied")
    expect(v.tone).toBe("success")
    expect(v.note).toBeNull()
  })

  test("MB-23 뒤 명령이 반영됨 — 성공 + 경고", () => {
    const v = commandView(
      command("c1", { power: "on" }, [accepted(1), report(2)]),
      off,
      false
    )
    expect(v.tone).toBe("warning")
    expect(v.note).toBe(t.superseded)
  })

  test("MB-24 3초 안 접수가 없으면 시간 초과 · 지금 보고를 함께 · 다시 시도", () => {
    const v = commandView(
      command("c1", { power: "on" }, [{ type: "tick", at: T0 + 3_000 }]),
      off,
      false
    )
    expect(v.status).toBe("timedOut")
    expect(v.note).toBe(t.timedOut(t.reported.off))
    expect(v.canRetry).toBe(true)
  })

  test("MB-26 권한 거절은 「권한이 없습니다」(로컬로 넘어가지 않음)", () => {
    const v = commandView(
      command("c1", { power: "on" }, [
        { type: "rejected", at: T0 + 50, reason: "FORBIDDEN" },
      ]),
      off,
      false
    )
    expect(v.tone).toBe("danger")
    expect(v.note).toBe(t.failed.forbidden)
  })

  test("MB-27 세대가 바뀌면 끝나지 않은 명령은 「알 수 없음」", () => {
    const v = commandView(
      command("c1", { power: "on" }, [
        { type: "generationChanged", at: T0 + 10, generation: "g2" },
      ]),
      off,
      false
    )
    expect(v.line).toBe(t.unknownRestart(t.action.on))
    expect(v.canRetry).toBe(false)
  })

  test("MB-27 오프라인 모드 명령은 「서버로 보내지 않습니다」 · 다시 시도 없음", () => {
    const v = commandView(
      command("c1", { power: "on" }, [{ type: "tick", at: T0 + 3_000 }]),
      off,
      true
    )
    expect(v.note).toBe(t.local)
    expect(v.canRetry).toBe(false)
  })

  test("MB-26 실패 까닭 → 갈래", () => {
    expect(failureOf("publish-denied")).toBe("forbidden")
    expect(failureOf("UNKNOWN_DEVICE")).toBe("unknownDevice")
    expect(failureOf("INVALID_TARGET")).toBe("invalidTarget")
    expect(failureOf("GENERATION_MISMATCH")).toBe("generation")
    expect(failureOf("fault")).toBe("device")
    expect(failureOf(undefined)).toBe("server")
    expect(failureOf("anything-else")).toBe("server")
  })

  test("MB-23 그 기기의 가장 늦은 명령(서버 · 로컬 장부 가운데)", () => {
    const early = command("c1", { power: "on" }, [], T0)
    const late = command("c2", { power: "off" }, [], T0 + 10)
    const other = command("c3", { power: "on" }, [], T0 + 20, "room-b-light-1")
    const got = latestCommand(
      "room-a-light-1",
      new Map([
        ["c1", early],
        ["c3", other],
      ]),
      new Map([["c2", late]])
    )
    expect(got?.rec.commandId).toBe("c2")
    expect(got?.local).toBe(true)
    expect(latestCommand("room-a-hvac", new Map(), new Map())).toBeUndefined()
  })
})

describe("MB-25 설정 온도", () => {
  test("MB-25 범위 끝에서는 그 쪽 단추가 잠긴다(core 값)", () => {
    expect(setpointSteps(SETPOINT_MIN)).toEqual({
      down: null,
      up: SETPOINT_MIN + 1,
    })
    expect(setpointSteps(SETPOINT_MAX)).toEqual({
      down: SETPOINT_MAX - 1,
      up: null,
    })
    expect(setpointSteps(null)).toEqual({ down: null, up: null })
  })
})

describe("MB-79 · MB-80 방 단위 「모두 켜기」 · 「모두 끄기」(I2)", () => {
  const off: Target = { power: "off" }
  const book = (...recs: CommandRecord[]) =>
    new Map(recs.map((r) => [r.commandId, r]))
  const batch = (entries: { deviceId: string; commandId?: string }[]) => ({
    room: "room-a",
    target: off,
    at: T0,
    entries,
  })

  test("MB-79 기기마다 명령 하나 — 다 반영되면 「반영 확인 n · 실패 0 · 시간 초과 0」(success)", () => {
    const a = command("c1", off, [accepted(1), report(1)], T0, "dev-a")
    const b = command("c2", off, [accepted(1), report(1)], T0, "dev-b")
    const sum = batchSummary(
      batch([
        { deviceId: "dev-a", commandId: "c1" },
        { deviceId: "dev-b", commandId: "c2" },
      ]),
      book(a, b),
      new Map()
    )
    expect(sum).toEqual({
      applied: 2,
      failed: 0,
      timedOut: 0,
      unknown: 0,
      pending: 0,
    })
    expect(summaryLine(sum)).toEqual({
      text: "반영 확인 2 · 실패 0 · 시간 초과 0",
      tone: "success",
    })
  })

  test("MB-80 끝나지 않은 명령이 있으면 요약 없음 · 보내지 못한 기기는 실패 · 일부 실패면 warning", () => {
    const a = command("c1", off, [accepted(1)], T0, "dev-a")
    const pending = batchSummary(
      batch([{ deviceId: "dev-a", commandId: "c1" }, { deviceId: "dev-b" }]),
      book(a),
      new Map()
    )
    expect(pending).toMatchObject({ pending: 1, failed: 1 })
    expect(summaryLine(pending)).toBeNull()
    const done = command("c1", off, [accepted(1), report(1)], T0, "dev-a")
    const mixed = batchSummary(
      batch([{ deviceId: "dev-a", commandId: "c1" }, { deviceId: "dev-b" }]),
      book(done),
      new Map()
    )
    expect(summaryLine(mixed)).toEqual({
      text: "반영 확인 1 · 실패 1 · 시간 초과 0",
      tone: "warning",
    })
  })

  test("MB-80 기록을 아직 못 받은 명령은 진행 중으로 셈(빠른 두 번 누름이 새 묶음을 내지 않게) · 로컬 명령도 셈", () => {
    const sum = batchSummary(
      batch([{ deviceId: "dev-a", commandId: "c9" }]),
      new Map(),
      new Map()
    )
    expect(sum.pending).toBe(1)
    const local = command("c3", off, [accepted(1), report(1)], T0, "dev-a")
    expect(
      batchSummary(
        batch([{ deviceId: "dev-a", commandId: "c3" }]),
        new Map(),
        book(local)
      ).applied
    ).toBe(1)
  })

  test("MB-80 시트의 「다시 시도」는 그 기기의 묶음 뒤 가장 새 명령으로 셈 · 묶음 전 명령은 보지 않음", () => {
    const failed = command(
      "c1",
      off,
      [{ type: "rejected", at: T0 + 100, reason: "fault" }],
      T0,
      "dev-a"
    )
    const retried = command(
      "c2",
      off,
      [accepted(2, T0 + 600), report(2, T0 + 700)],
      T0 + 500,
      "dev-a"
    )
    const before = command("c0", off, [], T0 - 1000, "dev-b")
    const b = batch([
      { deviceId: "dev-a", commandId: "c1" },
      { deviceId: "dev-b", commandId: "c4" },
    ])
    const dev_b = command("c4", off, [accepted(1), report(1)], T0, "dev-b")
    expect(batchSummary(b, book(failed), new Map()).failed).toBe(1)
    expect(
      batchSummary(b, book(failed, retried, before, dev_b), new Map())
    ).toMatchObject({ applied: 2, failed: 0 })
  })

  test("MB-79 같은 목표 — 전원 켜기 · 끄기만(진행 중 단추 표시)", () => {
    expect(sameTarget({ power: "on" }, { power: "on" })).toBe(true)
    expect(sameTarget({ power: "on" }, { power: "off" })).toBe(false)
    expect(sameTarget({ setpoint: 22 }, { setpoint: 22 })).toBe(false)
    expect(t.room.allOn).toBe("모두 켜기")
    expect(t.room.allOff).toBe("모두 끄기")
  })
})
