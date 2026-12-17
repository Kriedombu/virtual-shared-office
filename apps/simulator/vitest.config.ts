// simulator 통합 시험 — 시험 안에서 실제 서버를 띄운다(포트 0). 파일마다 서버를 따로 띄우므로 파일끼리 동시에 돌아도 된다
import { defineConfig } from "vitest/config"

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
})
