import { expect, test } from "vitest"
import { describeApi } from "./index.ts"

// 자리 시험 — REST 클라이언트 시험으로 바꾼다
test("React 없는 진입점이 core를 가져다 쓴다", async () => {
  await expect(describeApi()).resolves.toEqual({
    api: "@vso/api",
    core: "@vso/core",
  })
})
