// 판정 표 17 — 대량 기기 성능 기록의 서버 몫(PF-5 성능 시드 · PF-9 세기 · PF-13 전달 구간의 두 끝 · PF-16 고정 크기 버퍼)
import { describe, expect, test } from "vitest"
import { topics } from "@vso/core"
import { api, connect, login, start, sub, waitFor } from "./helpers.ts"
import { DEVICES, PERF_EXTRA_DEVICES, perfDevices } from "../src/seed.ts"
import { latencyStats, percentile, PerfRecorder } from "../src/perf.ts"
import { startServer } from "../src/server.ts"

describe("성능 시드 · 성능 기록", () => {
  test("PF-5 성능 시드 — 1,000대 · 시드 60대는 그대로 · 합성 기기는 시연용 · 재실 센서가 아님", async () => {
    const { server } = await start({
      review: true,
      perfDevices: PERF_EXTRA_DEVICES,
    })
    const token = await login(server, "demo-admin")
    const state = await api(server, "/api/state", { token })
    const devices = state.body.devices as { id: string; kind: string }[]
    expect(devices.length).toBe(1000)
    // 시드 60대가 같은 차례로 앞에
    expect(devices.slice(0, DEVICES.length).map((d) => d.id)).toEqual(
      DEVICES.map((d) => d.id)
    )
    const extra = perfDevices(PERF_EXTRA_DEVICES)
    expect(new Set(extra.map((d) => d.id)).size).toBe(PERF_EXTRA_DEVICES)
    expect(extra.every((d) => !d.demo)).toBe(true)
    expect(
      extra.every((d) => d.kind === "envSensor" || d.kind === "outlet")
    ).toBe(true)
    // 방 넷에 고르게
    const perRoom = new Map<string, number>()
    for (const d of extra)
      perRoom.set(d.roomId ?? "", (perRoom.get(d.roomId ?? "") ?? 0) + 1)
    expect([...perRoom.values()]).toEqual([235, 235, 235, 235])
  })

  test("PF-5 검토 모드가 아니면 성능 시드 · 성능 기록을 켤 수 없음(시작에서 멈춤)", async () => {
    await expect(
      startServer({ review: false, demo: false, perfDevices: 10 })
    ).rejects.toThrow("검토 모드에서만")
    await expect(
      startServer({ review: false, demo: false, perf: new PerfRecorder() })
    ).rejects.toThrow("검토 모드에서만")
  })

  test("PF-9 · PF-13 1초 보고 한 번 — 낸 수 = 닿은 수 = 받아들인 수 · 구독자에게 다 쓴 수와 전달 표본", async () => {
    const perf = new PerfRecorder({ capacity: 10_000 })
    const { server, clock } = await start({
      review: true,
      perfDevices: PERF_EXTRA_DEVICES,
      periodicReports: true,
      perf,
    })
    const token = await login(server, "demo-admin")
    const c = await connect(server, token)
    expect(await sub(c, topics.floorStates("f3"))).toBe(1)
    perf.clear()
    c.messages.length = 0
    await clock.advance(1000)
    await waitFor(() => perf.snapshot().written >= 1000, "1,000개 다 씀")
    const n = perf.snapshot()
    expect(n).toEqual({
      emitted: 1000,
      arrived: 1000,
      accepted: 1000,
      rejected: 0,
      written: 1000,
    })
    const lat = perf.latency()
    expect(lat.count).toBe(1000)
    expect(lat.overflow).toBe(0)
    expect(lat.p50).toBeGreaterThanOrEqual(0)
    await waitFor(() => c.messages.length >= 1000, "구독자가 1,000개 받음")
  })

  test("PF-13 위반 주입 — 끝을 상태 저장소 반영 직후로 옮기면 전달 구간이 짧아짐(끝 지점이 실제로 쓰임)", async () => {
    const measure = async (end: "written" | "accepted") => {
      const perf = new PerfRecorder({ capacity: 10_000, end })
      const { server, clock } = await start({
        review: true,
        perfDevices: PERF_EXTRA_DEVICES,
        periodicReports: true,
        perf,
      })
      const token = await login(server, "demo-admin")
      const c = await connect(server, token)
      await sub(c, topics.floorStates("f3"))
      perf.clear()
      await clock.advance(1000)
      await waitFor(() => perf.snapshot().written >= 1000, "1,000개 다 씀")
      return perf.latency().p50 ?? -1
    }
    const written = await measure("written")
    const accepted = await measure("accepted")
    // 반영 직후는 쓰기(setImmediate 두 번 · 직렬화) 전이라 훨씬 짧다
    expect(accepted).toBeLessThan(written)
  })

  test("PF-16 표본 버퍼는 고정 크기 — 넘치면 버리고 그 수를 셈 · 끄면 세지 않음", () => {
    const perf = new PerfRecorder({ capacity: 3 })
    for (let i = 0; i < 5; i += 1) perf.stateWritten(perf.reportArrived())
    expect(perf.latency()).toMatchObject({ count: 3, overflow: 2 })
    perf.enable(false)
    perf.reportEmitted()
    perf.stateWritten(perf.reportArrived())
    expect(perf.snapshot()).toMatchObject({
      emitted: 0,
      arrived: 5,
      written: 5,
    })
  })

  test("백분위는 가장 가까운 순위", () => {
    const v = Float64Array.from([5, 1, 4, 2, 3])
    expect(latencyStats(v)).toMatchObject({ p50: 3, p95: 5, max: 5, count: 5 })
    expect(percentile([], 50)).toBeNull()
  })
})
