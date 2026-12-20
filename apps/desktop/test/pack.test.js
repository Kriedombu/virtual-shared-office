// 묶음 설정 단위 시험 — 허용 출처 꼴(DT-2 · DT-23b) · Fuses 승인 값(DT-24 · 정할 것 10번) · 시험 갈래의 차이 하나(검증 기록 12 §14)
import { describe, expect, it } from "vitest"
import {
  APPROVED_FUSES,
  buildConfigJson,
  TEST_ONLY_FUSES,
} from "../forge.config.js"

describe("build-config.json — 묶은 앱의 허용 출처(정할 것 2번)", () => {
  it("https 출처 하나만 · 출처 꼴로 적음", () => {
    expect(JSON.parse(buildConfigJson("https://kiosk.vso.test/"))).toEqual({
      kioskUrl: "https://kiosk.vso.test",
    })
  })
  it.each([
    ["없음", undefined],
    ["http:", "http://kiosk.vso.test"],
    ["loopback https", "https://127.0.0.1:5175"],
    ["localhost", "https://localhost"],
    ["경로", "https://kiosk.vso.test/door"],
    ["쿼리", "https://kiosk.vso.test/?t=1"],
    ["사용자 정보", "https://u:p@kiosk.vso.test"],
    ["file:", "file:///tmp/index.html"],
  ])("%s → 묶지 않음", (_name, raw) => {
    expect(() => buildConfigJson(raw)).toThrow(/허용 출처 꼴이 아닙니다/)
  })
})

describe("Fuses(DT-24 · 정할 것 10번 — 권고대로)", () => {
  it("승인 값", () => {
    expect(APPROVED_FUSES).toEqual({
      RunAsNode: false,
      EnableNodeOptionsEnvironmentVariable: false,
      EnableNodeCliInspectArguments: false,
      GrantFileProtocolExtraPrivileges: false,
      OnlyLoadAppFromAsar: true,
      EnableEmbeddedAsarIntegrityValidation: true,
    })
  })
  it("시험 갈래는 Node 검사기 인자 하나만 다름", () => {
    expect(TEST_ONLY_FUSES).toEqual({ EnableNodeCliInspectArguments: true })
  })
})
