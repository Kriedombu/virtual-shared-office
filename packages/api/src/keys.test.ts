// 판정 표 05 A-12 — 조회 키는 같은 입력에 같고 다른 입력에 다르다(키 충돌 없음)
import { describe, expect, test } from "vitest"
import { queryKeys, type QueryKeyName } from "./index.ts"

const NAMES = Object.keys(queryKeys) as QueryKeyName[]
// 까다로운 범위 — 이름 칸과 같은 낱말 · 빈 문자열 · 인증 없는 범위 이름
const SCOPES = ["user:demo-admin", "user:demo-member", "terminal:t-1", "anon"]
const TRICKY = ["public", "admin", "state", ""]

const keyOf = (name: QueryKeyName, scope: string): readonly unknown[] =>
  (queryKeys[name] as (s: string) => readonly unknown[])(scope)

describe("A-12 조회 키", () => {
  test("A-12 같은 입력이면 같은 키(새로 만들어도 값이 같음)", () => {
    for (const name of NAMES)
      for (const scope of SCOPES)
        expect(keyOf(name, scope)).toEqual(keyOf(name, scope))
  })

  test("A-12 다른 이름 · 다른 범위면 다른 키(까다로운 범위 이름까지)", () => {
    const seen = new Map<string, string>()
    for (const name of NAMES)
      for (const scope of [...SCOPES, ...TRICKY]) {
        // 범위를 받지 않는 키(인증 없는 조회)는 범위마다 같은 키 하나
        const key = JSON.stringify(keyOf(name, scope))
        const who = name === "demoAccounts" ? name : `${name}@${scope}`
        const before = seen.get(key)
        if (before !== undefined) expect(before).toBe(who)
        seen.set(key, who)
      }
  })

  test("A-25 이상 기록 키 — 범위 아래 「anomalies」 · 다른 키와 다름", () => {
    expect(queryKeys.anomalies("user:demo-admin")).toEqual([
      "vso",
      "user:demo-admin",
      "anomalies",
    ])
    expect(queryKeys.anomalies("user:demo-admin")).not.toEqual(
      queryKeys.faults("user:demo-admin")
    )
  })

  test("A-27 오늘 회의실 사용 키 · 제어 기록 키 — 범위 아래 · 서로 다르고 다른 키와 다름", () => {
    expect(queryKeys.todayUsage("user:demo-admin")).toEqual([
      "vso",
      "user:demo-admin",
      "usage",
      "today",
    ])
    expect(queryKeys.controlLog("user:demo-admin")).toEqual([
      "vso",
      "user:demo-admin",
      "admin",
      "controlLog",
    ])
    for (const other of [
      queryKeys.adminStatus,
      queryKeys.adminAccounts,
      queryKeys.reservations,
      queryKeys.state,
    ]) {
      expect(queryKeys.todayUsage("user:demo-admin")).not.toEqual(
        other("user:demo-admin")
      )
      expect(queryKeys.controlLog("user:demo-admin")).not.toEqual(
        other("user:demo-admin")
      )
    }
  })

  test("AD-21 서버 상태 키 — 범위 아래 「admin」 · 「status」 · 계정 · 단말 키와 다름", () => {
    expect(queryKeys.adminStatus("user:demo-admin")).toEqual([
      "vso",
      "user:demo-admin",
      "admin",
      "status",
    ])
    for (const other of [queryKeys.adminAccounts, queryKeys.adminTerminals])
      expect(queryKeys.adminStatus("user:demo-admin")).not.toEqual(
        other("user:demo-admin")
      )
  })

  test("A-12 범위를 받는 키는 모두 그 범위의 all 키로 시작함(처음 상태로 뒤 한 번에 무효)", () => {
    for (const scope of SCOPES) {
      const all = queryKeys.all(scope)
      for (const name of NAMES) {
        if (name === "all" || name === "demoAccounts") continue
        const key = keyOf(name, scope)
        expect(key.slice(0, all.length)).toEqual([...all])
      }
      // 다른 범위의 키는 이 범위의 all 아래에 들지 않음(주체가 바뀌면 캐시가 섞이지 않음)
      const other = queryKeys.state("user:someone-else")
      expect(other.slice(0, all.length)).not.toEqual([...all])
    }
  })
})
