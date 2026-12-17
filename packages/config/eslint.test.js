import { expect, test } from "vitest"
import { nodeBuiltinPattern, noNodeBuiltins } from "./eslint.js"

test("Node 내장 모듈 이름을 막고 같은 앞머리의 다른 패키지는 막지 않는다", () => {
  for (const name of ["node:fs", "fs", "fs/promises", "node:test", "path"]) {
    expect(nodeBuiltinPattern.test(name), name).toBe(true)
  }
  for (const name of ["fsx", "@vso/core", "react", "pathe"]) {
    expect(nodeBuiltinPattern.test(name), name).toBe(false)
  }
})

test("규칙은 src에 걸리고 시험 파일은 빠진다", () => {
  const config = noNodeBuiltins()
  expect(config.files).toEqual(["src/**/*.{ts,tsx}"])
  expect(config.ignores).toEqual(["**/*.test.{ts,tsx}"])
})
