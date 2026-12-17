import { expect, test } from "vitest"
import * as core from "./index.ts"
import * as sim from "./sim/index.ts"

// 진입점 둘이 판정 표 C-1부터 C-11까지가 쓰는 함수를 내보내는지
test("진입점 . · ./sim", () => {
  expect(core.packageName).toBe("@vso/core")
  for (const name of [
    "stepCommand",
    "acceptReport",
    "acceptOccupancy",
    "readRange",
    "authorizeSubscribe",
    "authorizePublish",
  ]) {
    expect(typeof (core as Record<string, unknown>)[name]).toBe("function")
  }
  for (const name of [
    "intakeCommand",
    "deliverCommand",
    "randomFaultPlan",
    "createRng",
  ]) {
    expect(typeof (sim as Record<string, unknown>)[name]).toBe("function")
  }
})
