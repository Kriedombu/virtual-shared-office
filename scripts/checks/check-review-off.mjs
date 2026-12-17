// 일반 실행 스위치 검사 — 시험 약속(/api/review/*)이 일반 실행에서 꺼졌는지(판정 표 B-7)
// 출처: web · admin `gate`의 `check:review-off`(web `scripts/check-review-off.mjs` 1 · 1-1 — 시험 약속 주소마다 → 404)
//   일반 실행 서버(REVIEW_MODE · DEMO_MODE · MOCK_SLOW_MS를 지운 환경)를 실제 `node src/main.ts`로 포트 0에 띄우고,
//   시험 약속 주소마다 404인지 본 뒤 닫는다. 하나라도 404가 아니면 빨강(종료 코드 1)
//   목록은 simulator `src/rest.ts`의 시험 약속 경로(testOnly)와 같다 — `apps/simulator/test/b2b.test.ts` B-7이 빠진 경로를 막는다
//   [추가] 계약(`contract/openapi.yaml` — 판정 표 05 A-17)이 생기면 원문처럼 계약의 x-test-only 연산에서 목록을 읽는다
// 사용: `pnpm check:review-off`(루트 gate)
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"

/** 시험 약속 — [메서드, 주소] */
const TEST_ONLY = [
  ["POST", "/api/review/reset"],
  ["GET", "/api/review/clock"],
  ["POST", "/api/review/clock"],
]

const appDir = fileURLToPath(new URL("../../apps/simulator/", import.meta.url))
const env = { ...process.env, PORT: "0", HOST: "127.0.0.1" }
for (const name of ["REVIEW_MODE", "DEMO_MODE", "MOCK_SLOW_MS"])
  delete env[name]

const failures = []
const child = spawn(process.execPath, ["src/main.ts"], { cwd: appDir, env })
let out = ""
child.stderr.on("data", (b) => (out += b.toString()))
const exited = new Promise((resolve) =>
  child.on("exit", (code) => resolve(code))
)
try {
  const port = await new Promise((resolve, reject) => {
    child.stdout.on("data", (b) => {
      out += b.toString()
      const m = /"event":"listening","port":(\d+)/.exec(out)
      if (m) resolve(Number(m[1]))
    })
    void exited.then((code) =>
      reject(new Error(`listening 전에 끝남(${code}): ${out.slice(0, 500)}`))
    )
  })
  const base = `http://127.0.0.1:${port}`
  for (const [method, path] of TEST_ONLY) {
    const r = await fetch(base + path, {
      method,
      headers: { "content-type": "application/json" },
      body: method === "GET" ? undefined : JSON.stringify({ shiftMs: 60_000 }),
    })
    if (r.status !== 404)
      failures.push(
        `${method} ${path} → ${r.status}(기대 404) — 일반 실행에서 시험 약속이 열려 있다`
      )
  }
} catch (e) {
  failures.push(
    `실행 오류: ${e instanceof Error ? e.message.split("\n")[0] : e}`
  )
} finally {
  child.kill("SIGTERM")
}
const code = await exited
if (code !== 0) failures.push(`서버가 SIGTERM에 ${code}로 끝남(기대 0)`)

if (failures.length) {
  console.error(
    `일반 실행 스위치 검사 실패 ${failures.length}건\n- ${failures.join("\n- ")}`
  )
  process.exit(1)
}
console.log(
  `일반 실행 스위치 검사 통과 — 시험 약속 ${TEST_ONLY.length}개 404(일반 실행 node src/main.ts · 포트 0)`
)
