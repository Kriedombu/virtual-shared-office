import { describe, expect, test } from "vitest"
import {
  isAppliedBy,
  routeReport,
  routeToCommand,
  sendCommand,
  stepCommand,
  type CommandBook,
  type CommandEvent,
  type CommandRecord,
  type CommandStatus,
} from "./command.ts"
import { createSimDevice, deliverCommand } from "./sim/device.ts"

const G = "gen-a"
const G2 = "gen-b"

function rec(
  status: CommandStatus,
  seq?: number,
  commandId = "c1"
): CommandRecord {
  return {
    ...sendCommand({
      commandId,
      deviceId: "d1",
      target: { power: "on" },
      generation: G,
      at: 0,
    }),
    status,
    ...(seq === undefined ? {} : { seq }),
  }
}

const ev = {
  accepted: { type: "accepted", at: 10, generation: G, seq: 1 },
  rejected: { type: "rejected", at: 10, reason: "forbidden" },
  respOk: { type: "response", at: 10, generation: G, seq: 1, ok: true },
  respFail: { type: "response", at: 10, generation: G, seq: 1, ok: false },
  report1: { type: "report", at: 10, generation: G, appliedSeq: 1 },
  report0: { type: "report", at: 10, generation: G, appliedSeq: 0 },
  tick2999: { type: "tick", at: 2999 },
  tick3000: { type: "tick", at: 3000 },
  tick4999: { type: "tick", at: 4999 },
  tick5000: { type: "tick", at: 5000 },
  genChanged: { type: "generationChanged", at: 10, generation: G2 },
} satisfies Record<string, CommandEvent>

type EvName = keyof typeof ev

// 설계 초안 5-2의 전이 표 — 칸마다
const table: Record<
  "sent" | "accepted" | "responded",
  Partial<Record<EvName, CommandStatus>>
> = {
  sent: {
    accepted: "accepted",
    rejected: "failed",
    respOk: "responded", // 앞으로 건너뜀
    respFail: "failed",
    report1: "sent", // 순번을 모르면 반영을 가를 수 없다
    tick2999: "sent",
    tick3000: "timedOut",
    genChanged: "unknown",
  },
  accepted: {
    accepted: "accepted",
    rejected: "accepted",
    respOk: "responded",
    respFail: "failed",
    report1: "applied", // 응답보다 보고가 먼저 와도 반영 확인
    report0: "accepted",
    tick4999: "accepted",
    tick5000: "timedOut",
    genChanged: "unknown",
  },
  responded: {
    accepted: "responded",
    rejected: "responded",
    respOk: "responded",
    respFail: "failed",
    report1: "applied",
    report0: "responded",
    tick4999: "responded",
    tick5000: "timedOut",
    genChanged: "unknown",
  },
}

describe("C-1 명령 전이 표의 칸마다", () => {
  for (const [from, row] of Object.entries(table) as [
    keyof typeof table,
    Partial<Record<EvName, CommandStatus>>,
  ][]) {
    for (const [name, to] of Object.entries(row) as [EvName, CommandStatus][]) {
      test(`${from} + ${name} → ${to}`, () => {
        const start = rec(from, from === "sent" ? undefined : 1)
        expect(stepCommand(start, ev[name]).status).toBe(to)
      })
    }
  }

  for (const end of ["applied", "failed", "timedOut", "unknown"] as const) {
    test(`끝 상태 ${end}에는 무엇이 와도 그대로 · 기록만`, () => {
      let r = rec(end, 1)
      for (const e of Object.values(ev)) r = stepCommand(r, e)
      expect(r.status).toBe(end)
      expect(r.ignored).toHaveLength(Object.keys(ev).length)
      expect(r.ignored.every((i) => i.why === "terminal")).toBe(true)
    })
  }

  test("뒤로 가지 않는다 — 응답 성공 뒤 접수 결과가 늦게 와도 응답 성공", () => {
    const r = stepCommand(stepCommand(rec("sent"), ev.respOk), ev.accepted)
    expect(r.status).toBe("responded")
    expect(r.ignored.map((i) => i.why)).toEqual(["duplicate"])
  })

  test("세대가 다른 접수 결과 · 응답 · 보고는 버린다", () => {
    const other = { generation: G2 }
    expect(stepCommand(rec("sent"), { ...ev.accepted, ...other }).status).toBe(
      "sent"
    )
    expect(
      stepCommand(rec("accepted", 1), { ...ev.respOk, ...other }).status
    ).toBe("accepted")
    expect(
      stepCommand(rec("accepted", 1), { ...ev.report1, ...other }).status
    ).toBe("accepted")
  })

  test("같은 세대의 세대 알림은 아무것도 바꾸지 않는다", () => {
    expect(
      stepCommand(rec("accepted", 1), {
        type: "generationChanged",
        at: 10,
        generation: G,
      }).status
    ).toBe("accepted")
  })
})

describe("C-2 시간 초과 뒤 늦은 응답", () => {
  test("명령 상태 그대로 · 기록만", () => {
    let r = stepCommand(rec("accepted", 1), ev.tick5000)
    expect(r.status).toBe("timedOut")
    r = stepCommand(r, { ...ev.respOk, at: 6000 })
    r = stepCommand(r, { ...ev.report1, at: 6500 })
    expect(r.status).toBe("timedOut")
    expect(r.ignored).toEqual([
      { event: "response", at: 6000, why: "terminal" },
      { event: "report", at: 6500, why: "terminal" },
    ])
  })
})

describe("C-3 같은 기기 잇단 명령 · 앞 명령 응답이 늦음", () => {
  const book = (): CommandBook =>
    new Map([
      ["a", rec("accepted", 1, "a")],
      ["b", rec("accepted", 2, "b")],
    ])

  test("앞 명령의 늦은 응답은 앞 명령만 바꾸고 뒤 명령 상태는 안 바뀜", () => {
    let b = routeToCommand(book(), "b", {
      type: "response",
      at: 10,
      generation: G,
      seq: 2,
      ok: true,
    })
    const before = b.get("b")
    b = routeToCommand(b, "a", {
      type: "response",
      at: 20,
      generation: G,
      seq: 1,
      ok: true,
    })
    expect(b.get("a")?.status).toBe("responded")
    expect(b.get("b")).toEqual(before)
  })

  test("뒤 명령 ID에 앞 순번이 실린 응답은 순번이 맞지 않아 버림", () => {
    const b = routeToCommand(book(), "b", {
      type: "response",
      at: 10,
      generation: G,
      seq: 1,
      ok: false,
    })
    expect(b.get("b")?.status).toBe("accepted")
    expect(b.get("b")?.ignored.map((i) => i.why)).toEqual(["seq"])
  })

  test("기기 쪽: 앞 명령이 뒤 명령보다 늦게 와도 뒤 명령의 결과가 남음", () => {
    let dev = createSimDevice("d1", G, { kind: "light", power: "off" })
    const later = deliverCommand(
      dev,
      {
        commandId: "b",
        deviceId: "d1",
        seq: 2,
        generation: G,
        target: { power: "off" },
      },
      10
    )
    dev = later.device
    const early = deliverCommand(
      dev,
      {
        commandId: "a",
        deviceId: "d1",
        seq: 1,
        generation: G,
        target: { power: "on" },
      },
      20
    )
    expect(early.device.values).toEqual({ kind: "light", power: "off" })
    expect(early.response).toMatchObject({ ok: true, superseded: true })
    expect(early.report).toBeUndefined()
  })
})

describe("C-4 반영 확인 안 2-b(D-010 1번)", () => {
  test("같은 값 남의 변경 — 남의 앞선 명령이 같은 값으로 바꾼 보고는 내 반영이 아님", () => {
    const mine = rec("responded", 2)
    // 남의 명령(순번 1)이 같은 값 「켜짐」으로 적용된 보고
    expect(
      stepCommand(mine, {
        type: "report",
        at: 10,
        generation: G,
        appliedSeq: 1,
      }).status
    ).toBe("responded")
    // 명령 없이(자동화 · 손 조작) 같은 값이 된 보고
    expect(
      stepCommand(mine, {
        type: "report",
        at: 10,
        generation: G,
        appliedSeq: 0,
      }).status
    ).toBe("responded")
    // 내 순번까지 적용된 보고
    expect(
      stepCommand(mine, {
        type: "report",
        at: 10,
        generation: G,
        appliedSeq: 2,
      }).status
    ).toBe("applied")
  })

  test("잇단 명령 — 뒤 명령까지 적용된 보고 하나로 앞 · 뒤 명령 모두 반영 확인", () => {
    const book: CommandBook = new Map([
      ["a", rec("responded", 1, "a")],
      ["b", rec("accepted", 2, "b")],
    ])
    const after = routeReport(book, "d1", {
      type: "report",
      at: 10,
      generation: G,
      appliedSeq: 2,
    })
    expect(after.get("a")?.status).toBe("applied")
    expect(after.get("b")?.status).toBe("applied")
  })

  test("W2-21 반영 확인을 낸 보고의 순번을 남김 — 내 순번보다 크면 뒤 명령이 먼저 적용돼 있었음", () => {
    const book: CommandBook = new Map([
      ["a", rec("accepted", 1, "a")],
      ["b", rec("accepted", 2, "b")],
    ])
    // 기기가 뒤 명령(순번 2)을 먼저 적용하고 보고 — 앞 명령 a는 그 보고로 반영 확인되지만 결과는 b의 것
    const after = routeReport(book, "d1", {
      type: "report",
      at: 10,
      generation: G,
      appliedSeq: 2,
    })
    expect(after.get("a")).toMatchObject({ status: "applied", confirmedSeq: 2 })
    expect(after.get("b")).toMatchObject({ status: "applied", confirmedSeq: 2 })
    // 자기 보고로 반영 확인된 명령은 같은 순번
    const own = stepCommand(rec("responded", 3, "c"), {
      type: "report",
      at: 10,
      generation: G,
      appliedSeq: 3,
    })
    expect(own.confirmedSeq).toBe(3)
  })

  test("앞 명령 실패 뒤 뒤 명령 반영 — 앞은 실패 그대로 · 뒤는 반영 확인", () => {
    const book: CommandBook = new Map([
      ["a", rec("failed", 1, "a")],
      ["b", rec("responded", 2, "b")],
    ])
    const after = routeReport(book, "d1", {
      type: "report",
      at: 10,
      generation: G,
      appliedSeq: 2,
    })
    expect(after.get("a")?.status).toBe("failed")
    expect(after.get("b")?.status).toBe("applied")
  })

  test("다른 기기의 보고 · 다른 세대의 보고는 반영이 아님", () => {
    const book: CommandBook = new Map([["a", rec("responded", 1, "a")]])
    expect(
      routeReport(book, "d2", {
        type: "report",
        at: 10,
        generation: G,
        appliedSeq: 9,
      }).get("a")?.status
    ).toBe("responded")
    expect(
      isAppliedBy(
        { generation: G, seq: 1, status: "responded" },
        { generation: G2, appliedSeq: 9 }
      )
    ).toBe(false)
  })
})
